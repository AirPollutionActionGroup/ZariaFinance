package com.ngo.finance.paymentMaster.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.common.enums.ContributionType;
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
 * A group in the chart of accounts. A user group belongs to one book (LC or
 * FC);
 * a built-in group has no book and sits in both. A primary group (no parent)
 * has a nature; a sub-group takes its primary group's.
 */
@Entity
@Table(name = "account_group")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AccountGroup extends AuditEntity {

    @Column(nullable = false)
    private String name;

    @Column(name = "parent_id")
    private Long parentId;

    @Column(length = 20)
    private String nature;

    @Column(name = "affects_gross_profit")
    private Boolean affectsGrossProfit;

    @Column(name = "book", length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    @Column(name = "built_in", nullable = false)
    private boolean builtIn;
}
