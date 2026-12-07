package com.ngo.finance.masters.releasecriteriontype.service;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.masters.releasecriteriontype.dto.ReleaseCriterionTypeRequest;
import com.ngo.finance.masters.releasecriteriontype.dto.ReleaseCriterionTypeResponse;
import com.ngo.finance.masters.releasecriteriontype.entity.ReleaseCriterionType;
import com.ngo.finance.masters.releasecriteriontype.repository.ReleaseCriterionTypeRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Release criterion type master: what must happen before a tranche is
 * released. A criterion stores the type's code, so renaming a type renames it
 * everywhere; a system type keeps its form (its extra fields), so saved
 * criteria and their checks stay consistent.
 */
@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class ReleaseCriterionTypeService {

    private static final int STEP = 10;

    private final ReleaseCriterionTypeRepository repository;

    @Transactional(readOnly = true)
    public List<ReleaseCriterionTypeResponse> list(String search, boolean activeOnly) {
        List<ReleaseCriterionType> rows = search != null && !search.isBlank()
                ? repository.search(search.trim())
                : repository.findAllByOrderBySortOrderAscNameAsc();
        Map<String, Long> used = usage();
        return rows.stream()
                .filter(t -> !activeOnly || Boolean.TRUE.equals(t.getStatus()))
                .map(t -> ReleaseCriterionTypeResponse.of(t, used.getOrDefault(t.getCode(), 0L)))
                .toList();
    }

    @Transactional(readOnly = true)
    public ReleaseCriterionTypeResponse get(Long id) {
        ReleaseCriterionType type = findOrThrow(id);
        return ReleaseCriterionTypeResponse.of(type, usage().getOrDefault(type.getCode(), 0L));
    }

    public ReleaseCriterionTypeResponse create(ReleaseCriterionTypeRequest request) {
        String name = request.getName().trim();
        if (repository.existsByNameIgnoreCase(name)) {
            throw duplicate(name);
        }
        ReleaseCriterionType saved = repository.save(ReleaseCriterionType.builder()
                .code(uniqueCode(name))
                .name(name)
                .description(blankToNull(request.getDescription()))
                .form(request.getForm())
                .needsReminder(Boolean.TRUE.equals(request.getNeedsReminder()))
                .sortOrder(request.getSortOrder() != null ? request.getSortOrder() : repository.maxSortOrder() + STEP)
                .system(false)
                .status(request.getStatus() == null || request.getStatus())
                .build());
        log.info("Release criterion type {} ({}) created", saved.getCode(), saved.getName());
        return ReleaseCriterionTypeResponse.of(saved, 0L);
    }

    public ReleaseCriterionTypeResponse update(Long id, ReleaseCriterionTypeRequest request) {
        ReleaseCriterionType entity = findOrThrow(id);
        String name = request.getName().trim();
        if (!name.equalsIgnoreCase(entity.getName()) && repository.existsByNameIgnoreCase(name)) {
            throw duplicate(name);
        }
        if (request.getForm() != entity.getForm()) {
            if (Boolean.TRUE.equals(entity.getSystem())) {
                throw invalid("form", "'" + entity.getName() + "' is built in — its form can't change");
            }
            long used = usage().getOrDefault(entity.getCode(), 0L);
            if (used > 0) {
                throw invalid("form", "Used on " + used + " release " + (used == 1 ? "criterion" : "criteria")
                        + " — its form can't change. Add a new type instead.");
            }
            entity.setForm(request.getForm());
        }
        entity.setName(name);
        entity.setDescription(blankToNull(request.getDescription()));
        entity.setNeedsReminder(Boolean.TRUE.equals(request.getNeedsReminder()));
        if (request.getSortOrder() != null) {
            entity.setSortOrder(request.getSortOrder());
        }
        if (request.getStatus() != null) {
            entity.setStatus(request.getStatus());
        }
        ReleaseCriterionType saved = repository.save(entity);
        return ReleaseCriterionTypeResponse.of(saved, usage().getOrDefault(saved.getCode(), 0L));
    }

    public void setActive(Long id, boolean active) {
        ReleaseCriterionType entity = findOrThrow(id);
        entity.setStatus(active);
        repository.save(entity);
        log.info("Release criterion type {} {}", entity.getCode(), active ? "activated" : "deactivated");
    }

    /** Removes a type no criterion uses; one in use can only be deactivated. */
    public void delete(Long id) {
        ReleaseCriterionType entity = findOrThrow(id);
        if (Boolean.TRUE.equals(entity.getSystem())) {
            throw invalid("id", "'" + entity.getName() + "' is built in and can't be deleted — deactivate it instead");
        }
        long used = usage().getOrDefault(entity.getCode(), 0L);
        if (used > 0) {
            throw invalid("id", "Used on " + used + " release " + (used == 1 ? "criterion" : "criteria")
                    + " — deactivate it instead");
        }
        repository.delete(entity);
        log.info("Release criterion type {} deleted", entity.getCode());
    }

    /** Every type by code, for checking and labelling saved criteria. */
    @Transactional(readOnly = true)
    public Map<String, ReleaseCriterionType> byCode() {
        Map<String, ReleaseCriterionType> map = new HashMap<>();
        repository.findAll().forEach(t -> map.put(t.getCode(), t));
        return map;
    }

    private Map<String, Long> usage() {
        Map<String, Long> used = new HashMap<>();
        for (Object[] row : repository.countCriteriaByCode()) {
            used.put((String) row[0], (Long) row[1]);
        }
        return used;
    }

    /** BOARD_RESOLUTION from "Board resolution"; _2, _3 … when taken. */
    private String uniqueCode(String name) {
        String base = name.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (base.isEmpty()) {
            base = "CRITERION";
        }
        if (base.length() > 50) {
            base = base.substring(0, 50);
        }
        String code = base;
        for (int n = 2; repository.existsByCode(code); n++) {
            code = base + "_" + n;
        }
        return code;
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text.trim();
    }

    private static ValidationException duplicate(String name) {
        return invalid("name", "A release criterion named '" + name + "' already exists");
    }

    private static ValidationException invalid(String field, String message) {
        return new ValidationException(message, new HashMap<>(Map.of(field, message)));
    }

    private ReleaseCriterionType findOrThrow(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Release criterion type", id));
    }
}
