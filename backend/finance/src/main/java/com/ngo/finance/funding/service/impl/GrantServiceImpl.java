package com.ngo.finance.funding.service.impl;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.common.sequence.DocumentNumberService;
import com.ngo.finance.funding.enums.FundingChangeAction;
import com.ngo.finance.funding.service.FundingChangeLogService;
import com.ngo.finance.common.sequence.DocumentNumberService.DocType;
import com.ngo.finance.funding.dto.ApproveGrantRequest;
import com.ngo.finance.funding.dto.CreateGrantRequest;
import com.ngo.finance.funding.dto.GrantRemarksRequest;
import com.ngo.finance.funding.dto.GrantDetailsResponse;
import com.ngo.finance.funding.dto.GrantListResponse;
import com.ngo.finance.funding.entity.DonorDisbursementRule;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.funding.entity.GrantAgreement;
import com.ngo.finance.funding.enums.GrantStatus;
import com.ngo.finance.funding.mapper.GrantMapper;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.funding.repository.GrantRepository;
import com.ngo.finance.funding.service.GrantService;
import com.ngo.finance.userRegister.repository.UserRegisterRepo;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Service implementation for Grant Agreement operations
 */
@Slf4j
@Service
@Transactional
public class GrantServiceImpl implements GrantService {

    @Autowired
    private GrantRepository grantRepository;

    @Autowired
    private DonorFundProfileRepository fundProfileRepository;

    @Autowired
    private GrantMapper grantMapper;

    @Autowired
    private UserRegisterRepo userRegisterRepo;

    @Autowired
    private DocumentNumberService documentNumbers;

    @Autowired
    private FundingChangeLogService fundingChangeLog;

    /** A status step on the funding record's change history (agreements without a funding record have none). */
    private void statusLog(GrantAgreement grant, FundingChangeAction action, String from, String to, String note, String actor) {
        Long profileId = grant.getFundProfile() != null ? grant.getFundProfile().getId() : null;
        fundingChangeLog.recordStatus(profileId, grant.getId(), action, from, to, note, actor);
    }

    @Override
    public GrantDetailsResponse createGrant(CreateGrantRequest request) {
        GrantAgreement grant = grantMapper.toEntity(request);
        grant.setGrantCode(resolveGrantCode(request));
        log.info("Creating new grant with code: {}", grant.getGrantCode());
        applyFundProfile(grant, null, request.getFundProfileId());
        applyStatus(grant, request.getStatus());
        applyApproval(grant, request);

        GrantAgreement savedGrant = grantRepository.save(grant);
        log.info("Grant created successfully with id: {}", savedGrant.getId());

        return toDetails(savedGrant);
    }

