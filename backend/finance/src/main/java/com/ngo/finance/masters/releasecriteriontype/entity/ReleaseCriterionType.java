package com.ngo.finance.masters.releasecriteriontype.entity;

import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.masters.releasecriteriontype.enums.CriterionForm;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;

/**
 * Release criterion type master — what must happen before a tranche is
 * released (On Signing, Fixed Date, Donor Approval, …). A criterion stores the
 * type's {@code code}, which never changes; the name, order and status can.
 */
@Entity
@Table(name = "release_criterion_type")
@Data
@EqualsAndHashCode(callSuper = false)
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReleaseCriterionType extends AuditEntity {

    /** Stable key saved on each criterion (e.g. ON_SIGNING). Set once, on create. */
    @Column(nullable = false, unique = true, columnDefinition = "TEXT", updatable = false)
    private String code;

    @Column(nullable = false, unique = true, length = 255)
    private String name;

    @Column(length = 500)
    private String description;

    /** The extra fields a criterion of this type asks for. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CriterionForm form;

    /** A person must act on it, so a reminder & escalation may be set. */
    @Column(name = "needs_reminder", nullable = false)
    @Builder.Default
    private Boolean needsReminder = false;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    /** Built in: can be renamed and reordered, but its form stays. */
    @Column(name = "is_system", nullable = false, updatable = false)
    @Builder.Default
    private Boolean system = false;

    @Column(nullable = false)
    @Builder.Default
    private Boolean status = true;
}
