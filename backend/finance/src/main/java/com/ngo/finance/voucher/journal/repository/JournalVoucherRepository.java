package com.ngo.finance.voucher.journal.repository;

import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.journal.entity.JournalVoucher;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface JournalVoucherRepository extends VoucherTableRepository<JournalVoucher> {

    @Override
    @Query("SELECT DISTINCT v FROM JournalVoucher v LEFT JOIN FETCH v.lines")
    List<JournalVoucher> findAllWithLines();

    /** Lines go with their voucher (ON DELETE CASCADE). */
    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM journal_voucher", nativeQuery = true)
    int deleteEverything();

    @Override
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM journal_voucher WHERE sample", nativeQuery = true)
    int deleteSamples();
}
