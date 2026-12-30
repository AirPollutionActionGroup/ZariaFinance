package com.ngo.finance.funding.entity;

import com.ngo.finance.funding.enums.GrantStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * The signed agreement on a funding record — stored on the fund profile's own row
 * (donor_fund_profile.agreement_*, approval_*). Null on the profile until one is
 * recorded ("Terms only"); the database keeps it all-or-nothing
 * (chk_profile_agreement_complete).
 */
@Embeddable
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Agreement {

    /** Approval states (approval_status). */
    public static final int APPROVED = 1;
    public static final int PENDING = 2;
    public static final int ON_HOLD = 3;
    public static final int COMPLETED = 4;

    @Column(name = "agreement_date")
    private LocalDate agreementDate;

    @Column(name = "agreement_start_date")
    private LocalDate startDate;

    @Column(name = "agreement_end_date")
    private LocalDate endDate;

    /**
     * What the agreement commits. Follows the payment schedule when there is one
     * (see DonorFundProfile#committedAmount); older records without a schedule keep it here.
     */
    @Column(name = "agreement_amount", precision = 15, scale = 2)
    private BigDecimal amount;

    @Column(name = "agreement_description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "agreement_document_path", length = 500)
    private String documentPath;

    /** ACTIVE | COMPLETED | CANCELLED (terminated). */
    @Column(name = "agreement_status", length = 20)
    @Enumerated(EnumType.STRING)
    private GrantStatus status;

    /** 1 = approved, 2 = pending, 3 = on hold, 4 = completed. */
    @Column(name = "approval_status")
    private Integer approvalStatus;

    @Column(name = "approved_by")
    private Long approvedBy;

    @Column(name = "approval_date")
    private LocalDateTime approvalDate;

    @Column(name = "approval_remarks", columnDefinition = "TEXT")
    private String approvalRemarks;

    /** Live: neither completed nor terminated (the old is_active). */
    public boolean isActive() {
        return status == GrantStatus.ACTIVE;
    }

    public boolean isTerminated() {
        return status == GrantStatus.CANCELLED;
    }
}
