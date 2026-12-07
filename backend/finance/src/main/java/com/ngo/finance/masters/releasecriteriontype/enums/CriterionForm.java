package com.ngo.finance.masters.releasecriteriontype.enums;

/**
 * Which extra fields a release criterion of a given type asks for. The set of
 * forms is fixed in code (each needs its own fields and checks); the types that
 * use them are a master (Masters → Release criteria).
 */
public enum CriterionForm {
    NONE("No extra fields"),
    DATE("Release date"),
    MILESTONE("Milestone and sign-off"),
    THRESHOLD("Utilisation % and basis"),
    DESCRIPTION("Description");

    private final String label;

    CriterionForm(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
