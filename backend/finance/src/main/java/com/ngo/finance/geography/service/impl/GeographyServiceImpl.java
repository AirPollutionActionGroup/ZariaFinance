package com.ngo.finance.geography.service.impl;

import com.ngo.finance.geography.dto.CityLookupResponse;
import com.ngo.finance.geography.dto.CountryLookupResponse;
import com.ngo.finance.geography.dto.StateLookupResponse;
import com.ngo.finance.geography.entity.CityMaster;
import com.ngo.finance.geography.entity.StateMaster;
import com.ngo.finance.geography.repository.CityRepository;
import com.ngo.finance.geography.repository.CountryRepository;
import com.ngo.finance.geography.repository.StateRepository;
import com.ngo.finance.geography.service.GeographyService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class GeographyServiceImpl implements GeographyService {

    private final CountryRepository countryRepository;
    private final StateRepository stateRepository;
    private final CityRepository cityRepository;

    // States and cities in name order — one added in Masters takes its place in the dropdowns.
    private static final java.util.Comparator<StateMaster> STATE_BY_NAME =
            java.util.Comparator.comparing(st -> st.getStateName().toLowerCase(java.util.Locale.ROOT));
    private static final java.util.Comparator<CityMaster> CITY_BY_NAME =
            java.util.Comparator.comparing(c -> c.getCityName().toLowerCase(java.util.Locale.ROOT));

    @Override
    public List<CountryLookupResponse> getActiveCountries() {
        return countryRepository.findByIsActive(true).stream()
                .map(country -> CountryLookupResponse.builder()
                        .id(country.getId())
                        .countryCode(country.getCountryCode())
                        .countryName(country.getCountryName())
                        .build())
                .toList();
    }

    @Override
    public List<StateLookupResponse> getActiveStates() {
        return stateRepository.findByIsActive(true).stream()
                .sorted(STATE_BY_NAME)
                .map(this::toLookupResponse)
                .toList();
    }

    @Override
    public List<StateLookupResponse> getActiveStatesByCountry(Long countryId) {
        return stateRepository.findByCountryIdAndIsActive(countryId, true).stream()
                .sorted(STATE_BY_NAME)
                .map(this::toLookupResponse)
                .toList();
    }

    private StateLookupResponse toLookupResponse(StateMaster state) {
        return StateLookupResponse.builder()
                .id(state.getId())
                .stateCode(state.getStateCode())
                .stateName(state.getStateName())
                .build();
    }

    @Override
    public List<CityLookupResponse> getActiveCities() {
        return cityRepository.findByIsActive(true).stream()
                .sorted(CITY_BY_NAME)
                .map(this::toLookupResponse)
                .toList();
    }

    @Override
    public List<CityLookupResponse> getActiveCitiesByState(Long stateId) {
        return cityRepository.findActiveCitiesByStateId(stateId).stream()
                .sorted(CITY_BY_NAME)
                .map(this::toLookupResponse)
                .toList();
    }

    @Override
    public List<CityLookupResponse> getActiveCitiesByDistrict(Long districtId) {
        return cityRepository.findByDistrictIdAndIsActive(districtId, true).stream()
                .sorted(CITY_BY_NAME)
                .map(this::toLookupResponse)
                .toList();
    }

    private CityLookupResponse toLookupResponse(CityMaster city) {
        return CityLookupResponse.builder()
                .id(city.getId())
                .cityCode(city.getCityCode())
                .cityName(city.getCityName())
                .build();
    }

}
