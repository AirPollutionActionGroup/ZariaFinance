package com.ngo.finance.funding.extraction;

import com.ngo.finance.common.exception.DonorModuleException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.donor.repository.DonorRepository;
import com.ngo.finance.employee.service.EmployeeDocumentService;
import com.ngo.finance.funding.extraction.DonorMatcher.Donor;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.Semaphore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/** Reads an uploaded agreement and suggests values for the funding form. Stores nothing. */
@Service
public class AgreementExtractionService {

    private static final Logger log = LoggerFactory.getLogger(AgreementExtractionService.class);

    static final long MAX_BYTES = 25L * 1024 * 1024;
    /** OCR is heavy: more than this at once would slow the rest of the application. */
    private static final int MAX_AT_ONCE = 2;

    private final Semaphore slots = new Semaphore(MAX_AT_ONCE);
    private final boolean enabled;
    private final DocumentTextReader reader;
    private final DonorRepository donorRepository;

    public AgreementExtractionService(@Value("${zaria.extraction.enabled:true}") boolean enabled,
            DocumentTextReader reader, DonorRepository donorRepository) {
        this.enabled = enabled;
        this.reader = reader;
        this.donorRepository = donorRepository;
    }

    public AgreementExtraction extract(MultipartFile file) {
        if (!enabled) {
            throw new DonorModuleException("Auto-fill from a document is turned off", HttpStatus.SERVICE_UNAVAILABLE);
        }
        if (file == null || file.isEmpty()) {
            throw new ValidationException("Choose a file to read");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new ValidationException("File is larger than 25 MB");
        }
        if (!slots.tryAcquire()) {
            throw new DonorModuleException("Other documents are being read. Try again in a minute.",
                    HttpStatus.TOO_MANY_REQUESTS);
        }
        try {
            long started = System.nanoTime();
            byte[] content = file.getBytes();
            String contentType = EmployeeDocumentService.detectContentType(content);
            if (contentType == null) {
                throw new ValidationException("Only PDF, JPG or PNG files can be read");
            }
            List<String> pages = reader.read(content, contentType);
            if (pages.stream().allMatch(String::isBlank)) {
                throw new ValidationException("No readable text was found. Try a clearer scan.");
            }
            List<Donor> donors = donorRepository.findAllActive().stream()
                    .map(d -> new Donor(d.getId(), d.getDonorName(), d.getDonorCode()))
                    .toList();
            AgreementExtraction result = AgreementRules.extract(pages, DonorMatcher.match(pages, donors));
            // Never log names, values or text from the document.
            log.info("Read a {}-page agreement in {} ms", pages.size(), (System.nanoTime() - started) / 1_000_000);
            return result;
        } catch (IOException e) {
            throw new ValidationException("Could not read the uploaded file");
        } finally {
            slots.release();
        }
    }
}
