package com.ngo.finance.common.enums;

/** Where one row of a CSV import stands (donor and employee imports). */
public enum ImportRowStatus {
    /** Can be imported as it is. */
    READY,
    /** Can be imported; see the warnings (e.g. a possible duplicate). */
    WARNING,
    /** Can't be imported; see the errors. */
    ERROR,
    /** Imported in this request. */
    IMPORTED,
    /** Valid, but not imported in this request (a duplicate left unticked). */
    SKIPPED
}
