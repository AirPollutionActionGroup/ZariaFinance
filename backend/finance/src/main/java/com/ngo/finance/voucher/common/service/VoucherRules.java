package com.ngo.finance.voucher.common.service;

import com.ngo.finance.paymentMaster.entity.AccountLedger;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * Rules every voucher type shares, ported from the frontend's voucherStore.js: numbers, amounts,
 * dates, funding snapshots and the Tally number clash. What differs by type lives in that type's
 * folder (receipt, payment, contra, journal) as a {@link VoucherType}.
 */
public final class VoucherRules {

    private VoucherRules() {
    }

    public static final String POSTED = "POSTED";
    public static final String CANCELLED = "CANCELLED";

    public static final List<String> PAYMENT_MODES = List.of("Cash", "Cheque", "NEFT", "RTGS", "IMPS", "UPI", "Demand Draft");
    public static final List<String> MODES_NEEDING_REFERENCE = List.of("Cheque", "Demand Draft");
    public static final String TRANCHES = "Tranches";
    private static final String LUMP_SUM = "Lump Sum";
    private static final Pattern ISO_DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final Pattern AMOUNT = Pattern.compile("^\\d*\\.?\\d*$");

    // ── Numbers and amounts ────────────────────────────────────────────────

    /** Indian financial year (April–March) of an ISO date: 2026-05-10 → 2026-27. */
    public static String financialYear(String date) {
        String[] p = date.split("-");
        int y = Integer.parseInt(p[0]);
        int m = Integer.parseInt(p[1]);
        int start = m >= 4 ? y : y - 1;
        return start + "-" + String.format("%02d", (start + 1) % 100);
    }

    /** The financial year as four digits: 2026-05-10 → 2627. */
    public static String financialYearCode(String date) {
        String fy = financialYear(date);
        return fy.substring(2, 4) + fy.substring(5, 7);
    }

    /**
     * The start of a type's numbers in a book and financial year: PVFC2627- (type, book, year).
     * Without a book (a cash account kept in both books) the book is left out: RV2627-.
     */
    public static String numberPrefix(String prefix, String book, String date) {
        return prefix + (Chart.isBook(book) ? book : "") + financialYearCode(date) + "-";
    }

    /** The older number format, PV/2026-27/, still accepted on vouchers numbered with it. */
    public static String oldNumberPrefix(String prefix, String date) {
        return prefix + "/" + financialYear(date) + "/";
    }

    /** Next number for the type in the book and the date's financial year: PVFC2627-0001, PVFC2627-0002, … */
    public static String nextNumber(List<VoucherView> vouchers, String type, String prefix, String book, String date) {
        String start = numberPrefix(prefix, book, date);
        int last = 0;
        for (VoucherView v : vouchers) {
            if (!type.equals(v.type()) || v.number() == null || !v.number().startsWith(start)) continue;
            try {
                last = Math.max(last, Integer.parseInt(v.number().substring(start.length())));
            } catch (NumberFormatException ignored) {
                // A number that isn't ours to count.
            }
        }
        return start + String.format("%04d", last + 1);
    }

