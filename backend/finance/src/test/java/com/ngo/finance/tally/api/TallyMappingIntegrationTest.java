package com.ngo.finance.tally.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ngo.finance.tally.dto.TallyMappingRequest;
import com.ngo.finance.tally.enums.TallyMappingKind;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** /api/v1/tally-mappings — one mapping per Tally name and kind, saved again replaces it. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class TallyMappingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private JsonNode save(TallyMappingRequest req, int expectedStatus) throws Exception {
        String body = mockMvc.perform(put("/api/v1/tally-mappings").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private JsonNode findAll(String tallyName) throws Exception {
        String body = mockMvc.perform(get("/api/v1/tally-mappings")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        var out = objectMapper.createArrayNode();
        objectMapper.readTree(body).forEach(n -> {
            if (n.get("tallyName").asText().equalsIgnoreCase(tallyName)) {
                out.add(n);
            }
        });
        return out;
    }

    @Test
    void savesCleansAndReplacesByNameAndKind() throws Exception {
        JsonNode first = save(TallyMappingRequest.builder()
                .tallyName("  Test   Rent  A/c ").kind(TallyMappingKind.PAYMENT)
                .payeeCategory("vendor").payeeCode("ven-001").paymentGroup(" Income & Expenditure Heads ")
                .outflowLineId("bud-2026-001-bl01-q3").ledger("").actor("Asha").build(), 200);
        assertThat(first.get("tallyName").asText()).isEqualTo("Test Rent A/c");
        assertThat(first.get("payeeCategory").asText()).isEqualTo("Vendor");
        assertThat(first.get("payeeCode").asText()).isEqualTo("VEN-001");
        assertThat(first.get("paymentGroup").asText()).isEqualTo("Income & Expenditure Heads");
        assertThat(first.get("outflowLineId").asText()).isEqualTo("BUD-2026-001-BL01-Q3");
        assertThat(first.get("ledger").isNull()).isTrue();
        assertThat(first.get("updatedBy").asText()).isEqualTo("Asha");

        // Same name in another case and kind PAYMENT → replaced, not added.
        JsonNode again = save(TallyMappingRequest.builder()
                .tallyName("TEST RENT A/C").kind(TallyMappingKind.PAYMENT).ignored(true).build(), 200);
        assertThat(again.get("id").asLong()).isEqualTo(first.get("id").asLong());
        assertThat(again.get("ignored").asBoolean()).isTrue();
        assertThat(again.get("payeeCode").isNull()).isTrue();

        // Same name, another kind → its own mapping.
        save(TallyMappingRequest.builder().tallyName("Test Rent A/c").kind(TallyMappingKind.COST_CENTRE)
                .outflowLineId("BUD-2026-001-BL02-Q3").build(), 200);
        assertThat(findAll("Test Rent A/c")).hasSize(2);

        mockMvc.perform(delete("/api/v1/tally-mappings/" + first.get("id").asLong()).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(findAll("Test Rent A/c")).hasSize(1);
        mockMvc.perform(delete("/api/v1/tally-mappings/" + first.get("id").asLong()).with(csrf()))
                .andExpect(status().isNotFound());
    }

    @Test
    void rejectsBadBookPayeeCategoryAndMissingName() throws Exception {
        save(TallyMappingRequest.builder().tallyName("Test Donor").kind(TallyMappingKind.RECEIPT).book("XX").build(), 400);
        save(TallyMappingRequest.builder().tallyName("Test Payee").kind(TallyMappingKind.PAYMENT).payeeCategory("Donor").build(), 400);
        save(TallyMappingRequest.builder().tallyName(" ").kind(TallyMappingKind.BANK).build(), 400);
        save(TallyMappingRequest.builder().tallyName("Test Bank").build(), 400);
    }
}
