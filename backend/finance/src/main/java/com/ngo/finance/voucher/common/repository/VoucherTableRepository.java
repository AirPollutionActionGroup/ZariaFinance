package com.ngo.finance.voucher.common.repository;

import com.ngo.finance.voucher.common.entity.BaseVoucher;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.NoRepositoryBean;

/** What each voucher type's repository offers; each declares the queries for its own table. */
@NoRepositoryBean
public interface VoucherTableRepository<E extends BaseVoucher> extends JpaRepository<E, Long> {

    /** Every voucher of the type with its lines. */
    List<E> findAllWithLines();

    /** Delete every voucher of the type (lines go with them) → how many. */
    int deleteEverything();

    /** Delete the type's sample vouchers → how many. */
    int deleteSamples();
}
