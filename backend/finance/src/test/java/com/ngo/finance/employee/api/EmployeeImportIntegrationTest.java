package com.ngo.finance.employee.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ngo.finance.employee.dto.request.EmployeeImportRequest;
import com.ngo.finance.employee.dto.request.EmployeeImportRequest.Row;
import com.ngo.finance.employee.entity.Employee;
import com.ngo.finance.employee.repository.EmployeeRepository;
import com.ngo.finance.masters.department.entity.Department;
import com.ngo.finance.masters.department.repository.DepartmentRepository;
import com.ngo.finance.masters.designation.entity.Designation;
import com.ngo.finance.masters.designation.repository.DesignationRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** POST /api/v1/employees/import — rows checked like the Add Employee form, Emp IDs unique, duplicates guarded. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class EmployeeImportIntegrationTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private EmployeeRepository employeeRepository;
    @Autowired
    private DepartmentRepository departmentRepository;
    @Autowired
    private DesignationRepository designationRepository;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private String department;
    private String designation;

    /** A department and one of its designations, made here so the test doesn't depend on seed data. */
    @BeforeEach
    void masters() {
        Department d = new Department();
        d.setName("Import Test Dept");
        d.setStatus(true);
        d = departmentRepository.saveAndFlush(d);
        Designation g = new Designation();
        g.setName("Import Test Officer");
        g.setStatus(true);
        g.setDepartmentId(d.getId());
        designationRepository.saveAndFlush(g);
        department = d.getName();
        designation = g.getName();
    }

    private Row.RowBuilder row(int n, String empId, String name) {
        return Row.builder().rowNumber(n).empId(empId).name(name).department(department).designation(designation)
                .bucket("Admin").employmentType("Permanent").state("Maharashtra").joiningDate("01-04-2026").annualCtc("6,00,000");
    }

    private JsonNode send(boolean dryRun, List<Integer> selected, Row... rows) throws Exception {
        String body = mockMvc.perform(post("/api/v1/employees/import").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(EmployeeImportRequest.builder()
                                .dryRun(dryRun).actor("Importer").selected(selected).rows(List.of(rows)).build())))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private static JsonNode at(JsonNode res, int n) {
        return StreamSupport.stream(res.path("rows").spliterator(), false)
                .filter(r -> r.path("rowNumber").asInt() == n).findFirst().orElseThrow();
    }

    private static String errors(JsonNode row) {
        return row.path("errors").toString();
    }

    @Test
    void testDryRunResolvesRowsAndSavesNothing() throws Exception {
        long before = employeeRepository.count();
        JsonNode res = send(true, null,
                row(2, "IMP-001", "Imp Asha Rao").city("Mumbai").pf("yes").panNumber("abcde1234f").build(),
                row(3, "IMP-002", "Imp Ravi Kumar").bucket("project").employmentType("CONTRACT").build());

        assertThat(res.path("dryRun").asBoolean()).isTrue();
        assertThat(at(res, 2).path("status").asText()).isEqualTo("READY");
        assertThat(at(res, 2).path("location").asText()).isEqualTo("Maharashtra · Mumbai");
        assertThat(at(res, 2).path("annualCtc").decimalValue()).isEqualByComparingTo("600000");
        assertThat(at(res, 3).path("bucketType").asText()).isEqualTo("Project · Contract");
        assertThat(employeeRepository.count()).isEqualTo(before);
    }

    @Test
    void testEachKindOfErrorIsReportedOnItsRow() throws Exception {
        JsonNode res = send(true, null,
                row(2, "", "No Id").build(),
                row(3, "IMP-010", "Bad Dept").department("Nowhere").build(),
                row(4, "IMP-011", "Bad Desig").designation("Astronaut").build(),
                row(5, "IMP-012", "Bad Place").state("Atlantis").build(),
                row(6, "IMP-013", "Bad City").city("Gotham").build(),
                row(7, "IMP-014", "Bad Dates").joiningDate("31-31-2026").build(),
                row(8, "IMP-015", "Early Exit").exitDate("2026-01-01").build(),
                row(9, "IMP-016", "Bad Ctc").annualCtc("lots").build(),
                row(10, "IMP-017", "Bad Bank").panNumber("12345").ifscCode("XYZ").accountNumber("12").build(),
                row(11, "IMP-018", "Twice A").build(),
                row(12, "imp-018", "Twice B").build(),
                row(13, "IMP-019", "Bad Answers").pf("maybe").bucket("Field").status("Gone").build());

        assertThat(errors(at(res, 2))).contains("emp_id is required");
        assertThat(errors(at(res, 3))).contains("is not an active department");
        assertThat(errors(at(res, 4))).contains("designation \\\"Astronaut\\\" is not in Import Test Dept");
        assertThat(errors(at(res, 5))).contains("is not a state");
        assertThat(errors(at(res, 6))).contains("is not a city of Maharashtra");
        assertThat(errors(at(res, 7))).contains("isn't a date");
        assertThat(errors(at(res, 8))).contains("exit_date can't be before joining_date");
        assertThat(errors(at(res, 9))).contains("isn't a number");
        assertThat(errors(at(res, 10))).contains("isn't a valid PAN", "isn't a valid IFSC", "9 to 18 digits");
        assertThat(at(res, 11).path("status").asText()).isEqualTo("READY");
        assertThat(errors(at(res, 12))).contains("is also on row 11 of this file");
        assertThat(errors(at(res, 13))).contains("pf \\\"maybe\\\" must be Yes or No", "bucket", "status \\\"Gone\\\"");
    }

    @Test
    void testImportSavesRows_AndSameNameOrPanIsADuplicate() throws Exception {
        JsonNode saved = send(false, null,
                row(2, "IMP-100", "Imp Saved Person").city("Mumbai").panNumber("PQRSX1234Z").esi("Yes")
                        .accountNumber("123456789012").ifscCode("hdfc0000123").accountType("savings").build(),
                row(3, "IMP-101", "imp saved person").build());
        assertThat(saved.path("createdCount").asInt()).isEqualTo(1);
        assertThat(at(saved, 3).path("duplicate").asBoolean()).isTrue();
        assertThat(at(saved, 3).path("status").asText()).isEqualTo("SKIPPED");

        Employee e = employeeRepository.findById(at(saved, 2).path("employeeId").asLong()).orElseThrow();
        assertThat(e.getEmpId()).isEqualTo("IMP-100");
        assertThat(e.getJoiningDate()).isEqualTo(LocalDate.of(2026, 4, 1));
        assertThat(e.getAnnualCtc()).isEqualByComparingTo(new BigDecimal("600000"));
        assertThat(e.getStatus()).isEqualTo("Active");
        assertThat(e.getPf()).isEqualTo("No");
        assertThat(e.getEsi()).isEqualTo("Yes");
        assertThat(e.getIfscCode()).isEqualTo("HDFC0000123");
        assertThat(e.getAccountType()).isEqualTo("Savings");
        assertThat(e.getStateIds()).hasSize(1);
        assertThat(e.getCityIds()).hasSize(1);

        // Emp ID now taken → error; same PAN on another row → possible duplicate, imported only when ticked.
        JsonNode again = send(false, List.of(3),
                row(2, "IMP-100", "Someone Else").build(),
                row(3, "IMP-102", "Another Person").panNumber("PQRSX1234Z").build());
        assertThat(errors(at(again, 2))).contains("emp_id IMP-100 is already used");
        assertThat(at(again, 3).path("warnings").toString()).contains("PAN PQRSX1234Z is already on IMP-100");
        assertThat(at(again, 3).path("status").asText()).isEqualTo("IMPORTED");
    }
}
