package com.ngo.finance.voucher.receipt.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.FundingNames;
import com.ngo.finance.voucher.common.service.VoucherStore;
import com.ngo.finance.voucher.common.service.VoucherType;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Receipt voucher (RV): money in to a cash or bank account, in the LC or FC book. Lines credit income
 * or other ledgers (never cash or bank) of that book; the voucher can name the donor and fund it came from.
 */
@Component
public class ReceiptVoucherType extends VoucherType {

    private final ReceiptVoucherStore store;
    private final FundingNames funding;

    public ReceiptVoucherType(ReceiptVoucherStore store, FundingNames funding) {
        this.store = store;
        this.funding = funding;
    }

    @Override
    public VoucherStore store() {
        return store;
    }

    private static final Config CONFIG = new Config("RV", true, true, false, "Cr", "Dr",
            List.of("Receipt", "Bank Receipt", "Cash Receipt"));

    @Override
    public String type() {
        return "receipt";
    }

    @Override
    public Config config() {
        return CONFIG;
    }

    @Override
    protected void checkBody(VoucherForm form, Chart chart, List<VoucherView> vouchers, String exceptId, String book,
            Map<String, String> errors) {
        checkFunding(form, errors);
        if (!errors.containsKey("donorId")) {
            funding.problems(form.donorId(), form.fundId()).forEach(errors::putIfAbsent);
        }
        checkAmountLines(form, chart, book, errors);
    }

    /** An uploaded receipt's donor and fund must exist, and the fund must be that donor's. */
    @Override
    public String uploadProblem(VoucherView voucher) {
        Map<String, Object> f = voucher.funding();
        if (f == null) return null;
        Map<String, String> problems = funding.problems(f.get("donorId"), f.get("fundId"));
        return problems.isEmpty() ? null : problems.values().iterator().next();
    }
}
