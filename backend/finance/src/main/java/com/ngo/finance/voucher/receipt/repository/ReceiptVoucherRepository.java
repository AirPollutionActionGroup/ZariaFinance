package com.ngo.finance.voucher.receipt.repository;

import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.receipt.entity.ReceiptVoucher;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ReceiptVoucherRepository extends VoucherTableRepository<ReceiptVoucher> {

    @Override
    @Query("SELECT DISTINCT v FROM ReceiptVoucher v LEFT JOIN FETCH v.lines")
    List<ReceiptVoucher> findAllWithLines();

    /** Lines go with their voucher (ON DELETE CASCADE). */
    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM receipt_voucher", nativeQuery = true)
    int deleteEverything();

    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM receipt_voucher WHERE sample", nativeQuery = true)
    int deleteSamples();
}
