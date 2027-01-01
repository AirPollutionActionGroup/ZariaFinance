package com.ngo.finance.funding.extraction;

import static org.assertj.core.api.Assertions.assertThat;

import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.funding.enums.ReportingFrequency;
import com.ngo.finance.funding.extraction.AgreementExtraction.DonorMatch;
import com.ngo.finance.funding.extraction.DonorMatcher.Donor;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** All names, numbers and wording here are made up. */
class AgreementRulesTest {

    private static final String MOU_PAGE_1 = """
            MEMORANDUM OF UNDERSTANDING
            This Memorandum of Understanding (“MoU”) is made and entered into on June 15, 2026
            by and between:
            SAMPLE WORKS (INDIA) LIMITED, a company having PAN ABCDE1234F
            The registration was granted on 19-01-2023. A proposal dated May 2, 2026 was submitted.
            The Company agrees to contribute an amount up to Rs. 36,50,000 (Rupees Thirty-Six
            Lakhs Fifty Thousand Only) as its Contribution. The Contribution shall be utilized by
            the Recipient for the Project.
            """;
    private static final String MOU_PAGE_2 = """
            Survey operations commenced on 9 January 2026.
            If the amount is not fully spent till March 31, 2027, it is refunded by April 10, 2027.
            4.1 The term of this MoU shall be from the date of this MoU up to 31st March,
            2027 unless terminated earlier.
            7.1 The records will be kept for a period of eight (8) years from the date of signing.
            Quarterly Progress report by October 10, 2026
            Half-yearly Financial Utilization by April 10, 2027
            """;
    private static final String MOU_SCHEDULE = """
            Schedule I
            I. Programme Name: Clean Streets in Sample City
            II. Total Amount Allocated: Rs. 36,50,000 (Rupees Thirty-Six Lakhs Fifty Thousand Only).
            VI. Time Frame: from June 15, 2026 to March 31, 2027
            """;

    private static AgreementExtraction read(String... pages) {
        return AgreementRules.extract(List.of(pages), List.of(new DonorMatch(1L, "Sample", "D1", 1, true)));
    }

    @Test
    void readsAnMouAndIgnoresItsOtherDates() {
        AgreementExtraction result = read(MOU_PAGE_1, MOU_PAGE_2, MOU_SCHEDULE);

        assertThat(result.agreementDate().value()).isEqualTo(LocalDate.of(2026, 6, 15));
        assertThat(result.startDate().value()).isEqualTo(LocalDate.of(2026, 6, 15));
        assertThat(result.startDate().page()).isEqualTo(3);
        assertThat(result.endDate().value()).isEqualTo(LocalDate.of(2027, 3, 31));
        assertThat(result.endDate().inferred()).isFalse();
        assertThat(result.amount().value()).isEqualByComparingTo("3650000");
        assertThat(result.amount().warning()).contains("up to");
        assertThat(result.currency()).isEqualTo("INR");
        assertThat(result.purpose().value()).isEqualTo("Clean Streets in Sample City");
        assertThat(result.fundMode().value()).isEqualTo(FundMode.RESTRICTED);
        // Two frequencies, one field: the user decides.
        assertThat(result.reportingFrequency()).isNull();
        assertThat(result.notes()).anyMatch(note -> note.contains("quarterly and half-yearly"));
    }

    @Test
    void worksOutTheStartWhenTheTermRunsFromSigning() {
        AgreementExtraction result = read(MOU_PAGE_1, MOU_PAGE_2);

        assertThat(result.startDate().value()).isEqualTo(LocalDate.of(2026, 6, 15));
        assertThat(result.startDate().inferred()).isTrue();
        assertThat(result.endDate().value()).isEqualTo(LocalDate.of(2027, 3, 31));
    }

    @Test
    void readsAGrantLetterAndSuggestsTheFinancialYear() {
        AgreementExtraction result = read("""
                14" January 2026

                Subject: Non-project specific Grant to "Foundation for Improving
                The Quality of Life"

                Dear Sir,
                I, having PAN ABCDE1234F, am pleased to give a non-
                project specific grant of Rs 75 Lacs (Rupees Seventy Five Lacs only) for FY 2025-26.
                """);

        assertThat(result.agreementDate().value()).isEqualTo(LocalDate.of(2026, 1, 14));
        assertThat(result.startDate().value()).isEqualTo(LocalDate.of(2025, 4, 1));
        assertThat(result.endDate().value()).isEqualTo(LocalDate.of(2026, 3, 31));
        assertThat(result.startDate().inferred()).isTrue();
        assertThat(result.endDate().inferred()).isTrue();
        assertThat(result.amount().value()).isEqualByComparingTo("7500000");
        assertThat(result.amount().warning()).isNull();
        assertThat(result.purpose().value()).isEqualTo("Non-project specific Grant");
        assertThat(result.fundMode().value()).isEqualTo(FundMode.UNRESTRICTED);
        assertThat(result.amount().quote()).doesNotContain("ABCDE1234F");
    }

