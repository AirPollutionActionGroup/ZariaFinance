package com.ngo.finance.tallyImport.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherForm;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import java.util.List;

/** Requests and responses of Tally Import (ledgers use the Payment Master's BatchRequest / BatchResult). */
public final class TallyImportDtos {

    private TallyImportDtos() {
    }

    /** Vouchers of one type read from a Tally Day Book, as voucher forms. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record VoucherImportRequest(String type, List<VoucherForm> forms, String actor) {
    }

    /** A form that could not be saved: its place in the request and why. */
    public record FailedForm(int index, String message) {
    }

    public record VoucherImportResult(List<VoucherView> added, List<FailedForm> failed) {
    }
}
