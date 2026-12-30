package com.ngo.finance.voucher.journal.entity;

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

/** A journal line: a debit or a credit. lineId stays across edits, so payments can pay against it. */
@Entity
@Table(name = "journal_voucher_line")
@Getter
@Setter
@NoArgsConstructor
public class JournalVoucherLine extends BaseVoucherLine {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "voucher_id", nullable = false)
    private JournalVoucher voucher;

    @Column(name = "line_id", nullable = false, length = 40)
    private String lineId;

    @Column(nullable = false)
    private int entry;

    @Column(nullable = false, length = 2)
    private String side;
}
