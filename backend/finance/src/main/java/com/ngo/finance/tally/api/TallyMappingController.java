package com.ngo.finance.tally.api;

import com.ngo.finance.tally.dto.TallyMappingRequest;
import com.ngo.finance.tally.dto.TallyMappingResponse;
import com.ngo.finance.tally.service.TallyMappingService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Tally Import — the saved "Tally ledger → Zariya" mappings. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/tally-mappings")
@Tag(name = "Tally Import", description = "Tally ledger mappings used to convert Tally vouchers into note imports")
public class TallyMappingController {

    private final TallyMappingService service;

    @GetMapping
    @Operation(summary = "All saved Tally ledger mappings")
    public ResponseEntity<List<TallyMappingResponse>> list() {
        return ResponseEntity.ok(service.list());
    }

    @PutMapping
    @Operation(summary = "Save the mapping for a Tally name and kind (creates or replaces it)")
    public ResponseEntity<TallyMappingResponse> save(@Valid @RequestBody TallyMappingRequest request) {
        return ResponseEntity.ok(service.save(request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a Tally ledger mapping")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
