package com.ngo.finance.funding.service.impl;

import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.funding.dto.CreateFundProfileRequest;
import com.ngo.finance.funding.dto.FundProfileResponse;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.funding.mapper.FundProfileMapper;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.donor.repository.DonorRepository;
import com.ngo.finance.funding.service.FundProfileService;
import com.ngo.finance.funding.service.ProfileCodes;
import com.ngo.finance.programme.entity.Programme;
import com.ngo.finance.programme.repository.ProgrammeRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Service implementation for Donor Fund Profile operations.
 */
@Slf4j
@Service
@Transactional
public class FundProfileServiceImpl implements FundProfileService {

    @Autowired
    private DonorFundProfileRepository profileRepository;

    @Autowired
    private DonorRepository donorRepository;

    @Autowired
    private ProgrammeRepository programmeRepository;

    @Autowired
    private FundProfileMapper mapper;

    @Override
    public FundProfileResponse createProfile(Long donorId, CreateFundProfileRequest request) {
        log.info("Creating fund profile for donor id: {}", donorId);

        DonorMaster donor = donorRepository.findById(donorId)
                .orElseThrow(() -> new ResourceNotFoundException("Donor", donorId));

        rejectForeignForDomesticDonor(donor, request);
        DonorFundProfile profile = mapper.toEntity(request);
        profile.setDonor(donor);
        profile.setProfileCode(nextProfileCode(ProfileCodes.isForeign(donor), LocalDate.now()));
        profile.assignTrancheCodes();
        applyProgramme(request, profile);

        DonorFundProfile saved = profileRepository.save(profile);
        log.info("Fund profile created with id: {}", saved.getId());
        return mapper.toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<FundProfileResponse> getProfilesByDonor(Long donorId) {
        log.debug("Fetching fund profiles for donor id: {}", donorId);
        if (!donorRepository.existsById(donorId)) {
            throw new ResourceNotFoundException("Donor", donorId);
        }
        return profileRepository.findByDonorId(donorId).stream().map(mapper::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<FundProfileResponse> getAllProfiles() {
        log.debug("Fetching all fund profiles");
        return profileRepository.findAllNewestFirst().stream().map(mapper::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public FundProfileResponse getProfileById(Long id) {
        log.debug("Fetching fund profile with id: {}", id);
        return mapper.toResponse(findOrThrow(id));
    }

    @Override
    public FundProfileResponse updateProfile(Long id, CreateFundProfileRequest request) {
        log.info("Updating fund profile with id: {}", id);
        DonorFundProfile profile = findOrThrow(id);
        rejectForeignForDomesticDonor(profile.getDonor(), request);
        mapper.updateEntity(request, profile);
        profile.assignTrancheCodes(); // only tranches added in this edit get a new code
        applyProgramme(request, profile);
        DonorFundProfile saved = profileRepository.save(profile);
        log.info("Fund profile updated: {}", saved.getId());
        return mapper.toResponse(saved);
    }

    /**
     * FPFC-2627-001 / FPLC-2627-002 (see {@link ProfileCodes}): one more than the
     * highest number used this financial year by either kind. Parsed numerically
     * (not string-sorted) so 1000 still follows 999.
     */
    String nextProfileCode(boolean foreign, LocalDate createdOn) {
        String year = ProfileCodes.financialYear(createdOn) + "-";
        int next = Stream.of(ProfileCodes.FOREIGN_PREFIX, ProfileCodes.LOCAL_PREFIX)
                .flatMap(kind -> profileRepository.findProfileCodesByPrefix(kind + year).stream()
                        .map(code -> code.substring((kind + year).length())))
                .filter(suffix -> suffix.matches("\\d+"))
                .mapToInt(Integer::parseInt)
                .max()
                .orElse(0) + 1;
        return (foreign ? ProfileCodes.FOREIGN_PREFIX : ProfileCodes.LOCAL_PREFIX) + year + String.format("%03d", next);
    }

    /**
     * Foreign-currency fields belong to FC-book donors only. (An FC donor without
     * them is still allowed, so profiles saved before V131 can be edited.)
     */
    private void rejectForeignForDomesticDonor(DonorMaster donor, CreateFundProfileRequest request) {
        if (donor == null || donor.getFundSourceDomicile() == FundSourceDomicile.FOREIGN
                || request.getDisbursementRules() == null) {
            return;
        }
        ValidationException error = new ValidationException("A domestic donor's commitment must be in INR");
        for (int d = 0; d < request.getDisbursementRules().size(); d++) {
            CreateFundProfileRequest.DisbursementRuleItem rule = request.getDisbursementRules().get(d);
            if (rule.getCurrency() != null || rule.getForeignAmount() != null || rule.getFxRate() != null) {
                error.addError("disbursementRules." + d + ".currency",
                        "Foreign currency is only for donors in the FC book");
            }
        }
        if (!error.getErrors().isEmpty()) {
            throw error;
        }
    }

    private DonorFundProfile findOrThrow(Long id) {
        return profileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Fund profile", id));
    }

    private void applyProgramme(CreateFundProfileRequest request, DonorFundProfile profile) {
        if (request.getProgrammeId() != null) {
            Programme programme = programmeRepository.findById(request.getProgrammeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Programme", request.getProgrammeId()));
            profile.setProgramme(programme);
        } else {
            profile.setProgramme(null);
        }
    }
}
