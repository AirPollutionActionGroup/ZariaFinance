package com.ngo.finance.voucher.journal.service;

import static com.ngo.finance.voucher.common.service.VoucherRules.blank;
import static com.ngo.finance.voucher.common.service.VoucherRules.formatInr;
import static com.ngo.finance.voucher.common.service.VoucherRules.hasValue;
import static com.ngo.finance.voucher.common.service.VoucherRules.isBlankLine;
import static com.ngo.finance.voucher.common.service.VoucherRules.lines;
import static com.ngo.finance.voucher.common.service.VoucherRules.parseAmount;
import static com.ngo.finance.voucher.common.service.VoucherRules.trimmed;

import com.ngo.finance.paymentMaster.entity.AccountLedger;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.EntryForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.EntryView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.FundingNames;
import com.ngo.finance.voucher.common.service.VoucherRules;
import com.ngo.finance.voucher.common.service.VoucherStore;
import com.ngo.finance.voucher.common.service.VoucherType;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Journal voucher (JV): no cash or bank. One or more entries, each with its donor / fund and
 * debit and credit lines that balance. Its payable lines can be paid by payment vouchers, so
 * those lines are kept while paid, and a paid journal can't be cancelled or deleted.
 */
@Component
public class JournalVoucherType extends VoucherType {

    private final JournalVoucherStore store;
    private final FundingNames funding;

    public JournalVoucherType(JournalVoucherStore store, FundingNames funding) {
        this.store = store;
        this.funding = funding;
    }

    @Override
    public VoucherStore store() {
        return store;
    }

    private static final Config CONFIG = new Config("JV", true, true, false, null, null,
            List.of("Journal", "Payroll", "Debit Note", "Credit Note", "Reversing Journal"));

    @Override
    public String type() {
        return "journal";
    }

    @Override
    public Config config() {
        return CONFIG;
    }

    @Override
    public boolean hasAccount() {
        return false;
    }

    /** A journal form's entries: `entries`, or (one entry) the donor / fund on the form and its lines. */
    private static List<EntryForm> formEntries(VoucherForm form) {
        if (form.entries() != null) return form.entries();
        return List.of(new EntryForm(form.donorId(), form.donorName(), form.fundId(), form.fundLabel(), lines(form.lines())));
    }

    private static boolean isBlankEntry(EntryForm e) {
        return !hasValue(e.donorId()) && !hasValue(e.fundId()) && lines(e.lines()).stream().allMatch(VoucherRules::isBlankLine);
    }

    // ── Validation ─────────────────────────────────────────────────────────

    /** Entries checked as 'entries.0.donorId', 'entries.0.lines.1.ledgerId'. */
    @Override
    protected void checkBody(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, String book,
            Map<String, String> errors) {
        List<EntryForm> entries = formEntries(form);
        boolean anyFilled = entries.stream().anyMatch(e -> !isBlankEntry(e));
        List<EntryForm> checked = anyFilled ? entries : entries.subList(0, Math.min(1, entries.size()));
        if (checked.isEmpty()) errors.put("entries.0.lines", "Add at least one line.");
        for (int e = 0; e < checked.size(); e++) {
            EntryForm entry = checked.get(e);
            if (anyFilled && isBlankEntry(entry)) continue;
            String prefix = "entries." + e + ".";
            if (hasValue(entry.fundId()) && !hasValue(entry.donorId())) errors.put(prefix + "donorId", "Choose the donor first.");
            else funding.problems(entry.donorId(), entry.fundId()).forEach((k, m) -> errors.putIfAbsent(prefix + k, m));
            checkEntryLines(form, entry.lines(), prefix, chart, book, errors);
        }
    }

    @Override
    protected String ledgerProblem(LineForm line, AccountLedger ledger, VoucherForm form, Chart chart) {
        return chart.isCashOrBank(ledger) ? "Cash and bank ledgers go in a receipt, payment or contra." : null;
    }

    /** Each line a debit or a credit; debits equal credits. */
    private void checkEntryLines(VoucherForm form, List<LineForm> rawLines, String prefix, Chart chart, String book,
            Map<String, String> errors) {
        List<LineForm> all = lines(rawLines);
        boolean any = false;
        BigDecimal dr = BigDecimal.ZERO;
        BigDecimal cr = BigDecimal.ZERO;
        boolean amountErrors = false;
        for (int i = 0; i < all.size(); i++) {
            LineForm l = all.get(i);
            if (isBlankLine(l)) continue;
            any = true;
            String amountKey = prefix + "lines." + i + ".amount";
            checkLedger(l, prefix + "lines." + i + ".ledgerId", form, chart, book, errors);
            BigDecimal d = parseAmount(l.debit());
            BigDecimal c = parseAmount(l.credit());
            if (d == null || c == null) errors.put(amountKey, "Enter a number.");
            else if (d.signum() <= 0 && c.signum() <= 0) errors.put(amountKey, "Enter a debit or a credit.");
            else if (d.signum() > 0 && c.signum() > 0) errors.put(amountKey, "Enter a debit or a credit, not both.");
            if (errors.containsKey(amountKey)) amountErrors = true;
            else {
                dr = dr.add(d);
                cr = cr.add(c);
            }
        }
        if (!any) errors.put(prefix + "lines", "Add at least one line.");
        else if (!amountErrors) {
            if (dr.signum() == 0 || cr.signum() == 0) errors.put(prefix + "lines", "An entry needs at least one debit and one credit.");
            else if (dr.compareTo(cr) != 0) {
                errors.put(prefix + "lines", "Debits (" + formatInr(dr) + ") and credits (" + formatInr(cr) + ") must be equal.");
            }
        }
    }

