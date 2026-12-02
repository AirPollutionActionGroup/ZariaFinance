package com.ngo.finance.funding.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.funding.enums.RestrictionRuleType;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * Quantitative utilisation cap on a fund profile (workbook sheet 05) — e.g.
 * "Admin / Overhead cap" 5%, "Fundraising cost exclusion" 0%.
 */
@Entity
@Table(name = "donor_utilisation_rule")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(exclude = { "fundProfile", "lineLimits" }, callSuper = true)
@ToString(exclude = { "fundProfile", "lineLimits" })
public class DonorUtilisationRule extends AuditEntity {

    @ManyToOne
    @JoinColumn(name = "fund_profile_id", nullable = false, foreignKey = @ForeignKey(name = "fk_util_profile"))
    private DonorFundProfile fundProfile;

    @Column(name = "rule_type", length = 50)
    @Enumerated(EnumType.STRING)
    private RestrictionRuleType ruleType;

    @Column(name = "other_rule_type", nullable = false, length = 50)
    private String otherRuleType;

    @Column(name = "limit_percentage", precision = 5, scale = 2)
    private BigDecimal limitPercentage;

    @Column(columnDefinition = "TEXT")
    private String description;

    /** BUDGET_LINE only: each budget line's limit per financial year. */
    @OneToMany(mappedBy = "rule", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<UtilisationRuleLineLimit> lineLimits = new ArrayList<>();
}
