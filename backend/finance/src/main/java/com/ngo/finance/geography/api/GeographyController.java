package com.ngo.finance.geography.api;

import com.ngo.finance.geography.dto.CityLookupResponse;
import com.ngo.finance.geography.dto.CountryLookupResponse;
import com.ngo.finance.geography.dto.GeographyMasterRequest;
import com.ngo.finance.geography.dto.GeographyMasterResponse;
import com.ngo.finance.geography.dto.StateLookupResponse;
import com.ngo.finance.geography.service.GeographyLevel;
import com.ngo.finance.geography.service.GeographyMasterService;
import com.ngo.finance.geography.service.GeographyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Geography — countries, states, districts and cities.
 *
 * <ul>
 *   <li>{@code /countries}, {@code /states}, {@code /cities}: the active entries, for the forms' and imports' dropdowns.</li>
 *   <li>{@code /masters/{level}} (countries, states, districts, cities): Masters → Geography — every entry,
 *       active or not, with add, rename and (de)activate.</li>
 * </ul>
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/geography")
@RequiredArgsConstructor
@Tag(name = "Geography", description = "Country / state / district / city lookups and masters")
public class GeographyController {

    private final GeographyService geographyService;
    private final GeographyMasterService masterService;

    // ── Lookups for the dropdowns (active only) ─────────────────────────────

    @GetMapping("/countries")
    @Operation(summary = "Get all active countries")
    public ResponseEntity<List<CountryLookupResponse>> getCountries() {
        log.info("GET /api/v1/geography/countries - Fetching active countries");
        return ResponseEntity.ok(geographyService.getActiveCountries());
    }

    @GetMapping("/states")
    @Operation(summary = "Get active states, optionally filtered by country")
    public ResponseEntity<List<StateLookupResponse>> getStates(@RequestParam(required = false) Long countryId) {
        log.info("GET /api/v1/geography/states - Fetching active states for countryId: {}", countryId);
        List<StateLookupResponse> states = countryId != null
                ? geographyService.getActiveStatesByCountry(countryId)
                : geographyService.getActiveStates();
        return ResponseEntity.ok(states);
    }

    @GetMapping("/cities")
    @Operation(summary = "Get active cities, optionally filtered by state")
    public ResponseEntity<List<CityLookupResponse>> getCities(@RequestParam(required = false) Long stateId) {
        log.info("GET /api/v1/geography/cities - Fetching active cities for stateId: {}", stateId);
        List<CityLookupResponse> cities = stateId != null
                ? geographyService.getActiveCitiesByState(stateId)
                : geographyService.getActiveCities();
        return ResponseEntity.ok(cities);
    }

    // ── Masters → Geography ─────────────────────────────────────────────────

    @GetMapping("/masters/{level}")
    @Operation(summary = "All entries of a level, active or not, optionally under one parent")
    public ResponseEntity<List<GeographyMasterResponse>> listMaster(@PathVariable String level,
            @RequestParam(required = false) Long parentId) {
        return ResponseEntity.ok(masterService.list(GeographyLevel.of(level), parentId));
    }

    @PostMapping("/masters/{level}")
    @Operation(summary = "Add a country, state, district or city")
    public ResponseEntity<GeographyMasterResponse> createMaster(@PathVariable String level,
            @Valid @RequestBody GeographyMasterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(masterService.create(GeographyLevel.of(level), request));
    }

    @PutMapping("/masters/{level}/{id}")
    @Operation(summary = "Rename an entry or change its code")
    public ResponseEntity<GeographyMasterResponse> updateMaster(@PathVariable String level, @PathVariable Long id,
            @Valid @RequestBody GeographyMasterRequest request) {
        return ResponseEntity.ok(masterService.update(GeographyLevel.of(level), id, request));
    }

    @PatchMapping("/masters/{level}/{id}/activate")
    @Operation(summary = "Offer the entry in the dropdowns again")
    public ResponseEntity<Void> activateMaster(@PathVariable String level, @PathVariable Long id) {
        masterService.setActive(GeographyLevel.of(level), id, true);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/masters/{level}/{id}/deactivate")
    @Operation(summary = "Stop offering the entry; records that use it keep it")
    public ResponseEntity<Void> deactivateMaster(@PathVariable String level, @PathVariable Long id) {
        masterService.setActive(GeographyLevel.of(level), id, false);
        return ResponseEntity.noContent().build();
    }
}
