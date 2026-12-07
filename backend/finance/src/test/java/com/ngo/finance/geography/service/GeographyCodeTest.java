package com.ngo.finance.geography.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.ngo.finance.common.exception.ValidationException;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** Codes given to a country or state added without one. */
class GeographyCodeTest {

    @Test
    void oneWordNameTakesItsFirstLettersThenANumber() {
        assertThat(GeographyMasterService.codeFromName("France", Stream.of())).isEqualTo("FR");
        assertThat(GeographyMasterService.codeFromName("France", Stream.of("FR"))).isEqualTo("FRA");
        assertThat(GeographyMasterService.codeFromName("France", Stream.of("fr", "FRA"))).isEqualTo("FR2");
        assertThat(GeographyMasterService.codeFromName("France", Stream.of("FR", "FRA", "FR2"))).isEqualTo("FR3");
    }

    @Test
    void severalWordsTakeTheirInitials() {
        assertThat(GeographyMasterService.codeFromName("Tamil Nadu", Stream.of())).isEqualTo("TN");
        assertThat(GeographyMasterService.codeFromName("United Kingdom", Stream.of())).isEqualTo("UK");
        assertThat(GeographyMasterService.codeFromName("Dadra and Nagar Haveli", Stream.of("DA"))).isEqualTo("DAN");
        assertThat(GeographyMasterService.codeFromName("Tamil Nadu", Stream.of("TN"))).isEqualTo("TA");
        assertThat(GeographyMasterService.codeFromName("Côte d'Ivoire", Stream.of())).isEqualTo("CD");
    }

    @Test
    void aNameWithoutLettersIsAskedFor() {
        assertThatThrownBy(() -> GeographyMasterService.codeFromName("—", Stream.of())).isInstanceOf(ValidationException.class);
    }
}
