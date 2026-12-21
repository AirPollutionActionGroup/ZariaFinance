package com.ngo.finance.outflow.api;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ngo.finance.budget.dto.request.BudgetLineRequest;
import com.ngo.finance.budget.dto.request.SaveBudgetRequest;
import com.ngo.finance.budget.enums.BudgetType;
import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.financialYear.entity.FinancialYear;
import com.ngo.finance.financialYear.repository.FinancialYearRepository;
import com.ngo.finance.programme.entity.Programme;
import com.ngo.finance.programme.repository.ProgrammeRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
public class OutflowIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ProgrammeRepository programmeRepository;

    @Autowired
    private FinancialYearRepository financialYearRepository;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    /** Q1 row (₹1,000) and Q2 row (₹500) of the approved budget's only line. */
    private String q1Row;
    private String q2Row;
    private String draftBudgetCode;

    @BeforeEach
    void setUp() throws Exception {
        Long programmeId = programmeRepository.save(Programme.builder()
                .programmeCode("PRG-OUTFLOW-IT").programmeName("Outflow IT Programme").build()).getId();
        Long fyId = financialYearRepository.findAllByOrderByStartDateAsc().stream()
                .filter(fy -> fy.getStartDate().getYear() == 2026)
                .findFirst()
                .orElseGet(() -> financialYearRepository.save(FinancialYear.builder()
                        .code("FY 2026-27").startDate(LocalDate.of(2026, 4, 1)).endDate(LocalDate.of(2027, 3, 31)).build()))
                .getId();

        SaveBudgetRequest budget = SaveBudgetRequest.builder()
                .name("Outflow IT budget")
                .financialYearId(fyId)
                .budgetType(BudgetType.PROGRAMME)
                .programmeId(programmeId)
                .lines(List.of(BudgetLineRequest.builder()
                        .categoryId(1L).description("Salaries").book(ContributionType.LC)
                        .q1(new BigDecimal("1000")).q2(new BigDecimal("500")).build()))
                .submit(true)
                .actor("Tester")
                .build();
        String approvedCode = objectMapper.readTree(post("/api/v1/budgets", budget).andReturn().getResponse().getContentAsString())
                .get("budgetCode").asText();
        Long approvedId = budgetIdOf(approvedCode);
        mockMvc.perform(patch("/api/v1/budgets/" + approvedId + "/approve").with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());
        q1Row = approvedCode + "-BL01-Q1";
        q2Row = approvedCode + "-BL01-Q2";

        budget.setSubmit(false);
        draftBudgetCode = objectMapper.readTree(post("/api/v1/budgets", budget).andReturn().getResponse().getContentAsString())
                .get("budgetCode").asText();
    }

    private Long budgetIdOf(String code) throws Exception {
        String body = mockMvc.perform(get("/api/v1/budgets")).andReturn().getResponse().getContentAsString();
        for (var node : objectMapper.readTree(body)) {
            if (code.equals(node.get("budgetCode").asText())) {
                return node.get("id").asLong();
            }
        }
        throw new IllegalStateException("budget " + code + " not listed");
    }

    private ResultActions post(String url, Object body) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    @Test
    public void testOutflow_RowsComeFromApprovedBudgetsOnly() throws Exception {
        mockMvc.perform(get("/api/v1/outflow-budget").param("financialYear", "2026-27"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(q1Row)))
                .andExpect(jsonPath("$[*].id", hasItem(q2Row)))
                .andExpect(jsonPath("$[*].id", not(hasItem(q1Row.replace("-Q1", "-Q3"))))) // nothing phased into Q3
                .andExpect(jsonPath("$[*].budgetCode", not(hasItem(draftBudgetCode))));

        mockMvc.perform(get("/api/v1/outflow-budget/" + q2Row))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expectedDate").value("2026-09-30"))
                .andExpect(jsonPath("$.expectedAmount").value(500))
                .andExpect(jsonPath("$.spent").value(0))
                .andExpect(jsonPath("$.quarterLabel").value("Q2 (Jul–Sep)"));

        mockMvc.perform(get("/api/v1/outflow-budget/" + draftBudgetCode + "-BL01-Q1")).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/outflow-budget/not-a-row")).andExpect(status().isNotFound());
    }
}
