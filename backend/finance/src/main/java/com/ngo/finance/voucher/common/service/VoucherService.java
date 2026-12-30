package com.ngo.finance.voucher.common.service;

import com.ngo.finance.voucher.common.dto.VoucherDtos.Change;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UpdateManyResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UploadResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.util.List;

/** The voucher screens: Receipt, Payment, Contra and Journal vouchers (Tally Day Book imports are in tallyImport). Errors are ValidationExceptions with field messages. */
public interface VoucherService {

    /** Every voucher, newest date first. */
    List<VoucherView> list();

    VoucherView get(String id);

    VoucherView create(String type, VoucherForm form, String actor);

    VoucherView update(String id, VoucherForm form, String actor);

    VoucherView cancel(String id, String reason, String actor);


    /** New details for several vouchers, one after another. */
    UpdateManyResult updateMany(List<Change> changes, String actor);

    /** Delete every voucher of one type → how many went. */
    int deleteAllOfType(String type);

    /** Delete every sample voucher → how many went. */
    int deleteSamples();

    /** Whole vouchers made in a browser (its old store, or samples), ids and numbers kept where free. */
    UploadResult upload(List<VoucherView> vouchers, boolean sample);
}
