package com.ngo.finance.voucher.common.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * Requests and responses of the voucher API. A voucher reads the same as the one the
 * frontend's voucherStore.js used to keep in the browser. Amounts in forms come as
 * typed ('1,250.50') or as numbers; donor / fund ids as the frontend has them.
 */
public final class VoucherDtos {

    private VoucherDtos() {
    }

    // ── Saved vouchers ─────────────────────────────────────────────────────

    /** What a payment line pays: a journal's payable line (number / entry / funding kept for display). */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record AgainstView(String voucherId, String lineId, String number, Integer entry, Map<String, Object> funding) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LineView(String id, String ledgerId, String side, BigDecimal amount, String note, Integer entry,
            AgainstView against, Map<String, Object> funding) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record EntryView(Map<String, Object> funding) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record VoucherView(String id, String type, String number, String date, String accountId, String mode,
            String reference, String narration, List<LineView> lines, String book, String tallyVoucherType,
            String tallyVoucherNo, Map<String, Object> funding, List<EntryView> entries, String status,
            String createdBy, String createdAt, String updatedBy, String updatedAt, String cancelReason,
            String cancelledBy, String cancelledAt, Boolean sample) {
    }

    // ── Forms ──────────────────────────────────────────────────────────────

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record AgainstForm(String voucherId, String lineId, String number, Integer entry, Map<String, Object> funding) {
    }

    /** A receipt / payment / contra line has amount; a journal line debit or credit (and lineId once saved). */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LineForm(String lineId, String ledgerId, Object amount, Object debit, Object credit, String note,
            AgainstForm against, Map<String, Object> funding) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record EntryForm(Object donorId, String donorName, Object fundId, String fundLabel, List<LineForm> lines) {
    }

    /**
     * Receipt / payment / contra: date, accountId, mode, reference, narration, lines (and book for a payment).
     * Journal: date, book, entries (or, for one entry, donor / fund here and lines). Every type: tallyVoucherType,
     * tallyVoucherNo. A receipt's donor / fund sit on the form.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record VoucherForm(String date, String book, String accountId, String mode, String reference,
            String narration, String tallyVoucherType, String tallyVoucherNo, Object donorId, String donorName,
            Object fundId, String fundLabel, String disbursementType, Object trancheId, String trancheLabel,
            List<LineForm> lines, List<EntryForm> entries) {
    }

    // ── Requests ───────────────────────────────────────────────────────────

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CreateRequest(String type, VoucherForm form, String actor) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UpdateRequest(VoucherForm form, String actor) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CancelRequest(String reason, String actor) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Change(String id, String number, VoucherForm form) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UpdateManyRequest(List<Change> changes, String actor) {
    }

    /** Whole vouchers made in a browser (its old store, or sample vouchers); sample marks them all as samples. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UploadRequest(List<VoucherView> vouchers, Boolean sample) {
    }

    // ── Results ────────────────────────────────────────────────────────────

    public record FailedChange(String id, String number, String message) {
    }

    public record UpdateManyResult(List<VoucherView> saved, List<FailedChange> failed) {
    }

    public record FailedUpload(String id, String number, String message) {
    }

    public record UploadResult(int added, int skipped, List<FailedUpload> failed) {
    }

    public record CountResult(int count) {
    }
}
