package com.ngo.finance.geography.service;

import com.ngo.finance.geography.dto.GeographyMasterRequest;
import com.ngo.finance.geography.dto.GeographyMasterResponse;
import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.geography.entity.CityMaster;
import com.ngo.finance.geography.entity.CountryMaster;
import com.ngo.finance.geography.entity.DistrictMaster;
import com.ngo.finance.geography.entity.StateMaster;
import com.ngo.finance.geography.repository.CityRepository;
import com.ngo.finance.geography.repository.CountryRepository;
import com.ngo.finance.geography.repository.DistrictRepository;
import com.ngo.finance.geography.repository.StateRepository;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Masters → Countries, States, Districts and Cities. Each sits under the one
 * before it; a city is found through its district's state. Entries are never
 * deleted — donors, employees and programmes point at them — only made
 * inactive, which takes them out of the dropdowns (GeographyController).
 *
 * Names are unique where a person picks them: a country, a state in its
 * country, a district in its state, a city in its state (imports match a city
 * by name within its state). Codes are unique as the tables require and are
 * given when left out: a country or state gets one from its name (FR, TN), a
 * district or city the next one under its parent (MH-003).
 */
@Service
@RequiredArgsConstructor
public class GeographyMasterService {

    private static final Pattern CODE = Pattern.compile("^[A-Z0-9][A-Z0-9-]{0,9}$");
    private static final int CODE_MAX = 10;

    private final CountryRepository countryRepository;
    private final StateRepository stateRepository;
    private final DistrictRepository districtRepository;
    private final CityRepository cityRepository;

    // ── List ────────────────────────────────────────────────────────────────

    /** Every entry of a level (active or not), optionally only those under one parent, by name. */
    @Transactional(readOnly = true)
    public List<GeographyMasterResponse> list(GeographyLevel level, Long parentId) {
        return switch (level) {
            case COUNTRIES -> {
                Map<Long, Long> states = countBy(stateRepository.findAll(), s -> s.getCountry().getId());
                yield countryRepository.findAll().stream()
                        .map(c -> country(c, states.getOrDefault(c.getId(), 0L).intValue()))
                        .sorted(BY_NAME).toList();
            }
            case STATES -> {
                Map<Long, Long> districts = countBy(districtRepository.findAll(), d -> d.getState().getId());
                yield stateRepository.findAll().stream()
                        .filter(s -> parentId == null || s.getCountry().getId().equals(parentId))
                        .map(s -> state(s, districts.getOrDefault(s.getId(), 0L).intValue()))
                        .sorted(BY_NAME).toList();
            }
            case DISTRICTS -> {
                Map<Long, Long> cities = countBy(cityRepository.findAll(), c -> c.getDistrict().getId());
                yield districtRepository.findAll().stream()
                        .filter(d -> parentId == null || d.getState().getId().equals(parentId))
                        .map(d -> district(d, cities.getOrDefault(d.getId(), 0L).intValue()))
                        .sorted(BY_NAME).toList();
            }
            case CITIES -> cityRepository.findAll().stream()
                    .filter(c -> parentId == null || c.getDistrict().getId().equals(parentId))
                    .map(this::city)
                    .sorted(BY_NAME).toList();
        };
    }

    // ── Create / edit ───────────────────────────────────────────────────────

