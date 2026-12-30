package com.ngo.finance.funding.service.impl;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.funding.dto.CreateGrantRequest;
import com.ngo.finance.funding.dto.FundProfileResponse;
import com.ngo.finance.funding.dto.GrantDetailsResponse;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.funding.entity.Agreement;
import com.ngo.finance.funding.enums.GrantStatus;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.donor.repository.DonorRepository;
import com.ngo.finance.funding.service.FundProfileService;
import com.ngo.finance.funding.service.GrantService;
import com.ngo.finance.funding.dto.FundingListItem;
import com.ngo.finance.funding.dto.FundingRequest;
import com.ngo.finance.funding.dto.FundingRequest.AgreementPart;
import com.ngo.finance.funding.dto.FundingResponse;
import com.ngo.finance.funding.dto.FundingStage;
import com.ngo.finance.funding.service.FundingQuery;
import com.ngo.finance.funding.service.FundingService;
import com.ngo.finance.funding.validator.FundingValidator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import com.ngo.finance.funding.service.FundingChangeLogService;
import com.ngo.finance.funding.service.FundingSnapshot;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Saves a funding record — the terms and the agreement on them, one row
 * (donor_fund_profile) — inside one transaction: if the agreement can't be saved,
 * the terms saved a moment earlier are rolled back too.
 */
@Slf4j
@Service
@Transactional
public class FundingServiceImpl implements FundingService {

    @Autowired
    private FundProfileService fundProfileService;

    @Autowired
    private GrantService grantService;

    @Autowired
    private DonorRepository donorRepository;

    @Autowired
    private DonorFundProfileRepository profileRepository;

    @Autowired
    private FundingValidator validator;

    @Autowired
    private FundingQuery query;

    @Autowired
    private FundingChangeLogService changeLog;

    @Override
    public FundingResponse create(FundingRequest request) {
        DonorMaster donor = donorRepository.findById(request.getDonorId())
                .orElseThrow(() -> new ResourceNotFoundException("Donor", request.getDonorId()));
        validator.validate(request, donor, null, true);

        FundProfileResponse terms = fundProfileService.createProfile(donor.getId(), request.getTerms());
        GrantDetailsResponse agreement = null;
        if (request.getAgreement() != null) {
            agreement = grantService.createGrant(toGrantRequest(request.getAgreement(), terms, null));
        }
        changeLog.recordCreated(terms, agreement, request.getActor(), request.getChangeNote());
        log.info("Funding created: profile {} / agreement {}", terms.getProfileCode(),
                agreement != null ? agreement.getId() : "—");
        return FundingResponse.of(terms, agreement);
    }

    @Override
    public FundingResponse update(Long profileId, FundingRequest request) {
        DonorFundProfile profile = profileRepository.findById(profileId)
                .orElseThrow(() -> new ResourceNotFoundException("Fund profile", profileId));
        DonorMaster donor = profile.getDonor();
        if (donor == null || !donor.getId().equals(request.getDonorId())) {
            throw new ValidationException("Validation failed for one or more fields",
                    new HashMap<>(Map.of("donorId", "The donor of a funding record can't be changed")));
        }
        Agreement existing = profile.getAgreement();
        validator.validate(request, donor, existing, false);
        // The record as it was, for the change log (read before anything is written).
        FundingResponse was = query.get(profileId);
        FundingSnapshot before = FundingSnapshot.of(was.getTerms(), was.getAgreement());

        FundProfileResponse terms = fundProfileService.updateProfile(profileId, request.getTerms());
        GrantDetailsResponse agreement;
        if (request.getAgreement() == null) {
            // Terms-only edit: an agreement already signed is left as it is —
            // except its amount, which follows the payment schedule.
            grantService.syncAmount(profile);
            agreement = grantService.toDetails(profileRepository.save(profile));
        } else if (existing != null) {
            agreement = grantService.updateGrant(profileId,
                    toGrantRequest(request.getAgreement(), terms, existing));
        } else {
            agreement = grantService.createGrant(toGrantRequest(request.getAgreement(), terms, null));
        }
        int logged = changeLog.recordUpdate(profileId, before, FundingSnapshot.of(terms, agreement), agreement,
                request.getActor(), request.getChangeNote());
        log.info("Funding updated: profile {} ({} changes logged)", terms.getProfileCode(), logged);
        return FundingResponse.of(terms, agreement);
    }

    @Override
    @Transactional(readOnly = true)
    public FundingResponse get(Long profileId) {
        return query.get(profileId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<FundingListItem> list(Long donorId, FundingStage stage) {
        return query.list(donorId, stage);
    }

    /**
     * The grant request built from the form's agreement fields. Status and
     * approval are the server's: on update the current status and approval are
     * kept (approvalStatus left null = unchanged), and the document stays if no
     * new one is given.
     */
    private CreateGrantRequest toGrantRequest(AgreementPart part, FundProfileResponse terms,
            Agreement existing) {
        String document = part.getAgreementDocumentPath();
        if ((document == null || document.isBlank()) && existing != null) {
            document = existing.getDocumentPath();
        }
        return CreateGrantRequest.builder()
                .fundProfileId(terms.getId())
                .agreementDate(part.getAgreementDate())
                .startDate(part.getStartDate())
                .endDate(part.getEndDate())
                .description(part.getDescription())
                .agreementDocumentPath(document)
                .status(existing != null && existing.getStatus() != null
                        ? existing.getStatus() : GrantStatus.ACTIVE)
                .build();
    }
}
