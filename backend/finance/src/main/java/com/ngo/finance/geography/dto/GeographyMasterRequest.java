package com.ngo.finance.geography.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Create / edit a country, state, district or city. {@code parentId} is the
 * country of a state, the state of a district, the district of a city.
 * {@code code} may be left blank: a country or state gets one from its name
 * (FR, TN), a district or city the next free one under its parent (MH-003).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GeographyMasterRequest {

    @NotBlank(message = "Name is required")
    @Size(max = 255)
    private String name;

    @Size(max = 10, message = "Code can be at most 10 characters")
    private String code;

    private Long parentId;

    /** Create only; status changes afterwards go through activate / deactivate. Null = active. */
    private Boolean active;

    @Size(max = 255)
    private String actor;
}
