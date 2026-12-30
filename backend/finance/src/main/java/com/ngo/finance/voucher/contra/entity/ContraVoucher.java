package com.ngo.finance.voucher.contra.entity;

import com.ngo.finance.voucher.common.entity.CashBankVoucher;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Contra voucher (CV): money moved between cash and bank accounts. */
@Entity
@Table(name = "contra_voucher")
@Getter
@Setter
@NoArgsConstructor
public class ContraVoucher extends CashBankVoucher {

    @OneToMany(mappedBy = "voucher", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position")
    private List<ContraVoucherLine> lines = new ArrayList<>();
}
