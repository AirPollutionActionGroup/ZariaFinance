package com.ngo.finance.masters.releasecriteriontype.api;

import com.ngo.finance.masters.releasecriteriontype.dto.ReleaseCriterionTypeRequest;
import com.ngo.finance.masters.releasecriteriontype.dto.ReleaseCriterionTypeResponse;
import com.ngo.finance.masters.releasecriteriontype.service.ReleaseCriterionTypeService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/release-criterion-types")
@Tag(name = "Release criterion type", description = "Release criteria master APIs")
public class ReleaseCriterionTypeController {

    private final ReleaseCriterionTypeService service;

    @GetMapping
    @Operation(summary = "List release criterion types in order (activeOnly=true for the funding form)")
    public ResponseEntity<List<ReleaseCriterionTypeResponse>> list(
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "false") boolean activeOnly) {
        return ResponseEntity.ok(service.list(search, activeOnly));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get a release criterion type")
    public ResponseEntity<ReleaseCriterionTypeResponse> get(@PathVariable Long id) {
        return ResponseEntity.ok(service.get(id));
    }

    @PostMapping
    @Operation(summary = "Create a release criterion type")
    public ResponseEntity<ReleaseCriterionTypeResponse> create(@Valid @RequestBody ReleaseCriterionTypeRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update a release criterion type")
    public ResponseEntity<ReleaseCriterionTypeResponse> update(@PathVariable Long id,
            @Valid @RequestBody ReleaseCriterionTypeRequest request) {
        return ResponseEntity.ok(service.update(id, request));
    }

    @PatchMapping("/{id}/activate")
    @Operation(summary = "Activate a release criterion type")
    public ResponseEntity<Void> activate(@PathVariable Long id) {
        service.setActive(id, true);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/deactivate")
    @Operation(summary = "Deactivate a release criterion type (criteria that use it keep it)")
    public ResponseEntity<Void> deactivate(@PathVariable Long id) {
        service.setActive(id, false);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a release criterion type no criterion uses")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
