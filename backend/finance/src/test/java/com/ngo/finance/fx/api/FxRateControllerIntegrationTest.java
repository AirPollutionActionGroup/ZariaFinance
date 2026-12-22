package com.ngo.finance.fx.api;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The rate lookup behind the funding form's FX field. Live Frankfurter lookups
 * are switched off here (no network in tests), so these cover INR at par and
 * the "no rate" answer the form turns into manual entry.
 */
@SpringBootTest
@TestPropertySource(properties = "zaria.fx.frankfurter.enabled=false")
@AutoConfigureMockMvc
public class FxRateControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @WithMockUser
    void testInrReturnsParWithoutALookup() throws Exception {
        mockMvc.perform(get("/api/v1/fx-rates").param("currency", "INR").param("date", "2026-07-26"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rateToInr").value(1))
                .andExpect(jsonPath("$.source").value("PAR"))
                .andExpect(jsonPath("$.stale").value(false));
    }

    @Test
    @WithMockUser
    void testNoLiveRateReturnsNullRateRatherThanAnError() throws Exception {
        // 200 with a null rate so the form falls back to manual entry quietly.
        mockMvc.perform(get("/api/v1/fx-rates").param("currency", "ZZZ").param("date", "2026-07-26"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rateToInr").value(nullValue()))
                .andExpect(jsonPath("$.rateDate").value(nullValue()))
                .andExpect(jsonPath("$.requestedDate").value("2026-07-26"))
                .andExpect(jsonPath("$.source").value("UNAVAILABLE"));
    }

    @Test
    @WithMockUser
    void testCurrencyIsCaseInsensitive() throws Exception {
        // The form uppercases, but the API shouldn't rely on it.
        mockMvc.perform(get("/api/v1/fx-rates").param("currency", "inr").param("date", "2026-01-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("INR"))
                .andExpect(jsonPath("$.source").value("PAR"));
        mockMvc.perform(get("/api/v1/fx-rates").param("currency", "usd").param("date", "2026-01-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("USD"));
    }
}
