package com.ngo.finance.voucher.payment.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.AgainstView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.common.service.AbstractVoucherStore;
import com.ngo.finance.voucher.common.service.VoucherMapping;
import com.ngo.finance.voucher.payment.entity.PaymentVoucher;
import com.ngo.finance.voucher.payment.entity.PaymentVoucherLine;
import com.ngo.finance.voucher.payment.repository.PaymentVoucherRepository;
import java.util.List;
import org.springframework.stereotype.Component;

/** payment_voucher and payment_voucher_line. Every line is a Dr (the account is the Cr). */
@Component
public class PaymentVoucherStore extends AbstractVoucherStore<PaymentVoucher> {

    private static final String LINE_SIDE = "Dr";

    private final PaymentVoucherRepository repository;

    public PaymentVoucherStore(PaymentVoucherRepository repository, VoucherMapping mapping) {
        super(mapping);
        this.repository = repository;
    }

    @Override
    protected VoucherTableRepository<PaymentVoucher> repository() {
        return repository;
    }

    @Override
    protected PaymentVoucher newEntity() {
        return new PaymentVoucher();
    }

    @Override
    protected void fill(PaymentVoucher e, VoucherView v) {
        mapping.cashBank(e, v);
        e.setBook(Chart.toBook(v.book()));
        for (int i = 0; i < v.lines().size(); i++) {
            LineView l = v.lines().get(i);
            PaymentVoucherLine line = new PaymentVoucherLine();
            line.setVoucher(e);
            line.setPosition(i);
            line.setLedgerId(Chart.id(l.ledgerId()));
            line.setAmount(l.amount());
            line.setNote(l.note());
            line.setFunding(mapping.json(l.funding()));
            AgainstView a = l.against();
            if (a != null) {
                line.setAgainstJournalId(Chart.id(a.voucherId()));
                line.setAgainstLineId(a.lineId());
                line.setAgainstNumber(a.number());
                line.setAgainstEntry(a.entry());
                line.setAgainstFunding(mapping.json(a.funding()));
            }
            e.getLines().add(line);
        }
    }

    @Override
    protected VoucherView view(PaymentVoucher e) {
        List<LineView> lines = e.getLines().stream().map(l -> new LineView(null, Chart.key(l.getLedgerId()), LINE_SIDE, l.getAmount(), l.getNote(),
                null, l.getAgainstJournalId() == null ? null : new AgainstView(Chart.key(l.getAgainstJournalId()), l.getAgainstLineId(),
                        l.getAgainstNumber(), l.getAgainstEntry(), mapping.map(l.getAgainstFunding())),
                mapping.map(l.getFunding()))).toList();
        return mapping.view(e, "payment", lines, Chart.bookName(e.getBook()), null);
    }
}
