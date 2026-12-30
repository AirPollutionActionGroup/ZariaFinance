package com.ngo.finance.funding.service;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.funding.dto.FundProfileResponse;
import com.ngo.finance.funding.dto.FundingListItem;
import com.ngo.finance.funding.dto.FundingResponse;
import com.ngo.finance.funding.dto.FundingStage;
import com.ngo.finance.funding.entity.Agreement;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The read side of funding: each fund profile with the agreement on its own row,
 * and the stage worked out from it.
 */
@Component
@Transactional(readOnly = true)
public class FundingQuery {

    @Autowired
    private FundProfileService fundProfileService;

    @Autowired
    private GrantService grantService;

    @Autowired
    private DonorFundProfileRepository profileRepository;

    public FundingResponse get(Long profileId) {
        FundProfileResponse terms = fundProfileService.getProfileById(profileId);
        DonorFundProfile profile = profileRepository.findById(profileId)
                .orElseThrow(() -> new ResourceNotFoundException("Fund profile", profileId));
        return FundingResponse.of(terms, grantService.toDetails(profile));
    }

    public List<FundingListItem> list(Long donorId, FundingStage stage) {
        List<FundProfileResponse> terms = donorId != null
                ? fundProfileService.getProfilesByDonor(donorId)
                : fundProfileService.getAllProfiles();
        Map<Long, DonorFundProfile> profiles = profileRepository
                .findAllById(terms.stream().map(FundProfileResponse::getId).toList()).stream()
                .collect(Collectors.toMap(DonorFundProfile::getId, Function.identity()));

        List<FundingListItem> items = new ArrayList<>();
        for (FundProfileResponse t : terms) {
            DonorFundProfile profile = profiles.get(t.getId());
            if (profile != null) {
                items.add(toItem(t, profile));
            }
        }
        return stage == null ? items : items.stream().filter(item -> item.getStage() == stage).toList();
    }

    private FundingListItem toItem(FundProfileResponse terms, DonorFundProfile profile) {
        Agreement a = profile.getAgreement();
        FundingStage stage = FundingStage.of(a != null, a != null ? a.getApprovalStatus() : null,
                a != null && a.getStatus() != null ? a.getStatus().name() : null);
        List<FundProfileResponse.DisbursementRuleItem> rules = terms.getDisbursementRules() != null
                ? terms.getDisbursementRules() : List.of();
        FundProfileResponse.DisbursementRuleItem fc = rules.stream()
                .filter(rule -> Boolean.TRUE.equals(rule.getForeign()))
                .findFirst()
                .orElse(null);
        BigDecimal committed = a != null && profile.committedAmount() != null
                ? profile.committedAmount()
                : rules.stream().map(FundProfileResponse.DisbursementRuleItem::getTotalAmount)
                        .filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);

        return FundingListItem.builder()
                .profileId(terms.getId())
                .hasAgreement(a != null)
                .profileCode(terms.getProfileCode())
                .donorId(terms.getDonorId())
                .donorName(terms.getDonorName())
                .title(terms.getPurpose())
                .programmeName(terms.getProgrammeName())
                .fundClass(terms.getFundClass())
                .fundClassLabel(terms.getFundClassLabel())
                .committed(committed)
                .currency(fc != null ? fc.getCurrency() : null)
                .foreignAmount(fc != null ? fc.getForeignAmount() : null)
                .hasSchedule(a != null || !rules.isEmpty())
                .startDate(a != null ? a.getStartDate() : null)
                .endDate(a != null ? a.getEndDate() : null)
                .stage(stage)
                .stageLabel(stage.getLabel())
                .agreementStatus(a != null && a.getStatus() != null ? a.getStatus().name() : null)
                .active(a != null ? a.isActive() : null)
                .build();
    }
}
