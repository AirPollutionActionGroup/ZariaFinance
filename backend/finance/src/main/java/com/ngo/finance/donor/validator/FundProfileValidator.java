package com.ngo.finance.donor.validator;

import com.ngo.finance.donor.dto.request.CreateFundProfileRequest;
import com.ngo.finance.donor.dto.request.CreateFundProfileRequest.DisbursementRuleItem;
import com.ngo.finance.donor.dto.request.CreateFundProfileRequest.ReleaseCriterionItem;
import com.ngo.finance.donor.dto.request.CreateFundProfileRequest.TrancheCriterionItem;
import com.ngo.finance.donor.dto.request.CreateFundProfileRequest.UtilisationRuleItem;
import com.ngo.finance.donor.enums.DisbursementType;
import com.ngo.finance.donor.enums.RestrictionRuleType;
import com.ngo.finance.donor.validator.annotation.ValidFundProfile;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/**
 * Validates the shape of a fund profile (Fund Profile workbook sheets 04-06).
 * Errors are attached to the offending path — e.g.
 * {@code disbursementRules[0].trancheCriteria[1].criteria[0].milestoneName} —
 * so the form can highlight the exact field rather than showing one generic
 * message.
 */
public class FundProfileValidator implements ConstraintValidator<ValidFundProfile, CreateFundProfileRequest> {

    @Override
    public boolean isValid(CreateFundProfileRequest value, ConstraintValidatorContext context) {
        if (value == null) {
            return true;
        }

        context.disableDefaultConstraintViolation();
        boolean valid = true;

        if (Boolean.TRUE.equals(value.getProgrammeTied()) && value.getProgrammeId() == null) {
            error(context, "Programme is required when Programme-tied is enabled", "programmeId");
            valid = false;
        }

        if (Boolean.TRUE.equals(value.getMovementAllowed())
                && !Boolean.TRUE.equals(value.getProgrammeTied())
                && isBlank(value.getPurpose())) {
            error(context, "Purpose is required when Movement allowed is enabled and Programme-tied is off",
                    "purpose");
            valid = false;
        }

        List<UtilisationRuleItem> utilisationRules = value.getUtilisationRules() == null
                ? List.of() : value.getUtilisationRules();
        for (int u = 0; u < utilisationRules.size(); u++) {
            valid = validateUtilisationRule(utilisationRules.get(u), context, u) && valid;
        }

        List<DisbursementRuleItem> disbursementRules = value.getDisbursementRules() == null
                ? List.of() : value.getDisbursementRules();
        if (disbursementRules.isEmpty()) {
            error(context, "A disbursement schedule is required", "disbursementRules");
            valid = false;
        }
        for (int d = 0; d < disbursementRules.size(); d++) {
            valid = validateDisbursementRule(disbursementRules.get(d), context, d) && valid;

            List<TrancheCriterionItem> tranches = disbursementRules.get(d).getTrancheCriteria() == null
                    ? List.of() : disbursementRules.get(d).getTrancheCriteria();
            for (int c = 0; c < tranches.size(); c++) {
                TrancheCriterionItem tranche = tranches.get(c);
                List<ReleaseCriterionItem> criteria = tranche.getCriteria() == null
                        ? List.of() : tranche.getCriteria();
                if (criteria.isEmpty()) {
                    error(context, "A tranche needs at least one release criterion",
                            "disbursementRules", d, "trancheCriteria", c, "criteria");
                    valid = false;
                }
                for (int i = 0; i < criteria.size(); i++) {
                    valid = validateCriterion(criteria.get(i), context, d, c, i) && valid;
                }
            }
        }

        return valid;
    }

    /** Total amount committed is always required; the release date only for a lump sum. */
    private boolean validateDisbursementRule(DisbursementRuleItem item, ConstraintValidatorContext context, int d) {
        boolean valid = true;
        if (item.getTotalAmount() == null) {
            error(context, "Total amount committed is required", "disbursementRules", d, "totalAmount");
            valid = false;
        }
        if (item.getDisbursementType() == DisbursementType.LUMP_SUM
                && item.getReceivingDate() == null) {
            error(context, "Expected release date is required", "disbursementRules", d, "receivingDate");
            valid = false;
        }
        valid = validateForeignContribution(item, context, d) && valid;
        return valid;
    }

