package com.ngo.finance.tallyImport.api;

import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchResult;
import com.ngo.finance.tallyImport.dto.TallyImportDtos.VoucherImportRequest;
import com.ngo.finance.tallyImport.dto.TallyImportDtos.VoucherImportResult;
import com.ngo.finance.tallyImport.service.TallyImportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Tally Import: Tally ledgers into the Payment Master, Day Book vouchers into Vouchers. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/tally-import")
@Tag(name = "Tally Import", description = "Ledgers and Day Book vouchers read from Tally files")
public class TallyImportController {

    private final TallyImportService service;

    @PostMapping("/ledgers")
    @Operation(summary = "Apply a Tally ledger import worked out in the browser, in one go")
    public BatchResult importLedgers(@RequestBody BatchRequest request) {
        return service.importLedgers(request);
    }

    @PostMapping("/vouchers")
    @Operation(summary = "Vouchers of one type from a Tally Day Book; each is saved or reported on its own")
    public VoucherImportResult importVouchers(@RequestBody VoucherImportRequest request) {
        return service.importVouchers(request.type(), request.forms(), request.actor());
    }
}