    @Transactional
    public GeographyMasterResponse create(GeographyLevel level, GeographyMasterRequest req) {
        String name = name(req);
        boolean active = req.getActive() == null || req.getActive();
        String actor = blankToNull(req.getActor());
        return switch (level) {
            case COUNTRIES -> {
                String code = optionalCode(req.getCode());
                if (code == null) {
                    code = codeFromName(name, countryRepository.findAll().stream().map(CountryMaster::getCountryCode));
                }
                uniqueCountry(name, code, null);
                CountryMaster c = CountryMaster.builder().countryName(name).countryCode(code).isActive(active).build();
                c.setCreatedBy(actor);
                c.setUpdatedBy(actor);
                yield country(countryRepository.saveAndFlush(c), 0);
            }
            case STATES -> {
                CountryMaster country = countryRepository.findById(parent(req, "country"))
                        .orElseThrow(() -> new ResourceNotFoundException("Country", req.getParentId()));
                String code = optionalCode(req.getCode());
                if (code == null) {
                    code = codeFromName(name, stateRepository.findAll().stream().map(StateMaster::getStateCode));
                }
                uniqueState(name, code, country.getId(), null);
                StateMaster s = StateMaster.builder().stateName(name).stateCode(code).country(country).isActive(active).build();
                s.setCreatedBy(actor);
                s.setUpdatedBy(actor);
                yield state(stateRepository.saveAndFlush(s), 0);
            }
            case DISTRICTS -> {
                StateMaster state = stateRepository.findById(parent(req, "state"))
                        .orElseThrow(() -> new ResourceNotFoundException("State", req.getParentId()));
                uniqueDistrictName(name, state.getId(), null);
                String code = optionalCode(req.getCode());
                if (code == null) {
                    code = nextCode(state.getStateCode(), districtRepository.findAll().stream().map(DistrictMaster::getDistrictCode));
                }
                uniqueDistrictCode(code, null);
                DistrictMaster d = DistrictMaster.builder().districtName(name).districtCode(code).state(state).isActive(active).build();
                d.setCreatedBy(actor);
                d.setUpdatedBy(actor);
                yield district(districtRepository.saveAndFlush(d), 0);
            }
            case CITIES -> {
                DistrictMaster district = districtRepository.findById(parent(req, "district"))
                        .orElseThrow(() -> new ResourceNotFoundException("District", req.getParentId()));
                uniqueCityName(name, district.getState().getId(), null);
                String code = optionalCode(req.getCode());
                if (code == null) {
                    code = nextCode(district.getDistrictCode(), cityRepository.findAll().stream().map(CityMaster::getCityCode));
                }
                uniqueCityCode(code, null);
                CityMaster c = CityMaster.builder().cityName(name).cityCode(code).district(district).isActive(active).build();
                c.setCreatedBy(actor);
                c.setUpdatedBy(actor);
                yield city(cityRepository.saveAndFlush(c));
            }
        };
    }