    /**
     * FC book: currency, foreign amount, rate, rate date and source come as a
     * set (or not at all, for INR). The INR total must be foreign amount × rate,
     * and the tranches can't add up to more than the foreign amount.
     */
    private boolean validateForeignContribution(DisbursementRuleItem item, ConstraintValidatorContext context, int d) {
        List<TrancheCriterionItem> tranches = item.getTrancheCriteria() == null ? List.of() : item.getTrancheCriteria();
        boolean anyFc = item.getCurrency() != null || item.getForeignAmount() != null || item.getFxRate() != null
                || item.getFxRateDate() != null || item.getFxRateSource() != null;

        if (!anyFc) {
            for (int c = 0; c < tranches.size(); c++) {
                if (tranches.get(c).getForeignAmount() != null) {
                    error(context, "A foreign tranche amount needs a foreign-currency commitment",
                            "disbursementRules", d, "trancheCriteria", c, "foreignAmount");
                    return false;
                }
            }
            return true;
        }

        boolean valid = true;
        String currency = item.getCurrency() == null ? null : item.getCurrency().trim().toUpperCase();
        if (currency == null || !currency.matches("[A-Z]{3}")) {
            error(context, "Currency is required (3-letter code, e.g. USD)", "disbursementRules", d, "currency");
            valid = false;
        } else if ("INR".equals(currency)) {
            error(context, "Currency must be a foreign currency, not INR", "disbursementRules", d, "currency");
            valid = false;
        }
        if (item.getForeignAmount() == null || item.getForeignAmount().signum() <= 0) {
            error(context, "Foreign amount must be greater than 0", "disbursementRules", d, "foreignAmount");
            valid = false;
        }
        if (item.getFxRate() == null || item.getFxRate().signum() <= 0) {
            error(context, "FX rate must be greater than 0", "disbursementRules", d, "fxRate");
            valid = false;
        }
        if (item.getFxRateDate() == null) {
            error(context, "Rate date is required", "disbursementRules", d, "fxRateDate");
            valid = false;
        }
        if (item.getFxRateSource() == null) {
            error(context, "FX rate source is required", "disbursementRules", d, "fxRateSource");
            valid = false;
        }
        if (!valid) {
            return false;
        }

        // INR total = foreign amount × rate, allowing ₹1 for rounding.
        if (item.getTotalAmount() != null) {
            BigDecimal expected = item.getForeignAmount().multiply(item.getFxRate());
            if (expected.subtract(item.getTotalAmount()).abs().compareTo(BigDecimal.ONE) > 0) {
                error(context, "Total amount committed must equal the foreign amount × FX rate ("
                        + expected.setScale(2, RoundingMode.HALF_UP).toPlainString() + ")",
                        "disbursementRules", d, "totalAmount");
                valid = false;
            }
        }

        BigDecimal foreignTotal = BigDecimal.ZERO;
        for (int c = 0; c < tranches.size(); c++) {
            BigDecimal amount = tranches.get(c).getForeignAmount();
            if (amount != null) {
                if (amount.signum() <= 0) {
                    error(context, "Foreign tranche amount must be greater than 0",
                            "disbursementRules", d, "trancheCriteria", c, "foreignAmount");
                    valid = false;
                }
                foreignTotal = foreignTotal.add(amount);
            }
        }
        if (foreignTotal.compareTo(item.getForeignAmount()) > 0) {
            error(context, "Tranches add up to " + foreignTotal.toPlainString() + " " + currency
                    + ", more than the " + item.getForeignAmount().toPlainString() + " " + currency + " committed",
                    "disbursementRules", d, "trancheCriteria");
            valid = false;
        }
        return valid;
    }

