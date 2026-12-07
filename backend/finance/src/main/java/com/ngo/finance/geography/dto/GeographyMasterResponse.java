package com.ngo.finance.geography.dto;

import lombok.Builder;
import lombok.Value;

/** One row of a geography master, with where it sits and how many entries are under it. */
@Value
@Builder
public class GeographyMasterResponse {
    Long id;
    String code;
    String name;
    /** ACTIVE / INACTIVE, as the other masters. */
    String status;
    /** The country of a state, the state of a district, the district of a city. */
    Long parentId;
    String parentName;
    /** The state's country, or the district's / city's state and country, e.g. "Maharashtra · India". */
    String path;
    /** States in a country, districts in a state, cities in a district; null for a city. */
    Integer childCount;
}
