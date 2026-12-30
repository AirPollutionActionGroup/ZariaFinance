package com.ngo.finance.funding.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Response DTO for a Donor Fund Profile with its embedded rule collections.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class FundProfileResponse {

    private Long id;
    /** System-generated FPFC-2627-001 / FPLC-2627-002 (see ProfileCodes). */
    private String profileCode;
    private Long donorId;
    private String donorName;
    private String fundMode;
    private String fundClass;
    private String fundClassLabel;
    private String purpose;
    private Boolean programmeTied;
    private Long programmeId;
    private String programmeName;
    private String programmeType;
    private Long parentProgrammeId;
    private String parentProgrammeName;
    private String reportingFrequency;
    private String reportingFrequencyLabel;
    private Boolean movementAllowed;
    private Boolean explanationRequired;
    private Boolean onboardingComplete;
    private List<GeographyItem> geographies;
    private List<UtilisationRuleItem> utilisationRules;
    private List<DisbursementRuleItem> disbursementRules;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GeographyItem {
        private Long id;
        private Long stateId;
        private String stateName;
        private String stateCode;
        /** Null when the whole state is allowed. */
        private Long cityId;
        private String cityName;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UtilisationRuleItem {
        private Long id;
        private String ruleType;
        private String ruleTypeLabel;
        private String otherRuleType;
        private BigDecimal limitPercentage;
        private String description;
        /** BUDGET_LINE only: the years the limits are set for, oldest first. */
        private List<YearRef> financialYears;
        /** BUDGET_LINE only: each budget line with its % per year. */
        private List<BudgetLineItem> budgetLines;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class YearRef {
        private Long id;
        private String code;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BudgetLineItem {
        private Long budgetCategoryId;
        private String budgetCategoryName;
        private List<YearLimitItem> limits;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class YearLimitItem {
        private Long financialYearId;
        private String financialYearCode;
        private BigDecimal limitPercentage;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DisbursementRuleItem {
        private Long id;
        private BigDecimal totalAmount;
        private String disbursementType;
        private String disbursementTypeLabel;
        /** Lump sum only — the single date the whole committed amount is released on. */
        private LocalDate receivingDate;
        /** True when this commitment is in a foreign currency (the five fields below are set). */
        private Boolean foreign;
        private String currency;
        private BigDecimal foreignAmount;
        private BigDecimal fxRate;
        private LocalDate fxRateDate;
        private String fxRateSource;
        private String fxRateSourceLabel;
        private List<TrancheCriterionItem> trancheCriteria;
        /** Sigma of trancheCriteria.amountCriteria. */
        private BigDecimal allocatedAmount;
        /** totalAmount minus allocatedAmount. */
        private BigDecimal unallocatedAmount;
        private Boolean balanced;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TrancheCriterionItem {
        private Long id;
        /** Permanent code, e.g. FPLC-2627-001-T2. */
        private String trancheCode;
        private BigDecimal amountCriteria;
        /** FC book only: this tranche in the commitment's foreign currency. */
        private BigDecimal foreignAmount;
        private LocalDate expectedReleaseDate;
        private String frequency;
        private String frequencyLabel;
        private Boolean isFinalTranche;
        private List<ReleaseCriterionItem> criteria;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReleaseCriterionItem {
        private Long id;
        private String releaseCriteria;
        private String releaseCriteriaLabel;
        /** The type's form: NONE | DATE | MILESTONE | THRESHOLD | DESCRIPTION. */
        private String releaseCriteriaForm;
        /** Whether the type allows a reminder. */
        private Boolean releaseCriteriaNeedsReminder;
        private LocalDate releaseDate;
        private String milestoneName;
        private Long verificationSignOffRoleId;
        private String verificationSignOffRoleLabel;
        private String otherVerificationSignOffRole;
        private LocalDate targetDate;
        private Double utilisationPercentage;
        private String triggerBasis;
        private String triggerBasisLabel;
        private String description;
        private Boolean remindSomeone;
        private Long responsibleRoleId;
        private String responsibleRoleLabel;
        private String otherResponsibleRole;
        private Integer reminderLeadTime;
        private String repeatReminder;
        private String repeatReminderLabel;
        private Boolean escalateToDeputy;
    }
}
