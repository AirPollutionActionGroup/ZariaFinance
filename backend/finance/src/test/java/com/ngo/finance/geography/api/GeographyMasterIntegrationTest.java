package com.ngo.finance.geography.api;

import com.ngo.finance.geography.dto.GeographyMasterRequest;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** /api/v1/geography/masters — country → state → district → city, codes given out, names unique, inactive left out of the dropdowns. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
class GeographyMasterIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private JsonNode create(String level, GeographyMasterRequest req, int expected) throws Exception {
        String body = mockMvc.perform(post("/api/v1/geography/masters/" + level).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(req)))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private JsonNode getJson(String url) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get(url)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private static boolean hasName(JsonNode list, String field, String name) {
        for (JsonNode n : list) {
            if (name.equals(n.path(field).asText())) {
                return true;
            }
        }
        return false;
    }

    @Test
    void buildsTheChainWithCodesAndChecks() throws Exception {
        JsonNode country = create("countries", GeographyMasterRequest.builder().name(" Testland ").code("zq").build(), 201);
        assertThat(country.path("code").asText()).isEqualTo("ZQ");
        assertThat(country.path("status").asText()).isEqualTo("ACTIVE");
        long countryId = country.path("id").asLong();

        create("countries", GeographyMasterRequest.builder().name("TESTLAND").code("ZQ2").build(), 400);
        create("countries", GeographyMasterRequest.builder().name("Otherland").code("ZQ").build(), 400);
        assertThat(create("countries", GeographyMasterRequest.builder().name("No Code Land").build(), 201)
                .path("code").asText()).matches("[A-Z]{2,3}\\d*");

        JsonNode state = create("states", GeographyMasterRequest.builder().name("Test State").code("ZQ").parentId(countryId).build(), 201);
        long stateId = state.path("id").asLong();
        assertThat(state.path("parentName").asText()).isEqualTo("Testland");
        create("states", GeographyMasterRequest.builder().name("test state").code("ZR").parentId(countryId).build(), 400);
        create("states", GeographyMasterRequest.builder().name("Orphan").code("ZO").build(), 400);

        // District and city codes are given under the parent's.
        JsonNode district = create("districts", GeographyMasterRequest.builder().name("Test District").parentId(stateId).build(), 201);
        assertThat(district.path("code").asText()).isEqualTo("ZQ-001");
        JsonNode district2 = create("districts", GeographyMasterRequest.builder().name("Test District Two").parentId(stateId).build(), 201);
        assertThat(district2.path("code").asText()).isEqualTo("ZQ-002");
        long districtId = district.path("id").asLong();

        JsonNode city = create("cities", GeographyMasterRequest.builder().name("Test City").parentId(districtId).build(), 201);
        assertThat(city.path("code").asText()).isEqualTo("ZQ-001-001");
        assertThat(city.path("path").asText()).isEqualTo("Test State · Testland");
        // A code that can't be made within 10 characters is asked for, not cut short.
        JsonNode longState = create("states", GeographyMasterRequest.builder().name("Long Code State").code("ZQLONG").parentId(countryId).build(), 201);
        JsonNode longDistrict = create("districts", GeographyMasterRequest.builder().name("Long Code District")
                .parentId(longState.path("id").asLong()).build(), 201);
        assertThat(longDistrict.path("code").asText()).isEqualTo("ZQLONG-001");
        JsonNode askedFor = create("cities", GeographyMasterRequest.builder().name("Long Code City")
                .parentId(longDistrict.path("id").asLong()).build(), 400);
        assertThat(askedFor.path("message").asText()).contains("Give a code");
        create("cities", GeographyMasterRequest.builder().name("Long Code City").code("ZQL-C1")
                .parentId(longDistrict.path("id").asLong()).build(), 201);

        // A country or state added without a code gets one from its name; its cities still fit in 10 characters.
        JsonNode autoCountry = create("countries", GeographyMasterRequest.builder().name("Qxv Wyland").build(), 201);
        assertThat(autoCountry.path("code").asText()).matches("QW|QXW|QX|QXV|QW\\d+");
        JsonNode autoState = create("states", GeographyMasterRequest.builder().name("Qxv Wy State")
                .parentId(autoCountry.path("id").asLong()).build(), 201);
        String stateCode = autoState.path("code").asText();
        assertThat(stateCode).matches("[A-Z0-9]{2,5}");
        JsonNode autoDistrict = create("districts", GeographyMasterRequest.builder().name("Qxv District")
                .parentId(autoState.path("id").asLong()).build(), 201);
        JsonNode autoCity = create("cities", GeographyMasterRequest.builder().name("Qxv City")
                .parentId(autoDistrict.path("id").asLong()).build(), 201);
        assertThat(autoCity.path("code").asText().length()).isLessThanOrEqualTo(10);

        // A city name is unique in its state, across districts.
        create("cities", GeographyMasterRequest.builder().name("TEST CITY").parentId(district2.path("id").asLong()).build(), 400);

        // The list counts what's under each entry.
        JsonNode districts = getJson("/api/v1/geography/masters/districts?parentId=" + stateId);
        assertThat(districts).hasSize(2);
        assertThat(districts.get(0).path("childCount").asInt()).isEqualTo(1);

        // The form dropdowns show it while active, not once inactive.
        assertThat(hasName(getJson("/api/v1/geography/cities?stateId=" + stateId), "cityName", "Test City")).isTrue();
        mockMvc.perform(patch("/api/v1/geography/masters/cities/" + city.path("id").asLong() + "/deactivate").with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(hasName(getJson("/api/v1/geography/cities?stateId=" + stateId), "cityName", "Test City")).isFalse();
        assertThat(getJson("/api/v1/geography/masters/cities?parentId=" + districtId).get(0).path("status").asText()).isEqualTo("INACTIVE");

        // Renamed, but it stays where it is.
        String renamed = mockMvc.perform(put("/api/v1/geography/masters/cities/" + city.path("id").asLong()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(GeographyMasterRequest.builder().name("Test Town").build())))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(objectMapper.readTree(renamed).path("name").asText()).isEqualTo("Test Town");
        mockMvc.perform(put("/api/v1/geography/masters/cities/" + city.path("id").asLong()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(GeographyMasterRequest.builder().name("Test Town")
                                .parentId(district2.path("id").asLong()).build())))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/geography/masters/planets")).andExpect(status().isNotFound());
    }
}
