package com.ngo.finance.voucher.contra.service;

import com.ngo.finance.paymentMaster.entity.AccountLedger;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherStore;
import com.ngo.finance.voucher.common.service.VoucherType;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Contra voucher (CV): money moved between cash and bank accounts. Every line is another
 * cash or bank account, never the one it moves from.
 */
@Component
public class ContraVoucherType extends VoucherType {

    private final ContraVoucherStore store;

    public ContraVoucherType(ContraVoucherStore store) {
        this.store = store;
    }

    @Override
    public VoucherStore store() {
        return store;
    }

    private static final Config CONFIG = new Config("CV", false, false, false, "Dr", "Cr", List.of("Contra"));

    @Override
    public String type() {
        return "contra";
    }

    @Override
    public Config config() {
        return CONFIG;
    }

    @Override
    protected void checkBody(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, String book,
            Map<String, String> errors) {
        checkAmountLines(form, chart, book, errors);
    }

    @Override
    protected String ledgerProblem(LineForm line, AccountLedger ledger, VoucherForm form, Chart chart) {
        if (!chart.isCashOrBank(ledger)) return "Transfer to a cash or bank account; use a payment for anything else.";
        if (line.ledgerId().equals(form.accountId())) return "Choose a different account from “Transfer from”.";
        return null;
    }
}
