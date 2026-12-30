package com.ngo.finance.voucher.common.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Each voucher type in its own tables: where rows land, edits, deletes, and what the tables refuse. Synthetic data, rolled back. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class VoucherTablesIntegrationTest {

    // The seeded LC starter ledgers, found by name (ids are the database's).
    private static String BANK;
    private static String CASH;
    private static String RENT;
    private static String SALARIES;
    private static String SALARY_PAYABLE;
    private static String DONATIONS;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void findLedgers() {
        BANK = ledger("Local Bank Account");
        CASH = ledger("Petty Cash");
        RENT = ledger("Office Rent");
        SALARIES = ledger("Salaries & Wages");
        SALARY_PAYABLE = ledger("Salary Payable");
        DONATIONS = ledger("Individual Donations");
    }

    private String ledger(String name) {
        return jdbc.queryForObject("SELECT CAST(id AS TEXT) FROM account_ledger WHERE name = ? AND book = 'LC'", String.class, name);
    }

    private ResultActions send(MockHttpServletRequestBuilder req, Object body) throws Exception {
        return mockMvc.perform(req.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode created(String type, Map<String, Object> form) throws Exception {
        return objectMapper.readTree(send(post("/api/v1/vouchers"), Map.of("type", type, "form", form, "actor", "Tester"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private int rows(String table, String id) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE id = ?", Integer.class, Long.valueOf(id));
    }

    private int numbered(String table, String number) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE number = ?", Integer.class, number);
    }

    private int lines(String table, String id) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + "_line WHERE voucher_id = ?", Integer.class, Long.valueOf(id));
    }

    private static Map<String, Object> journal(String amount) {
        return Map.of("date", "2026-05-01", "book", "LC", "narration", "Synthetic salary", "entries", List.of(Map.of("lines", List.of(
                Map.of("ledgerId", SALARIES, "debit", amount, "credit", ""),
                Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", amount)))));
    }

    @Test
    void eachTypeIsSavedInItsOwnTable() throws Exception {
        String receipt = created("receipt", Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "500")))).get("id").asText();
        String payment = created("payment", Map.of("date", "2026-06-01", "book", "LC", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", RENT, "amount", "200"), Map.of("ledgerId", RENT, "amount", "50")))).get("id").asText();
        String contra = created("contra", Map.of("date", "2026-06-01", "accountId", BANK, "mode", "Cheque", "reference", "SYN-CHQ",
                "lines", List.of(Map.of("ledgerId", CASH, "amount", "75")))).get("id").asText();
        String journal = created("journal", journal("900")).get("id").asText();

        assertEquals(1, rows("receipt_voucher", receipt));
        assertEquals(1, rows("payment_voucher", payment));
        assertEquals(1, rows("contra_voucher", contra));
        assertEquals(1, rows("journal_voucher", journal));
        assertEquals(0, rows("payment_voucher", receipt));
        assertEquals(0, rows("receipt_voucher", journal));
        assertEquals(1, lines("receipt_voucher", receipt));
        assertEquals(2, lines("payment_voucher", payment));
        assertEquals(1, lines("contra_voucher", contra));
        assertEquals(2, lines("journal_voucher", journal));

        // Read back as before: lines keep the type's side, a journal its line ids.
        mockMvc.perform(get("/api/v1/vouchers/" + receipt)).andExpect(jsonPath("$.lines[0].side").value("Cr"))
                .andExpect(jsonPath("$.accountId").value(BANK));
        mockMvc.perform(get("/api/v1/vouchers/" + contra)).andExpect(jsonPath("$.lines[0].side").value("Dr"))
                .andExpect(jsonPath("$.reference").value("SYN-CHQ"));
        mockMvc.perform(get("/api/v1/vouchers/" + journal)).andExpect(jsonPath("$.book").value("LC"))
                .andExpect(jsonPath("$.reference").value(""))
                .andExpect(jsonPath("$.lines[1].side").value("Cr"))
                .andExpect(jsonPath("$.lines[1].id").value(org.hamcrest.Matchers.startsWith("jl-")));
    }

    @Test
    void editsReplaceLinesAndAPaidJournalKeepsItsLineIds() throws Exception {
        JsonNode journal = created("journal", journal("1000"));
        String journalId = journal.get("id").asText();
        String payableLine = journal.get("lines").get(1).get("id").asText();
        String salaryLine = journal.get("lines").get(0).get("id").asText();
        created("payment", Map.of("date", "2026-05-05", "book", "LC", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", SALARY_PAYABLE, "amount", "400",
                        "against", Map.of("voucherId", journalId, "lineId", payableLine, "entry", 0)))));

        // Same line ids, a larger amount and a third line: saved, the paid line still there.
        send(put("/api/v1/vouchers/" + journalId), Map.of("actor", "Tester", "form", Map.of("date", "2026-05-01", "book", "LC",
                "entries", List.of(Map.of("lines", List.of(
                        Map.of("lineId", salaryLine, "ledgerId", SALARIES, "debit", "1100", "credit", ""),
                        Map.of("lineId", payableLine, "ledgerId", SALARY_PAYABLE, "debit", "", "credit", "1000"),
                        Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", "100")))))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[1].id").value(payableLine));
        assertEquals(3, lines("journal_voucher", journalId));

        // Dropping the paid line is refused.
        send(put("/api/v1/vouchers/" + journalId), Map.of("actor", "Tester", "form", Map.of("date", "2026-05-01", "book", "LC",
                "entries", List.of(Map.of("lines", List.of(
                        Map.of("lineId", salaryLine, "ledgerId", SALARIES, "debit", "100", "credit", ""),
                        Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", "100")))))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.form").value(org.hamcrest.Matchers.containsString("paid against it")));

        String receipt = created("receipt", Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "10"), Map.of("ledgerId", DONATIONS, "amount", "20")))).get("id").asText();
        send(put("/api/v1/vouchers/" + receipt), Map.of("actor", "Tester", "form", Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK,
                "mode", "NEFT", "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "30")))))
                .andExpect(status().isOk());
        assertEquals(1, lines("receipt_voucher", receipt));
    }

    @Test
    void samplesGoPaymentsFirstAndDeleteAllTouchesOneTable() throws Exception {
        JsonNode journal = created("journal", journal("300"));
        Map<String, Object> sampleJournal = Map.of("id", "v-syn-sample-jv", "type", "journal", "number", "JV/2026-27/9901",
                "date", "2026-05-01", "book", "LC", "status", "POSTED", "entries", List.of(Map.of()),
                "lines", List.of(Map.of("id", "L0", "ledgerId", SALARIES, "side", "Dr", "amount", 70, "entry", 0),
                        Map.of("id", "L1", "ledgerId", SALARY_PAYABLE, "side", "Cr", "amount", 70, "entry", 0)));
        Map<String, Object> samplePayment = Map.of("id", "v-syn-sample-pv", "type", "payment", "number", "PV/2026-27/9901",
                "date", "2026-05-02", "book", "LC", "accountId", BANK, "mode", "NEFT", "status", "POSTED",
                "lines", List.of(Map.of("ledgerId", SALARY_PAYABLE, "side", "Dr", "amount", 70,
                        "against", Map.of("voucherId", "v-syn-sample-jv", "lineId", "L1", "number", "JV/2026-27/9901", "entry", 0))));
        send(post("/api/v1/vouchers/upload"), Map.of("vouchers", List.of(samplePayment, sampleJournal), "sample", true))
                .andExpect(jsonPath("$.added").value(2));
        assertEquals(1, numbered("journal_voucher", "JV/2026-27/9901"));
        // The payment points at the journal's new id, not the browser's.
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM payment_voucher_line l JOIN journal_voucher j ON j.id = l.against_journal_id "
                + "WHERE j.number = 'JV/2026-27/9901'", Integer.class));

        mockMvc.perform(delete("/api/v1/vouchers/samples").with(csrf())).andExpect(status().isOk());
        assertEquals(0, numbered("journal_voucher", "JV/2026-27/9901"));
        assertEquals(0, numbered("payment_voucher", "PV/2026-27/9901"));
        assertEquals(1, rows("journal_voucher", journal.get("id").asText()));

        String contra = created("contra", Map.of("date", "2026-06-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", CASH, "amount", "5")))).get("id").asText();
        mockMvc.perform(delete("/api/v1/vouchers/by-type/contra").with(csrf())).andExpect(status().isOk());
        assertEquals(0, rows("contra_voucher", contra));
        assertEquals(1, rows("journal_voucher", journal.get("id").asText()));
    }

    @Test
    void idsComeFromOneSequenceAndAuditColumnsAreFilled() throws Exception {
        long receipt = created("receipt", Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "5")))).get("id").asLong();
        JsonNode journal = created("journal", journal("6"));
        long journalId = journal.get("id").asLong();
        assertEquals(true, journalId > receipt, "the next voucher, of any type, takes the next id");
        // An unedited voucher shows no edit; created_at / updated_at are written by AuditEntity.
        assertEquals(true, journal.get("updatedAt") == null && journal.get("createdAt") != null);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM journal_voucher WHERE id = ? AND created_by = 'Tester' "
                + "AND created_at IS NOT NULL AND updated_at IS NOT NULL", Integer.class, journalId));
        JsonNode edited = objectMapper.readTree(send(put("/api/v1/vouchers/" + receipt), Map.of("actor", "Editor", "form",
                Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK, "mode", "NEFT", "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "7")))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals("Editor", edited.get("updatedBy").asText());
        assertEquals(true, edited.get("updatedAt") != null);
    }

    @Test
    void aJournalNeedsItsBook() {
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO journal_voucher (number, voucher_date, status) VALUES ('JV/X/1', DATE '2026-05-01', 'POSTED')"));
    }

    @Test
    void aPaymentNeedsItsAccount() {
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO payment_voucher (number, voucher_date, book, mode, status) "
                        + "VALUES ('PV/X/1', DATE '2026-05-01', 'LC', 'NEFT', 'POSTED')"));
    }

    @Test
    void aPaymentLineCanOnlyPointAtAJournal() throws Exception {
        String receipt = created("receipt", Map.of("book", "LC", "date", "2026-06-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "500")))).get("id").asText();
        String payment = created("payment", Map.of("date", "2026-06-01", "book", "LC", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", RENT, "amount", "200")))).get("id").asText();
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO payment_voucher_line (voucher_id, position, ledger_id, amount, against_journal_id, against_line_id) "
                        + "VALUES (?, 9, ?, 1, ?, 'L0')", Long.valueOf(payment), Long.valueOf(RENT), Long.valueOf(receipt)));
    }
}
