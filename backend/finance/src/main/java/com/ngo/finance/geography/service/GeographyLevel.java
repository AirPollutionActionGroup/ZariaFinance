package com.ngo.finance.geography.service;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import java.util.Arrays;

/** The four geography masters, each under the one before it: country → state → district → city. */
public enum GeographyLevel {
    COUNTRIES("Country"),
    STATES("State"),
    DISTRICTS("District"),
    CITIES("City");

    private final String label;

    GeographyLevel(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }

    /** The path segment (countries, states, districts, cities) → the level. */
    public static GeographyLevel of(String path) {
        return Arrays.stream(values()).filter(l -> l.name().equalsIgnoreCase(path)).findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Geography master \"" + path + "\" doesn't exist"));
    }
}
