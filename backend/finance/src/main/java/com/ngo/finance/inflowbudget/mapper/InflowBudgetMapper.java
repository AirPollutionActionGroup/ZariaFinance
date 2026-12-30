package com.ngo.finance.inflowbudget.mapper;

import com.ngo.finance.donor.FundingClassifier;
import com.ngo.finance.funding.entity.DonorDisbursementRule;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import com.ngo.finance.funding.entity.ForeignAmount;
import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse.ReceiptItem;
import com.ngo.finance.inflowbudget.service.FundReceipts;
import com.ngo.finance.programme.entity.Programme;
import java.math.BigDecimal;
import org.springframework.stereotype.Component;

/**
 * Builds an {@link InflowBudgetLineResponse} from a donor tranche criterion,
 * deriving the funding source, donor name, book and a human-readable line
 * description from its disbursement rule / fund profile / donor chain. What it
 * has received comes from receipt vouchers, shared out by {@link FundReceipts}.
 */
@Component
public class InflowBudgetMapper {

    /** A line with nothing received. */
    public InflowBudgetLineResponse toResponse(DonorTrancheCriterion criterion) {
        return toResponse(criterion, FundReceipts.Received.NONE);
    }

    /** A line with what it has received from receipt vouchers (see {@link FundReceipts}). */
    public InflowBudgetLineResponse toResponse(DonorTrancheCriterion criterion, FundReceipts.Received received) {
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
                .actualAmount(received.amount().signum() > 0 ? received.amount() : null)
                .actualDate(received.lastDate())
                .receiptNo(joined(received.receipts().stream().map(ReceiptItem::getNumber)))
                .receiptRef(joined(received.receipts().stream().map(ReceiptItem::getReference)))
                .receipts(received.receipts())
                .build();
    }

    /** Distinct non-blank values, in order, "; "-joined; null when there are none. */
    private static String joined(java.util.stream.Stream<String> values) {
        String s = values.filter(v -> v != null && !v.isBlank()).distinct().collect(java.util.stream.Collectors.joining("; "));
        return s.isEmpty() ? null : s;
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
