package com.ngo.finance.voucher.journal.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One entry of a journal: its number (0, 1, 2…, the same as journal_voucher_line.entry) and the
 * donor / fund it is for. Names are not kept here; they are read from donor_master and donor_fund_profile.
 */
@Entity
@Table(name = "journal_voucher_entry")
@Getter
@Setter
@NoArgsConstructor
public class JournalVoucherEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "voucher_id", nullable = false)
    private JournalVoucher voucher;

    @Column(name = "entry_no", nullable = false)
    private int entryNo;

    /** donor_master.id; null when the entry names no donor. */
    @Column(name = "donor_id")
    private Long donorId;

    /** donor_fund_profile.id; only set together with donorId. */
    @Column(name = "fund_id")
    private Long fundId;
}
