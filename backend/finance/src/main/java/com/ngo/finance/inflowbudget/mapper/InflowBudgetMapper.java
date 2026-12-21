package com.ngo.finance.inflowbudget.mapper;

import com.ngo.finance.donor.FundingClassifier;
import com.ngo.finance.funding.entity.DonorDisbursementRule;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import com.ngo.finance.funding.entity.ForeignAmount;
import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse;
import com.ngo.finance.programme.entity.Programme;
import java.math.BigDecimal;
import org.springframework.stereotype.Component;

/**
 * Builds an {@link InflowBudgetLineResponse} from a donor tranche criterion,
 * deriving the funding source, donor name, book and a human-readable line
 * description from its disbursement rule / fund profile / donor chain. Nothing
 * is shown as received: credit notes are gone and vouchers are not read yet.
 */
@Component
public class InflowBudgetMapper {

    public InflowBudgetLineResponse toResponse(DonorTrancheCriterion criterion) {
        DonorDisbursementRule rule = criterion.getDonorDisbursementRule();
        DonorFundProfile profile = rule.getFundProfile();
        DonorMaster donor = profile.getDonor();

        return InflowBudgetLineResponse.builder()
                .id(criterion.getId())
                .trancheCode(criterion.getTrancheCode())
                .fundProfileId(profile.getId())
                .profileCode(profile.getProfileCode())
                .fcraApplicable(donor.getFcraApplicable())
                .foreign(foreignInfo(criterion, rule))
                .line(buildLine(criterion, profile))
                .fundingSource(profile.getFundMode() != null ? profile.getFundMode().name() : FundMode.RESTRICTED.name())
                .donor(donor.getDonorName())
                .book(resolveBook(donor))
                .expectedDate(criterion.getExpectedReleaseDate())
                .expectedAmount(criterion.getAmountCriteria())
                .receipts(java.util.List.of())
                .build();
    }

    /**
     * The FC side of the line, or null for an INR commitment. A lump sum's single
     * tranche may carry no foreign amount of its own; it is the whole commitment.
     */
    private InflowBudgetLineResponse.ForeignInfo foreignInfo(DonorTrancheCriterion criterion,
            DonorDisbursementRule rule) {
        ForeignAmount fc = rule.getForeignContribution();
        if (fc == null) {
            return null;
        }
        BigDecimal expected = criterion.getForeignAmount() != null
                ? criterion.getForeignAmount()
                : rule.getDonorTrancheCriteria().size() == 1 ? fc.getForeignAmount() : null;
        return InflowBudgetLineResponse.ForeignInfo.builder()
                .currency(fc.getCurrency())
                .expectedForeignAmount(expected)
                .commitmentForeignAmount(fc.getForeignAmount())
                .commitmentInrAmount(rule.getTotalAmount())
                .fxRate(fc.getFxRate())
                .fxRateDate(fc.getFxRateDate())
                .fxRateSource(fc.getFxRateSource() != null ? fc.getFxRateSource().name() : null)
                .fxRateSourceLabel(fc.getFxRateSource() != null ? fc.getFxRateSource().getLabel() : null)
                .build();
    }

    private String buildLine(DonorTrancheCriterion criterion, DonorFundProfile profile) {
        Programme programme = profile.getProgramme();
        String subject = programme != null ? programme.getProgrammeName() : profile.getDonor().getDonorName();
        return Boolean.TRUE.equals(criterion.getIsFinalTranche())
                ? "Final tranche — " + subject
                : "Grant tranche — " + subject;
    }

    private String resolveBook(DonorMaster donor) {
        return FundingClassifier.bookOf(donor).getShortName();
    }
}
