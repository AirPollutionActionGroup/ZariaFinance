package com.ngo.finance.voucher.contra.repository;

import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.contra.entity.ContraVoucher;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ContraVoucherRepository extends VoucherTableRepository<ContraVoucher> {

    @Override
    @Query("SELECT DISTINCT v FROM ContraVoucher v LEFT JOIN FETCH v.lines")
    List<ContraVoucher> findAllWithLines();

    /** Lines go with their voucher (ON DELETE CASCADE). */
    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM contra_voucher", nativeQuery = true)
    int deleteEverything();

    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM contra_voucher WHERE sample", nativeQuery = true)
    int deleteSamples();
}
