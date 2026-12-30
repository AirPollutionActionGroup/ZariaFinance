package com.ngo.finance.voucher.receipt.entity;

import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.voucher.common.entity.CashBankVoucher;
import jakarta.persistence.Column;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Receipt voucher (RV): money in to a cash or bank account, in the LC or FC book, optionally from a donor and one of its funds. */
@Entity
@Table(name = "receipt_voucher")
@Getter
@Setter
@NoArgsConstructor
public class ReceiptVoucher extends CashBankVoucher {

    /** LC or FC; the account, ledgers and donor are in this book. */
    @Column(name = "book", nullable = false, length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    /** donor_master.id; null when the receipt names no donor. */
    @Column(name = "donor_id")
    private Long donorId;

    /** donor_fund_profile.id; only set together with donorId. */
    @Column(name = "fund_id")
    private Long fundId;

    @OneToMany(mappedBy = "voucher", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    private List<ReceiptVoucherLine> lines = new ArrayList<>();
}
