package com.ngo.finance.masters.releasecriteriontype.api;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Masters → Release criteria: what must happen before a tranche is released. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@WithMockUser
public class ReleaseCriterionTypeControllerIntegrationTest {

    private static final String URL = "/api/v1/release-criterion-types";

    @Autowired
    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper();

    private ResultActions send(MockHttpServletRequestBuilder builder, Object body) throws Exception {
        return mockMvc.perform(builder.with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode byCode(String code) throws Exception {
        String body = mockMvc.perform(get(URL)).andReturn().getResponse().getContentAsString();
        for (JsonNode row : objectMapper.readTree(body)) {
            if (code.equals(row.path("code").asText())) {
                return row;
            }
        }
        throw new AssertionError("No type " + code);
    }

    @Test
    void testTheElevenBuiltInTypesAreSeededInOrder() throws Exception {
        mockMvc.perform(get(URL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("ON_SIGNING"))
                .andExpect(jsonPath("$[0].form").value("NONE"))
                .andExpect(jsonPath("$[0].system").value(true))
                .andExpect(jsonPath("$[1].code").value("FIXED_DATE"))
                .andExpect(jsonPath("$[1].form").value("DATE"))
                .andExpect(jsonPath("$[*].code").value(hasItem("DONOR_APPROVAL")))
                .andExpect(jsonPath("$[*].name").value(hasItem("Auditor Utilisation Certificate (UC)")));
        JsonNode milestone = byCode("MILESTONE_BASED");
        org.junit.jupiter.api.Assertions.assertEquals("MILESTONE", milestone.path("form").asText());
        org.junit.jupiter.api.Assertions.assertTrue(milestone.path("needsReminder").asBoolean());
    }

    @Test
    void testCreateEditDeactivateDelete() throws Exception {
        String body = send(post(URL), Map.of("name", "Board resolution", "form", "NONE", "needsReminder", true))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("BOARD_RESOLUTION"))
                .andExpect(jsonPath("$.system").value(false))
                .andExpect(jsonPath("$.needsReminder").value(true))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(body).path("id").asLong();
        // New ones go last.
        org.junit.jupiter.api.Assertions.assertTrue(objectMapper.readTree(body).path("sortOrder").asInt() > 110);

        // Names are unique, ignoring case; a form is required.
        send(post(URL), Map.of("name", "board RESOLUTION", "form", "NONE"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.name").exists());
        send(post(URL), Map.of("name", "No form")).andExpect(status().isBadRequest());

        // Renaming keeps the code; an unused custom type may change its form.
        send(put(URL + "/{id}", id), Map.of("name", "Board approval", "form", "DATE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Board approval"))
                .andExpect(jsonPath("$.code").value("BOARD_RESOLUTION"))
                .andExpect(jsonPath("$.form").value("DATE"))
                .andExpect(jsonPath("$.needsReminder").value(false));

        mockMvc.perform(patch(URL + "/{id}/deactivate", id).with(csrf())).andExpect(status().isNoContent());
        mockMvc.perform(get(URL).param("activeOnly", "true"))
                .andExpect(jsonPath("$[*].name").value(not(hasItem("Board approval"))));

        mockMvc.perform(delete(URL + "/{id}", id).with(csrf())).andExpect(status().isNoContent());
        mockMvc.perform(get(URL + "/{id}", id)).andExpect(status().isNotFound());
    }

    @Test
    void testBuiltInTypesKeepTheirFormAndCannotBeDeleted() throws Exception {
        long id = byCode("FIXED_DATE").path("id").asLong();
        send(put(URL + "/{id}", id), Map.of("name", "Fixed date", "form", "NONE"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.form").exists());
        // Renaming is fine.
        send(put(URL + "/{id}", id), Map.of("name", "On a fixed date", "form", "DATE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("On a fixed date"));
        mockMvc.perform(delete(URL + "/{id}", id).with(csrf()))
                .andExpect(status().isBadRequest());
    }
}
