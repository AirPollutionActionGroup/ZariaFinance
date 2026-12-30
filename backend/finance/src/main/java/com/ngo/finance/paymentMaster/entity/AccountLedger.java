package com.ngo.finance.paymentMaster.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.common.enums.ContributionType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A ledger in the chart of accounts, under a group. Bank fields are for ledgers
 * under Bank Accounts / Bank OD A/c, party fields for Sundry Debtors /
 * Creditors.
 * Only the built-in Profit &amp; Loss A/c has no group (and its own nature).
 */
@Entity
@Table(name = "account_ledger")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AccountLedger extends AuditEntity {

    @Column(nullable = false)
    private String name;

    @Column(name = "group_id")
    private Long groupId;

    @Column(length = 20)
    private String nature;

    @Column(name = "opening_balance", nullable = false, precision = 15, scale = 2)
    private BigDecimal openingBalance;

    @Column(name = "dr_cr", nullable = false, length = 2)
    private String drCr;

    @Column(name = "book", length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    @Column(name = "built_in", nullable = false)
    private boolean builtIn;

    @Column(name = "bank_holder")
    private String bankHolder;

    @Column(name = "bank_account_number", length = 30)
    private String bankAccountNumber;

    @Column(name = "bank_ifsc", length = 20)
    private String bankIfsc;

    @Column(name = "bank_branch")
    private String bankBranch;

    @Column(name = "party_gstin", length = 20)
    private String partyGstin;

    @Column(name = "party_pan", length = 20)
    private String partyPan;

    @Column(name = "party_bill_by_bill")
    private Boolean partyBillByBill;
}
