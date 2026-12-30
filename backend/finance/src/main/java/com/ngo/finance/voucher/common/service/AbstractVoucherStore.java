package com.ngo.finance.voucher.common.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.entity.BaseVoucher;
import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import java.util.List;
import java.util.Optional;

/**
 * Reads and writes one type's voucher table and line table. A type says how its entity
 * maps to and from a VoucherView; the rest is the same for all.
 */
public abstract class AbstractVoucherStore<E extends BaseVoucher> implements VoucherStore {

    protected final VoucherMapping mapping;

    protected AbstractVoucherStore(VoucherMapping mapping) {
        this.mapping = mapping;
    }

    protected abstract VoucherTableRepository<E> repository();

    protected abstract E newEntity();

    /** Put the view's own fields and lines on the entity (its lines are empty). */
    protected abstract void fill(E entity, VoucherView voucher);

    protected abstract VoucherView view(E entity);

    @Override
    public List<VoucherView> findAll() {
        return repository().findAllWithLines().stream().map(this::view).toList();
    }

    @Override
    public Optional<VoucherView> findById(String id) {
        Long key = Chart.id(id);
        return key == null ? Optional.empty() : repository().findById(key).map(this::view);
    }

    @Override
    public VoucherView save(VoucherView voucher) {
        Long id = Chart.id(voucher.id());
        E entity = id == null ? null : repository().findById(id).orElse(null);
        if (entity == null) {
            entity = newEntity();
        } else {
            // Old lines go first, so a line keeping its id (a journal's) doesn't meet itself.
            entity.getLines().clear();
            repository().flush();
        }
        mapping.header(entity, voucher);
        fill(entity, voucher);
        // Flushed now, so a payment saved next can point at a journal saved just before.
        return view(repository().saveAndFlush(entity));
    }

    @Override
    public int deleteAll() {
        return repository().deleteEverything();
    }

    @Override
    public int deleteSamples() {
        return repository().deleteSamples();
    }
}
