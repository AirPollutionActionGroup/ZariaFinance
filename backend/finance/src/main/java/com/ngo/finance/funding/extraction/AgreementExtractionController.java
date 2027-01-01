package com.ngo.finance.funding.extraction;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Tag(name = "Funding", description = "Fund profile and grant agreement as one record")
public class AgreementExtractionController {

    private final AgreementExtractionService extractionService;

    public AgreementExtractionController(AgreementExtractionService extractionService) {
        this.extractionService = extractionService;
    }

    @PostMapping(path = "/api/v1/funding/extract", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Read an agreement (PDF, JPG or PNG up to 25 MB) and suggest values for the funding form; saves nothing")
    public AgreementExtraction extract(@RequestParam(name = "file", required = false) MultipartFile file) {
        return extractionService.extract(file);
    }
}
