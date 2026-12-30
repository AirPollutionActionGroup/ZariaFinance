package com.ngo.finance.funding.entity;

import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.common.enums.FundClass;
import com.ngo.finance.funding.enums.ReportingFrequency;
import com.ngo.finance.programme.entity.Programme;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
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
 * NOTE: {@code fundClassCode} (A/B/C) is the restriction class and is distinct
 * from {@link DonorMaster#getFundClass()} (the DOMESTIC/CORPORATE/...
 * typology).
 */
@Entity
@Table(name = "donor_fund_profile")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(exclude = { "donor", "programme", "geographies", "utilisationRules",
        "disbursementRules" }, callSuper = true)
@ToString(exclude = { "donor", "programme", "geographies", "utilisationRules", "disbursementRules" })
public class DonorFundProfile extends AuditEntity {

    /** System-generated FPFC-2627-001 / FPLC-2627-002 (see ProfileCodes); assigned once on create and never changed. */
    @Column(name = "profile_code", length = 30, nullable = false, unique = true, updatable = false)
    private String profileCode;

    @ManyToOne
    @JoinColumn(name = "donor_id", nullable = false, foreignKey = @ForeignKey(name = "fk_profile_donor"))
    private DonorMaster donor;

    @Column(name = "fund_mode", length = 30)
    @Enumerated(EnumType.STRING)
    private FundMode fundMode;

    @Column(name = "fund_class", length = 30)
    @Enumerated(EnumType.STRING)
    private FundClass fundClass;

    @Column(name = "reporting_frequency", length = 30)
    @Enumerated(EnumType.STRING)
    private ReportingFrequency reportingFrequency;

    @Column(columnDefinition = "TEXT")
    private String purpose;

    @ManyToOne
    @JoinColumn(name = "programme_id", foreignKey = @ForeignKey(name = "fk_profile_programme"))
    private Programme programme;

    @Column(name = "programme_tied")
    @Builder.Default
    private Boolean programmeTied = false;

    @Column(name = "movement_allowed")
    @Builder.Default
    private Boolean movementAllowed = false;

    @Column(name = "explanation_required")
    @Builder.Default
    private Boolean explanationRequired = false;

    @Column(name = "onboarding_complete")
    @Builder.Default
    private Boolean onboardingComplete = false;

    /** Last tranche number handed out (codes {profileCode}-T{n}); never decreases, so numbers aren't reused. */
    @Column(name = "tranche_seq", nullable = false)
    @Builder.Default
    private Integer trancheSeq = 0;

    /** The signed agreement, on this same row; null until one is recorded ("Terms only"). */
    @Embedded
    private Agreement agreement;

    @OneToMany(mappedBy = "fundProfile", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<SpendableGeography> geographies = new ArrayList<>();

    @OneToMany(mappedBy = "fundProfile", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<DonorUtilisationRule> utilisationRules = new ArrayList<>();

    @OneToMany(mappedBy = "fundProfile", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<DonorDisbursementRule> disbursementRules = new ArrayList<>();

    /**
     * What the record commits: the payment schedule's total (first disbursement rule),
     * else — for older records with no schedule — the amount on the agreement.
     */
    public BigDecimal committedAmount() {
        BigDecimal scheduled = disbursementRules.stream()
                .findFirst()
                .map(DonorDisbursementRule::getTotalAmount)
                .orElse(null);
        if (scheduled != null) {
            return scheduled;
        }
        return agreement != null ? agreement.getAmount() : null;
    }

    /**
     * Gives every tranche that has no code yet the next one: {profileCode}-T{n}.
     * New tranches in one save are numbered by expected release date. Call once
     * the profile code is set.
     */
    public void assignTrancheCodes() {
        int seq = trancheSeq == null ? 0 : trancheSeq;
        List<DonorTrancheCriterion> uncoded = disbursementRules.stream()
                .flatMap(rule -> rule.getDonorTrancheCriteria().stream())
                .filter(t -> t.getTrancheCode() == null)
                .sorted(java.util.Comparator.comparing(DonorTrancheCriterion::getExpectedReleaseDate,
                        java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())))
                .toList();
        for (DonorTrancheCriterion tranche : uncoded) {
            tranche.setTrancheCode(profileCode + "-T" + (++seq));
        }
        trancheSeq = seq;
    }

}
