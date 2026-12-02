package com.ngo.finance.funding.enums;

public enum RestrictionRuleType {
    ADMIN_OVERHEAD_COST("Admin / Overhead Cost"),
    /** Limits on budget lines (Masters → Budget categories), a separate % for each financial year. */
    BUDGET_LINE("Budget line"),
    /** No limit on how the fund is spent (replaced "Not applicable" in V149). */
    FREE_NO_CAP("Free (no cap)"),
    OTHER_CUSTOM("Other (Custom rule)");

    private final String label;

    RestrictionRuleType(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
