package com.ngo.finance.employee.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Employees from a CSV file, already split into rows by the browser. Values
 * stay text so each one can be checked and reported against its row; masters
 * (department, designation, state, city) are matched by name.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmployeeImportRequest {

    /** true: check every row and report, save nothing. false: save the selected rows. */
    private boolean dryRun;

    private String actor;

    /** Row numbers to import (dryRun false). Null means every row without an error that isn't a possible duplicate. */
    private List<Integer> selected;

    @NotNull(message = "No rows to import")
    @Size(min = 1, max = 500, message = "A file can have 1 to 500 rows")
    @Valid
    @Builder.Default
    private List<Row> rows = new ArrayList<>();

    /** One CSV row, as text. Column names follow the template. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Row {
        private int rowNumber;
        private String empId;
        private String name;
        private String department;
        private String designation;
        private String bucket;
        private String employmentType;
        private String state;
        private String city;
        private String joiningDate;
        private String exitDate;
        private String annualCtc;
        private String pf;
        private String esi;
        private String gratuity;
        private String status;
        private String panNumber;
        private String accountHolderName;
        private String bankName;
        private String accountType;
        private String accountNumber;
        private String ifscCode;
        private String branchName;
        private String remark;
    }
}
