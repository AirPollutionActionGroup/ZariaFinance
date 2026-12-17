package com.ngo.finance.programme.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ngo.finance.programme.dto.request.CreateProgrammeRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
public class ProgrammeControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    @WithMockUser
    public void testCreateProgramme_Success() throws Exception {
        CreateProgrammeRequest request = CreateProgrammeRequest.builder()
                .programmeCode("PROG-TEST-1")
                .programmeName("Integration Test Programme")
                .description("Created by an integration test")
                .build();

        mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.programmeCode").value("PROG-TEST-1"))
                .andExpect(jsonPath("$.programmeName").value("Integration Test Programme"))
                .andExpect(jsonPath("$.isActive").value(true));
    }

    @Test
    @WithMockUser
    public void testCreateProgramme_WithoutCode_AutoGeneratesSequence() throws Exception {
        CreateProgrammeRequest request = CreateProgrammeRequest.builder()
                .programmeName("Auto-coded Programme")
                .build();

        mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.programmeCode").value(org.hamcrest.Matchers.matchesPattern("PROG-\\d{3,}")))
                .andExpect(jsonPath("$.programmeName").value("Auto-coded Programme"));
    }

    @Test
    @WithMockUser
    public void testCreateProgramme_DuplicateCode_Fails() throws Exception {
        CreateProgrammeRequest request = CreateProgrammeRequest.builder()
                .programmeCode("PROG-TEST-2")
                .programmeName("First")
                .build();
        mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated());

        CreateProgrammeRequest duplicate = CreateProgrammeRequest.builder()
                .programmeCode("PROG-TEST-2")
                .programmeName("Second")
                .build();
        mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicate)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.programmeCode").exists());
    }

    @Test
    @WithMockUser
    public void testGetProgrammeById_Success() throws Exception {
        CreateProgrammeRequest request = CreateProgrammeRequest.builder()
                .programmeCode("PROG-TEST-3")
                .programmeName("Fetchable Programme")
                .build();
        String body = mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        Long id = objectMapper.readTree(body).get("id").asLong();

        mockMvc.perform(get("/api/v1/programmes/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.programmeCode").value("PROG-TEST-3"));
    }

    @Test
    @WithMockUser
    public void testGetProgrammeById_NotFound() throws Exception {
        mockMvc.perform(get("/api/v1/programmes/999999"))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser
    public void testGetAllProgrammes_Success() throws Exception {
        mockMvc.perform(get("/api/v1/programmes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());
    }

    @Test
    @WithMockUser
    public void testActivateDeactivateProgramme_Success() throws Exception {
        CreateProgrammeRequest request = CreateProgrammeRequest.builder()
                .programmeCode("PROG-TEST-4")
                .programmeName("Togglable Programme")
                .build();
        String body = mockMvc.perform(post("/api/v1/programmes")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        Long id = objectMapper.readTree(body).get("id").asLong();

        mockMvc.perform(patch("/api/v1/programmes/" + id + "/deactivate").with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/programmes/" + id))
                .andExpect(jsonPath("$.isActive").value(false));

        mockMvc.perform(patch("/api/v1/programmes/" + id + "/activate").with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/programmes/" + id))
                .andExpect(jsonPath("$.isActive").value(true));
    }

    private Long createJson(String json) throws Exception {
        String body = mockMvc.perform(post("/api/v1/programmes").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asLong();
    }

    private org.springframework.test.web.servlet.ResultActions putJson(Long id, String json) throws Exception {
        return mockMvc.perform(put("/api/v1/programmes/" + id).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    @WithMockUser
    public void testUpdateProgrammeAndProject() throws Exception {
        Long programmeId = createJson("{\"programmeCode\":\"PROG-TEST-UPD\",\"programmeName\":\"Edit Me\"}");
        Long otherId = createJson("{\"programmeCode\":\"PROG-TEST-UPD2\",\"programmeName\":\"Other Programme\"}");
        Long projectId = createJson("{\"programmeCode\":\"PRJ-TEST-UPD\",\"programmeName\":\"Edit Project\",\"type\":\"Project\",\"parentProgrammeId\":"
                + programmeId + "}");

        // A programme: name, description and dates change; code, type and status stay.
        putJson(programmeId, "{\"programmeName\":\"  Edited Programme \",\"description\":\"New scope\",\"startDate\":\"2026-04-01\",\"endDate\":\"2027-03-31\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.programmeName").value("Edited Programme"))
                .andExpect(jsonPath("$.description").value("New scope"))
                .andExpect(jsonPath("$.startDate").value("2026-04-01"))
                .andExpect(jsonPath("$.programmeCode").value("PROG-TEST-UPD"))
                .andExpect(jsonPath("$.type").value("Programme"))
                .andExpect(jsonPath("$.status").value("Active"));

        // A project moves to another programme.
        putJson(projectId, "{\"programmeName\":\"Moved Project\",\"parentProgrammeId\":" + otherId + "}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.parentProgrammeId").value(otherId))
                .andExpect(jsonPath("$.parentProgrammeName").value("Other Programme"))
                .andExpect(jsonPath("$.programmeCode").value("PRJ-TEST-UPD"))
                .andExpect(jsonPath("$.type").value("Project"));

        // Refused: no parent, itself, a project as parent, end before start, no name, unknown id.
        putJson(projectId, "{\"programmeName\":\"Moved Project\"}").andExpect(status().isBadRequest());
        putJson(projectId, "{\"programmeName\":\"Moved Project\",\"parentProgrammeId\":" + projectId + "}").andExpect(status().isBadRequest());
        Long project2 = createJson("{\"programmeCode\":\"PRJ-TEST-UPD2\",\"programmeName\":\"Second Project\",\"type\":\"Project\",\"parentProgrammeId\":"
                + programmeId + "}");
        putJson(project2, "{\"programmeName\":\"Second Project\",\"parentProgrammeId\":" + projectId + "}").andExpect(status().isBadRequest());
        putJson(programmeId, "{\"programmeName\":\"Edited Programme\",\"startDate\":\"2027-04-01\",\"endDate\":\"2027-03-31\"}")
                .andExpect(status().isBadRequest());
        putJson(programmeId, "{\"programmeName\":\" \"}").andExpect(status().isBadRequest());
        putJson(999999999L, "{\"programmeName\":\"Nobody\"}").andExpect(status().isNotFound());
    }
}
