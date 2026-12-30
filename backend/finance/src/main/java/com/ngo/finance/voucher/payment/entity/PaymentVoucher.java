package com.ngo.finance.voucher.payment.entity;

import jakarta.persistence.Enumerated;
import jakarta.persistence.EnumType;
import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.voucher.common.entity.CashBankVoucher;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Payment voucher (PV): money out of a cash or bank account, in the LC or FC book. */
@Entity
@Table(name = "payment_voucher")
@Getter
@Setter
@NoArgsConstructor
public class PaymentVoucher extends CashBankVoucher {

    @Column(name = "book", nullable = false, length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    @OneToMany(mappedBy = "voucher", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    private List<PaymentVoucherLine> lines = new ArrayList<>();
}
