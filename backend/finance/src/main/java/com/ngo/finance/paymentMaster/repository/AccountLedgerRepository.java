package com.ngo.finance.paymentMaster.repository;

import com.ngo.finance.paymentMaster.entity.AccountLedger;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AccountLedgerRepository extends JpaRepository<AccountLedger, Long> {

    /** Every ledger a voucher (cancelled ones too) refers to: its cash / bank account or a line. */
    @Query(value = "SELECT account_id FROM receipt_voucher UNION SELECT account_id FROM payment_voucher "
            + "UNION SELECT account_id FROM contra_voucher "
            + "UNION SELECT ledger_id FROM receipt_voucher_line UNION SELECT ledger_id FROM payment_voucher_line "
            + "UNION SELECT ledger_id FROM contra_voucher_line UNION SELECT ledger_id FROM journal_voucher_line", nativeQuery = true)
    List<Long> findUsedLedgerIds();
}
