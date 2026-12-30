package com.ngo.finance.voucher.common.service.impl;

import static com.ngo.finance.voucher.common.service.VoucherWriter.invalid;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.paymentMaster.service.AccountsLock;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.AgainstView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.Change;
import com.ngo.finance.voucher.common.dto.VoucherDtos.FailedChange;
import com.ngo.finance.voucher.common.dto.VoucherDtos.FailedUpload;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UpdateManyResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UploadResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherRules;
import com.ngo.finance.voucher.common.service.VoucherService;
import com.ngo.finance.voucher.common.service.VoucherType;
import com.ngo.finance.voucher.common.service.VoucherWriter;
import com.ngo.finance.voucher.common.service.VoucherWriter.State;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The voucher screens' reads and writes, for every type. Each write takes the accounts lock;
 * the checks themselves are the type's own (receipt, payment, contra, journal folders).
 */
@Service
@RequiredArgsConstructor
public class VoucherServiceImpl implements VoucherService {

    private final VoucherWriter writer;
    private final AccountsLock lock;

    // ── Reads ──────────────────────────────────────────────────────────────

    private static final Comparator<VoucherView> NEWEST_FIRST = Comparator
            .comparing((VoucherView v) -> v.date() == null ? "" : v.date()).reversed()
            .thenComparing(Comparator.comparing((VoucherView v) -> v.createdAt() == null ? "" : v.createdAt()).reversed());

