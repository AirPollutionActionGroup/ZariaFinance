package com.ngo.finance.paymentMaster.api;

import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.ClearBookResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.CreateLedgersResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.MasterView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadResult;
import com.ngo.finance.paymentMaster.service.PaymentMasterService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The Payment Master: chart of accounts (groups and ledgers), one per book (LC, FC). */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/payment-master")
@Tag(name = "Payment Master", description = "Chart of accounts: groups and ledgers per book")
public class PaymentMasterController {

    private final PaymentMasterService service;

    @GetMapping
    @Operation(summary = "Both books' groups and ledgers, built-ins included, and the ledgers vouchers use")
    public MasterView get() {
        return service.getMaster();
    }

    @PostMapping("/groups")
    public ResponseEntity<GroupView> createGroup(@RequestBody GroupForm form) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createGroup(form));
    }

    @PutMapping("/groups/{id}")
    public GroupView updateGroup(@PathVariable String id, @RequestBody GroupForm form) {
        return service.updateGroup(id, form);
    }

    @DeleteMapping("/groups/{id}")
    public ResponseEntity<Void> deleteGroup(@PathVariable String id) {
        service.deleteGroup(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/ledgers")
    public ResponseEntity<LedgerView> createLedger(@RequestBody LedgerForm form) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createLedger(form));
    }

    @PostMapping("/ledgers/bulk")
    @Operation(summary = "Several new ledgers; each is saved or reported on its own")
    public CreateLedgersResult createLedgers(@RequestBody List<LedgerForm> forms) {
        return service.createLedgers(forms);
    }

    @PutMapping("/ledgers/{id}")
    public LedgerView updateLedger(@PathVariable String id, @RequestBody LedgerForm form) {
        return service.updateLedger(id, form);
    }

    @DeleteMapping("/ledgers/{id}")
    public ResponseEntity<Void> deleteLedger(@PathVariable String id) {
        service.deleteLedger(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/books/{book}/clear")
    @Operation(summary = "Remove a book's own groups and ledgers (ledgers used in vouchers stay)")
    public ClearBookResult clearBook(@PathVariable String book) {
        return service.clearBook(book);
    }

    @PostMapping("/upload")
    @Operation(summary = "Upload a browser's own chart, kept there before the server had one")
    public UploadResult upload(@RequestBody UploadRequest request) {
        return service.upload(request);
    }
}
