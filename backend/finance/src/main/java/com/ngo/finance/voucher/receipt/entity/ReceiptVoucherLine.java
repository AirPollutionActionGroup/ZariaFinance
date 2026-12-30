package com.ngo.finance.voucher.receipt.entity;

import com.ngo.finance.voucher.common.entity.BaseVoucherLine;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A line of a receipt voucher: a ledger and an amount (credited). */
@Entity
@Table(name = "receipt_voucher_line")
@Getter
@Setter
@NoArgsConstructor
public class ReceiptVoucherLine extends BaseVoucherLine {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "voucher_id", nullable = false)
    private ReceiptVoucher voucher;
}