    @Override
    @Transactional(readOnly = true)
    public List<VoucherView> list() {
        return writer.all().stream().sorted(NEWEST_FIRST).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public VoucherView get(String id) {
        VoucherView v = writer.find(id);
        if (v == null) throw new ResourceNotFoundException("This voucher was not found.");
        return v;
    }

    // ── Writes ─────────────────────────────────────────────────────────────

    @Override
    @Transactional
    public VoucherView create(String type, VoucherForm form, String actor) {
        lock.acquire();
        return writer.create(writer.load(), type, form, actor);
    }

    @Override
    @Transactional
    public VoucherView update(String id, VoucherForm form, String actor) {
        lock.acquire();
        return writer.update(writer.load(), id, form, actor);
    }

    @Override
    @Transactional
    public VoucherView cancel(String id, String reason, String actor) {
        lock.acquire();
        State state = writer.load();
        VoucherView current = state.find(id);
        if (current == null) throw invalid("form", "This voucher no longer exists.");
        if (VoucherRules.CANCELLED.equals(current.status())) throw invalid("form", "This voucher is already cancelled.");
        if (reason == null || reason.isBlank()) throw invalid("reason", "Say why the voucher is being cancelled.");
        String blocked = writer.types().get(current.type()).checkCancel(state.vouchers(), current);
        if (blocked != null) throw invalid("reason", blocked);
        VoucherView c = current;
        VoucherView cancelled = new VoucherView(c.id(), c.type(), c.number(), c.date(), c.accountId(), c.mode(), c.reference(),
                c.narration(), c.lines(), c.book(), c.tallyVoucherType(), c.tallyVoucherNo(), c.funding(), c.entries(),
                VoucherRules.CANCELLED, c.createdBy(), c.createdAt(), c.updatedBy(), c.updatedAt(), reason.trim(), actor,
                VoucherWriter.now(), c.sample());
        return writer.save(cancelled);
    }

    @Override
    @Transactional
    public UpdateManyResult updateMany(List<Change> changes, String actor) {
        lock.acquire();
        State state = writer.load();
        List<VoucherView> saved = new ArrayList<>();
        List<FailedChange> failed = new ArrayList<>();
        for (Change c : changes == null ? List.<Change>of() : changes) {
            try {
                saved.add(writer.update(state, c.id(), c.form(), actor));
            } catch (ValidationException e) {
                failed.add(new FailedChange(c.id(), c.number(), VoucherWriter.joined(e)));
            }
        }
        return new UpdateManyResult(saved, failed);
    }

    @Override
    @Transactional
    public int deleteAllOfType(String type) {
        lock.acquire();
        VoucherType t = writer.types().get(type);
        if (t == null) throw invalid("form", "Choose the voucher type.");
        String blocked = t.checkDeleteAll(writer.all());
        if (blocked != null) throw invalid("form", blocked);
        return t.store().deleteAll();
    }

    @Override
    @Transactional
    public int deleteSamples() {
        lock.acquire();
        List<VoucherView> all = writer.all();
        for (VoucherType t : writer.types().all()) {
            String blocked = t.checkDeleteSamples(all);
            if (blocked != null) throw invalid("form", blocked);
        }
        int removed = 0;
        // Payments before the journals they point at.
        for (VoucherType t : writer.types().all()) removed += t.store().deleteSamples();
        return removed;
    }

    @Override
    @Transactional
    public UploadResult upload(List<VoucherView> vouchers, boolean sample) {
        lock.acquire();
        State state = writer.load();
        Set<String> ids = state.vouchers().stream().map(VoucherView::id).collect(Collectors.toCollection(HashSet::new));
        // The browser's voucher id → the id the database gave it, so a payment can point at a journal uploaded before it.
        Map<String, String> newIds = new HashMap<>();
        // The database gives new ids, so a voucher sent again (an upload retried) is known by what it says.
        Set<String> seen = state.vouchers().stream().map(VoucherServiceImpl::signature).collect(Collectors.toCollection(HashSet::new));
        Set<String> numbers = state.vouchers().stream().map(VoucherView::number).collect(Collectors.toCollection(HashSet::new));
        int added = 0;
        int skipped = 0;
        List<FailedUpload> failed = new ArrayList<>();
        List<VoucherView> list = new ArrayList<>(vouchers == null ? List.of() : vouchers);
        // Oldest first, so journals are in before the payments that pay them.
        list.sort(Comparator.comparing((VoucherView v) -> v.date() == null ? "" : v.date())
                .thenComparing(v -> v.createdAt() == null ? "" : v.createdAt()));
        for (VoucherView v : list) {
            if (v.id() == null || ids.contains(v.id()) || seen.contains(signature(v))) {
                skipped++;
                continue;
            }
            String problem = uploadProblem(state, v, ids, newIds);
            if (problem != null) {
                failed.add(new FailedUpload(v.id(), v.number(), problem));
                continue;
            }
            VoucherType t = writer.types().get(v.type());
            // A number already in this type's series for the year (new format or the older PV/2026-27/ one) is kept.
            String book = t.numberBook(v, state.chart());
            String prefix = VoucherRules.numberPrefix(t.config().prefix(), book, v.date());
            String oldPrefix = VoucherRules.oldNumberPrefix(t.config().prefix(), v.date());
            boolean ours = v.number() != null && (v.number().startsWith(prefix) || v.number().startsWith(oldPrefix));
            String number = ours && !numbers.contains(v.number()) ? v.number() : t.nextNumber(state.vouchers(), book, v.date());
            List<LineView> lines = new ArrayList<>();
            for (int i = 0; i < v.lines().size(); i++) {
                LineView l = v.lines().get(i);
                AgainstView a = l.against();
                AgainstView against = a == null ? null
                        : new AgainstView(newIds.getOrDefault(a.voucherId(), a.voucherId()), a.lineId(), a.number(), a.entry(), a.funding());
                lines.add(new LineView(t.uploadedLineId(l, i), l.ledgerId(), l.side(), l.amount(), l.note() == null ? "" : l.note(),
                        l.entry(), against, l.funding()));
            }
            String status = VoucherRules.CANCELLED.equals(v.status()) ? VoucherRules.CANCELLED : VoucherRules.POSTED;
            VoucherView saved = writer.insert(state, new VoucherView(null, v.type(), number, v.date(), v.accountId(), v.mode(),
                    v.reference() == null ? "" : v.reference(), v.narration() == null ? "" : v.narration(), lines, t.config().book() ? book : v.book(),
                    v.tallyVoucherType(), v.tallyVoucherNo(), v.funding(), v.entries(), status, v.createdBy(),
                    v.createdAt() == null ? VoucherWriter.now() : v.createdAt(), v.updatedBy(), v.updatedAt(), v.cancelReason(),
                    v.cancelledBy(), v.cancelledAt(), sample || Boolean.TRUE.equals(v.sample()) ? Boolean.TRUE : null));
            ids.add(saved.id());
            newIds.put(v.id(), saved.id());
            seen.add(signature(saved));
            numbers.add(number);
            added++;
        }
        return new UploadResult(added, skipped, failed);
    }

    /** Type, number, date and total: the same voucher sent twice has the same signature. */
    private static String signature(VoucherView v) {
        java.math.BigDecimal total = (v.lines() == null ? List.<LineView>of() : v.lines()).stream()
                .map(l -> l.amount() == null ? java.math.BigDecimal.ZERO : l.amount())
                .reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add);
        return v.type() + "|" + v.number() + "|" + v.date() + "|" + total.stripTrailingZeros().toPlainString();
    }

    /** Why an uploaded voucher can't be saved, or null: its type, date, ledgers and the journals it pays must exist. */
    private String uploadProblem(State state, VoucherView v, Set<String> ids, Map<String, String> newIds) {
        VoucherType t = writer.types().get(v.type());
        if (t == null) return "Unknown voucher type.";
        try {
            LocalDate.parse(String.valueOf(v.date()));
        } catch (DateTimeParseException e) {
            return "It has no valid date.";
        }
        if (v.lines() == null || v.lines().isEmpty()) return "It has no lines.";
        if (t.config().book() && !Chart.isBook(t.numberBook(v, state.chart()))) return "It has no book (LC or FC).";
        if (t.hasAccount() && state.chart().ledger(v.accountId()) == null) return "Its cash or bank account is not in the Payment Master.";
        for (LineView l : v.lines()) {
            if (state.chart().ledger(l.ledgerId()) == null) return "A ledger it uses is not in the Payment Master.";
            if (l.amount() == null || l.amount().signum() <= 0 || !Chart.in(List.of("Dr", "Cr"), l.side())) return "A line has no amount or side.";
            if (l.against() != null && !ids.contains(newIds.getOrDefault(l.against().voucherId(), l.against().voucherId()))) {
                return "The journal it pays is missing.";
            }
        }
        return t.uploadProblem(v);
    }
}
