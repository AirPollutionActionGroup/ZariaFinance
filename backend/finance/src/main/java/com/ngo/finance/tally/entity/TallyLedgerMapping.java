package com.ngo.finance.tally.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.tally.enums.TallyMappingKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * What a Tally ledger or cost centre stands for in Zariya — used by Tally Import
 * to fill debit / credit note import rows. Values are the text the note import
 * CSVs take (codes and names); the note import checks them.
 */
@Entity
@Table(name = "tally_ledger_mapping")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TallyLedgerMapping extends AuditEntity {

    /** The ledger / cost centre name as Tally exports it. One mapping per name and kind (any case). */
    @Column(nullable = false, length = 255)
    private String tallyName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private TallyMappingKind kind;

    /** Lines on this ledger are left out of the note (TDS, bank charges, round-off …). */
    @Column(nullable = false)
    @Builder.Default
    private Boolean ignored = false;

    @Column(length = 20)
    private String payeeCategory;

    @Column(length = 50)
    private String payeeCode;

    @Column(length = 255)
    private String paymentGroup;

    @Column(length = 255)
    private String ledger;

    @Column(length = 100)
    private String outflowLineId;

    @Column(length = 255)
    private String paidVia;

    @Column(length = 50)
    private String bankAccount;

    @Column(length = 50)
    private String donorCode;

    @Column(length = 50)
    private String fundProfileCode;

    @Column(length = 60)
    private String trancheCode;

    @Column(length = 2)
    private String book;
}
