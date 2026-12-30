package com.ngo.finance.tallyImport.service;

import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchResult;
import com.ngo.finance.tallyImport.dto.TallyImportDtos.VoucherImportResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import java.util.List;

/** Tally Import: ledgers (from a Tally Masters export) into the Payment Master, and Day Book vouchers. */
public interface TallyImportService {

    /** A ledger import worked out in the browser (groups, ledgers, ledgers to remove), applied in one go. */
    BatchResult importLedgers(BatchRequest request);

    /** Forms of one type, saved oldest date first; each is saved or reported (by index) on its own. */
    VoucherImportResult importVouchers(String type, List<VoucherForm> forms, String actor);
}
