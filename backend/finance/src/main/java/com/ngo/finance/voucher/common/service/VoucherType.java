package com.ngo.finance.voucher.common.service;

import static com.ngo.finance.voucher.common.service.VoucherRules.blank;
import static com.ngo.finance.voucher.common.service.VoucherRules.hasValue;
import static com.ngo.finance.voucher.common.service.VoucherRules.isBlankLine;
import static com.ngo.finance.voucher.common.service.VoucherRules.lines;
import static com.ngo.finance.voucher.common.service.VoucherRules.otherBook;
import static com.ngo.finance.voucher.common.service.VoucherRules.parseAmount;
import static com.ngo.finance.voucher.common.service.VoucherRules.trimmed;

import com.ngo.finance.paymentMaster.entity.AccountLedger;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.AgainstView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.EntryView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * One voucher type (receipt, payment, contra, journal): its settings and the rules that are its
 * own. The checks every type shares run here; each type adds its part in {@link #checkBody}.
 * The types are Spring beans in their own folders (with their tables) and found through {@link VoucherTypes}.
 */
public abstract class VoucherType {

    /** One voucher type's settings (voucherTypes.js). */
    public record Config(String prefix, boolean book, boolean funding, boolean disbursement, String lineSide,
            String accountSide, List<String> tallyTypes) {
    }

    /** 'receipt', 'payment', 'contra' or 'journal'. */
    public abstract String type();

    /** The type's own tables. */
    public abstract VoucherStore store();

    public abstract Config config();

    /** Receipt, payment and contra move money through a cash or bank account; a journal has none. */
    public boolean hasAccount() {
        return true;
    }

    /** The Tally voucher type: the one chosen, else the type's first (default). */
    public String tallyType(String chosen) {
        return chosen != null && !chosen.isEmpty() ? chosen : config().tallyTypes().get(0);
    }

    /** The next number in this type's series for the book and the date's financial year. */
    public String nextNumber(List<VoucherView> vouchers, String book, String date) {
        return VoucherRules.nextNumber(vouchers, type(), config().prefix(), book, date);
    }

    /**
     * The book a saved voucher is in (and numbered in): its own, or, when it has none (a contra, or a
     * receipt made before receipts kept a book), its account's.
     */
    public String numberBook(VoucherView v, Chart chart) {
        if (config().book() && Chart.isBook(v.book())) return v.book();
        AccountLedger account = hasAccount() ? chart.ledger(v.accountId()) : null;
        return account == null ? null : Chart.bookName(account.getBook());
    }

    /** The book whose chart the ledgers come from: the voucher's own, or (no book on the form) its account's. */
    public String voucherBook(VoucherForm form, Chart chart) {
        if (config().book()) return blank(form.book()) ? null : form.book();
        AccountLedger account = chart.ledger(form.accountId());
        return account == null ? null : Chart.bookName(account.getBook());
    }

    // ── Validation ─────────────────────────────────────────────────────────

    /**
     * The form's problems → { field: message } (line fields as 'lines.0.amount'), empty when it can be
     * saved. vouchers are the saved ones (null to skip checks against them); exceptId the one being edited.
     */
    public final Map<String, String> validate(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId) {
        Map<String, String> errors = new LinkedHashMap<>();
        String book = voucherBook(form, chart);
        if (!VoucherRules.isIsoDate(form.date())) errors.put("date", "Enter the voucher date.");
        if (config().book() && !Chart.isBook(form.book())) errors.put("book", "Choose the book (LC or FC).");
        if (!config().tallyTypes().contains(tallyType(form.tallyVoucherType()))) errors.put("tallyVoucherType", "Choose the voucher type.");
        if (form.tallyVoucherNo() != null && form.tallyVoucherNo().trim().length() > 30) {
            errors.put("tallyVoucherNo", "Keep the voucher number to 30 characters.");
        }
        if (hasAccount()) checkAccount(form, chart, book, errors);
        checkBody(form, chart, vouchers, exceptId, book, errors);
        return errors;
    }

    /** The type's own checks, after the shared ones. */
    protected abstract void checkBody(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, String book,
            Map<String, String> errors);

    /** A bank account can't use the Cash mode (only a payment says so). */
    protected boolean bankAccountNeedsBankMode() {
        return false;
    }

    private void checkAccount(VoucherForm form, Chart chart, String book, Map<String, String> errors) {
        AccountLedger account = chart.ledger(form.accountId());
        if (blank(form.accountId())) errors.put("accountId", "Choose the cash or bank account.");
        else if (account == null) errors.put("accountId", "This account no longer exists.");
        else if (!chart.isCashOrBank(account)) errors.put("accountId", "Choose a ledger under Cash-in-Hand, Bank Accounts or Bank OD A/c.");
        else if (otherBook(account, book) != null) {
            errors.put("accountId", "This account is in the " + Chart.bookName(account.getBook()) + " chart; this voucher is " + book + ".");
        }
        boolean isCash = !blank(form.accountId()) && chart.isCash(form.accountId());
        if (!Chart.in(VoucherRules.PAYMENT_MODES, form.mode())) errors.put("mode", "Choose how the money moved.");
        else if (isCash && !"Cash".equals(form.mode())) errors.put("mode", "A cash account can only use the Cash mode.");
        else if (!isCash && !blank(form.accountId()) && "Cash".equals(form.mode()) && bankAccountNeedsBankMode()) {
            errors.put("mode", "Choose a bank mode for a bank account.");
        }
        if (Chart.in(VoucherRules.MODES_NEEDING_REFERENCE, form.mode()) && blank(form.reference())) {
            errors.put("reference", "Enter the " + ("Cheque".equals(form.mode()) ? "cheque" : "DD") + " number.");
        }
    }

    /** The donor and tranche of a voucher that carries funding (a receipt). */
    protected void checkFunding(VoucherForm form, Map<String, String> errors) {
        if (hasValue(form.fundId()) && !hasValue(form.donorId())) errors.put("donorId", "Choose the donor first.");
        if (config().disbursement() && hasValue(form.fundId()) && VoucherRules.TRANCHES.equals(form.disbursementType())
                && !hasValue(form.trancheId())) {
            errors.put("trancheId", "Choose the tranche this money is for.");
        }
    }

    /** Why this ledger can't be on a line of this type, or null. By default: no cash or bank ledgers. */
    protected String ledgerProblem(LineForm line, AccountLedger ledger, VoucherForm form, Chart chart) {
        return chart.isCashOrBank(ledger) ? "Cash and bank accounts go in a contra voucher." : null;
    }

    /** A line's ledger: chosen, still there, allowed for this type and in the voucher's book. */
    protected void checkLedger(LineForm l, String key, VoucherForm form, Chart chart, String book, Map<String, String> errors) {
        AccountLedger ledger = chart.ledger(l.ledgerId());
        if (blank(l.ledgerId())) errors.put(key, "Choose a ledger.");
        else if (ledger == null) errors.put(key, "This ledger no longer exists.");
        else {
            String problem = ledgerProblem(l, ledger, form, chart);
            if (problem != null) errors.put(key, problem);
        }
        if (!errors.containsKey(key) && ledger != null) {
            String other = otherBook(ledger, book);
            if (other != null) errors.put(key, "“" + ledger.getName() + "” is in the " + other + " chart; this voucher is " + book + ".");
        }
    }

    /** Lines with one amount each (receipt, payment, contra). */
    protected void checkAmountLines(VoucherForm form, Chart chart, String book, Map<String, String> errors) {
        List<LineForm> all = lines(form.lines());
        boolean any = false;
        for (int i = 0; i < all.size(); i++) {
            LineForm l = all.get(i);
            if (isBlankLine(l)) continue;
            any = true;
            checkLedger(l, "lines." + i + ".ledgerId", form, chart, book, errors);
            BigDecimal a = parseAmount(l.amount());
            if (a == null || a.signum() <= 0) errors.put("lines." + i + ".amount", "Enter an amount above zero.");
        }
        if (!any) errors.put("lines", "Add at least one line.");
    }

    // ── Saving ─────────────────────────────────────────────────────────────

    /** The voucher as it will be saved (no id, number, status or audit fields yet). */
    public VoucherView toStored(VoucherForm form) {
        List<LineView> out = new ArrayList<>();
        for (LineForm l : lines(form.lines())) {
            if (isBlankLine(l)) continue;
            out.add(new LineView(null, l.ledgerId(), config().lineSide(), parseAmount(l.amount()), trimmed(l.note()), null,
                    lineAgainst(l), lineFunding(l)));
        }
        Map<String, Object> funding = !config().funding() ? null
                : VoucherRules.toFunding(VoucherRules.fundingSource(form.donorId(), form.donorName(), form.fundId(), form.fundLabel(),
                        form.disbursementType(), form.trancheId(), form.trancheLabel()), config().disbursement());
        return stored(form, out, funding, null);
    }

    /** What a saved line pays (only a payment line pays a journal). */
    protected AgainstView lineAgainst(LineForm line) {
        return null;
    }

    /** A saved line's own funding (only a payment line has one). */
    protected Map<String, Object> lineFunding(LineForm line) {
        return null;
    }

    protected VoucherView stored(VoucherForm form, List<LineView> lines, Map<String, Object> funding, List<EntryView> entries) {
        boolean account = hasAccount();
        return new VoucherView(null, type(), null, form.date(), account ? form.accountId() : null, account ? form.mode() : null,
                account ? trimmed(form.reference()) : "", trimmed(form.narration()), lines, config().book() ? form.book() : null,
                tallyType(form.tallyVoucherType()), trimmed(form.tallyVoucherNo()), funding, entries, null,
                null, null, null, null, null, null, null, null);
    }

    // ── Guards on other writes ─────────────────────────────────────────────

    /** Why an uploaded voucher of this type can't be saved, beyond the checks every type shares; or null. */
    public String uploadProblem(VoucherView voucher) {
        return null;
    }

    /** Why an edit (current → stored) can't be saved, or null. */
    public String checkUpdate(Chart chart, List<VoucherView> vouchers, VoucherView current, VoucherView stored) {
        return null;
    }

    /** Why this voucher can't be cancelled, or null. */
    public String checkCancel(List<VoucherView> vouchers, VoucherView current) {
        return null;
    }

    /** Why every voucher of this type can't be deleted (all: every saved voucher), or null. */
    public String checkDeleteAll(List<VoucherView> all) {
        return null;
    }

    /** Why the sample vouchers can't be deleted (all: every saved voucher), or null. */
    public String checkDeleteSamples(List<VoucherView> all) {
        return null;
    }

    /** Deleted after the other types (payments point at journals). */
    public boolean deletedLast() {
        return false;
    }

    /** The id an uploaded line keeps (only journal lines have ids). */
    public String uploadedLineId(LineView line, int index) {
        return null;
    }
}
