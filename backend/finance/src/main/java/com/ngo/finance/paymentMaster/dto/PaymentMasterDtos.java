package com.ngo.finance.paymentMaster.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** Requests and responses of the Payment Master API (same shapes as the frontend's accountStore.js). */
public final class PaymentMasterDtos {

    private PaymentMasterDtos() {
    }

    public record Bank(String holder, String accountNumber, String ifsc, String branch) {
    }

    public record Party(String gstin, String pan, Boolean billByBill) {
    }

    public record GroupView(String id, String name, String parentId, String nature, Boolean affectsGrossProfit,
            String book, Boolean builtIn) {
    }

    public record LedgerView(String id, String name, String groupId, String nature, BigDecimal openingBalance,
            String drCr, String book, Boolean builtIn, Bank bank, Party party) {
    }

    /** Both books' charts, built-ins included, and the ledgers vouchers use (those can't be deleted). */
    public record MasterView(List<GroupView> groups, List<LedgerView> ledgers, List<String> usedLedgerIds) {
    }

    /** affectsGrossProfit: 'yes' | 'no' | '' (asked for primary income / expense groups). book: for a new group. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record GroupForm(String book, String name, String parentId, String nature, String affectsGrossProfit,
            String actor) {
    }

    /** openingBalance as typed ('1,250.50'), or a number. book: for a new ledger. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LedgerForm(String book, String name, String groupId, Object openingBalance, String drCr, Bank bank,
            Party party, String actor) {
    }

    public record FailedLedger(LedgerForm form, String message) {
    }

    public record CreateLedgersResult(List<LedgerView> created, List<FailedLedger> failed) {
    }

    public record ClearBookResult(int groups, int ledgers, int keptLedgers) {
    }

    /**
     * Accounts worked out in the browser (a Tally "List of Ledgers" import): with clear, the
     * book's chart is emptied first (used ledgers stay); then removeLedgerIds go and the new
     * groups (parents first) and ledgers are added. Ids are the browser's.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record BatchRequest(String book, Boolean clear, List<String> removeLedgerIds, List<GroupView> groups,
            List<LedgerView> ledgers, String actor) {
    }

    public record BatchResult(int groups, int ledgers, int removedLedgers, ClearBookResult cleared) {
    }

    /** A browser's own chart (from before the server kept it), sent once. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UploadRequest(List<GroupView> groups, List<LedgerView> ledgers) {
    }

    /** idMap: browser ledger / group id → the server's, where an account of the same name was already there. */
    public record UploadResult(int groups, int ledgers, int skipped, Map<String, String> idMap) {
    }
}
