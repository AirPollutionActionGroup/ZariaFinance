package com.ngo.finance.funding.entity;

import java.time.LocalDate;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.funding.enums.RepeatReminder;
import com.ngo.finance.funding.enums.TriggerBasis;
import com.ngo.finance.masters.designation.entity.Designation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import jakarta.persistence.Table;

@Entity
@Table(name = "donor_release_criteria")
@Getter
@Setter
@NoArgsConstructor
public class DonorReleaseCriteria extends AuditEntity {

    @ManyToOne
    @JoinColumn(name = "tranche_criterion_id", nullable = false, foreignKey = @ForeignKey(name = "fk_release_criteria_tranche_criterion"))
    private DonorTrancheCriterion donorTrancheCriterion;

    /** The release criterion type's code (Masters → Release criteria), e.g. ON_SIGNING. */
    @Column(name = "release_criteria", columnDefinition = "TEXT")
    private String releaseCriteria;

    @Column(name = "release_date")
    private LocalDate releaseDate;

    @Column(name = "utilisation_percentage")
    private Double utilisationPercentage;

    @Column(name = "trigger_basis", length = 50)
    @Enumerated(EnumType.STRING)
    private TriggerBasis triggerBasis;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "milestone_name", length = 100)
    private String milestoneName;

    @ManyToOne
    @JoinColumn(name = "verification_designation_id",
            foreignKey = @ForeignKey(name = "fk_release_criteria_verification_designation"))
    private Designation verificationSignOffRole;

    @Column(name = "other_verification_sign_off_role", length = 100)
    private String otherVerificationSignOffRole;

    @Column(name = "trigger_date")
    private LocalDate targetDate;

    @Column(name = "remind_someone")
    private Boolean remindSomeone = false;

    @ManyToOne
    @JoinColumn(name = "responsible_designation_id",
            foreignKey = @ForeignKey(name = "fk_release_criteria_responsible_designation"))
    private Designation responsibleRole;

    @Column(name = "other_responsible_role", length = 100)
    private String otherResponsibleRole;

    @Column(name = "reminder_lead_time")
    private Integer reminderLeadTime;

    @Column(name = "repeat_reminder", length = 50)
    @Enumerated(EnumType.STRING)
    private RepeatReminder repeatReminder;

    @Column(name = "escalate_to_deputy")
    private Boolean escalateToDeputy = false;

}
