package com.ngo.finance.voucher.contra.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.common.service.AbstractVoucherStore;
import com.ngo.finance.voucher.common.service.VoucherMapping;
import com.ngo.finance.voucher.contra.entity.ContraVoucher;
import com.ngo.finance.voucher.contra.entity.ContraVoucherLine;
import com.ngo.finance.voucher.contra.repository.ContraVoucherRepository;
import java.util.List;
import org.springframework.stereotype.Component;

/** contra_voucher and contra_voucher_line. Every line is a Dr (the account the other side). */
@Component
public class ContraVoucherStore extends AbstractVoucherStore<ContraVoucher> {

    private static final String LINE_SIDE = "Dr";

    private final ContraVoucherRepository repository;

    public ContraVoucherStore(ContraVoucherRepository repository, VoucherMapping mapping) {
        super(mapping);
        this.repository = repository;
    }

    @Override
    protected VoucherTableRepository<ContraVoucher> repository() {
        return repository;
    }

    @Override
    protected ContraVoucher newEntity() {
        return new ContraVoucher();
    }

    @Override
    protected void fill(ContraVoucher e, VoucherView v) {
        mapping.cashBank(e, v);
        for (int i = 0; i < v.lines().size(); i++) {
            LineView l = v.lines().get(i);
            ContraVoucherLine line = new ContraVoucherLine();
            line.setVoucher(e);
            line.setPosition(i);
            line.setLedgerId(Chart.id(l.ledgerId()));
            line.setAmount(l.amount());
            line.setNote(l.note());
            e.getLines().add(line);
        }
    }

    @Override
    protected VoucherView view(ContraVoucher e) {
        List<LineView> lines = e.getLines().stream()
                .map(l -> new LineView(null, Chart.key(l.getLedgerId()), LINE_SIDE, l.getAmount(), l.getNote(), null, null, null)).toList();
        return mapping.view(e, "contra", lines, null, null);
    }
}
