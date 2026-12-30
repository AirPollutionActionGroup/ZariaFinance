package com.ngo.finance.voucher.common.service;

import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.util.List;
import java.util.Optional;

/** One voucher type's tables, read and written as VoucherViews. */
public interface VoucherStore {

    List<VoucherView> findAll();

    Optional<VoucherView> findById(String id);

    /** Insert (no id: the database gives one), or replace the voucher with this id (its lines too) → as saved. */
    VoucherView save(VoucherView voucher);

    int deleteAll();

    int deleteSamples();
}
