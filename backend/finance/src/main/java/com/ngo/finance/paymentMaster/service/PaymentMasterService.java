package com.ngo.finance.paymentMaster.service;

import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.ClearBookResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.CreateLedgersResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.MasterView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadResult;
import java.util.List;

/** The chart of accounts (Payment Master), one per book. Errors are ValidationExceptions with field messages. */
public interface PaymentMasterService {

    MasterView getMaster();

    /** Both books' chart in memory, for the voucher rules. */
    Chart loadChart();

    GroupView createGroup(GroupForm form);

    GroupView updateGroup(String id, GroupForm form);

    void deleteGroup(String id);

    LedgerView createLedger(LedgerForm form);

    LedgerView updateLedger(String id, LedgerForm form);

    CreateLedgersResult createLedgers(List<LedgerForm> forms);

    void deleteLedger(String id);

    ClearBookResult clearBook(String book);

    BatchResult applyBatch(BatchRequest request);

    UploadResult upload(UploadRequest request);
}
