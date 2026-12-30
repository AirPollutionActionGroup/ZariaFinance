package com.ngo.finance.voucher.journal.service;

import static com.ngo.finance.voucher.common.service.VoucherRules.lines;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherRules;
import java.math.BigDecimal;
import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Journals' payable lines (credits to ledgers under Current Liabilities) and what payments
 * have paid against them. Payment vouchers use this to pay journals.
 */
public final class JournalPayables {

    private JournalPayables() {
    }

    public record PayableItem(String key, String voucherId, String number, String book, String lineId, int entry,
            String ledgerId, BigDecimal amount, BigDecimal paid, BigDecimal open, Map<String, Object> funding) {
    }

    /** A journal line's id; older lines (saved before ids) use their position. */
    public static String lineId(LineView l, int index) {
        return l.id() != null && !l.id().isEmpty() ? l.id() : "L" + index;
    }

    /** A journal's entries → [(funding, lines)], every line with its id. An older journal is one entry. */
    public static List<Map.Entry<Map<String, Object>, List<LineView>>> entries(VoucherView v) {
        List<LineView> all = new ArrayList<>();
        List<LineView> ls = lines(v.lines());
        for (int i = 0; i < ls.size(); i++) {
            LineView l = ls.get(i);
            all.add(new LineView(lineId(l, i), l.ledgerId(), l.side(), l.amount(), l.note(), l.entry(), l.against(), l.funding()));
        }
        List<Map.Entry<Map<String, Object>, List<LineView>>> out = new ArrayList<>();
        if (v.entries() == null || v.entries().isEmpty()) {
            out.add(new AbstractMap.SimpleEntry<>(v.funding(), all));
            return out;
        }
        for (int i = 0; i < v.entries().size(); i++) {
            int entry = i;
            out.add(new AbstractMap.SimpleEntry<>(v.entries().get(i).funding(),
                    all.stream().filter(l -> (l.entry() == null ? 0 : l.entry()) == entry).toList()));
        }
        return out;
    }

    /** Amount paid against each journal line by posted payments → 'voucherId:lineId' → amount. */
    public static Map<String, BigDecimal> paidAgainst(List<VoucherView> vouchers, String exceptId) {
        Map<String, BigDecimal> paid = new HashMap<>();
        for (VoucherView v : vouchers) {
            if (!"payment".equals(v.type()) || !VoucherRules.POSTED.equals(v.status()) || v.id().equals(exceptId)) continue;
            for (LineView l : lines(v.lines())) {
                if (l.against() == null) continue;
                paid.merge(l.against().voucherId() + ":" + l.against().lineId(), l.amount(), BigDecimal::add);
            }
        }
        return paid;
    }

    /** Every payable line of posted journals, with what is still open (exceptId: a payment being edited). */
    public static List<PayableItem> payableItems(Chart chart, List<VoucherView> vouchers, String exceptId) {
        Map<String, BigDecimal> paid = paidAgainst(vouchers, exceptId);
        List<PayableItem> items = new ArrayList<>();
        for (VoucherView v : vouchers) {
            if (!"journal".equals(v.type()) || !VoucherRules.POSTED.equals(v.status())) continue;
            var entries = entries(v);
            for (int e = 0; e < entries.size(); e++) {
                for (LineView l : entries.get(e).getValue()) {
                    if (!"Cr".equals(l.side()) || !chart.isPayable(l.ledgerId())) continue;
                    String key = v.id() + ":" + l.id();
                    BigDecimal done = paid.getOrDefault(key, BigDecimal.ZERO);
                    items.add(new PayableItem(key, v.id(), v.number(), v.book(), l.id(), e, l.ledgerId(), l.amount(), done,
                            l.amount().subtract(done), entries.get(e).getKey()));
                }
            }
        }
        return items;
    }
}
