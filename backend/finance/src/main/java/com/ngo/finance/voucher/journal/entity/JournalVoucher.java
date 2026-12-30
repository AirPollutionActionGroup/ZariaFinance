package com.ngo.finance.voucher.journal.entity;

import jakarta.persistence.Enumerated;
import jakarta.persistence.EnumType;
import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.voucher.common.entity.BaseVoucher;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import org.hibernate.annotations.BatchSize;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Journal voucher (JV): no cash or bank account. Each entry (journal_voucher_entry) has its donor / fund;
 * the lines say which entry they belong to.
 */
@Entity
@Table(name = "journal_voucher")
@Getter
@Setter
@NoArgsConstructor
public class JournalVoucher extends BaseVoucher {

    @Column(name = "book", nullable = false, length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    /** The journal's entries, each with its donor / fund; a line's entry number points at one. */
    @OneToMany(mappedBy = "voucher", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("entryNo")
    @BatchSize(size = 100)
    private List<JournalVoucherEntry> entries = new ArrayList<>();

    @OneToMany(mappedBy = "voucher", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    private List<JournalVoucherLine> lines = new ArrayList<>();
}
