package com.ngo.finance.programme.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Edit a programme or project. The code and type stay as they were (a code is
 * PROG-/PRJ- by type, and projects hang off programmes); status has its own
 * endpoint. A project may move to another parent programme.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateProgrammeRequest {

    @NotBlank(message = "Programme name is required")
    @Size(max = 255, message = "Programme name must be at most 255 characters")
    private String programmeName;

    private String description;

    /** Projects only; ignored for a programme. */
    private Long parentProgrammeId;

    private LocalDate startDate;

    private LocalDate endDate;

    private List<Long> stateIds;

    private List<Long> cityIds;
}
