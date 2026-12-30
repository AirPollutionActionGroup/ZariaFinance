package com.ngo.finance.paymentMaster.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;

/**
 * One transaction-scoped lock for every write to the chart of accounts and the
 * vouchers. Names must be unique per book, voucher numbers run in order and a
 * journal line can't be paid twice over: each write checks against what is
 * saved, so writes take turns. Released when the transaction ends.
 */
@Component
public class AccountsLock {

    private static final long KEY = 7_151_001L;

    @PersistenceContext
    private EntityManager entityManager;

    public void acquire() {
        entityManager.createNativeQuery("SELECT 1 FROM (SELECT pg_advisory_xact_lock(" + KEY + ")) AS lock_taken")
                .getSingleResult();
    }
}
