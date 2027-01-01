package com.ngo.finance.funding.extraction;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ngo.finance.config.SecurityConfig;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.donor.repository.DonorRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** POST /api/v1/funding/extract. */
@WebMvcTest(AgreementExtractionController.class)
@Import({SecurityConfig.class, AgreementExtractionService.class})
class AgreementExtractionControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private DocumentTextReader reader;

    @MockitoBean
    private DonorRepository donorRepository;

    private static MockMultipartFile pdf() {
        return new MockMultipartFile("file", "agreement.pdf", "application/pdf", "%PDF-1.7".getBytes());
    }

    @Test
    void returnsSuggestionsWithTheirSource() throws Exception {
        DonorMaster donor = DonorMaster.builder().donorCode("DN-1").donorName("Sample Trust").build();
        donor.setId(7L);
        when(donorRepository.findAllActive()).thenReturn(List.of(donor));
        when(reader.read(any(), eq("application/pdf"))).thenReturn(List.of("This agreement is made on July 1, 2026 "
                + "with Sample Trust. The total grant amount is Rs. 48,00,000."));

        mockMvc.perform(multipart("/api/v1/funding/extract").file(pdf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.donors[0].donorId").value(7))
                .andExpect(jsonPath("$.donors[0].exact").value(true))
                .andExpect(jsonPath("$.agreementDate.value").value("2026-07-01"))
                .andExpect(jsonPath("$.agreementDate.page").value(1))
                .andExpect(jsonPath("$.amount.value").value(4800000.0))
                .andExpect(jsonPath("$.currency").value("INR"))
                .andExpect(jsonPath("$.endDate").isEmpty());
    }

    @Test
    void rejectsMissingUnsupportedAndUnreadableFiles() throws Exception {
        mockMvc.perform(multipart("/api/v1/funding/extract"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/v1/funding/extract")
                        .file(new MockMultipartFile("file", "agreement.pdf", "application/pdf", "hello".getBytes())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Only PDF, JPG or PNG files can be read"));

        when(reader.read(any(), any())).thenReturn(List.of(" ", ""));
        mockMvc.perform(multipart("/api/v1/funding/extract").file(pdf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("No readable text was found. Try a clearer scan."));
    }
}
