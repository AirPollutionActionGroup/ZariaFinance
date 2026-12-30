package com.ngo.finance.voucher.common.api;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Voucher API: the rules of the frontend's voucherStore.js, on the server. Uses the seeded LC starter ledgers. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class VoucherControllerIntegrationTest {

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

    /** A synthetic FC ledger under a built-in group, rolled back with the test (the FC chart may be empty). */
    private String fcLedger(String name, String builtInGroup) {
        return jdbc.queryForObject("INSERT INTO account_ledger (name, book, group_id) VALUES (?, 'FC',"
                + " (SELECT id FROM account_group WHERE name = ? AND built_in AND book IS NULL)) RETURNING CAST(id AS TEXT)", String.class, name, builtInGroup);
    }

    private String ledger(String name) {
        return jdbc.queryForObject("SELECT CAST(id AS TEXT) FROM account_ledger WHERE name = ? AND book = 'LC'", String.class, name);
    }

    private ResultActions send(MockHttpServletRequestBuilder req, Object body) throws Exception {
        return mockMvc.perform(req.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions create(String type, Map<String, Object> form) throws Exception {
        return send(post("/api/v1/vouchers"), Map.of("type", type, "form", form, "actor", "Tester"));
    }

    private JsonNode created(String type, Map<String, Object> form) throws Exception {
        return objectMapper.readTree(create(type, form).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private static Map<String, Object> payment(String amount, Map<String, Object> line) {
        return Map.of("date", "2026-05-10", "book", "LC", "accountId", BANK, "mode", "NEFT", "reference", "UTR-SYN-1",
                "narration", "Synthetic", "lines", List.of(line));
    }

    private static Map<String, Object> salaryJournal(String amount) {
        return Map.of("date", "2026-05-01", "book", "LC", "entries", List.of(Map.of("lines", List.of(
                Map.of("ledgerId", SALARIES, "debit", amount, "credit", ""),
                Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", amount)))));
    }

    @Test
    void savesAPaymentWithTheNextNumberAndListsIt() throws Exception {
        JsonNode v = created("payment", payment("45000", Map.of("ledgerId", RENT, "amount", "45,000", "note", " Rent ")));
        // Number: type, book, financial year (2026-27 → 2627), serial.
        String lc = v.get("number").asText();
        org.junit.jupiter.api.Assertions.assertTrue(lc.matches("PVLC2627-\\d{4}"), lc);
        // The FC book has its own series: its next number doesn't count the LC one.
        String fcBank = fcLedger("Zz Synthetic FC Bank", "Bank Accounts");
        String fcRent = fcLedger("Zz Synthetic FC Rent", "Indirect Expenses");
        int fcLast = jdbc.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(number FROM 10) AS INTEGER)), 0) FROM payment_voucher"
                + " WHERE number LIKE 'PVFC2627-%'", Integer.class);
        JsonNode fc = created("payment", Map.of("date", "2026-05-10", "book", "FC", "accountId", fcBank, "mode", "NEFT",
                "reference", "UTR-SYN-2", "lines", List.of(Map.of("ledgerId", fcRent, "amount", "100"))));
        org.junit.jupiter.api.Assertions.assertEquals(String.format("PVFC2627-%04d", fcLast + 1), fc.get("number").asText());
        org.junit.jupiter.api.Assertions.assertEquals("Dr", v.get("lines").get(0).get("side").asText());
        org.junit.jupiter.api.Assertions.assertEquals(45000, v.get("lines").get(0).get("amount").asDouble());
        org.junit.jupiter.api.Assertions.assertEquals("Rent", v.get("lines").get(0).get("note").asText());
        org.junit.jupiter.api.Assertions.assertEquals("Payment", v.get("tallyVoucherType").asText());
        mockMvc.perform(get("/api/v1/vouchers")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id").value(hasItem(v.get("id").asText())));
        mockMvc.perform(get("/api/v1/vouchers/" + v.get("id").asText())).andExpect(status().isOk())
                .andExpect(jsonPath("$.createdBy").value("Tester"))
                .andExpect(jsonPath("$.createdAt").value(matchesPattern(".*Z$")));
        // A ledger a voucher uses can't be deleted.
        mockMvc.perform(delete("/api/v1/payment-master/ledgers/" + RENT).with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.form").value("It is used in vouchers; cancel or change those first."));
    }

    @Test
    void checksTheAccountModeAndLines() throws Exception {
        create("payment", Map.of("date", "2026-05-10", "book", "LC", "accountId", CASH, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", BANK, "amount", "0"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.mode").value("A cash account can only use the Cash mode."))
                .andExpect(jsonPath("$.errors['lines.0.ledgerId']").value("Cash and bank accounts go in a contra voucher."))
                .andExpect(jsonPath("$.errors['lines.0.amount']").value("Enter an amount above zero."));
        create("payment", Map.of("date", "2026-05-10", "book", "FC", "accountId", BANK, "mode", "Cheque",
                "lines", List.of(Map.of("ledgerId", RENT, "amount", "10"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.accountId").value("This account is in the LC chart; this voucher is FC."))
                .andExpect(jsonPath("$.errors.reference").value("Enter the cheque number."));
    }

    @Test
    void aJournalMustBalance() throws Exception {
        create("journal", Map.of("date", "2026-05-01", "book", "LC", "entries", List.of(Map.of("lines", List.of(
                Map.of("ledgerId", SALARIES, "debit", "100", "credit", ""),
                Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", "90"))))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['entries.0.lines']").value("Debits (₹100.00) and credits (₹90.00) must be equal."));
    }

    @Test
    void paysAJournalOnlyUpToWhatIsOpen() throws Exception {
        JsonNode journal = created("journal", salaryJournal("1,25,000"));
        String journalId = journal.get("id").asText();
        String lineId = journal.get("lines").get(1).get("id").asText();
        Map<String, Object> against = Map.of("voucherId", journalId, "lineId", lineId, "number", "old", "entry", 0);

        create("payment", payment("x", Map.of("ledgerId", SALARY_PAYABLE, "amount", "125001", "against", against)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['lines.0.amount']").value(containsString("Only ₹1,25,000.00 is still open")));
        JsonNode paid = created("payment", payment("x", Map.of("ledgerId", SALARY_PAYABLE, "amount", "60000", "against", against)));
        org.junit.jupiter.api.Assertions.assertEquals(journal.get("number").asText(), paid.get("lines").get(0).get("against").get("number").asText());

        send(post("/api/v1/vouchers/" + journalId + "/cancel"), Map.of("reason", "Wrong month"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.reason").value(containsString("is paid against this journal")));
        mockMvc.perform(delete("/api/v1/vouchers/by-type/journal").with(csrf()))
                .andExpect(status().isBadRequest());
        send(post("/api/v1/vouchers/" + paid.get("id").asText() + "/cancel"), Map.of("reason", "Paid twice", "actor", "Tester"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        send(post("/api/v1/vouchers/" + journalId + "/cancel"), Map.of("reason", "Wrong month"))
                .andExpect(status().isOk());
    }

    @Test
    void aReceiptKeepsItsBookAndIsNumberedInIt() throws Exception {
        JsonNode v = created("receipt", Map.of("book", "LC", "date", "2026-06-04", "accountId", BANK, "mode", "UPI",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "300"))));
        org.junit.jupiter.api.Assertions.assertEquals("LC", v.get("book").asText());
        org.junit.jupiter.api.Assertions.assertTrue(v.get("number").asText().matches("RVLC2627-\\d{4}"), v.get("number").asText());
        org.junit.jupiter.api.Assertions.assertEquals("LC",
                jdbc.queryForObject("SELECT book FROM receipt_voucher WHERE id = ?", String.class, Long.valueOf(v.get("id").asText())));

        // The book is asked for, and the account must be in it.
        create("receipt", Map.of("date", "2026-06-04", "accountId", BANK, "mode", "UPI",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "300"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.book").value("Choose the book (LC or FC)."));
        create("receipt", Map.of("book", "FC", "date", "2026-06-04", "accountId", BANK, "mode", "UPI",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "300"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.accountId").value(containsString("this voucher is FC")));
    }

    @Test
    void theSameTallyNumberCannotBeOnTwoVouchers() throws Exception {
        Map<String, Object> receipt = Map.of("book", "LC", "date", "2026-06-02", "accountId", BANK, "mode", "UPI", "tallyVoucherNo", "SYN-77",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "500")));
        created("receipt", receipt);
        create("receipt", receipt).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.tallyVoucherNo").value(containsString("Receipt SYN-77 is already on RVLC2627-")));
    }

    /** A synthetic donor, rolled back with the test. */
    private long donor(String code, String name) {
        Long type = jdbc.queryForObject("SELECT min(id) FROM donor_type_master", Long.class);
        return jdbc.queryForObject("INSERT INTO donor_master (donor_code, donor_name, email, donor_type_id) VALUES (?, ?, ?, ?) RETURNING id",
                Long.class, code, name, code.toLowerCase() + "@example.org", type);
    }

    private long fund(long donorId, String code, String purpose) {
        return jdbc.queryForObject("INSERT INTO donor_fund_profile (donor_id, profile_code, fund_mode, fund_class, programme_tied, purpose)"
                + " VALUES (?, ?, 'UNRESTRICTED', 'CLASS_B_UNRESTRICTED', false, ?) RETURNING id", Long.class, donorId, code, purpose);
    }

    private static Map<String, Object> receiptFrom(Object donorId, Object fundId) {
        Map<String, Object> form = new java.util.HashMap<>(Map.of("book", "LC", "date", "2026-06-03", "accountId", BANK, "mode", "UPI",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "700"))));
        form.put("donorId", donorId);
        form.put("fundId", fundId);
        return form;
    }

    @Test
    void aReceiptKeepsItsDonorAndFundAsIdsAndShowsTheirCurrentNames() throws Exception {
        long donorA = donor("SYN-T-A", "Synthetic Donor A");
        long donorB = donor("SYN-T-B", "Synthetic Donor B");
        long fundA = fund(donorA, "SYN-FP-T1", "Synthetic purpose");

        JsonNode v = created("receipt", receiptFrom(donorA, String.valueOf(fundA)));
        org.junit.jupiter.api.Assertions.assertEquals(donorA, v.get("funding").get("donorId").asLong());
        org.junit.jupiter.api.Assertions.assertEquals("Synthetic Donor A", v.get("funding").get("donorName").asText());
        org.junit.jupiter.api.Assertions.assertEquals(fundA, v.get("funding").get("fundId").asLong());
        org.junit.jupiter.api.Assertions.assertEquals("SYN-FP-T1 · Synthetic purpose", v.get("funding").get("fundLabel").asText());
        Map<String, Object> row = jdbc.queryForMap("SELECT donor_id, fund_id FROM receipt_voucher WHERE id = ?", Long.valueOf(v.get("id").asText()));
        org.junit.jupiter.api.Assertions.assertEquals(donorA, ((Number) row.get("donor_id")).longValue());
        org.junit.jupiter.api.Assertions.assertEquals(fundA, ((Number) row.get("fund_id")).longValue());

        // The name is read from donor_master, so a rename shows on the receipt (list and detail).
        jdbc.update("UPDATE donor_master SET donor_name = 'Synthetic Donor A2' WHERE id = ?", donorA);
        mockMvc.perform(get("/api/v1/vouchers/" + v.get("id").asText()))
                .andExpect(jsonPath("$.funding.donorName").value("Synthetic Donor A2"));
        mockMvc.perform(get("/api/v1/vouchers"))
                .andExpect(jsonPath("$[?(@.id == '" + v.get("id").asText() + "')].funding.donorName").value(hasItem("Synthetic Donor A2")));

        // No donor: no funding.
        JsonNode plain = created("receipt", receiptFrom("", ""));
        org.junit.jupiter.api.Assertions.assertTrue(plain.get("funding") == null || plain.get("funding").isNull());

        // A fund of another donor, or a donor that isn't there, is a form error (not a database error).
        create("receipt", receiptFrom(donorB, fundA)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.fundId").value("This fund profile belongs to another donor."));
        create("receipt", receiptFrom(999999999999L, "")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.donorId").value("This donor no longer exists."));

        // The same check on upload.
        Map<String, Object> upload = Map.of("id", "v-synthetic-donor", "type", "receipt", "number", "RV/2026-27/9998", "date", "2026-07-03",
                "accountId", BANK, "mode", "NEFT", "status", "POSTED",
                "funding", Map.of("donorId", 999999999999L, "donorName", "Gone"),
                "lines", List.of(Map.of("ledgerId", DONATIONS, "side", "Cr", "amount", 250)));
        send(post("/api/v1/vouchers/upload"), Map.of("vouchers", List.of(upload)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(0))
                .andExpect(jsonPath("$.failed[0].message").value("This donor no longer exists."));
    }

    private long tranche(long ruleId, String code, String amount, String expected) {
        return jdbc.queryForObject("INSERT INTO donor_tranche_criterion (disbursement_rule_id, tranche_code, amount_criteria, expected_release_date)"
                + " VALUES (?, ?, ?, CAST(? AS DATE)) RETURNING id", Long.class, ruleId, code, new java.math.BigDecimal(amount), expected);
    }

    @Test
    void aFundsReceiptsFillItsTranchesInExpectedOrderOnTheInflowBudget() throws Exception {
        long donor = donor("SYN-T-IN", "Synthetic Inflow Donor");
        long fund = fund(donor, "SYN-FP-IN", "Synthetic inflow");
        long rule = jdbc.queryForObject("INSERT INTO donor_disbursement_rule (fund_profile_id, total_amount, disbursement_type)"
                + " VALUES (?, 1000, 'TRANCHES') RETURNING id", Long.class, fund);
        // Inserted later-first, so the order must come from the expected date, not the id.
        long t2 = tranche(rule, "SYN-FP-IN-T2", "400", "2026-10-31");
        long t1 = tranche(rule, "SYN-FP-IN-T1", "600", "2026-09-28");

        Map<String, Object> first = receiptFrom(donor, fund);
        first.put("lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "500")));
        first.put("reference", "UTR-SYN-IN-1");
        String n1 = created("receipt", first).get("number").asText();
        Map<String, Object> second = receiptFrom(donor, fund);
        second.put("date", "2026-07-15");
        second.put("lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "300")));
        String n2 = created("receipt", second).get("number").asText();
        // A receipt on no fund adds to nothing.
        created("receipt", receiptFrom("", ""));

        // T1 takes the first ₹500 and ₹100 of the second; T2 gets the other ₹200.
        mockMvc.perform(get("/api/v1/inflow-budget/" + t1))
                .andExpect(jsonPath("$.actualAmount").value(600))
                .andExpect(jsonPath("$.actualDate").value("2026-07-15"))
                .andExpect(jsonPath("$.receiptNo").value(n1 + "; " + n2))
                .andExpect(jsonPath("$.receiptRef").value("UTR-SYN-IN-1"))
                .andExpect(jsonPath("$.receipts.length()").value(2))
                .andExpect(jsonPath("$.receipts[0].number").value(n1))
                .andExpect(jsonPath("$.receipts[0].amount").value(500))
                .andExpect(jsonPath("$.receipts[1].amount").value(100));
        mockMvc.perform(get("/api/v1/inflow-budget"))
                .andExpect(jsonPath("$[?(@.id == " + t2 + ")].actualAmount").value(hasItem(200.0)))
                .andExpect(jsonPath("$[?(@.id == " + t2 + ")].receipts[0].number").value(hasItem(n2)));

        // More than the fund expects stays on the last tranche, as received extra.
        Map<String, Object> third = receiptFrom(donor, fund);
        third.put("date", "2026-08-01");
        third.put("lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "450")));
        created("receipt", third);
        mockMvc.perform(get("/api/v1/inflow-budget/" + t2)).andExpect(jsonPath("$.actualAmount").value(650));
        mockMvc.perform(get("/api/v1/inflow-budget/" + t1)).andExpect(jsonPath("$.actualAmount").value(600));
    }

    /** One journal entry: a salary debit and a payable credit of the same amount. */
    private static Map<String, Object> journalEntry(Object donorId, Object fundId, String amount) {
        Map<String, Object> entry = new java.util.HashMap<>();
        entry.put("donorId", donorId);
        entry.put("fundId", fundId);
        entry.put("lines", List.of(Map.of("ledgerId", SALARIES, "debit", amount, "credit", ""),
                Map.of("ledgerId", SALARY_PAYABLE, "debit", "", "credit", amount)));
        return entry;
    }

    private List<Map<String, Object>> entryRows(String voucherId) {
        return jdbc.queryForList("SELECT entry_no, donor_id, fund_id FROM journal_voucher_entry WHERE voucher_id = ? ORDER BY entry_no",
                Long.valueOf(voucherId));
    }

    @Test
    void aJournalKeepsEachEntrysDonorAndFundInItsOwnRow() throws Exception {
        long donorA = donor("SYN-J-A", "Synthetic Journal Donor");
        long donorB = donor("SYN-J-B", "Synthetic Other Donor");
        long fundA = fund(donorA, "SYN-FP-J1", "Synthetic grant");

        JsonNode v = created("journal", Map.of("date", "2026-05-02", "book", "LC",
                "entries", List.of(journalEntry("", "", "100"), journalEntry(donorA, fundA, "200"))));
        String id = v.get("id").asText();
        org.junit.jupiter.api.Assertions.assertTrue(v.get("entries").get(0).get("funding").isNull());
        JsonNode second = v.get("entries").get(1).get("funding");
        org.junit.jupiter.api.Assertions.assertEquals("Synthetic Journal Donor", second.get("donorName").asText());
        org.junit.jupiter.api.Assertions.assertEquals("SYN-FP-J1 · Synthetic grant", second.get("fundLabel").asText());
        org.junit.jupiter.api.Assertions.assertEquals(1, v.get("lines").get(2).get("entry").asInt());

        List<Map<String, Object>> rows = entryRows(id);
        org.junit.jupiter.api.Assertions.assertEquals(2, rows.size());
        org.junit.jupiter.api.Assertions.assertNull(rows.get(0).get("donor_id"));
        org.junit.jupiter.api.Assertions.assertEquals(donorA, ((Number) rows.get(1).get("donor_id")).longValue());
        org.junit.jupiter.api.Assertions.assertEquals(fundA, ((Number) rows.get(1).get("fund_id")).longValue());

        // An edit updates entry rows in place: entry 0 now names donor A (no fund); entry 1 goes.
        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/vouchers/" + id),
                Map.of("form", Map.of("date", "2026-05-02", "book", "LC", "entries", List.of(journalEntry(donorA, "", "100"))),
                        "actor", "Tester"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(1))
                .andExpect(jsonPath("$.entries[0].funding.donorName").value("Synthetic Journal Donor"));
        rows = entryRows(id);
        org.junit.jupiter.api.Assertions.assertEquals(1, rows.size());
        org.junit.jupiter.api.Assertions.assertEquals(donorA, ((Number) rows.get(0).get("donor_id")).longValue());
        org.junit.jupiter.api.Assertions.assertNull(rows.get(0).get("fund_id"));

        // A fund of another donor is a form error on that entry.
        create("journal", Map.of("date", "2026-05-03", "book", "LC", "entries", List.of(journalEntry(donorB, fundA, "50"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['entries.0.fundId']").value("This fund profile belongs to another donor."));

        // The deferred line → entry foreign key holds (checked now, not at a commit the test never makes).
        jdbc.execute("SET CONSTRAINTS ALL IMMEDIATE");
    }

    @Test
    void importsSaveEachFormOnItsOwnAndSamplesGoTogether() throws Exception {
        Map<String, Object> good = Map.of("book", "LC", "date", "2026-07-01", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "100")));
        Map<String, Object> bad = Map.of("book", "LC", "date", "not a date", "accountId", BANK, "mode", "NEFT",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "amount", "100")));
        send(post("/api/v1/tally-import/vouchers"), Map.of("type", "receipt", "forms", List.of(bad, good), "actor", "Tester"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added.length()").value(1))
                .andExpect(jsonPath("$.failed[0].index").value(0))
                .andExpect(jsonPath("$.failed[0].message").value("Enter the voucher date."));

        Map<String, Object> sample = Map.of("id", "v-synthetic-sample", "type", "receipt", "number", "RV/2026-27/9999", "date", "2026-07-02",
                "accountId", BANK, "mode", "NEFT", "status", "POSTED",
                "lines", List.of(Map.of("ledgerId", DONATIONS, "side", "Cr", "amount", 250)));
        send(post("/api/v1/vouchers/upload"), Map.of("vouchers", List.of(sample), "sample", true))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(1));
        // Saved under an id of the database's own; found by its number.
        mockMvc.perform(get("/api/v1/vouchers"))
                .andExpect(jsonPath("$[?(@.number == 'RV/2026-27/9999')].sample").value(hasItem(true)))
                .andExpect(jsonPath("$[?(@.number == 'RV/2026-27/9999')].id").value(hasItem(matchesPattern("^[0-9]+$"))));
        // Uploading it again (same type, number, date and amount) skips it.
        send(post("/api/v1/vouchers/upload"), Map.of("vouchers", List.of(sample), "sample", true))
                .andExpect(jsonPath("$.skipped").value(1));
        mockMvc.perform(delete("/api/v1/vouchers/samples").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
    }
}