    /**
     * Admin / Overhead and Other need one Limit % (Other also its name); Free (no cap) needs nothing;
     * Budget line needs years, lines, a % per line per year, and each year's total within 100%.
     */
    private boolean validateUtilisationRule(UtilisationRuleItem item, ConstraintValidatorContext context, int u) {
        RestrictionRuleType type = item.getRuleType();
        if (type == null) {
            return true; // @NotNull reports it
        }
        boolean valid = true;
        if (type == RestrictionRuleType.OTHER_CUSTOM && isBlank(item.getOtherRuleType())) {
            error(context, "Custom rule type is required", "utilisationRules", u, "otherRuleType");
            valid = false;
        }
        if (type == RestrictionRuleType.ADMIN_OVERHEAD_COST || type == RestrictionRuleType.OTHER_CUSTOM) {
            if (item.getLimitPercentage() == null) {
                error(context, "Limit % is required", "utilisationRules", u, "limitPercentage");
                valid = false;
            } else if (!isPercent(item.getLimitPercentage())) {
                error(context, "Must be between 0 and 100", "utilisationRules", u, "limitPercentage");
                valid = false;
            }
        }
        if (type == RestrictionRuleType.BUDGET_LINE) {
            valid = validateBudgetLines(item, context, u) && valid;
        }
        return valid;
    }

    private boolean validateBudgetLines(UtilisationRuleItem item, ConstraintValidatorContext context, int u) {
        boolean valid = true;
        List<Long> years = item.getFinancialYearIds() == null ? List.of() : item.getFinancialYearIds();
        List<com.ngo.finance.donor.dto.request.CreateFundProfileRequest.BudgetLineItem> lines =
                item.getBudgetLines() == null ? List.of() : item.getBudgetLines();
        if (years.isEmpty()) {
            error(context, "Pick at least one financial year", "utilisationRules", u, "financialYearIds");
            valid = false;
        }
        if (lines.isEmpty()) {
            error(context, "Add at least one budget line", "utilisationRules", u, "budgetLines");
            return false;
        }
        java.util.Set<Long> seenLines = new java.util.HashSet<>();
        java.util.Map<Long, BigDecimal> yearTotals = new java.util.HashMap<>();
        for (int i = 0; i < lines.size(); i++) {
            var line = lines.get(i);
            if (line.getBudgetCategoryId() == null) {
                error(context, "Pick the budget line", "utilisationRules", u, "budgetLines", i, "budgetCategoryId");
                valid = false;
            } else if (!seenLines.add(line.getBudgetCategoryId())) {
                error(context, "This budget line is already listed", "utilisationRules", u, "budgetLines", i, "budgetCategoryId");
                valid = false;
            }
            for (Long year : years) {
                BigDecimal pct = limitFor(line, year);
                String key = "fy" + year; // as the form names the box
                if (pct == null) {
                    error(context, "Limit % is required", "utilisationRules", u, "budgetLines", i, "limits", key);
                    valid = false;
                } else if (!isPercent(pct)) {
                    error(context, "Must be between 0 and 100", "utilisationRules", u, "budgetLines", i, "limits", key);
                    valid = false;
                } else {
                    yearTotals.merge(year, pct, BigDecimal::add);
                }
            }
        }
        // One year's limits across all lines may not add up to more than 100%.
        for (Long year : years) {
            BigDecimal total = yearTotals.getOrDefault(year, BigDecimal.ZERO);
            if (total.compareTo(HUNDRED) > 0) {
                for (int i = 0; i < lines.size(); i++) {
                    if (limitFor(lines.get(i), year) != null) {
                        error(context, "Year total " + total.stripTrailingZeros().toPlainString() + "% — max 100%",
                                "utilisationRules", u, "budgetLines", i, "limits", "fy" + year);
                    }
                }
                valid = false;
            }
        }
        return valid;
    }

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private static boolean isPercent(BigDecimal value) {
        return value.signum() >= 0 && value.compareTo(HUNDRED) <= 0;
    }

