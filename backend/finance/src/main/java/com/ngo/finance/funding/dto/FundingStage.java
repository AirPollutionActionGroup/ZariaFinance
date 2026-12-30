package com.ngo.finance.funding.dto;

/**
 * Where a funding record is in its life. TERMS = fund profile only; TERMINATED =
 * the agreement was ended early (agreement_status CANCELLED), whatever its approval;
 * the rest follow the agreement's approval state (donor_fund_profile.approval_status).
 */
public enum FundingStage {
    TERMS("Terms only"),
    PENDING("Pending approval"),
    APPROVED("Approved"),
    ON_HOLD("On hold"),
    COMPLETED("Completed"),
    TERMINATED("Terminated");

    private final String label;

    FundingStage(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }

    /** No agreement → TERMS; is_approved 1/2/3/4 → APPROVED/PENDING/ON_HOLD/COMPLETED (unknown → PENDING). */
    public static FundingStage of(boolean hasAgreement, Integer isApproved) {
        return of(hasAgreement, isApproved, null);
    }

    /** As {@link #of(boolean, Integer)}, but a terminated agreement (status CANCELLED) is TERMINATED. */
    public static FundingStage of(boolean hasAgreement, Integer isApproved, String grantStatus) {
        if (!hasAgreement) {
            return TERMS;
        }
        if ("CANCELLED".equalsIgnoreCase(grantStatus)) {
            return TERMINATED;
        }
        if (isApproved == null) {
            return PENDING;
        }
        return switch (isApproved) {
            case 1 -> APPROVED;
            case 3 -> ON_HOLD;
            case 4 -> COMPLETED;
            default -> PENDING;
        };
    }
}
