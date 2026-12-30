package com.ngo.finance.voucher.common.entity;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import lombok.Getter;
import lombok.Setter;

/** A voucher that moves money in or out of one cash or bank account: receipt, payment, contra. */
@MappedSuperclass
@Getter
@Setter
public abstract class CashBankVoucher extends BaseVoucher {

    @Column(name = "account_id", nullable = false)
    private Long accountId;

    @Column(nullable = false, length = 20)
    private String mode;

    @Column(length = 100)
    private String reference;
}
