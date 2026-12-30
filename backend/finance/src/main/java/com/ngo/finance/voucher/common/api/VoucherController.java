package com.ngo.finance.voucher.common.api;

import com.ngo.finance.voucher.common.dto.VoucherDtos.CancelRequest;
import com.ngo.finance.voucher.common.dto.VoucherDtos.CountResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.CreateRequest;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UpdateManyRequest;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UpdateManyResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UpdateRequest;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UploadRequest;
import com.ngo.finance.voucher.common.dto.VoucherDtos.UploadResult;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.service.VoucherService;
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

/** Receipt, Payment, Contra and Journal vouchers. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/vouchers")
@Tag(name = "Vouchers", description = "Receipt, payment, contra and journal vouchers")
public class VoucherController {

    private final VoucherService service;

    @GetMapping
    @Operation(summary = "Every voucher, newest date first")
    public List<VoucherView> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    public VoucherView get(@PathVariable String id) {
        return service.get(id);
    }

    @PostMapping
    public ResponseEntity<VoucherView> create(@RequestBody CreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request.type(), request.form(), request.actor()));
    }

    @PutMapping("/{id}")
    public VoucherView update(@PathVariable String id, @RequestBody UpdateRequest request) {
        return service.update(id, request.form(), request.actor());
    }

    @PostMapping("/{id}/cancel")
    public VoucherView cancel(@PathVariable String id, @RequestBody CancelRequest request) {
        return service.cancel(id, request.reason(), request.actor());
    }

    @PostMapping("/update-many")
    @Operation(summary = "New details for several vouchers (connecting payments to journals)")
    public UpdateManyResult updateMany(@RequestBody UpdateManyRequest request) {
        return service.updateMany(request.changes(), request.actor());
    }

    @DeleteMapping("/by-type/{type}")
    @Operation(summary = "Delete every voucher of one type")
    public CountResult deleteAllOfType(@PathVariable String type) {
        return new CountResult(service.deleteAllOfType(type));
    }

    @DeleteMapping("/samples")
    @Operation(summary = "Delete every sample voucher")
    public CountResult deleteSamples() {
        return new CountResult(service.deleteSamples());
    }

    @PostMapping("/upload")
    @Operation(summary = "Upload whole vouchers made in a browser (its old store, or sample vouchers)")
    public UploadResult upload(@RequestBody UploadRequest request) {
        return service.upload(request.vouchers(), Boolean.TRUE.equals(request.sample()));
    }
}
