package com.ngo.finance.funding.service;

import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.donor.entity.DonorMaster;
import java.time.LocalDate;

/**
 * Fund profile codes: FPFC-2627-001 / FPLC-2627-002.
 * <ul>
 *   <li>FP — fund profile;</li>
 *   <li>FC / LC — foreign contribution (FCRA or FC-book donor) or local contribution;</li>
 *   <li>2627 — the Indian financial year (April–March) the record was created in;</li>
 *   <li>001 — one counter per year shared by FC and LC, so the number alone is unique.</li>
 * </ul>
 * Tranches add -T{n}: FPFC-2627-001-T2. A code is set once and never changes.
 */
public final class ProfileCodes {

    public static final String FOREIGN_PREFIX = "FPFC-";
    public static final String LOCAL_PREFIX = "FPLC-";

    private ProfileCodes() {
    }

    /** Foreign contribution: FCRA applies or the donor is in the FC book — the FCRA register's test. */
    public static boolean isForeign(Boolean fcraApplicable, FundSourceDomicile domicile) {
        return Boolean.TRUE.equals(fcraApplicable) || domicile == FundSourceDomicile.FOREIGN;
    }

    public static boolean isForeign(DonorMaster donor) {
        return donor != null && isForeign(donor.getFcraApplicable(), donor.getFundSourceDomicile());
    }

    /** 2026-05-10 → "2627"; 2027-02-01 → "2627"; 2027-04-01 → "2728". */
    public static String financialYear(LocalDate date) {
        int start = date.getMonthValue() >= 4 ? date.getYear() : date.getYear() - 1;
        return String.format("%02d%02d", start % 100, (start + 1) % 100);
    }
}
