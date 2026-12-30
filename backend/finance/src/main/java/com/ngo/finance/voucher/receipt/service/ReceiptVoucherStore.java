package com.ngo.finance.voucher.receipt.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.common.service.AbstractVoucherStore;
import com.ngo.finance.voucher.common.service.FundingNames;
import com.ngo.finance.voucher.common.service.VoucherMapping;
import com.ngo.finance.voucher.receipt.entity.ReceiptVoucher;
import com.ngo.finance.voucher.receipt.entity.ReceiptVoucherLine;
import com.ngo.finance.voucher.receipt.repository.ReceiptVoucherRepository;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * receipt_voucher and receipt_voucher_line. Every line is a Cr (the account the other side).
 * The donor and fund are kept as donor_id / fund_id; their names come from FundingNames.
 */
@Component
public class ReceiptVoucherStore extends AbstractVoucherStore<ReceiptVoucher> {

    private static final String LINE_SIDE = "Cr";

    private final ReceiptVoucherRepository repository;
    private final FundingNames funding;

    public ReceiptVoucherStore(ReceiptVoucherRepository repository, VoucherMapping mapping, FundingNames funding) {
        super(mapping);
        this.repository = repository;
        this.funding = funding;
    }

    @Override
    protected VoucherTableRepository<ReceiptVoucher> repository() {
        return repository;
    }

    @Override
    protected ReceiptVoucher newEntity() {
        return new ReceiptVoucher();
    }

    /** All receipts, with donor and fund names read in one query each. */
    @Override
    public List<VoucherView> findAll() {
        List<ReceiptVoucher> all = repository.findAllWithLines();
        FundingNames.Names names = funding.names(all.stream().map(ReceiptVoucher::getDonorId).toList(),
                all.stream().map(ReceiptVoucher::getFundId).toList());
        return all.stream().map(e -> view(e, names)).toList();
    }

    @Override
    protected void fill(ReceiptVoucher e, VoucherView v) {
        mapping.cashBank(e, v);
        e.setBook(Chart.toBook(v.book()));
        Map<String, Object> f = v.funding();
        Long donorId = f == null ? null : FundingNames.id(f.get("donorId"));
        e.setDonorId(donorId);
        e.setFundId(donorId == null ? null : FundingNames.id(f.get("fundId")));
        for (int i = 0; i < v.lines().size(); i++) {
            LineView l = v.lines().get(i);
            ReceiptVoucherLine line = new ReceiptVoucherLine();
            line.setVoucher(e);
            line.setPosition(i);
            line.setLedgerId(Chart.id(l.ledgerId()));
            line.setAmount(l.amount());
            line.setNote(l.note());
            e.getLines().add(line);
        }
    }

    @Override
    protected VoucherView view(ReceiptVoucher e) {
        List<Long> donor = e.getDonorId() == null ? List.of() : List.of(e.getDonorId());
        List<Long> fund = e.getFundId() == null ? List.of() : List.of(e.getFundId());
        return view(e, funding.names(donor, fund));
    }

    private VoucherView view(ReceiptVoucher e, FundingNames.Names names) {
        List<LineView> lines = e.getLines().stream()
                .map(l -> new LineView(null, Chart.key(l.getLedgerId()), LINE_SIDE, l.getAmount(), l.getNote(), null, null, null)).toList();
        return mapping.view(e, "receipt", lines, Chart.bookName(e.getBook()), FundingNames.view(e.getDonorId(), e.getFundId(), names));
    }
}