    /** '1,250.50' → 1250.50; '' or null → 0; anything else → null. Rounded to paise. */
    public static BigDecimal parseAmount(Object value) {
        String raw = value == null ? "" : String.valueOf(value).replace(",", "").trim();
        if (raw.isEmpty()) return BigDecimal.ZERO.setScale(2);
        if (!AMOUNT.matcher(raw).matches()) return null;
        try {
            return new BigDecimal(raw).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** 125000.5 → ₹1,25,000.50 */
    public static String formatInr(BigDecimal amount) {
        BigDecimal v = (amount == null ? BigDecimal.ZERO : amount).setScale(2, RoundingMode.HALF_UP);
        boolean negative = v.signum() < 0;
        String plain = v.abs().toPlainString();
        int dot = plain.indexOf('.');
        String whole = plain.substring(0, dot);
        String head;
        if (whole.length() <= 3) {
            head = whole;
        } else {
            String rest = whole.substring(0, whole.length() - 3);
            StringBuilder sb = new StringBuilder();
            while (rest.length() > 2) {
                sb.insert(0, "," + rest.substring(rest.length() - 2));
                rest = rest.substring(0, rest.length() - 2);
            }
            head = rest + sb + "," + whole.substring(whole.length() - 3);
        }
        return "₹" + (negative ? "-" : "") + head + plain.substring(dot);
    }

    // ── Small checks ───────────────────────────────────────────────────────

    public static boolean hasValue(Object v) {
        return v != null && !"".equals(v);
    }

    public static boolean blank(Object v) {
        return v == null || String.valueOf(v).trim().isEmpty();
    }

    public static boolean isIsoDate(String d) {
        if (d == null || !ISO_DATE.matcher(d).matches()) return false;
        try {
            LocalDate.parse(d);
            return true;
        } catch (DateTimeParseException e) {
            return false;
        }
    }

    public static boolean isBlankLine(LineForm l) {
        return blank(l.ledgerId()) && blank(l.amount()) && blank(l.debit()) && blank(l.credit());
    }

    public static <T> List<T> lines(List<T> list) {
        return list == null ? List.of() : list;
    }

    public static String trimmed(String s) {
        return s == null ? "" : s.trim();
    }

    /** The ledger's book when it is not the voucher's book, else null. */
    public static String otherBook(AccountLedger ledger, String book) {
        String own = ledger == null ? null : Chart.bookName(ledger.getBook());
        return book != null && own != null && !own.equals(book) ? own : null;
    }

    // ── Funding ────────────────────────────────────────────────────────────

    /** The funding snapshot saved on a voucher, entry or line (names kept), or null without a donor. */
    public static Map<String, Object> toFunding(Map<String, Object> src, boolean withDisbursement) {
        if (src == null || !hasValue(src.get("donorId"))) return null;
        boolean hasFund = hasValue(src.get("fundId"));
        boolean tranched = withDisbursement && hasFund && TRANCHES.equals(src.get("disbursementType"));
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("donorId", src.get("donorId"));
        f.put("donorName", Objects.requireNonNullElse(src.get("donorName"), ""));
        f.put("fundId", hasFund ? src.get("fundId") : null);
        f.put("fundLabel", hasFund ? Objects.requireNonNullElse(src.get("fundLabel"), "") : "");
        f.put("disbursementType", withDisbursement && hasFund ? Objects.requireNonNullElse(src.get("disbursementType"), LUMP_SUM) : null);
        f.put("trancheId", tranched ? src.get("trancheId") : null);
        f.put("trancheLabel", tranched ? Objects.requireNonNullElse(src.get("trancheLabel"), "") : "");
        return f;
    }

    public static Map<String, Object> fundingSource(Object donorId, String donorName, Object fundId, String fundLabel,
            String disbursementType, Object trancheId, String trancheLabel) {
        Map<String, Object> m = new HashMap<>();
        m.put("donorId", donorId);
        m.put("donorName", donorName);
        m.put("fundId", fundId);
        m.put("fundLabel", fundLabel);
        m.put("disbursementType", disbursementType);
        m.put("trancheId", trancheId);
        m.put("trancheLabel", trancheLabel);
        return m;
    }

    // ── Tally ──────────────────────────────────────────────────────────────

    /** The same Tally voucher (type + number) can't be on two live vouchers → the message, or null. */
    public static String tallyClash(List<VoucherView> vouchers, String type, String tallyType, String tallyNo, String exceptId) {
        String no = trimmed(tallyNo).toUpperCase();
        if (no.isEmpty()) return null;
        for (VoucherView v : vouchers) {
            if (v.id().equals(exceptId) || !type.equals(v.type()) || CANCELLED.equals(v.status())) continue;
            if (tallyType.equals(v.tallyVoucherType()) && no.equals(trimmed(v.tallyVoucherNo()).toUpperCase())) {
                return tallyType + " " + tallyNo.trim() + " is already on " + v.number() + ".";
            }
        }
        return null;
    }
}