    // ── Saving ─────────────────────────────────────────────────────────────

    @Override
    public VoucherView toStored(VoucherForm form) {
        List<EntryForm> entries = formEntries(form).stream().filter(e -> !isBlankEntry(e)).toList();
        List<LineView> out = new ArrayList<>();
        List<EntryView> entryViews = new ArrayList<>();
        for (int i = 0; i < entries.size(); i++) {
            EntryForm e = entries.get(i);
            entryViews.add(new EntryView(VoucherRules.toFunding(
                    VoucherRules.fundingSource(e.donorId(), e.donorName(), e.fundId(), e.fundLabel(), null, null, null), false)));
            for (LineForm l : lines(e.lines())) {
                if (isBlankLine(l)) continue;
                BigDecimal d = parseAmount(l.debit());
                out.add(new LineView(blank(l.lineId()) ? newLineId() : l.lineId(), l.ledgerId(), d.signum() > 0 ? "Dr" : "Cr",
                        d.signum() > 0 ? d : parseAmount(l.credit()), trimmed(l.note()), i, null, null));
            }
        }
        return stored(form, out, null, entryViews);
    }

    private static String newLineId() {
        return "jl-" + UUID.randomUUID().toString().substring(0, 8);
    }

    /** Each uploaded entry's donor and fund must exist, and the fund must be that donor's. */
    @Override
    public String uploadProblem(VoucherView voucher) {
        List<Map<String, Object>> all = new ArrayList<>();
        if (voucher.entries() != null) voucher.entries().forEach(e -> all.add(e == null ? null : e.funding()));
        else all.add(voucher.funding());
        for (Map<String, Object> f : all) {
            if (f == null) continue;
            Map<String, String> problems = funding.problems(f.get("donorId"), f.get("fundId"));
            if (!problems.isEmpty()) return problems.values().iterator().next();
        }
        return null;
    }

    @Override
    public String uploadedLineId(LineView line, int index) {
        return JournalPayables.lineId(line, index);
    }

    // ── Guards: payments made against this journal ────────────────────────

    /**
     * An edited journal must keep every line payments were made against: same ledger, still a credit, and
     * not less than what was paid → the message, or null.
     */
    @Override
    public String checkUpdate(Chart chart, List<VoucherView> vouchers, VoucherView current, VoucherView stored) {
        Map<String, BigDecimal> paid = JournalPayables.paidAgainst(vouchers, null);
        for (var entry : JournalPayables.entries(current)) {
            for (LineView old : entry.getValue()) {
                BigDecimal done = paid.getOrDefault(current.id() + ":" + old.id(), BigDecimal.ZERO);
                if (done.signum() == 0) continue;
                LineView now = stored.lines().stream().filter(l -> old.id().equals(l.id())).findFirst().orElse(null);
                if (now == null || !Objects.equals(now.ledgerId(), old.ledgerId()) || !"Cr".equals(now.side()) || now.amount().compareTo(done) < 0) {
                    AccountLedger ledger = chart.ledger(old.ledgerId());
                    String name = ledger == null ? "A payable line" : ledger.getName();
                    return name + " (" + formatInr(old.amount()) + ") has " + formatInr(done) + " paid against it. Keep that line with at least "
                            + formatInr(done) + ", or cancel the payment first.";
                }
            }
        }
        return null;
    }

    @Override
    public String checkCancel(List<VoucherView> vouchers, VoucherView current) {
        List<String> numbers = vouchers.stream()
                .filter(v -> "payment".equals(v.type()) && VoucherRules.POSTED.equals(v.status()))
                .filter(v -> v.lines().stream().anyMatch(l -> l.against() != null && current.id().equals(l.against().voucherId())))
                .map(VoucherView::number).distinct().toList();
        if (numbers.isEmpty()) return null;
        boolean many = numbers.size() > 1;
        return String.join(", ", numbers) + (many ? " are" : " is") + " paid against this journal. Cancel "
                + (many ? "those payments" : "that payment") + " first.";
    }

    @Override
    public String checkDeleteAll(List<VoucherView> all) {
        long paying = all.stream()
                .filter(v -> "payment".equals(v.type()) && v.lines().stream().anyMatch(l -> l.against() != null))
                .count();
        if (paying == 0) return null;
        return paying + " payment voucher" + (paying == 1 ? " pays" : "s pay")
                + " these journals. Delete the payment vouchers first, then the journals.";
    }

    /** Real (not sample) payments can't be left paying a sample journal. */
    @Override
    public String checkDeleteSamples(List<VoucherView> all) {
        Set<String> sampleJournals = all.stream().filter(v -> "journal".equals(v.type()) && Boolean.TRUE.equals(v.sample()))
                .map(VoucherView::id).collect(Collectors.toSet());
        List<String> real = all.stream()
                .filter(v -> "payment".equals(v.type()) && !Boolean.TRUE.equals(v.sample()))
                .filter(v -> v.lines().stream().anyMatch(l -> l.against() != null && sampleJournals.contains(l.against().voucherId())))
                .map(VoucherView::number).distinct().toList();
        if (real.isEmpty()) return null;
        return String.join(", ", real) + " pay" + (real.size() == 1 ? "s" : "")
                + " a sample journal. Cancel or change " + (real.size() == 1 ? "it" : "them") + " first.";
    }

    @Override
    public boolean deletedLast() {
        return true;
    }
}
