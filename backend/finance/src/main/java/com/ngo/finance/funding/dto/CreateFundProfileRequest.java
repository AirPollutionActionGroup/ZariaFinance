package com.ngo.finance.funding.dto;

import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.funding.enums.DisbursementType;
import com.ngo.finance.common.enums.FundClass;
import com.ngo.finance.funding.enums.FxRateSource;
import com.ngo.finance.funding.enums.RepeatReminder;
import com.ngo.finance.funding.enums.ReportingFrequency;
import com.ngo.finance.funding.enums.RestrictionRuleType;
import com.ngo.finance.funding.enums.ScheduleType;
import com.ngo.finance.funding.enums.TriggerBasis;
import com.ngo.finance.funding.validator.annotation.ValidFundProfile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Request DTO for creating / updating a Donor Fund Profile (workbook sheet 03),
 * with its spendable-location, utilisation and disbursement rules embedded. The
 * owning donor is taken from the URL path, not this body.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@ValidFundProfile
public class CreateFundProfileRequest {

    @NotNull(message = "Fund mode is required")
    private FundMode fundMode;

    @NotNull(message = "Fund class is required")
    private FundClass fundClass;

    private String purpose;

    @Builder.Default
    private Boolean programmeTied = false;

    private Long programmeId; // nullable: blank = untied / not-yet-tagged

    private ReportingFrequency reportingFrequency;

    @Builder.Default
    private Boolean movementAllowed = false;

    @Builder.Default
    private Boolean explanationRequired = false;

    @Builder.Default
    private Boolean onboardingComplete = false;

    @Valid
    @Builder.Default
    private List<GeographyItem> geographies = new ArrayList<>();

    @Valid
    @Builder.Default
    private List<UtilisationRuleItem> utilisationRules = new ArrayList<>();

    @Valid
    @Builder.Default
    private List<DisbursementRuleItem> disbursementRules = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GeographyItem {
        private Long id;

        @NotNull(message = "State is required")
        private Long stateId;

        /** Optional: just this city (it must be in stateId). Null = the whole state. */
        private Long cityId;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UtilisationRuleItem {
        private Long id;

        @NotNull(message = "Rule type is required")
        private RestrictionRuleType ruleType;

        /** Required only when ruleType == OTHER_CUSTOM; see FundProfileValidator. */
        private String otherRuleType;

        /** Required for ADMIN_OVERHEAD_COST and OTHER_CUSTOM; ignored for FREE_NO_CAP and BUDGET_LINE. */
        private BigDecimal limitPercentage;
        private String description;

        /** BUDGET_LINE only: the financial years the limits are set for (each line needs a % per year). */
        @Builder.Default
        private List<Long> financialYearIds = new ArrayList<>();

        /** BUDGET_LINE only: the budget lines and their % per financial year. */
        @Valid
        @Builder.Default
        private List<BudgetLineItem> budgetLines = new ArrayList<>();
    }

    /** One budget line (Masters → Budget categories) of a BUDGET_LINE rule. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BudgetLineItem {
        private Long budgetCategoryId;

        @Builder.Default
        private List<YearLimitItem> limits = new ArrayList<>();
    }

    /** A budget line's limit for one financial year. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class YearLimitItem {
        private Long financialYearId;
        private BigDecimal limitPercentage;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DisbursementRuleItem {
        private Long id;

        private BigDecimal totalAmount;

        @NotNull(message = "Disbursement type is required")
        private DisbursementType disbursementType;

        /** Lump sum only — the single date the whole committed amount is released on. */
        private LocalDate receivingDate;

        /*
         * Foreign contribution (FC book): all five together, or none for an INR
         * commitment. totalAmount must equal foreignAmount × fxRate (±₹1) — see
         * FundProfileValidator.
         */
        private String currency;
        private BigDecimal foreignAmount;
        private BigDecimal fxRate;
        private LocalDate fxRateDate;
        private FxRateSource fxRateSource;

        @Valid
        @Builder.Default
        private List<TrancheCriterionItem> trancheCriteria = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TrancheCriterionItem {
        private Long id;

        @NotNull(message = "Tranche amount is required")
        @Positive(message = "Tranche amount must be positive")
        private BigDecimal amountCriteria;

        /** FC book only: this tranche in the commitment's foreign currency. */
        private BigDecimal foreignAmount;

        @NotNull(message = "Expected release date is required")
        private LocalDate expectedReleaseDate;

        @Builder.Default
        private ScheduleType frequency = ScheduleType.MONTHLY;

        @Builder.Default
        private Boolean isFinalTranche = false;

        /** A tranche may carry more than one release gate — see FundProfileValidator. */
        @Valid
        @Builder.Default
        private List<ReleaseCriterionItem> criteria = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReleaseCriterionItem {
        private Long id;

        /** A release criterion type's code (Masters → Release criteria), e.g. ON_SIGNING. */
        @jakarta.validation.constraints.NotBlank(message = "Release criteria is required")
        private String releaseCriteria;

        /** FIXED_DATE. */
        private LocalDate releaseDate;

        /** MILESTONE_BASED. */
        private String milestoneName;
        /** Id of an active Designation row; null + otherVerificationSignOffRole means "Other". */
        private Long verificationSignOffRoleId;
        private String otherVerificationSignOffRole;
        private LocalDate targetDate;

        /** UTILISATION_THRESHOLD. */
        private Double utilisationPercentage;
        private TriggerBasis triggerBasis;

        /** Optional for UTILISATION_THRESHOLD, mandatory for OTHER. */
        private String description;

        /** Reminder block — only meaningful when remindSomeone is true. */
        @Builder.Default
        private Boolean remindSomeone = false;
        /** Id of an active Designation row; null + otherResponsibleRole means "Other". */
        private Long responsibleRoleId;
        private String otherResponsibleRole;
        private Integer reminderLeadTime;
        @Builder.Default
        private RepeatReminder repeatReminder = RepeatReminder.ONCE;
        @Builder.Default
        private Boolean escalateToDeputy = false;
    }
}
