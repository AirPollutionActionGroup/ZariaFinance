package com.ngo.finance.funding.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.financialYear.entity.FinancialYear;
import com.ngo.finance.masters.budgetcategory.entity.BudgetCategory;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * One budget line's limit for one financial year on a "Budget line" utilisation
 * rule — e.g. Personnel, FY 2025-26, up to 50% of the fund.
 */
@Entity
@Table(name = "utilisation_rule_line_limit")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(exclude = { "rule" }, callSuper = true)
@ToString(exclude = { "rule" })
public class UtilisationRuleLineLimit extends AuditEntity {

    @ManyToOne(optional = false)
    @JoinColumn(name = "rule_id", nullable = false)
    private DonorUtilisationRule rule;

    @ManyToOne(optional = false, fetch = FetchType.EAGER)
    @JoinColumn(name = "budget_category_id", nullable = false)
    private BudgetCategory budgetCategory;

    @ManyToOne(optional = false, fetch = FetchType.EAGER)
    @JoinColumn(name = "financial_year_id", nullable = false)
    private FinancialYear financialYear;

    @Column(name = "limit_percentage", nullable = false, precision = 5, scale = 2)
    private BigDecimal limitPercentage;
}