    @Override
    public GrantDetailsResponse updateGrant(Long id, CreateGrantRequest request) {
        log.info("Updating grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));

        // grantCode is the immutable business key; everything else is editable.
        // totalGrantAmount is absent by design — it comes from the fund profile.
        grant.setAgreementName(request.getAgreementName());
        grant.setAgreementDate(request.getAgreementDate());
        grant.setStartDate(request.getStartDate());
        grant.setEndDate(request.getEndDate());
        grant.setDescription(request.getDescription());
        grant.setAgreementDocumentPath(request.getAgreementDocumentPath());

        applyFundProfile(grant, id, request.getFundProfileId());
        applyStatus(grant, request.getStatus());
        applyApproval(grant, request);

        GrantAgreement saved = grantRepository.save(grant);
        log.info("Grant updated successfully: {}", saved.getId());
        return toDetails(saved);
    }

    /**
     * Attach the fund profile and inherit its donor onto the grant. A fund
     * profile backs at most one grant agreement, so reject it if it is
     * already attached to a different grant.
     */
    private void applyFundProfile(GrantAgreement grant, Long grantId, Long fundProfileId) {
        DonorFundProfile profile = fundProfileRepository.findById(fundProfileId)
                .orElseThrow(() -> new ResourceNotFoundException("Fund profile", fundProfileId));

        grantRepository.findByFundProfileId(fundProfileId).stream()
                .filter(existing -> !existing.getId().equals(grantId))
                .findFirst()
                .ifPresent(existing -> {
                    throw new ValidationException(
                            "Fund profile is already attached to grant agreement " + existing.getGrantCode());
                });

        grant.setFundProfile(profile);
        grant.setDonor(profile.getDonor());
        // Read-only on the form: the total is the profile's active disbursement
        // rule's committed amount (a profile has at most one meaningful rule).
        grant.setTotalGrantAmount(profile.getDisbursementRules().stream()
                .findFirst()
                .map(DonorDisbursementRule::getTotalAmount)
                .orElse(null));
    }

    /**
     * Use the supplied code, or the next GA-{FY}-{nnn} for the agreement's
     * financial year (April–March), e.g. GA-2026-27-023. Numbers come from
     * document_sequence, so concurrent saves never share one; a number already
     * taken by a hand-entered code is skipped.
     */
    private String resolveGrantCode(CreateGrantRequest request) {
        if (request.getGrantCode() != null && !request.getGrantCode().isBlank()) {
            return request.getGrantCode().trim();
        }
        return nextGrantCode(request.getAgreementDate());
    }

    /** Next free GA-{FY}-{nnn} for an agreement signed on {@code agreementDate}. */
    public String nextGrantCode(LocalDate agreementDate) {
        String fy = DocumentNumberService.financialYearOf(agreementDate);
        String code;
        do {
            code = String.format("GA-%s-%03d", fy, documentNumbers.next(DocType.GRANT, fy));
        } while (grantRepository.existsByGrantCode(code));
        return code;
    }

    /**
     * Set the agreement status and keep {@code isActive} in lockstep — the boolean
     * is what existing queries, reports and lifecycle endpoints read.
     */
    /** A terminated agreement takes no further status steps until it is reinstated (activate). */
    private static void requireNotTerminated(GrantAgreement grant) {
        if (grant.getGrantStatus() == GrantStatus.CANCELLED) {
            throw new ValidationException("This agreement is terminated — reinstate it first");
        }
    }

    private void applyStatus(GrantAgreement grant, GrantStatus status) {
        GrantStatus resolved = status != null ? status : GrantStatus.ACTIVE;
        grant.setGrantStatus(resolved);
        grant.setIsActive(resolved == GrantStatus.ACTIVE);
    }

    /**
     * Apply the form's approval block. Independent of {@code status}: a grant may
     * be ACTIVE while approval is still pending. Fields left null are untouched,
     * so an edit that doesn't show approval can't silently clear it.
     */
    private void applyApproval(GrantAgreement grant, CreateGrantRequest request) {
        if (request.getApprovalStatus() != null) {
            grant.setIsApproved(request.getApprovalStatus());
        }
        if (request.getApprovedBy() != null) {
            grant.setApprovedBy(request.getApprovedBy());
        }
        if (request.getApprovalDate() != null) {
            // The column is a timestamp (the PATCH lifecycle stamps a time); the
            // form only offers a date, so it lands at the start of that day.
            grant.setApprovalDate(request.getApprovalDate().atStartOfDay());
        }
        if (request.getApprovalRemarks() != null) {
            grant.setApprovalRemarks(request.getApprovalRemarks());
        }
    }

    /** Details response with the approver's id resolved to a display name. */
    private GrantDetailsResponse toDetails(GrantAgreement grant) {
        GrantDetailsResponse response = grantMapper.toDetailsResponse(grant);
        response.setApprovedByName(resolveApproverName(grant.getApprovedBy()));
        return response;
    }

    private String resolveApproverName(Long userId) {
        if (userId == null) {
            return null;
        }
        return userRegisterRepo.findById(userId)
                .map(user -> {
                    String last = user.getLastName();
                    return last == null || last.isBlank()
                            ? user.getFirstName()
                            : user.getFirstName() + " " + last;
                })
                .orElse(null);
    }

    @Override
    @Transactional(readOnly = true)
    public GrantDetailsResponse getGrantById(Long id) {
        log.debug("Fetching grant with id: {}", id);
        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));
        return toDetails(grant);
    }

    @Override
    @Transactional(readOnly = true)
    public GrantDetailsResponse getGrantByCode(String grantCode) {
        log.debug("Fetching grant with code: {}", grantCode);
        GrantAgreement grant = grantRepository.findByGrantCode(grantCode)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", "code", grantCode));
        return toDetails(grant);
    }

    @Override
    @Transactional(readOnly = true)
    public GrantDetailsResponse getGrantByFundProfileId(Long fundProfileId) {
        log.debug("Fetching grant for fund profile id: {}", fundProfileId);
        GrantAgreement grant = grantRepository.findByFundProfileId(fundProfileId).stream()
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Grant for fund profile", fundProfileId));
        return toDetails(grant);
    }

    @Override
    @Transactional(readOnly = true)
    public List<GrantListResponse> getAllGrants() {
        log.debug("Fetching all grants");
        return grantRepository.findAll().stream()
                .map(grantMapper::toListResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GrantListResponse> getGrantsByDonorId(Long donorId) {
        log.debug("Fetching grants for donor id: {}", donorId);
        return grantRepository.findByDonorId(donorId).stream()
                .map(grantMapper::toListResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<GrantListResponse> searchGrants(String searchTerm) {
        log.debug("Searching grants with term: {}", searchTerm);
        return grantRepository.searchByCodeOrName(searchTerm).stream()
                .map(grantMapper::toListResponse)
                .toList();
    }

    @Override
    public void approveGrant(Long id, ApproveGrantRequest request, String actor) {
        log.info("Approving grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));
        requireNotTerminated(grant);

        if (grant.getIsApproved() == 2) {
            grant.setIsApproved(1);
            grant.setApprovedBy(request != null ? request.getApprovedBy() : null);
            grant.setApprovalRemarks(request != null ? request.getRemarks() : null);
            grant.setApprovalDate(LocalDateTime.now());
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.APPROVED, "Pending approval", "Approved", request != null ? request.getRemarks() : null, actor);
            log.info("Grant approved successfully");
        } else {
            log.warn("Cannot approve grant with isApproved: {}", grant.getIsApproved());
        }
    }

    @Override
    public void activateGrant(Long id, String actor) {
        log.info("Activating grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));

        // A terminated agreement is reinstated whatever its approval — it goes back to
        // where it was (pending, approved or on hold), now active again.
        if (grant.getGrantStatus() == GrantStatus.CANCELLED) {
            applyStatus(grant, GrantStatus.ACTIVE);
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.ACTIVATED, "Terminated", "Active", null, actor);
            log.info("Grant reinstated successfully");
            return;
        }
        if (grant.getIsApproved() == 1) {
            applyStatus(grant, GrantStatus.ACTIVE);
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.ACTIVATED, "Inactive", "Active", null, actor);
            log.info("Grant activated successfully");
        } else {
            log.warn("Cannot activate grant that is not approved (isApproved: {})", grant.getIsApproved());
        }
    }

    @Override
    public void closeGrant(Long id, String actor) {
        log.info("Closing grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));

        // Terminating is the cancel path: the agreement stops being live.
        String wasStatus = grant.getGrantStatus() != null ? grant.getGrantStatus().name() : null;
        applyStatus(grant, GrantStatus.CANCELLED);
        grantRepository.save(grant);
        statusLog(grant, FundingChangeAction.CLOSED, wasStatus, "Terminated", null, actor);
        log.info("Grant terminated successfully");
    }

    @Override
    public void holdGrant(Long id, GrantRemarksRequest request, String actor) {
        log.info("Putting grant with id: {} on hold", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));
        requireNotTerminated(grant);

        if (grant.getIsApproved() == 1) {
            grant.setIsApproved(3);
            if (request != null && request.getRemarks() != null) {
                grant.setApprovalRemarks(request.getRemarks());
            }
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.ON_HOLD, "Approved", "On hold", request != null ? request.getRemarks() : null, actor);
            log.info("Grant put on hold successfully");
        } else {
            log.warn("Cannot put grant on hold that is not approved (isApproved: {})", grant.getIsApproved());
        }
    }

    @Override
    public void resumeGrant(Long id, String actor) {
        log.info("Resuming grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));

        if (grant.getIsApproved() == 3) {
            grant.setIsApproved(1);
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.RESUMED, "On hold", "Approved", null, actor);
            log.info("Grant resumed successfully");
        } else {
            log.warn("Cannot resume grant that is not on hold (isApproved: {})", grant.getIsApproved());
        }
    }

    @Override
    public void completeGrant(Long id, String actor) {
        log.info("Completing grant with id: {}", id);

        GrantAgreement grant = grantRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Grant", id));
        requireNotTerminated(grant);

        if (grant.getIsApproved() == 1) {
            grant.setIsApproved(4);
            applyStatus(grant, GrantStatus.COMPLETED);
            grantRepository.save(grant);
            statusLog(grant, FundingChangeAction.COMPLETED, "Approved", "Completed", null, actor);
            log.info("Grant completed successfully");
        } else {
            log.warn("Cannot complete grant that is not approved (isApproved: {})", grant.getIsApproved());
        }
    }
}