    @Test
    void neverTakesTheGreetingAsThePurpose() {
        assertThat(read("Subject: -]\nDear Mr Sample,\nI am pleased to give a grant.").purpose()).isNull();
        // The second reading of the page has the heading the first one lost.
        assertThat(read("Subject: -]\nDear Mr Sample,\n\nSubject: Support for clean streets\nDear Mr Sample,")
                .purpose().value()).isEqualTo("Support for clean streets");
    }

    @Test
    void countsATermInMonths() {
        AgreementExtraction result = read("This agreement is executed on this 1st day of April, 2026. "
                + "The term shall be for a period of twelve (12) months from the date of signing. "
                + "The donor shall receive an annual report.");

        assertThat(result.startDate().value()).isEqualTo(LocalDate.of(2026, 4, 1));
        assertThat(result.endDate().value()).isEqualTo(LocalDate.of(2027, 3, 31));
        assertThat(result.endDate().inferred()).isTrue();
        assertThat(result.reportingFrequency().value()).isEqualTo(ReportingFrequency.ANNUAL);
        assertThat(result.reportingFrequency().warning()).contains("other reports");
    }

    @Test
    void leavesUnclearValuesBlank() {
        AgreementExtraction result = read("The grant of Rs. 5,00,000 and the grant of Rs. 7,00,000 are for FY 2025-26 "
                + "and FY 2026-27, paid in two instalments. Meetings are held on 03/04/2026.");

        assertThat(result.amount()).isNull();
        assertThat(result.agreementDate()).isNull();
        assertThat(result.startDate()).isNull();
        assertThat(result.endDate()).isNull();
        assertThat(result.notes()).anyMatch(n -> n.contains("Several amounts")).anyMatch(n -> n.contains("instalments"));
    }

    @Test
    void flagsDatesAndAmountsThatNeedAnotherLook() {
        AgreementExtraction result = read("This agreement is signed on 03/04/2026. "
                + "The total grant amount is Rs. 21,00,000 (Rupees One Lakh Only).");

        assertThat(result.agreementDate().value()).isEqualTo(LocalDate.of(2026, 4, 3));
        assertThat(result.agreementDate().warning()).contains("day and month");
        assertThat(result.amount().warning()).contains("words");
    }

    @Test
    void readsForeignAmounts() {
        AgreementExtraction result = read("The Foundation shall make a grant of US$ 120,000 to the recipient.");

        assertThat(result.amount().value()).isEqualByComparingTo("120000");
        assertThat(result.currency()).isEqualTo("USD");
    }

    @Test
    void skipsNumbersWithMisplacedCommasAndSmallAmounts() {
        // "₹48,00,000" read as "248,00,000"
        assertThat(DocumentAmounts.find("Rs. 248,00,000 and stamp paper of Rs. 100")).isEmpty();
        assertThat(DocumentAmounts.fromWords("Ninety Lacs")).isEqualByComparingTo(BigDecimal.valueOf(9_000_000));
        assertThat(DocumentAmounts.fromWords("Two Crore Five Hundred")).isEqualByComparingTo(BigDecimal.valueOf(20_000_500));
        assertThat(DocumentAmounts.fromWords("as agreed")).isNull();
    }

    @Test
    void readsDatesDespiteOcrSlips() {
        for (String text : List.of("July |, 2026", "1* July 2026", "1st day of July, 2026", "1-Jul-2026", "01/07/2026",
                "2026-07-01")) {
            assertThat(DocumentDates.find(text)).as(text).extracting(DocumentDates.Found::date)
                    .containsExactly(LocalDate.of(2026, 7, 1));
        }
        assertThat(DocumentDates.find("31/02/2026")).isEmpty();
    }

    @Test
    void findsDonorsByName() {
        List<Donor> donors = List.of(new Donor(1L, "Sample Works (India) Ltd.", "D1"), new Donor(2L, "Other Trust", "D2"),
                new Donor(3L, "Abc", "D3"), new Donor(4L, "Recorded Person Private Limited", "D4"));

        List<DonorMatch> matches = DonorMatcher.match(
                List.of("Recorded Person said abc.", "SAMPLE WORKS (INDIA) LIMITED, a company"), donors);

        assertThat(matches).extracting(DonorMatch::donorId).containsExactly(1L, 4L);
        assertThat(matches).extracting(DonorMatch::exact).containsExactly(true, false);
    }
}
