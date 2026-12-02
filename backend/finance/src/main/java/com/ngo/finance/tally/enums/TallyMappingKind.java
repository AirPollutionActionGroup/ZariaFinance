package com.ngo.finance.tally.enums;

/** The part a Tally ledger / cost centre plays in a voucher, and so which note fields its mapping fills. */
public enum TallyMappingKind {
    /** Bank or cash ledger → payment mode + bank account. */
    BANK,
    /** Debit side of a Payment voucher → payee, payment group / ledger, outflow line, donor fund. */
    PAYMENT,
    /** Credit side of a Receipt voucher → donor, fund profile, tranche, book. */
    RECEIPT,
    /** Tally cost centre → outflow line, donor fund. */
    COST_CENTRE
}