    /**
     * Renames an entry or changes its code. Where it sits (its parent) doesn't
     * change: donors and employees saved with it keep their state and city together.
     */
    @Transactional
    public GeographyMasterResponse update(GeographyLevel level, Long id, GeographyMasterRequest req) {
        String name = name(req);
        String actor = blankToNull(req.getActor());
        return switch (level) {
            case COUNTRIES -> {
                CountryMaster c = countryRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Country", id));
                String code = optionalCode(req.getCode());
                code = code == null ? c.getCountryCode() : code;
                uniqueCountry(name, code, id);
                c.setCountryName(name);
                c.setCountryCode(code);
                c.setUpdatedBy(actor);
                yield country(countryRepository.saveAndFlush(c), (int) stateRepository.findAll().stream()
                        .filter(s -> s.getCountry().getId().equals(id)).count());
            }
            case STATES -> {
                StateMaster s = stateRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("State", id));
                sameParent(req, s.getCountry().getId(), "country");
                String code = optionalCode(req.getCode());
                code = code == null ? s.getStateCode() : code;
                uniqueState(name, code, s.getCountry().getId(), id);
                s.setStateName(name);
                s.setStateCode(code);
                s.setUpdatedBy(actor);
                yield state(stateRepository.saveAndFlush(s), districtRepository.findByStateId(id).size());
            }
            case DISTRICTS -> {
                DistrictMaster d = districtRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("District", id));
                sameParent(req, d.getState().getId(), "state");
                String code = optionalCode(req.getCode());
                code = code == null ? d.getDistrictCode() : code;
                uniqueDistrictName(name, d.getState().getId(), id);
                uniqueDistrictCode(code, id);
                d.setDistrictName(name);
                d.setDistrictCode(code);
                d.setUpdatedBy(actor);
                yield district(districtRepository.saveAndFlush(d), cityRepository.findByDistrictId(id).size());
            }
            case CITIES -> {
                CityMaster c = cityRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("City", id));
                sameParent(req, c.getDistrict().getId(), "district");
                String code = optionalCode(req.getCode());
                code = code == null ? c.getCityCode() : code;
                uniqueCityName(name, c.getDistrict().getState().getId(), id);
                uniqueCityCode(code, id);
                c.setCityName(name);
                c.setCityCode(code);
                c.setUpdatedBy(actor);
                yield city(cityRepository.saveAndFlush(c));
            }
        };
    }

    /** Active entries are offered in the dropdowns; inactive ones stay on records that already use them. */
    @Transactional
    public void setActive(GeographyLevel level, Long id, boolean active) {
        switch (level) {
            case COUNTRIES -> {
                CountryMaster c = countryRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Country", id));
                c.setIsActive(active);
                countryRepository.save(c);
            }
            case STATES -> {
                StateMaster s = stateRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("State", id));
                s.setIsActive(active);
                stateRepository.save(s);
            }
            case DISTRICTS -> {
                DistrictMaster d = districtRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("District", id));
                d.setIsActive(active);
                districtRepository.save(d);
            }
            case CITIES -> {
                CityMaster c = cityRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("City", id));
                c.setIsActive(active);
                cityRepository.save(c);
            }
        }
    }

    // ── Rows ────────────────────────────────────────────────────────────────

    private static final Comparator<GeographyMasterResponse> BY_NAME =
            Comparator.comparing(r -> r.getName().toLowerCase(Locale.ROOT));

    private static String status(Boolean active) {
        return Boolean.FALSE.equals(active) ? "INACTIVE" : "ACTIVE";
    }

    private GeographyMasterResponse country(CountryMaster c, int states) {
        return GeographyMasterResponse.builder().id(c.getId()).code(c.getCountryCode()).name(c.getCountryName())
                .status(status(c.getIsActive())).childCount(states).build();
    }

    private GeographyMasterResponse state(StateMaster s, int districts) {
        return GeographyMasterResponse.builder().id(s.getId()).code(s.getStateCode()).name(s.getStateName())
                .status(status(s.getIsActive())).parentId(s.getCountry().getId()).parentName(s.getCountry().getCountryName())
                .path(s.getCountry().getCountryName()).childCount(districts).build();
    }

    private GeographyMasterResponse district(DistrictMaster d, int cities) {
        StateMaster s = d.getState();
        return GeographyMasterResponse.builder().id(d.getId()).code(d.getDistrictCode()).name(d.getDistrictName())
                .status(status(d.getIsActive())).parentId(s.getId()).parentName(s.getStateName())
                .path(s.getStateName() + " · " + s.getCountry().getCountryName()).childCount(cities).build();
    }

    private GeographyMasterResponse city(CityMaster c) {
        DistrictMaster d = c.getDistrict();
        StateMaster s = d.getState();
        return GeographyMasterResponse.builder().id(c.getId()).code(c.getCityCode()).name(c.getCityName())
                .status(status(c.getIsActive())).parentId(d.getId()).parentName(d.getDistrictName())
                .path(s.getStateName() + " · " + s.getCountry().getCountryName()).build();
    }

    // ── Checks ──────────────────────────────────────────────────────────────

    private static <T> Map<Long, Long> countBy(List<T> rows, Function<T, Long> parent) {
        return rows.stream().collect(Collectors.groupingBy(parent, HashMap::new, Collectors.counting()));
    }

    private static boolean same(String a, String b) {
        return a != null && b != null && a.trim().equalsIgnoreCase(b.trim());
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private static String name(GeographyMasterRequest req) {
        return req.getName().trim().replaceAll("\\s+", " ");
    }

    private static Long parent(GeographyMasterRequest req, String what) {
        if (req.getParentId() == null) {
            throw new ValidationException("Pick the " + what);
        }
        return req.getParentId();
    }

    private static void sameParent(GeographyMasterRequest req, Long current, String what) {
        if (req.getParentId() != null && !req.getParentId().equals(current)) {
            throw new ValidationException("The " + what + " can't be changed — add a new entry under the other " + what + " instead");
        }
    }

    private static String optionalCode(String raw) {
        String code = blankToNull(raw);
        if (code == null) {
            return null;
        }
        code = code.toUpperCase(Locale.ROOT);
        if (!CODE.matcher(code).matches()) {
            throw new ValidationException("Code can have letters, digits and dashes, up to " + CODE_MAX + " characters");
        }
        return code;
    }

    /**
     * A code from the name, for a country or state given without one: the initials of a
     * name of several words (Tamil Nadu → TN, United Kingdom → UK), else its first two
     * letters (France → FR); taken → the first three letters (FRA), then a number (FR2, FR3…).
     */
    static String codeFromName(String name, Stream<String> takenCodes) {
        java.util.Set<String> taken = takenCodes.filter(Objects::nonNull)
                .map(c -> c.trim().toUpperCase(Locale.ROOT)).collect(Collectors.toSet());
        String plain = java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String[] words = plain.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9 ]", " ").trim().split("\\s+");
        String letters = String.join("", words);
        if (letters.isEmpty()) {
            throw new ValidationException("Give a code — one can't be made from the name " + name);
        }
        java.util.List<String> tries = new java.util.ArrayList<>();
        if (words.length > 1) {
            StringBuilder initials = new StringBuilder();
            for (String w : words) {
                if (!w.isEmpty() && initials.length() < 3) {
                    initials.append(w.charAt(0));
                }
            }
            tries.add(initials.substring(0, Math.min(2, initials.length())));
            tries.add(initials.toString());
        }
        tries.add(letters.substring(0, Math.min(2, letters.length())));
        tries.add(letters.substring(0, Math.min(3, letters.length())));
        for (String t : tries) {
            if (t.length() >= 2 && !taken.contains(t)) {
                return t;
            }
        }
        String base = tries.get(0).length() >= 2 ? tries.get(0) : letters.substring(0, Math.min(2, letters.length()));
        for (int n = 2; n < 1000; n++) {
            String t = base + n;
            if (!taken.contains(t)) {
                return t;
            }
        }
        throw new ValidationException("Give a code — no free one could be made from " + name);
    }

    /**
     * "MH" + MH-001, MH-002 taken → MH-003. Over 10 characters, the parent's dashes are
     * dropped (TNA-001 → TNA001-001, then TNA001001); still too long → ask for a code.
     */
    private static String nextCode(String parentCode, Stream<String> takenCodes) {
        List<String> taken = takenCodes.filter(Objects::nonNull).toList();
        String compact = parentCode.replace("-", "");
        for (String[] form : new String[][] {{parentCode, "-"}, {compact, "-"}, {compact, ""}}) {
            String prefix = form[0] + form[1];
            if (prefix.length() + 3 > CODE_MAX) {
                continue;
            }
            Pattern own = Pattern.compile("^" + Pattern.quote(prefix) + "(\\d+)$");
            int max = taken.stream().map(own::matcher).filter(Matcher::matches)
                    .mapToInt(m -> Integer.parseInt(m.group(1))).max().orElse(0);
            String code = prefix + String.format("%03d", max + 1);
            if (code.length() <= CODE_MAX) {
                return code;
            }
        }
        throw new ValidationException("Give a code (up to " + CODE_MAX + " characters) — one can't be made from " + parentCode);
    }

    private void uniqueCountry(String name, String code, Long self) {
        for (CountryMaster c : countryRepository.findAll()) {
            if (c.getId().equals(self)) {
                continue;
            }
            if (same(c.getCountryName(), name)) {
                throw new ValidationException("Country " + c.getCountryName() + " already exists");
            }
            if (same(c.getCountryCode(), code)) {
                throw new ValidationException("Code " + code + " is already used by " + c.getCountryName());
            }
        }
    }

    private void uniqueState(String name, String code, Long countryId, Long self) {
        for (StateMaster s : stateRepository.findAll()) {
            if (s.getId().equals(self)) {
                continue;
            }
            if (s.getCountry().getId().equals(countryId) && same(s.getStateName(), name)) {
                throw new ValidationException("State " + s.getStateName() + " already exists in " + s.getCountry().getCountryName());
            }
            if (same(s.getStateCode(), code)) {
                throw new ValidationException("Code " + code + " is already used by " + s.getStateName());
            }
        }
    }

    private void uniqueDistrictName(String name, Long stateId, Long self) {
        districtRepository.findByStateId(stateId).stream()
                .filter(d -> !d.getId().equals(self) && same(d.getDistrictName(), name)).findFirst()
                .ifPresent(d -> {
                    throw new ValidationException("District " + d.getDistrictName() + " already exists in " + d.getState().getStateName());
                });
    }

    private void uniqueDistrictCode(String code, Long self) {
        districtRepository.findAll().stream().filter(d -> !d.getId().equals(self) && same(d.getDistrictCode(), code)).findFirst()
                .ifPresent(d -> {
                    throw new ValidationException("Code " + code + " is already used by " + d.getDistrictName());
                });
    }

    private void uniqueCityName(String name, Long stateId, Long self) {
        cityRepository.findAll().stream()
                .filter(c -> !c.getId().equals(self) && c.getDistrict().getState().getId().equals(stateId) && same(c.getCityName(), name))
                .findFirst()
                .ifPresent(c -> {
                    throw new ValidationException("City " + c.getCityName() + " already exists in "
                            + c.getDistrict().getState().getStateName() + " (" + c.getDistrict().getDistrictName() + " district)");
                });
    }

    private void uniqueCityCode(String code, Long self) {
        cityRepository.findAll().stream().filter(c -> !c.getId().equals(self) && same(c.getCityCode(), code)).findFirst()
                .ifPresent(c -> {
                    throw new ValidationException("Code " + code + " is already used by " + c.getCityName());
                });
    }
}