    private static BigDecimal limitFor(com.ngo.finance.donor.dto.request.CreateFundProfileRequest.BudgetLineItem line, Long year) {
        if (line.getLimits() == null) {
            return null;
        }
        return line.getLimits().stream()
                .filter(l -> year.equals(l.getFinancialYearId()))
                .map(com.ngo.finance.donor.dto.request.CreateFundProfileRequest.YearLimitItem::getLimitPercentage)
                .filter(java.util.Objects::nonNull)
                .findFirst().orElse(null);
    }

    /** The "Additional Fields" each release criterion's type requires. */
    private boolean validateCriterion(ReleaseCriterionItem item, ConstraintValidatorContext context, int d, int c, int i) {
        if (item.getReleaseCriteria() == null) {
            return true; // @NotNull reports it
        }
        boolean valid = true;

        switch (item.getReleaseCriteria()) {
            case FIXED_DATE -> {
                if (item.getReleaseDate() == null) {
                    error(context, "Release date is required for a fixed-date criterion",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "releaseDate");
                    valid = false;
                }
            }
            case MILESTONE_BASED -> {
                if (isBlank(item.getMilestoneName())) {
                    error(context, "Milestone name is required",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "milestoneName");
                    valid = false;
                }
                if (item.getVerificationSignOffRoleId() == null && isBlank(item.getOtherVerificationSignOffRole())) {
                    error(context, "Verification sign-off role is required",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "verificationSignOffRole");
                    valid = false;
                }
            }
            case UTILISATION_THRESHOLD -> {
                if (item.getUtilisationPercentage() == null) {
                    error(context, "Utilisation % is required",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "utilisationPercentage");
                    valid = false;
                }
                if (item.getTriggerBasis() == null) {
                    error(context, "Trigger basis is required",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "triggerBasis");
                    valid = false;
                }
            }
            case OTHER -> {
                if (isBlank(item.getDescription())) {
                    error(context, "Description is required for an 'Other' criterion",
                            "disbursementRules", d, "trancheCriteria", c, "criteria", i, "description");
                    valid = false;
                }
            }
            default -> {
                // ON_SIGNING and the report/approval types carry no extra fields.
            }
        }

        valid = validateReminder(item, context, d, c, i) && valid;
        return valid;
    }

    /** Reminders chase a person; there is nobody to chase for a criterion nobody actions. */
    private boolean validateReminder(ReleaseCriterionItem item, ConstraintValidatorContext context, int d, int c, int i) {
        if (!Boolean.TRUE.equals(item.getRemindSomeone())) {
            return true;
        }
        boolean valid = true;

        if (!item.getReleaseCriteria().isHumanActioned()) {
            error(context,
                    "A reminder cannot be set on " + item.getReleaseCriteria().getLabel()
                            + " — it is not actioned by a person",
                    "disbursementRules", d, "trancheCriteria", c, "criteria", i, "remindSomeone");
            return false;
        }

        if (item.getResponsibleRoleId() == null && isBlank(item.getOtherResponsibleRole())) {
            error(context, "Responsible role is required",
                    "disbursementRules", d, "trancheCriteria", c, "criteria", i, "responsibleRole");
            valid = false;
        }
        if (item.getReminderLeadTime() == null) {
            error(context, "Reminder lead time is required",
                    "disbursementRules", d, "trancheCriteria", c, "criteria", i, "reminderLeadTime");
            valid = false;
        }
        return valid;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    /**
     * Builds a violation at a nested path, emitted as one dotted property node
     * so a form library's setError lands on the exact input the user has to fix.
     */
    private void error(ConstraintValidatorContext context, String message, Object... path) {
        StringBuilder property = new StringBuilder();
        for (Object segment : path) {
            if (!property.isEmpty()) {
                property.append('.');
            }
            property.append(segment);
        }
        context.buildConstraintViolationWithTemplate(message)
                .addPropertyNode(property.toString())
                .addConstraintViolation();
    }
}
