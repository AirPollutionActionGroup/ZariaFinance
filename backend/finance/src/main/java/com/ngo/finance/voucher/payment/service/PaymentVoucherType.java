package com.ngo.finance.voucher.payment.service;

import static com.ngo.finance.voucher.common.service.VoucherRules.blank;
import static com.ngo.finance.voucher.common.service.VoucherRules.formatInr;
import static com.ngo.finance.voucher.common.service.VoucherRules.hasValue;
import static com.ngo.finance.voucher.common.service.VoucherRules.isBlankLine;
import static com.ngo.finance.voucher.common.service.VoucherRules.lines;
import static com.ngo.finance.voucher.common.service.VoucherRules.parseAmount;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.AgainstView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherRules;
import com.ngo.finance.voucher.common.service.VoucherStore;
import com.ngo.finance.voucher.common.service.VoucherType;
import com.ngo.finance.voucher.journal.service.JournalPayables;
import com.ngo.finance.voucher.journal.service.JournalPayables.PayableItem;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Component;

/**
 * Payment voucher (PV): money out of a cash or bank account, in the LC or FC book. A line can
 * carry its own donor / fund, or pay a journal's payable line, up to what is still open on it.
 */
@Component
public class PaymentVoucherType extends VoucherType {

    private final PaymentVoucherStore store;

    public PaymentVoucherType(PaymentVoucherStore store) {
        this.store = store;
    }

    @Override
    public VoucherStore store() {
        return store;
    }

    private static final Config CONFIG = new Config("PV", true, false, false, "Dr", "Cr",
            List.of("Payment", "Bank Payment", "Cash Payment"));

    @Override
    public String type() {
        return "payment";
    }

    @Override
    public Config config() {
        return CONFIG;
    }

    @Override
    protected boolean bankAccountNeedsBankMode() {
        return true;
    }

    @Override
    protected void checkBody(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, String book,
            Map<String, String> errors) {
        checkAmountLines(form, chart, book, errors);
        List<LineForm> ls = lines(form.lines());
        for (int i = 0; i < ls.size(); i++) {
            LineForm l = ls.get(i);
            if (isBlankLine(l) || l.against() != null || l.funding() == null) continue;
            if (hasValue(l.funding().get("fundId")) && !hasValue(l.funding().get("donorId"))) {
                errors.put("lines." + i + ".donorId", "Choose the donor first.");
            }
        }
        if (vouchers != null) checkAgainst(form, chart, vouchers, exceptId, errors);
    }

    /** Each line paid against a journal: still open, same ledger, same book, and not more than is open. */
    private static void checkAgainst(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, Map<String, String> errors) {
        Map<String, PayableItem> open = new HashMap<>();
        JournalPayables.payableItems(chart, vouchers, exceptId).forEach(item -> open.put(item.key(), item));
        Map<String, BigDecimal> asked = new HashMap<>();
        List<LineForm> ls = lines(form.lines());
        for (int i = 0; i < ls.size(); i++) {
            LineForm l = ls.get(i);
            if (l.against() == null) continue;
            String key = l.against().voucherId() + ":" + l.against().lineId();
            PayableItem item = open.get(key);
            String ledgerKey = "lines." + i + ".ledgerId";
            if (item == null) {
                String number = blank(l.against().number()) ? "That journal" : l.against().number();
                errors.put(ledgerKey, number + " is no longer open to pay (cancelled or changed). Remove this line.");
            } else if (!Objects.equals(l.ledgerId(), item.ledgerId())) {
                errors.put(ledgerKey, "Paying " + item.number() + " needs its ledger.");
            } else if (!blank(form.book()) && item.book() != null && !form.book().equals(item.book())) {
                errors.put(ledgerKey, item.number() + " is in the " + item.book() + " book; this payment is " + form.book() + ".");
            } else {
                BigDecimal amount = parseAmount(l.amount());
                if (amount == null) continue;
                BigDecimal total = asked.getOrDefault(key, BigDecimal.ZERO).add(amount);
                asked.put(key, total);
                if (total.compareTo(item.open()) > 0) {
                    errors.put("lines." + i + ".amount", "Only " + formatInr(item.open()) + " is still open on " + item.number() + ".");
                }
            }
        }
    }

    @Override
    protected AgainstView lineAgainst(LineForm l) {
        if (l.against() == null) return null;
        return new AgainstView(l.against().voucherId(), l.against().lineId(), Objects.requireNonNullElse(l.against().number(), ""),
                l.against().entry() == null ? 0 : l.against().entry(), l.against().funding());
    }

    @Override
    protected Map<String, Object> lineFunding(LineForm l) {
        return l.against() == null ? VoucherRules.toFunding(l.funding(), false) : null;
    }
}
