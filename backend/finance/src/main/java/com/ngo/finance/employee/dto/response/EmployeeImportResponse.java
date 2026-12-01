package com.ngo.finance.employee.dto.response;

import com.ngo.finance.transaction.dto.response.CreditNoteImportResponse;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** What happened to each row of an employee import (or would happen, on a dry run). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmployeeImportResponse {

    private boolean dryRun;

    private int createdCount;

    @Builder.Default
    private List<RowResult> rows = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RowResult {
        private int rowNumber;
        /** Same statuses as the other imports: READY, WARNING, ERROR, IMPORTED, SKIPPED. */
        private CreditNoteImportResponse.Status status;
        @Builder.Default
        private List<String> errors = new ArrayList<>();
        @Builder.Default
        private List<String> warnings = new ArrayList<>();
        /** Same name or PAN as an existing employee, or an earlier row in the file. */
        private boolean duplicate;

        // What the row resolved to (as far as it could be read).
        private String empId;
        private String name;
        private String department;
        private String designation;
        /** "Admin · Permanent". */
        private String bucketType;
        /** "Maharashtra · Mumbai". */
        private String location;
        private BigDecimal annualCtc;
        /** Set once imported. */
        private Long employeeId;
    }
}
