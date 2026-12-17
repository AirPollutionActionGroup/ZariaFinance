package com.ngo.finance.masters.releasecriteriontype.dto;

import com.ngo.finance.masters.releasecriteriontype.entity.ReleaseCriterionType;
import java.time.LocalDateTime;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** A release criterion type as shown in Masters and on the funding form. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReleaseCriterionTypeResponse {

    private Long id;
    private String code;
    private String name;
    private String description;
    /** NONE | DATE | MILESTONE | THRESHOLD | DESCRIPTION. */
    private String form;
    private String formLabel;
    private boolean needsReminder;
    private int sortOrder;
    private boolean system;
    /** ACTIVE | INACTIVE, as on the other masters. */
    private String status;
    /** Release criteria that use this type. */
    private long usedCount;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static ReleaseCriterionTypeResponse of(ReleaseCriterionType entity, long usedCount) {
        return ReleaseCriterionTypeResponse.builder()
                .id(entity.getId())
                .code(entity.getCode())
                .name(entity.getName())
                .description(entity.getDescription())
                .form(entity.getForm().name())
                .formLabel(entity.getForm().getLabel())
                .needsReminder(Boolean.TRUE.equals(entity.getNeedsReminder()))
                .sortOrder(entity.getSortOrder() == null ? 0 : entity.getSortOrder())
                .system(Boolean.TRUE.equals(entity.getSystem()))
                .status(Boolean.TRUE.equals(entity.getStatus()) ? "ACTIVE" : "INACTIVE")
                .usedCount(usedCount)
                .createdAt(entity.getCreatedAt())
                .updatedAt(entity.getUpdatedAt())
                .build();
    }
}
