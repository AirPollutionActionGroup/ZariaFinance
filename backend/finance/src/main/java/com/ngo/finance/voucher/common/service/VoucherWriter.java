package com.ngo.finance.voucher.common.service;

import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.paymentMaster.service.PaymentMasterService;
import com.ngo.finance.voucher.common.dto.VoucherDtos.AgainstView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Checks and saves vouchers of every type, for the voucher screens and for Tally Import. Callers
 * take the accounts lock and open the transaction, then {@link #load()} the chart and saved
 * vouchers once and pass that State to each save, so numbers run in order and a journal line
 * is never paid twice over.
 */
@Component
@RequiredArgsConstructor
public class VoucherWriter {

    private final PaymentMasterService paymentMasterService;
    private final VoucherTypes types;

    /** The chart and saved vouchers one request works against; grows as it saves. */
    public record State(Chart chart, List<VoucherView> vouchers) {

        public VoucherView find(String id) {
            return vouchers.stream().filter(v -> v.id().equals(id)).findFirst().orElse(null);
        }
    }

    public State load() {
        return new State(paymentMasterService.loadChart(), new ArrayList<>(all()));
    }

    /** Every saved voucher, of every type. */
    public List<VoucherView> all() {
        List<VoucherView> out = new ArrayList<>();
        types.all().forEach(t -> out.addAll(t.store().findAll()));
        return out;
    }

    /** The voucher with this id, whatever its type, or null. */
    public VoucherView find(String id) {
        for (VoucherType t : types.all()) {
            VoucherView v = t.store().findById(id).orElse(null);
            if (v != null) return v;
        }
        return null;
    }

    /** Insert (no id yet) or replace the voucher in its type's tables → as saved, with its id. */
    public VoucherView save(VoucherView v) {
        return types.get(v.type()).store().save(v);
    }

    public VoucherTypes types() {
        return types;
    }

    /** A new voucher of the type → saved with the next number. Throws ValidationException. */
    public VoucherView create(State state, String type, VoucherForm form, String actor) {
        VoucherType t = types.get(type);
        if (t == null) throw invalid("form", "Choose the voucher type.");
        if (form == null) throw invalid("form", "Fill in the voucher.");
        throwIfAny(t.validate(form, state.chart(), state.vouchers(), null));
        String clash = VoucherRules.tallyClash(state.vouchers(), type, t.tallyType(form.tallyVoucherType()), form.tallyVoucherNo(), null);
        if (clash != null) throw invalid("tallyVoucherNo", clash);
        VoucherView stored = withAgainstNumbers(t.toStored(form), state.vouchers());
        String number = t.nextNumber(state.vouchers(), t.voucherBook(form, state.chart()), form.date());
        VoucherView saved = save(copy(stored, null, number, VoucherRules.POSTED, actor, now(), null));
        state.vouchers().add(saved);
        return saved;
    }

    /** New details for a posted voucher; its type, number and status stay. Throws ValidationException. */
    public VoucherView update(State state, String id, VoucherForm form, String actor) {
        VoucherView current = state.find(id);
        if (current == null) throw invalid("form", "This voucher no longer exists.");
        if (!VoucherRules.POSTED.equals(current.status())) throw invalid("form", "A cancelled voucher can’t be edited.");
        if (form == null) throw invalid("form", "Fill in the voucher.");
        VoucherType t = types.get(current.type());
        throwIfAny(t.validate(form, state.chart(), state.vouchers(), id));
        String clash = VoucherRules.tallyClash(state.vouchers(), current.type(), t.tallyType(form.tallyVoucherType()), form.tallyVoucherNo(), id);
        if (clash != null) throw invalid("tallyVoucherNo", clash);
        VoucherView stored = withAgainstNumbers(t.toStored(form), state.vouchers());
        String kept = t.checkUpdate(state.chart(), state.vouchers(), current, stored);
        if (kept != null) throw invalid("form", kept);
        VoucherView edited = new VoucherView(current.id(), current.type(), current.number(), stored.date(), stored.accountId(),
                stored.mode(), stored.reference(), stored.narration(), stored.lines(), stored.book(), stored.tallyVoucherType(),
                stored.tallyVoucherNo(), stored.funding(), stored.entries(), current.status(), current.createdBy(),
                current.createdAt(), actor, now(), current.cancelReason(), current.cancelledBy(), current.cancelledAt(),
                current.sample());
        VoucherView saved = save(edited);
        state.vouchers().replaceAll(v -> v.id().equals(id) ? saved : v);
        return saved;
    }

    /** A whole voucher as it is (an upload; its id is left to the database), journal numbers on its paid lines refreshed. */
    public VoucherView insert(State state, VoucherView v) {
        VoucherView saved = save(withAgainstNumbers(v, state.vouchers()));
        state.vouchers().add(saved);
        return saved;
    }

    // ── Shape ──────────────────────────────────────────────────────────────

    /** Lines paid against a journal show that journal's current number. */
    private static VoucherView withAgainstNumbers(VoucherView v, List<VoucherView> vouchers) {
        if (v.lines().stream().noneMatch(l -> l.against() != null)) return v;
        Map<String, String> numberOf = new LinkedHashMap<>();
        vouchers.forEach(x -> numberOf.put(x.id(), x.number()));
        List<LineView> lines = v.lines().stream().map(l -> {
            if (l.against() == null || !numberOf.containsKey(l.against().voucherId())) return l;
            AgainstView a = l.against();
            return new LineView(l.id(), l.ledgerId(), l.side(), l.amount(), l.note(), l.entry(),
                    new AgainstView(a.voucherId(), a.lineId(), numberOf.get(a.voucherId()), a.entry(), a.funding()), l.funding());
        }).toList();
        return new VoucherView(v.id(), v.type(), v.number(), v.date(), v.accountId(), v.mode(), v.reference(), v.narration(), lines,
                v.book(), v.tallyVoucherType(), v.tallyVoucherNo(), v.funding(), v.entries(), v.status(), v.createdBy(), v.createdAt(),
                v.updatedBy(), v.updatedAt(), v.cancelReason(), v.cancelledBy(), v.cancelledAt(), v.sample());
    }

    private static VoucherView copy(VoucherView v, String id, String number, String status, String actor, String createdAt, Boolean sample) {
        return new VoucherView(id, v.type(), number, v.date(), v.accountId(), v.mode(), v.reference(), v.narration(), v.lines(),
                v.book(), v.tallyVoucherType(), v.tallyVoucherNo(), v.funding(), v.entries(), status, actor, createdAt,
                null, null, null, null, null, sample);
    }

    public static String now() {
        return Instant.now().toString();
    }

    // ── Errors ─────────────────────────────────────────────────────────────

    private static void throwIfAny(Map<String, String> errors) {
        if (!errors.isEmpty()) {
            throw new ValidationException(errors.getOrDefault("form", errors.values().iterator().next()), errors);
        }
    }

    public static ValidationException invalid(String field, String message) {
        Map<String, String> errors = new LinkedHashMap<>();
        errors.put(field, message);
        return new ValidationException(message, errors);
    }

    /** Every message of a failed form, in one line. */
    public static String joined(ValidationException e) {
        return e.getErrors() == null || e.getErrors().isEmpty() ? e.getMessage() : String.join(" ", e.getErrors().values());
    }
}
