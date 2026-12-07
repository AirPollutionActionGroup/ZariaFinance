package com.ngo.finance.geography.service;

import com.ngo.finance.geography.dto.CityLookupResponse;
import com.ngo.finance.geography.dto.CountryLookupResponse;
import com.ngo.finance.geography.dto.StateLookupResponse;
import java.util.List;

public interface GeographyService {

    List<CountryLookupResponse> getActiveCountries();

    List<StateLookupResponse> getActiveStates();

    List<StateLookupResponse> getActiveStatesByCountry(Long countryId);

    List<CityLookupResponse> getActiveCities();

    List<CityLookupResponse> getActiveCitiesByState(Long stateId);

    List<CityLookupResponse> getActiveCitiesByDistrict(Long districtId);
}
