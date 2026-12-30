package com.ngo.finance.voucher.payment.entity;

import com.ngo.finance.voucher.common.entity.BaseVoucherLine;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A payment line (a debit). It either pays a journal's payable line (against_*, the journal's
 * number / entry / funding kept for display) or carries its own cost centre (funding, JSON).
 */
@Entity
@Table(name = "payment_voucher_line")
@Getter
@Setter
@NoArgsConstructor
public class PaymentVoucherLine extends BaseVoucherLine {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "voucher_id", nullable = false)
    private PaymentVoucher voucher;

    @Column(columnDefinition = "TEXT")
    private String funding;

    @Column(name = "against_journal_id")
    private Long againstJournalId;

    @Column(name = "against_line_id", length = 40)
    private String againstLineId;

    @Column(name = "against_number", length = 30)
    private String againstNumber;

    @Column(name = "against_entry")
    private Integer againstEntry;

    @Column(name = "against_funding", columnDefinition = "TEXT")
    private String againstFunding;
}
