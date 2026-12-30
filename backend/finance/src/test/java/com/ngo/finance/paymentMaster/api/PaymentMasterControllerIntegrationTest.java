package com.ngo.finance.paymentMaster.api;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

/** Payment Master API: the chart's rules as the frontend's accountStore.js has them. Synthetic names only. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class PaymentMasterControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    private final ObjectMapper objectMapper = new ObjectMapper();

    /** A built-in group's id, found by name. */
    private String builtInGroup(String name) {
        return jdbc.queryForObject("SELECT CAST(id AS TEXT) FROM account_group WHERE built_in AND name = ?", String.class, name);
    }

    private String ledger(String name, String book) {
        return jdbc.queryForObject("SELECT CAST(id AS TEXT) FROM account_ledger WHERE name = ? AND book IS NOT DISTINCT FROM ?",
                String.class, name, book);
    }

    private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, Object body) throws Exception {
        return mockMvc.perform(req.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private String createLedger(Map<String, Object> form) throws Exception {
        String body = send(post("/api/v1/payment-master/ledgers"), form).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asText();
    }

    @Test
    void listsBuiltInsAndStarterAccountsOfBothBooks() throws Exception {
        // An FC ledger of its own, rolled back: the FC chart may have been cleared for a Tally import.
        jdbc.update("INSERT INTO account_ledger (name, book, group_id) VALUES ('Zz Synthetic FC Ledger', 'FC',"
                + " (SELECT id FROM account_group WHERE name = 'Indirect Expenses' AND built_in AND book IS NULL))");
        mockMvc.perform(get("/api/v1/payment-master"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.groups.length()").value(greaterThanOrEqualTo(46)))
                .andExpect(jsonPath("$.groups[?(@.name == 'Bank Accounts')].builtIn").value(hasItem(true)))
                .andExpect(jsonPath("$.ledgers[?(@.name == 'Cash')].builtIn").value(hasItem(true)))
                .andExpect(jsonPath("$.ledgers[?(@.name == 'Office Rent')].book").value(hasItem("LC")))
                .andExpect(jsonPath("$.ledgers[?(@.name == 'Zz Synthetic FC Ledger')].book").value(hasItem("FC")))
                // Ids are the database's numbers, sent as text.
                .andExpect(jsonPath("$.groups[0].id").value(matchesPattern("^[0-9]+$")))
                .andExpect(jsonPath("$.ledgers[?(@.name == 'Cash')].groupId").value(hasItem(matchesPattern("^[0-9]+$"))))
                .andExpect(jsonPath("$.usedLedgerIds").isArray());
    }

    @Test
    void aPrimaryGroupNeedsANature() throws Exception {
        send(post("/api/v1/payment-master/groups"), Map.of("book", "LC", "name", "Zz Synthetic Group"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.nature").value("Choose the nature of the group."));
    }

    @Test
    void namesAreUniquePerBook() throws Exception {
        Map<String, Object> form = Map.of("book", "LC", "name", "Zz Synthetic Ledger", "groupId", builtInGroup("Indirect Expenses"));
        createLedger(form);
        send(post("/api/v1/payment-master/ledgers"), Map.of("book", "LC", "name", "zz  synthetic LEDGER", "groupId", builtInGroup("Indirect Expenses")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.name").value(containsString("already used")));
        // The FC chart is separate.
        createLedger(Map.of("book", "FC", "name", "Zz Synthetic Ledger", "groupId", builtInGroup("Indirect Expenses")));
    }

    @Test
    void incomeAndExpenseLedgersHaveNoOpeningBalance() throws Exception {
        send(post("/api/v1/payment-master/ledgers"),
                Map.of("book", "LC", "name", "Zz Synthetic Expense", "groupId", builtInGroup("Indirect Expenses"), "openingBalance", "1,000", "drCr", "Dr"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.openingBalance").value("Income and expense ledgers have no opening balance."));
    }

    @Test
    void bankLedgersCheckTheIfscAndKeepTheBankFields() throws Exception {
        send(post("/api/v1/payment-master/ledgers"),
                Map.of("book", "LC", "name", "Zz Synthetic Bank", "groupId", builtInGroup("Bank Accounts"), "bank", Map.of("ifsc", "BAD")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['bank.ifsc']").exists());
        send(post("/api/v1/payment-master/ledgers"),
                Map.of("book", "LC", "name", "Zz Synthetic Bank", "groupId", builtInGroup("Bank Accounts"), "openingBalance", "2500.5", "drCr", "Dr",
                        "bank", Map.of("ifsc", "abcd0123456", "accountNumber", "12345678")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bank.ifsc").value("ABCD0123456"))
                .andExpect(jsonPath("$.openingBalance").value(2500.5))
                .andExpect(jsonPath("$.party").doesNotExist());
    }

    @Test
    void builtInsAreLockedAndAGroupCannotSitUnderItself() throws Exception {
        mockMvc.perform(delete("/api/v1/payment-master/ledgers/" + ledger("Cash", null)).with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.form").value("Built-in ledgers can’t be deleted."));
        String parent = objectMapper.readTree(send(post("/api/v1/payment-master/groups"),
                Map.of("book", "LC", "name", "Zz Parent", "parentId", builtInGroup("Indirect Expenses"))).andReturn().getResponse().getContentAsString())
                .get("id").asText();
        String child = objectMapper.readTree(send(post("/api/v1/payment-master/groups"),
                Map.of("book", "LC", "name", "Zz Child", "parentId", parent)).andReturn().getResponse().getContentAsString())
                .get("id").asText();
        send(put("/api/v1/payment-master/groups/" + parent), Map.of("name", "Zz Parent", "parentId", child))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.parentId").value("A group cannot sit under itself or one of its own sub-groups."));
        mockMvc.perform(delete("/api/v1/payment-master/groups/" + parent).with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.form").value("Move or delete its sub-groups first."));
    }

    @Test
    void aBatchAddsGroupsBeforeTheirLedgersAndUploadMapsEveryBrowserId() throws Exception {
        String indirect = builtInGroup("Indirect Expenses");
        // The browser names its new group "g-zz-batch"; the ledger under it points at that name.
        send(post("/api/v1/tally-import/ledgers"), Map.of(
                "book", "FC", "clear", false,
                "groups", List.of(Map.of("id", "g-zz-batch", "name", "Zz Batch Group", "parentId", indirect)),
                "ledgers", List.of(Map.of("id", "l-zz-batch", "name", "Zz Batch Ledger", "groupId", "g-zz-batch", "openingBalance", 0, "drCr", "Dr"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.groups").value(1))
                .andExpect(jsonPath("$.ledgers").value(1));
        String batchLedger = ledger("Zz Batch Ledger", "FC");
        org.junit.jupiter.api.Assertions.assertEquals(
                jdbc.queryForObject("SELECT CAST(id AS TEXT) FROM account_group WHERE name = 'Zz Batch Group'", String.class),
                jdbc.queryForObject("SELECT CAST(group_id AS TEXT) FROM account_ledger WHERE id = ?", String.class, Long.valueOf(batchLedger)));

        // A browser's own chart: its built-ins and same-named accounts map to the server's, new ones to their new ids.
        JsonNode up = objectMapper.readTree(send(post("/api/v1/payment-master/upload"), Map.of(
                "groups", List.of(Map.of("id", "g-indirect-expenses", "name", "Indirect Expenses", "builtIn", true)),
                "ledgers", List.of(
                        Map.of("id", "l-cash", "name", "Cash", "builtIn", true),
                        Map.of("id", "l-browser-1", "name", "Zz Batch Ledger", "groupId", "g-zz-batch", "book", "FC", "openingBalance", 0, "drCr", "Dr"),
                        Map.of("id", "l-browser-2", "name", "Zz Browser Ledger", "groupId", "g-indirect-expenses", "book", "LC", "openingBalance", 0, "drCr", "Dr"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        JsonNode idMap = up.get("idMap");
        org.junit.jupiter.api.Assertions.assertEquals(indirect, idMap.get("g-indirect-expenses").asText());
        org.junit.jupiter.api.Assertions.assertEquals(ledger("Cash", null), idMap.get("l-cash").asText());
        org.junit.jupiter.api.Assertions.assertEquals(batchLedger, idMap.get("l-browser-1").asText());
        org.junit.jupiter.api.Assertions.assertEquals(ledger("Zz Browser Ledger", "LC"), idMap.get("l-browser-2").asText());
        org.junit.jupiter.api.Assertions.assertEquals(1, up.get("ledgers").asInt());
    }
}
