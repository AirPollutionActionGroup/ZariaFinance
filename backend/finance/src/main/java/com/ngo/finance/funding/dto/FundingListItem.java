package com.ngo.finance.funding.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** One row of the /funding list: a fund profile and the agreement on it, if any. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class FundingListItem {

    private Long profileId;
    /** False while the record is terms only. */
    private Boolean hasAgreement;
    private String profileCode;
    private Long donorId;
    private String donorName;
    /** Agreement name, else the terms' purpose. */
    private String title;
    private String programmeName;
    /** CLASS_A_RESTRICTED / … */
    private String fundClass;
    private String fundClassLabel;
    /** INR committed: the payment schedule's total, else (older records) the agreement's amount. */
    private BigDecimal committed;
    /** FC book only. */
    private String currency;
    private BigDecimal foreignAmount;
    /** False for terms with no disbursement schedule yet. */
    private Boolean hasSchedule;
    private LocalDate startDate;
    private LocalDate endDate;
    private FundingStage stage;
    private String stageLabel;
    /** The agreement's own status (ACTIVE / COMPLETED / CANCELLED) and its active flag — null for terms only. */
    private String agreementStatus;
    private Boolean active;
}
