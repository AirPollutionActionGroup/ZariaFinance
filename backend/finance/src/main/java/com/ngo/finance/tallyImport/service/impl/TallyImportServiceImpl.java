package com.ngo.finance.tallyImport.service.impl;

import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchResult;
import com.ngo.finance.paymentMaster.service.AccountsLock;
import com.ngo.finance.paymentMaster.service.PaymentMasterService;
import com.ngo.finance.tallyImport.dto.TallyImportDtos.FailedForm;
import com.ngo.finance.tallyImport.dto.TallyImportDtos.VoucherImportResult;
import com.ngo.finance.tallyImport.service.TallyImportService;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherWriter;
import com.ngo.finance.voucher.common.service.VoucherWriter.State;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Saves what the Tally Import screens read from Tally files. Vouchers go through the same
 * checks as ones typed in (each type's own rules), so an import can't save what a form couldn't.
 */
@Service
@RequiredArgsConstructor
public class TallyImportServiceImpl implements TallyImportService {

    private final PaymentMasterService paymentMasterService;
    private final VoucherWriter writer;
    private final AccountsLock lock;

    @Override
    public BatchResult importLedgers(BatchRequest request) {
        return paymentMasterService.applyBatch(request);
    }

    @Override
    @Transactional
    public VoucherImportResult importVouchers(String type, List<VoucherForm> forms, String actor) {
        lock.acquire();
        State state = writer.load();
        List<VoucherView> added = new ArrayList<>();
        List<FailedForm> failed = new ArrayList<>();
        List<VoucherForm> list = forms == null ? List.of() : forms;
        // Oldest date first, so numbers follow dates.
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) order.add(i);
        order.sort(Comparator.comparing(i -> list.get(i).date() == null ? "" : list.get(i).date()));
        for (int i : order) {
            try {
                added.add(writer.create(state, type, list.get(i), actor));
            } catch (ValidationException e) {
                failed.add(new FailedForm(i, VoucherWriter.joined(e)));
            }
        }
        return new VoucherImportResult(added, failed);
    }
}
