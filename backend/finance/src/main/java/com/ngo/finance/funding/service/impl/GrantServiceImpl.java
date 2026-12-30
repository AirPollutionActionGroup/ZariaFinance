package com.ngo.finance.funding.service.impl;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.funding.dto.ApproveGrantRequest;
import com.ngo.finance.funding.dto.CreateGrantRequest;
import com.ngo.finance.funding.dto.GrantDetailsResponse;
import com.ngo.finance.funding.dto.GrantRemarksRequest;
import com.ngo.finance.funding.entity.Agreement;
import com.ngo.finance.funding.entity.DonorDisbursementRule;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.funding.enums.FundingChangeAction;
import com.ngo.finance.funding.enums.GrantStatus;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.funding.service.FundingChangeLogService;
import com.ngo.finance.funding.service.GrantService;
import com.ngo.finance.userRegister.repository.UserRegisterRepository;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The agreement on a funding record, stored on the fund profile's row
 * ({@link DonorFundProfile#getAgreement()}). Ids are fund profile ids.
 */
@Slf4j
@Service
@Transactional
public class GrantServiceImpl implements GrantService {

    @Autowired
    private DonorFundProfileRepository profileRepository;

    @Autowired
    private UserRegisterRepository userRegisterRepo;

    @Autowired
    private FundingChangeLogService fundingChangeLog;

    @Override
    public GrantDetailsResponse createGrant(CreateGrantRequest request) {
        DonorFundProfile profile = profile(request.getFundProfileId());
        if (profile.getAgreement() != null) {
            throw new ValidationException(
                    "Fund profile " + profile.getProfileCode() + " already has an agreement");
        }
        log.info("Recording the agreement on fund profile {}", profile.getId());
        Agreement agreement = new Agreement();
        agreement.setApprovalStatus(Agreement.PENDING);
        applyFields(agreement, request);
        applyStatus(agreement, request.getStatus());
        applyApproval(agreement, request);
        profile.setAgreement(agreement);
        syncAmount(profile);
        return toDetails(profileRepository.save(profile));
    }

    @Override
    public GrantDetailsResponse updateGrant(Long profileId, CreateGrantRequest request) {
        log.info("Updating the agreement on fund profile {}", profileId);
        if (request.getFundProfileId() != null && !request.getFundProfileId().equals(profileId)) {
            throw new ValidationException("An agreement can't move to another fund profile");
        }
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        applyFields(agreement, request);
        applyStatus(agreement, request.getStatus());
        applyApproval(agreement, request);
        syncAmount(profile);
        return toDetails(profileRepository.save(profile));
    }

    /** The form's fields. The amount is not among them: it follows the payment schedule. */
    private static void applyFields(Agreement agreement, CreateGrantRequest request) {
        agreement.setAgreementDate(request.getAgreementDate());
        agreement.setStartDate(request.getStartDate());
        agreement.setEndDate(request.getEndDate());
        agreement.setDescription(request.getDescription());
        agreement.setDocumentPath(request.getAgreementDocumentPath());
    }

    @Override
    public void syncAmount(DonorFundProfile profile) {
        Agreement agreement = profile.getAgreement();
        if (agreement == null) {
            return;
        }
        BigDecimal scheduled = profile.getDisbursementRules().stream()
                .findFirst()
                .map(DonorDisbursementRule::getTotalAmount)
                .orElse(null);
        // No schedule (older records): the amount the agreement was recorded with stays.
        if (scheduled != null) {
            agreement.setAmount(scheduled);
        }
    }

    private static void applyStatus(Agreement agreement, GrantStatus status) {
        agreement.setStatus(status != null ? status : GrantStatus.ACTIVE);
    }

    /**
     * The approval block. Independent of the status: an agreement may be ACTIVE while
     * approval is still pending. Fields left null are untouched, so an edit that
     * doesn't show approval can't silently clear it.
     */
    private static void applyApproval(Agreement agreement, CreateGrantRequest request) {
        if (request.getApprovalStatus() != null) {
            agreement.setApprovalStatus(request.getApprovalStatus());
        }
        if (request.getApprovedBy() != null) {
            agreement.setApprovedBy(request.getApprovedBy());
        }
        if (request.getApprovalDate() != null) {
            // A timestamp column (the status steps stamp a time); the form offers a date.
            agreement.setApprovalDate(request.getApprovalDate().atStartOfDay());
        }
        if (request.getApprovalRemarks() != null) {
            agreement.setApprovalRemarks(request.getApprovalRemarks());
        }
    }

    @Override
    @Transactional(readOnly = true)
    public GrantDetailsResponse getGrantById(Long profileId) {
        DonorFundProfile profile = profile(profileId);
        agreementOf(profile);
        return toDetails(profile);
    }

    @Override
    public GrantDetailsResponse toDetails(DonorFundProfile profile) {
        Agreement a = profile.getAgreement();
        if (a == null) {
            return null;
        }
        return GrantDetailsResponse.builder()
                .id(profile.getId())
                .fundProfileId(profile.getId())
                .donorId(profile.getDonor() != null ? profile.getDonor().getId() : null)
                .donorName(profile.getDonor() != null ? profile.getDonor().getDonorName() : null)
                .fundClassCode(profile.getFundClass() != null ? profile.getFundClass().name() : null)
                .agreementDate(a.getAgreementDate())
                .startDate(a.getStartDate())
                .endDate(a.getEndDate())
                .totalGrantAmount(profile.committedAmount())
                .status(a.getStatus() != null ? a.getStatus().name() : null)
                .isActive(a.isActive())
                .description(a.getDescription())
                .agreementDocumentPath(a.getDocumentPath())
                .createdAt(profile.getCreatedAt())
                .updatedAt(profile.getUpdatedAt())
                .createdBy(profile.getCreatedBy())
                .updatedBy(profile.getUpdatedBy())
                .approvedBy(a.getApprovedBy())
                .approvedByName(resolveApproverName(a.getApprovedBy()))
                .approvalRemarks(a.getApprovalRemarks())
                .isApproved(a.getApprovalStatus())
                .approvalDate(a.getApprovalDate())
                .build();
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

    /* ---------- status steps ---------- */

    @Override
    public void approveGrant(Long profileId, ApproveGrantRequest request, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        requireNotTerminated(agreement);
        if (!is(agreement, Agreement.PENDING)) {
            log.warn("Cannot approve agreement {} with approval status {}", profileId, agreement.getApprovalStatus());
            return;
        }
        String remarks = request != null ? request.getRemarks() : null;
        agreement.setApprovalStatus(Agreement.APPROVED);
        agreement.setApprovedBy(request != null ? request.getApprovedBy() : null);
        agreement.setApprovalRemarks(remarks);
        agreement.setApprovalDate(LocalDateTime.now());
        profileRepository.save(profile);
        statusLog(profile, FundingChangeAction.APPROVED, "Pending approval", "Approved", remarks, actor);
    }

    @Override
    public void activateGrant(Long profileId, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        // A terminated agreement is reinstated whatever its approval — it goes back to
        // where it was (pending, approved or on hold), now active again.
        if (agreement.isTerminated()) {
            agreement.setStatus(GrantStatus.ACTIVE);
            profileRepository.save(profile);
            statusLog(profile, FundingChangeAction.ACTIVATED, "Terminated", "Active", null, actor);
            return;
        }
        if (is(agreement, Agreement.APPROVED)) {
            agreement.setStatus(GrantStatus.ACTIVE);
            profileRepository.save(profile);
            statusLog(profile, FundingChangeAction.ACTIVATED, "Inactive", "Active", null, actor);
        } else {
            log.warn("Cannot activate agreement {} that is not approved ({})", profileId, agreement.getApprovalStatus());
        }
    }

    @Override
    public void closeGrant(Long profileId, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        // Terminating is the cancel path: the agreement stops being live.
        String was = agreement.getStatus() != null ? agreement.getStatus().name() : null;
        agreement.setStatus(GrantStatus.CANCELLED);
        profileRepository.save(profile);
        statusLog(profile, FundingChangeAction.CLOSED, was, "Terminated", null, actor);
    }

    @Override
    public void holdGrant(Long profileId, GrantRemarksRequest request, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        requireNotTerminated(agreement);
        if (!is(agreement, Agreement.APPROVED)) {
            log.warn("Cannot put agreement {} on hold: not approved ({})", profileId, agreement.getApprovalStatus());
            return;
        }
        String remarks = request != null ? request.getRemarks() : null;
        agreement.setApprovalStatus(Agreement.ON_HOLD);
        if (remarks != null) {
            agreement.setApprovalRemarks(remarks);
        }
        profileRepository.save(profile);
        statusLog(profile, FundingChangeAction.ON_HOLD, "Approved", "On hold", remarks, actor);
    }

    @Override
    public void resumeGrant(Long profileId, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        if (!is(agreement, Agreement.ON_HOLD)) {
            log.warn("Cannot resume agreement {}: not on hold ({})", profileId, agreement.getApprovalStatus());
            return;
        }
        agreement.setApprovalStatus(Agreement.APPROVED);
        profileRepository.save(profile);
        statusLog(profile, FundingChangeAction.RESUMED, "On hold", "Approved", null, actor);
    }

    @Override
    public void completeGrant(Long profileId, String actor) {
        DonorFundProfile profile = profile(profileId);
        Agreement agreement = agreementOf(profile);
        requireNotTerminated(agreement);
        if (!is(agreement, Agreement.APPROVED)) {
            log.warn("Cannot complete agreement {}: not approved ({})", profileId, agreement.getApprovalStatus());
            return;
        }
        agreement.setApprovalStatus(Agreement.COMPLETED);
        agreement.setStatus(GrantStatus.COMPLETED);
        profileRepository.save(profile);
        statusLog(profile, FundingChangeAction.COMPLETED, "Approved", "Completed", null, actor);
    }

    /* ---------- helpers ---------- */

    private DonorFundProfile profile(Long profileId) {
        if (profileId == null) {
            throw new ValidationException("Fund profile is required");
        }
        return profileRepository.findById(profileId)
                .orElseThrow(() -> new ResourceNotFoundException("Fund profile", profileId));
    }

    private static Agreement agreementOf(DonorFundProfile profile) {
        if (profile.getAgreement() == null) {
            throw new ResourceNotFoundException("Grant agreement for fund profile", profile.getId());
        }
        return profile.getAgreement();
    }

    private static boolean is(Agreement agreement, int approvalStatus) {
        return Objects.equals(agreement.getApprovalStatus(), approvalStatus);
    }

    /** A terminated agreement takes no further status steps until it is reinstated (activate). */
    private static void requireNotTerminated(Agreement agreement) {
        if (agreement.isTerminated()) {
            throw new ValidationException("This agreement is terminated — reinstate it first");
        }
    }

    private void statusLog(DonorFundProfile profile, FundingChangeAction action, String from, String to, String note, String actor) {
        fundingChangeLog.recordStatus(profile.getId(), action, from, to, note, actor);
    }
}
