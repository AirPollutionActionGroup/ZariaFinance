package com.ngo.finance.voucher.contra.entity;

import com.ngo.finance.voucher.common.entity.BaseVoucherLine;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A line of a contra voucher: a ledger and an amount (the account money moves to, debited). */
@Entity
@Table(name = "contra_voucher_line")
@Getter
@Setter
@NoArgsConstructor
public class ContraVoucherLine extends BaseVoucherLine {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "voucher_id", nullable = false)
    private ContraVoucher voucher;
}
