package com.ngo.finance.funding.extraction;

import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.funding.enums.ReportingFrequency;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * What was read from an uploaded agreement, as suggestions for the funding
 * form. Nothing here is saved: the user checks it and saves the form as usual.
 * A field that wasn't found, or is unclear, is null.
 *
 * @param donors up to three donors from the donor list named in the document, best first
 * @param notes  things the user has to decide or fill in by hand
 */
public record AgreementExtraction(
        int pageCount,
        List<DonorMatch> donors,
        Field<LocalDate> agreementDate,
        Field<LocalDate> startDate,
        Field<LocalDate> endDate,
        Field<BigDecimal> amount,
        String currency,
        Field<String> purpose,
        Field<FundMode> fundMode,
        Field<ReportingFrequency> reportingFrequency,
        List<String> notes) {

    /**
     * One suggested value and where it came from.
     *
     * @param quote    the words around it in the document
     * @param page     1-based page number
     * @param inferred true when worked out (e.g. from a financial year) instead of stated
     * @param warning  why the value needs a closer look, or null
     */
    public record Field<T>(T value, String quote, int page, boolean inferred, String warning) {

        Field<T> withWarning(String extra) {
            return new Field<>(value, quote, page, inferred, warning == null ? extra : warning + " " + extra);
        }
    }

    /** @param exact the full registered name was found, not just part of it */
    public record DonorMatch(Long donorId, String donorName, String donorCode, int page, boolean exact) {
    }
}
