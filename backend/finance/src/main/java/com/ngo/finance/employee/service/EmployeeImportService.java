package com.ngo.finance.employee.service;

import com.ngo.finance.geography.entity.CityMaster;
import com.ngo.finance.geography.entity.StateMaster;
import com.ngo.finance.geography.repository.CityRepository;
import com.ngo.finance.geography.repository.StateRepository;
import com.ngo.finance.employee.EmployeeStatuses;
import com.ngo.finance.employee.dto.request.CreateEmployeeRequest;
import com.ngo.finance.employee.dto.request.EmployeeImportRequest;
import com.ngo.finance.employee.dto.request.EmployeeImportRequest.Row;
import com.ngo.finance.employee.dto.response.EmployeeImportResponse;
import com.ngo.finance.employee.dto.response.EmployeeImportResponse.RowResult;
import com.ngo.finance.employee.dto.response.EmployeeResponse;
import com.ngo.finance.employee.entity.Employee;
import com.ngo.finance.employee.repository.EmployeeRepository;
import com.ngo.finance.masters.department.entity.Department;
import com.ngo.finance.masters.department.repository.DepartmentRepository;
import com.ngo.finance.masters.designation.entity.Designation;
import com.ngo.finance.masters.designation.repository.DesignationRepository;
import com.ngo.finance.common.enums.ImportRowStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Employees from a CSV file. Every row is checked the way the Add Employee
 * form and EmployeeService check it — department and designation exist and
 * match, the state and city exist, dates, CTC, Yes/No answers, PAN, IFSC and
 * account number are valid — and reported per row. Valid rows are saved
 * through EmployeeService, in one transaction.
 *
 * An Emp ID already used (or twice in the file) is an error; the same name or
 * PAN as another employee is a possible duplicate, saved only when the user
 * ticks it.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmployeeImportService {

    private static final List<DateTimeFormatter> DATE_FORMATS = List.of(
            DateTimeFormatter.ISO_LOCAL_DATE,
            DateTimeFormatter.ofPattern("dd-MM-yyyy"),
            DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    private static final Pattern PAN = Pattern.compile("[A-Z]{5}[0-9]{4}[A-Z]");
    private static final Pattern IFSC = Pattern.compile("[A-Z]{4}0[A-Z0-9]{6}");
    private static final Pattern ACCOUNT = Pattern.compile("[0-9]{9,18}");
    private static final List<String> STATUSES = List.of(EmployeeStatuses.PATTERN.split("\\|"));

    private final EmployeeService employeeService;
    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
    private final DesignationRepository designationRepository;
    private final StateRepository stateRepository;
    private final CityRepository cityRepository;

    /** Masters and existing employees, read once per import. */
    private final class Context {
        final List<Department> departments = departmentRepository.findAll();
        final List<Designation> designations = designationRepository.findAll();
        /** Active states, India's first so a name shared with another country resolves to India's. */
        final List<StateMaster> states = stateRepository.findByIsActive(true).stream()
                .sorted(Comparator.comparing((StateMaster s) -> !isIndia(s)))
                .toList();
        final Map<Long, List<CityMaster>> citiesByState = new HashMap<>();
        final Set<String> existingEmpIds = new HashSet<>();
        /** Normalised name → Emp ID, and PAN → Emp ID, of employees already saved. */
        final Map<String, String> existingNames = new HashMap<>();
        final Map<String, String> existingPans = new HashMap<>();

        Context() {
            for (Employee e : employeeRepository.findAll()) {
                existingEmpIds.add(e.getEmpId().trim().toUpperCase(Locale.ROOT));
                existingNames.putIfAbsent(norm(e.getName()), e.getEmpId());
                if (!blank(e.getPanNumber())) {
                    existingPans.putIfAbsent(e.getPanNumber().trim().toUpperCase(Locale.ROOT), e.getEmpId());
                }
            }
        }

        List<CityMaster> cities(Long stateId) {
            return citiesByState.computeIfAbsent(stateId, cityRepository::findActiveCitiesByStateId);
        }
    }

    private record Checked(RowResult result, CreateEmployeeRequest request) {
    }

    @Transactional
    public EmployeeImportResponse importEmployees(EmployeeImportRequest request) {
        Context ctx = new Context();
        Set<Integer> selected = request.isDryRun() || request.getSelected() == null ? null : new HashSet<>(request.getSelected());

        // Emp IDs in the file: each must appear once.
        Map<String, Integer> idsInFile = new HashMap<>();
        for (Row row : request.getRows()) {
            if (!blank(row.getEmpId())) {
                idsInFile.putIfAbsent(row.getEmpId().trim().toUpperCase(Locale.ROOT), row.getRowNumber());
            }
        }

        List<Checked> checked = new ArrayList<>();
        Map<String, Integer> namesInFile = new HashMap<>();
        Map<String, Integer> pansInFile = new HashMap<>();
        for (Row row : request.getRows()) {
            RowResult r = RowResult.builder().rowNumber(row.getRowNumber()).build();
            List<String> errors = r.getErrors();

            String empId = trim(row.getEmpId());
            if (empId == null) {
                errors.add("emp_id is required, e.g. EMP-014");
            } else {
                String key = empId.toUpperCase(Locale.ROOT);
                if (empId.length() > 20) {
                    errors.add("emp_id is longer than 20 characters");
                } else if (ctx.existingEmpIds.contains(key)) {
                    errors.add("emp_id " + empId + " is already used by another employee");
                } else if (!Objects.equals(idsInFile.get(key), row.getRowNumber())) {
                    errors.add("emp_id " + empId + " is also on row " + idsInFile.get(key) + " of this file");
                }
            }
            r.setEmpId(empId);

            CreateEmployeeRequest employee = check(row, empId, r, ctx);

            // Same name or PAN as a saved employee, or an earlier row → a possible duplicate.
            if (errors.isEmpty() && employee != null) {
                String name = norm(employee.getName());
                Integer earlierName = namesInFile.putIfAbsent(name, row.getRowNumber());
                if (ctx.existingNames.containsKey(name)) {
                    r.getWarnings().add("Possible duplicate: " + ctx.existingNames.get(name) + " has the same name");
                } else if (earlierName != null) {
                    r.getWarnings().add("Possible duplicate: row " + earlierName + " of this file has the same name");
                }
                String pan = employee.getPanNumber();
                if (pan != null) {
                    Integer earlierPan = pansInFile.putIfAbsent(pan, row.getRowNumber());
                    if (ctx.existingPans.containsKey(pan)) {
                        r.getWarnings().add("Possible duplicate: PAN " + pan + " is already on " + ctx.existingPans.get(pan));
                    } else if (earlierPan != null) {
                        r.getWarnings().add("Possible duplicate: PAN " + pan + " is also on row " + earlierPan + " of this file");
                    }
                }
                r.setDuplicate(!r.getWarnings().isEmpty());
            }
            r.setStatus(!errors.isEmpty() ? ImportRowStatus.ERROR : !r.getWarnings().isEmpty() ? ImportRowStatus.WARNING : ImportRowStatus.READY);
            checked.add(new Checked(r, errors.isEmpty() ? employee : null));
        }

        int created = 0;
        if (!request.isDryRun()) {
            for (Checked c : checked) {
                RowResult r = c.result();
                if (r.getStatus() == ImportRowStatus.ERROR) {
                    continue;
                }
                boolean wanted = selected != null ? selected.contains(r.getRowNumber()) : !r.isDuplicate();
                if (!wanted) {
                    r.setStatus(ImportRowStatus.SKIPPED);
                    continue;
                }
                EmployeeResponse saved = employeeService.createEmployee(c.request());
                r.setEmployeeId(saved.getId());
                r.setStatus(ImportRowStatus.IMPORTED);
                created++;
            }
            log.info("Employee import: {} of {} rows imported", created, checked.size());
        }

        return EmployeeImportResponse.builder()
                .dryRun(request.isDryRun())
                .createdCount(created)
                .rows(checked.stream().map(Checked::result).toList())
                .build();
    }

    // ── One row ───────────────────────────────────────────────────────────────

    private CreateEmployeeRequest check(Row row, String empId, RowResult r, Context ctx) {
        List<String> errors = r.getErrors();

        String name = trim(row.getName());
        if (name == null) {
            errors.add("name is required");
        } else if (name.length() > 255) {
            errors.add("name is longer than 255 characters");
        }
        r.setName(name);

        // Department, then a designation of that department.
        Department department = null;
        if (blank(row.getDepartment())) {
            errors.add("department is required (" + String.join(", ", activeDepartments(ctx)) + ")");
        } else {
            String d = row.getDepartment().trim();
            department = ctx.departments.stream().filter(x -> x.getName().equalsIgnoreCase(d)).findFirst().orElse(null);
            if (department == null || Boolean.FALSE.equals(department.getStatus())) {
                errors.add("department \"" + d + "\" is not an active department (" + String.join(", ", activeDepartments(ctx)) + ")");
                department = null;
            } else {
                r.setDepartment(department.getName());
            }
        }
        Designation designation = null;
        if (blank(row.getDesignation())) {
            errors.add("designation is required");
        } else if (department != null) {
            String g = row.getDesignation().trim();
            Long departmentId = department.getId();
            List<Designation> ofDepartment = ctx.designations.stream()
                    .filter(x -> departmentId.equals(x.getDepartmentId()) && !Boolean.FALSE.equals(x.getStatus()))
                    .toList();
            designation = ofDepartment.stream().filter(x -> x.getName().equalsIgnoreCase(g)).findFirst().orElse(null);
            if (designation == null) {
                errors.add("designation \"" + g + "\" is not in " + department.getName()
                        + (ofDepartment.isEmpty() ? "" : " (" + String.join(", ", ofDepartment.stream().map(Designation::getName).toList()) + ")"));
            } else {
                r.setDesignation(designation.getName());
            }
        }

        String bucket = oneOf("bucket", row.getBucket(), List.of("Admin", "Project"), true, errors);
        String employmentType = oneOf("employment_type", row.getEmploymentType(), List.of("Permanent", "Contract"), true, errors);
        if (bucket != null || employmentType != null) {
            r.setBucketType(String.join(" · ", Arrays.asList(bucket, employmentType).stream().filter(Objects::nonNull).toList()));
        }

        // State (one, by name or code), and a city of that state.
        StateMaster state = null;
        CityMaster city = null;
        if (blank(row.getState())) {
            errors.add("state is required, e.g. Maharashtra");
        } else {
            String s = row.getState().trim();
            state = ctx.states.stream()
                    .filter(x -> x.getStateName().equalsIgnoreCase(s) || s.equalsIgnoreCase(x.getStateCode()))
                    .findFirst().orElse(null);
            if (state == null) {
                errors.add("state \"" + s + "\" is not a state");
            }
        }
        if (!blank(row.getCity()) && state != null) {
            String c = row.getCity().trim();
            city = ctx.cities(state.getId()).stream().filter(x -> x.getCityName().equalsIgnoreCase(c)).findFirst().orElse(null);
            if (city == null) {
                errors.add("city \"" + c + "\" is not a city of " + state.getStateName());
            }
        }
        if (state != null) {
            r.setLocation(state.getStateName() + (city != null ? " · " + city.getCityName() : ""));
        }

        LocalDate joining = parseDate("joining_date", row.getJoiningDate(), true, errors);
        LocalDate exit = parseDate("exit_date", row.getExitDate(), false, errors);
        if (joining != null && exit != null && exit.isBefore(joining)) {
            errors.add("exit_date can't be before joining_date");
        }

        BigDecimal ctc = null;
        if (blank(row.getAnnualCtc())) {
            errors.add("annual_ctc is required");
        } else {
            String cleaned = row.getAnnualCtc().trim().replace(",", "").replace("₹", "").replace(" ", "");
            try {
                ctc = new BigDecimal(cleaned);
                if (ctc.signum() <= 0) {
                    errors.add("annual_ctc must be more than zero");
                    ctc = null;
                }
            } catch (NumberFormatException e) {
                errors.add("annual_ctc \"" + row.getAnnualCtc().trim() + "\" isn't a number");
            }
        }
        r.setAnnualCtc(ctc);

        // PF / ESI / gratuity: Yes or No; blank means No.
        String pf = oneOf("pf", defaultNo(row.getPf()), List.of("Yes", "No"), true, errors);
        String esi = oneOf("esi", defaultNo(row.getEsi()), List.of("Yes", "No"), true, errors);
        String gratuity = oneOf("gratuity", defaultNo(row.getGratuity()), List.of("Yes", "No"), true, errors);

        String status = blank(row.getStatus()) ? EmployeeStatuses.ACTIVE : matchStatus(row.getStatus());
        if (status == null) {
            errors.add("status \"" + row.getStatus().trim() + "\" must be one of: " + String.join(", ", STATUSES));
        }

        // PAN and salary account — optional, checked when given.
        String pan = upper(row.getPanNumber());
        if (pan != null && !PAN.matcher(pan).matches()) {
            errors.add("pan_number \"" + pan + "\" isn't a valid PAN (e.g. ABCDE1234F)");
        }
        String accountType = blank(row.getAccountType()) ? null
                : oneOf("account_type", row.getAccountType(), List.of("Savings", "Current", "Salary"), false, errors);
        String accountNumber = trim(row.getAccountNumber());
        if (accountNumber != null) {
            accountNumber = accountNumber.replace(" ", "");
            if (!ACCOUNT.matcher(accountNumber).matches()) {
                errors.add("account_number must be 9 to 18 digits");
            }
        }
        String ifsc = upper(row.getIfscCode());
        if (ifsc != null && !IFSC.matcher(ifsc).matches()) {
            errors.add("ifsc_code \"" + ifsc + "\" isn't a valid IFSC (e.g. HDFC0000123)");
        }
        maxLength("account_holder_name", row.getAccountHolderName(), 255, errors);
        maxLength("bank_name", row.getBankName(), 255, errors);
        maxLength("branch_name", row.getBranchName(), 255, errors);

        if (!errors.isEmpty()) {
            return null;
        }
        return CreateEmployeeRequest.builder()
                .empId(empId)
                .name(name)
                .departmentId(department.getId())
                .designationId(designation.getId())
                .bucket(bucket)
                .employmentType(employmentType)
                .stateIds(List.of(state.getId()))
                .cityIds(city == null ? List.of() : List.of(city.getId()))
                .joiningDate(joining)
                .exitDate(exit)
                .annualCtc(ctc)
                .pf(pf)
                .esi(esi)
                .gratuity(gratuity)
                .status(status)
                .remark(trim(row.getRemark()))
                .panNumber(pan)
                .accountHolderName(trim(row.getAccountHolderName()))
                .bankName(trim(row.getBankName()))
                .accountType(accountType)
                .accountNumber(accountNumber)
                .ifscCode(ifsc)
                .branchName(trim(row.getBranchName()))
                .build();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** The allowed value the text matches, ignoring case; reports and returns null otherwise. */
    private static String oneOf(String column, String raw, List<String> allowed, boolean required, List<String> errors) {
        if (blank(raw)) {
            if (required) {
                errors.add(column + " is required (" + String.join(" or ", allowed) + ")");
            }
            return null;
        }
        String v = raw.trim();
        return allowed.stream().filter(a -> a.equalsIgnoreCase(v)).findFirst().orElseGet(() -> {
            errors.add(column + " \"" + v + "\" must be " + String.join(" or ", allowed));
            return null;
        });
    }

    /** "inactive - resigned", "Inactive – Resigned" and "INACTIVE-RESIGNED" all match. */
    private static String matchStatus(String raw) {
        String key = letters(raw);
        return STATUSES.stream().filter(s -> letters(s).equals(key)).findFirst().orElse(null);
    }

    private static LocalDate parseDate(String column, String raw, boolean required, List<String> errors) {
        if (blank(raw)) {
            if (required) {
                errors.add(column + " is required");
            }
            return null;
        }
        for (DateTimeFormatter f : DATE_FORMATS) {
            try {
                return LocalDate.parse(raw.trim(), f);
            } catch (DateTimeParseException ignored) {
                // try the next format
            }
        }
        errors.add(column + " \"" + raw.trim() + "\" isn't a date — use YYYY-MM-DD or DD-MM-YYYY");
        return null;
    }

    private static List<String> activeDepartments(Context ctx) {
        return ctx.departments.stream().filter(d -> !Boolean.FALSE.equals(d.getStatus())).map(Department::getName).toList();
    }

    private static boolean isIndia(StateMaster s) {
        return s.getCountry() != null && "India".equalsIgnoreCase(s.getCountry().getCountryName());
    }

    private static void maxLength(String column, String value, int max, List<String> errors) {
        if (value != null && value.trim().length() > max) {
            errors.add(column + " is longer than " + max + " characters");
        }
    }

    private static String defaultNo(String raw) {
        return blank(raw) ? "No" : raw;
    }

    /** Lower-case letters and digits only. */
    private static String letters(String text) {
        return text == null ? "" : text.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static String upper(String s) {
        return blank(s) ? null : s.trim().toUpperCase(Locale.ROOT);
    }

    private static String trim(String s) {
        return blank(s) ? null : s.trim();
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
