package com.ngo.finance.masters.releasecriteriontype.dto;

import com.ngo.finance.masters.releasecriteriontype.enums.CriterionForm;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Create / update a release criterion type. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReleaseCriterionTypeRequest {

    @NotBlank(message = "Name is required")
    @Size(max = 255, message = "Name can be at most 255 characters")
    private String name;

    @Size(max = 500, message = "Description can be at most 500 characters")
    private String description;

    /** The extra fields it asks for. A system type keeps its own. */
    @NotNull(message = "Form is required")
    private CriterionForm form;

    /** Whether a reminder may be set on it; null means no. */
    private Boolean needsReminder;

    /** Position in the list; null puts a new type last and leaves an existing one where it is. */
    @Min(value = 0, message = "Order can't be negative")
    @Max(value = 100000, message = "Order is too large")
    private Integer sortOrder;

    /** Defaults to active when omitted on create; on update, null leaves it unchanged. */
    private Boolean status;
}
