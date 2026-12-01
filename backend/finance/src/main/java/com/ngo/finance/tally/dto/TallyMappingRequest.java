package com.ngo.finance.tally.dto;

import com.ngo.finance.tally.enums.TallyMappingKind;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** PUT /api/v1/tally-mappings — saves the mapping for one Tally name and kind (creates or replaces it). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TallyMappingRequest {

    @NotBlank(message = "Tally name is required")
    @Size(max = 255)
    private String tallyName;

    @NotNull(message = "Kind is required")
    private TallyMappingKind kind;

    private Boolean ignored;

    @Size(max = 20)
    private String payeeCategory;
    @Size(max = 50)
    private String payeeCode;
    @Size(max = 255)
    private String paymentGroup;
    @Size(max = 255)
    private String ledger;
    @Size(max = 100)
    private String outflowLineId;
    @Size(max = 255)
    private String paidVia;
    @Size(max = 50)
    private String bankAccount;
    @Size(max = 50)
    private String donorCode;
    @Size(max = 50)
    private String fundProfileCode;
    @Size(max = 60)
    private String trancheCode;
    @Size(max = 2)
    private String book;

    /** Who saved it — shown as "updated by". */
    @Size(max = 255)
    private String actor;
}
