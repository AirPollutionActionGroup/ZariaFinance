package com.ngo.finance.voucher.payment.repository;

import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.payment.entity.PaymentVoucher;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface PaymentVoucherRepository extends VoucherTableRepository<PaymentVoucher> {

    @Override
    @Query("SELECT DISTINCT v FROM PaymentVoucher v LEFT JOIN FETCH v.lines")
    List<PaymentVoucher> findAllWithLines();

    /** Lines go with their voucher (ON DELETE CASCADE). */
    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM payment_voucher", nativeQuery = true)
    int deleteEverything();

    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM payment_voucher WHERE sample", nativeQuery = true)
    int deleteSamples();
}
