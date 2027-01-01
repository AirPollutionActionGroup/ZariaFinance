package com.ngo.finance.funding.extraction;

import com.ngo.finance.common.enums.FundMode;
import com.ngo.finance.funding.enums.ReportingFrequency;
import com.ngo.finance.funding.extraction.AgreementExtraction.DonorMatch;
import com.ngo.finance.funding.extraction.AgreementExtraction.Field;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Picks the funding form's values out of an agreement's text, using the phrases
 * agreements and grant letters normally use. A document holds many dates and
 * amounts that don't belong on the form (proposal, registration, report and
 * refund dates), so a value is only taken when the words around it say what it
 * is. Anything unclear is left out: a blank is easier to spot than a wrong value.
 */
final class AgreementRules {

    private static final Pattern SIGNED_BEFORE = phrase(
            "\\b(?:made|entered\\s+into|executed|signed)\\b[^.]{0,80}?\\b(?:on|as\\s+of|dated|this)[\\s\"'(:]*(?:the\\s+|this\\s+)?$");
    private static final Pattern DATE_LABEL = phrase("^\\W*dated?\\s*[:-]?\\s*$");
    private static final Pattern BETWEEN_DATES =
            phrase("^[\\s,]*(?:to|till|until|up\\s?to|through|and|[-–—])\\s*$");
    private static final Pattern TERM_BEFORE = phrase(
            "\\b(?:time\\s*frame|term|duration|tenure|validity|valid|effective|commenc\\w*|(?:grant|project|agreement|funding)\\s+period|period\\s+of)\\b");
    private static final Pattern ENDS_BEFORE = phrase(
            "\\b(?:term|duration|tenure|validity|valid|in\\s+force|(?:grant|project|agreement|funding)\\s+period)\\b.*"
                    + "\\b(?:up\\s?to|until|till|through|(?:expir\\w*|end\\w*|conclud\\w*)\\s+on)\\s*(?:and\\s+including\\s*)?$");
    /** Not "commenced": that tells when some activity began, not when the grant does. */
    private static final Pattern STARTS_BEFORE = phrase(
            "\\b(?:agreement|mou|memorandum|grant|term|period)\\b[^.]{0,80}\\b"
                    + "(?:(?:commence|commences|commencing|start|starts|starting|begin|begins|beginning|effective)\\s+(?:on|from)|with\\s+effect\\s+from)\\s*$");
    private static final Pattern FROM_SIGNING = phrase(
            "\\bfrom\\s+the\\s+(?:effective\\s+date|date\\s+(?:of\\s+(?:this|the|its|signing|execution)|hereof))");
    private static final Pattern LENGTH = phrase(
            "\\b(?:period|term|duration|tenure|valid)\\b[^.]{0,60}?\\b(\\d{1,2})\\s*\\)?\\s*(month|year)s?\\b[^.]{0,80}");
    private static final Pattern OTHER_PERIOD = phrase("record|retain|preserv|confidential|notice|surviv|report");
    private static final Pattern FINANCIAL_YEAR =
            phrase("\\b(?:F\\.?\\s?Y\\.?|financial\\s+year)\\s*(20\\d{2})\\s*[-–/]\\s*(?:20)?(\\d{2})\\b");

    private static final Pattern TOTAL_BEFORE = phrase("\\btotal\\s+(?:\\w+\\s+){0,2}(?:amount|grant|contribution|budget|cost|outlay)");
    private static final Pattern GRANT_BEFORE =
            phrase("\\b(?:grant|contribut\\w*|donat\\w*|sanction\\w*|amount|sum|allocat\\w*|financial\\s+assistance)\\b");
    private static final Pattern PART_BEFORE =
            phrase("\\b(?:tranche|instal+ments?|liabilit\\w*|penalt\\w*|stamp|salary|overheads?|exceeding|turnover)\\b");
    private static final Pattern RATE_AFTER = phrase("^[\\s/=-]*\\(?(?:per|each|every|p\\.?\\s?[am]\\.)\\b");
    private static final Pattern UP_TO_BEFORE = phrase("\\bup\\s?to\\s*$");

    private static final String LINE_START = "(?im)^[\\W\\dIVXl]*";
    private static final List<Pattern> PURPOSE_LABELS = List.of(
            Pattern.compile(LINE_START + "(?:programme|program|project)\\s+(?:name|title)\\s*[:-]\\s*(\\S.*(?:\\R(?-i:[a-z&]).*)?)"),
            Pattern.compile(LINE_START + "(?:name|title)\\s+of\\s+the\\s+(?:programme|program|project)\\s*[:-]\\s*(\\S.*(?:\\R(?-i:[a-z&]).*)?)"),
            Pattern.compile(LINE_START + "purpose(?:\\s+of\\s+(?:the\\s+)?grant)?\\s*:\\s*(\\S.*(?:\\R(?-i:[a-z&]).*)?)"),
            Pattern.compile(LINE_START + "project\\s*:\\s*(\\S.*(?:\\R(?-i:[a-z&]).*)?)"));
    private static final Pattern SUBJECT = Pattern.compile(
            "(?ims)^\\W*sub(?:ject)?\\s*[:-]\\s*(.{5,300}?)(?=\\R\\s*\\R|\\R\\W*(?:dear|respected|sir|madam|ref)\\b)");
    private static final Pattern GREETING = phrase("\\b(?:dear|respected)\\b.*$");
    /** At least two real words: a badly scanned heading can come out as stray marks. */
    private static final Pattern READABLE = Pattern.compile("\\p{L}{3,}.*?\\p{L}{3,}");
    private static final Pattern TO_RECIPIENT =
            phrase("\\s+(?:to|for)\\s+[\"']*(?:the\\s+)?(?:foundation\\s+for\\s+improving|air\\s+pollution\\s+action|a-?pag\\b).*$");

    private static final Pattern UNRESTRICTED = phrase(
            "\\b(?:non[\\s-]*project[\\s-]*specific|unrestricted\\s+(?:grant|fund\\w*|contribution|donation|support)|(?:general|core)\\s+(?:operating\\s+)?support)\\b");
    private static final Pattern RESTRICTED = phrase(
            "\\b(?:restricted\\s+(?:grant|fund\\w*|contribution|donation)|earmarked"
                    + "|shall\\s+be\\s+(?:utili[sz]ed|used)\\b[^.]{0,40}\\bfor\\s+the\\s+(?:said\\s+)?project"
                    + "|(?:contribution|grant|funds?)\\b[^.]{0,40}\\butili[sz]ed\\s+in\\s+the\\s+project)\\b");

    private static final String REPORT_AFTER = "\\W+(?:\\w+\\W+){0,3}?(?:reports?|reporting|progress|utili[sz]ation)\\b";
    private static final Map<ReportingFrequency, Pattern> REPORTS = reports();
    private static final Pattern INSTALMENTS = phrase("\\b(?:tranches?|instal+ments?)\\b");
    private static final Pattern PAN = Pattern.compile("\\b[A-Z]{5}\\d{4}[A-Z]\\b");

    private final List<String> rawPages;
    /** The pages with line breaks removed, so phrases that wrap are still found. */
    private final List<String> pages;
    private final List<String> notes = new ArrayList<>();

    private AgreementRules(List<String> rawPages) {
        this.rawPages = rawPages.stream().map(AgreementRules::plainQuotes).toList();
        this.pages = this.rawPages.stream()
                .map(page -> page.replaceAll("(?<=\\w)-\\s*\\R\\s*", "-").replaceAll("\\s+", " ").trim())
                .toList();
    }

    static AgreementExtraction extract(List<String> pages, List<DonorMatch> donors) {
        return new AgreementRules(pages).extract(donors);
    }

    private AgreementExtraction extract(List<DonorMatch> donors) {
        if (donors.isEmpty()) {
            notes.add("No donor from your donor list was found in the document. Pick the donor, or add them first.");
        } else if (donors.size() > 1) {
            notes.add("The document names more than one donor from your list: "
                    + String.join(", ", donors.stream().map(DonorMatch::donorName).toList()) + ". Check the donor.");
        }
        Field<LocalDate> signed = agreementDate();
        Period period = period(signed);
        Money money = amount();
        Field<String> purpose = purpose();
        Field<FundMode> mode = fundMode();
        Field<ReportingFrequency> reporting = reportingFrequency();
        if (pages.stream().anyMatch(page -> INSTALMENTS.matcher(page).find())) {
            notes.add("The document mentions tranches or instalments. Add the payment schedule by hand.");
        }
        return new AgreementExtraction(pages.size(), donors, signed, period.start(), period.end(), money.amount(),
                money.currency(), purpose, mode, reporting, List.copyOf(notes));
    }

    // ---------- dates ----------

    private record Period(Field<LocalDate> start, Field<LocalDate> end) {
    }

    private Field<LocalDate> agreementDate() {
        for (int p = 0; p < Math.min(3, pages.size()); p++) {
            String page = pages.get(p);
            for (DocumentDates.Found date : DocumentDates.find(page)) {
                if (SIGNED_BEFORE.matcher(before(page, date.start(), 140)).find()) {
                    return dateField(p, date, false);
                }
            }
        }
        // A letter: the date stands on its own line near the top.
        if (!rawPages.isEmpty()) {
            List<String> top = rawPages.get(0).lines().map(String::trim).filter(line -> !line.isEmpty()).limit(15).toList();
            for (String line : top) {
                for (DocumentDates.Found date : DocumentDates.find(line)) {
                    String rest = line.substring(0, date.start());
                    boolean alone = rest.isBlank() && line.length() - date.end() <= 3;
                    if (alone || DATE_LABEL.matcher(rest).find()) {
                        return new Field<>(date.date(), line, 1, false, ambiguity(date));
                    }
                }
            }
        }
        return null;
    }

    private Period period(Field<LocalDate> signed) {
        Period stated = statedRange();
        Field<LocalDate> start = stated.start();
        Field<LocalDate> end = stated.end();

        for (int p = 0; p < pages.size(); p++) {
            String page = pages.get(p);
            for (DocumentDates.Found date : DocumentDates.find(page)) {
                String sentence = sentenceBefore(page, date.start());
                if (ENDS_BEFORE.matcher(sentence).find()) {
                    if (end == null) {
                        end = dateField(p, date, false);
                    } else if (!end.value().equals(date.date())) {
                        end = end.withWarning("Page " + (p + 1) + " gives a different end date.");
                    }
                    if (start == null && signed != null && FROM_SIGNING.matcher(sentence).find()) {
                        start = new Field<>(signed.value(), quote(page, date.start(), date.end()), p + 1, true,
                                "The term runs from the agreement date.");
                    }
                } else if (start == null && STARTS_BEFORE.matcher(sentence).find()) {
                    start = dateField(p, date, false);
                }
            }
        }
        if (end == null) {
            Period counted = countedPeriod(start, signed);
            start = counted.start();
            end = counted.end();
        }
        if (start == null && end == null) {
            return financialYear();
        }
        if (start != null && end != null && end.value().isBefore(start.value())) {
            end = end.withWarning("This is before the start date.");
        }
        return new Period(start, end);
    }

    /** "Time Frame: from July 1, 2026 to March 31, 2027". */
    private Period statedRange() {
        for (int p = 0; p < pages.size(); p++) {
            String page = pages.get(p);
            List<DocumentDates.Found> dates = DocumentDates.find(page);
            for (int i = 0; i + 1 < dates.size(); i++) {
                DocumentDates.Found from = dates.get(i);
                DocumentDates.Found to = dates.get(i + 1);
                if (to.start() < from.end() || !to.date().isAfter(from.date())
                        || !BETWEEN_DATES.matcher(page.substring(from.end(), to.start())).find()) {
                    continue;
                }
                String lead = before(page, from.start(), 100);
                if (TERM_BEFORE.matcher(lead).find() && !OTHER_PERIOD.matcher(lead).find()) {
                    return new Period(dateField(p, from, false), dateField(p, to, false));
                }
            }
        }
        return new Period(null, null);
    }

    /** "for a period of 12 months from the date of signing" — the end is worked out. */
    private Period countedPeriod(Field<LocalDate> start, Field<LocalDate> signed) {
        for (int p = 0; p < pages.size(); p++) {
            String page = pages.get(p);
            for (Matcher m = LENGTH.matcher(page); m.find();) {
                if (OTHER_PERIOD.matcher(sentenceBefore(page, m.start()) + m.group()).find()) {
                    continue; // e.g. records kept for eight (8) years
                }
                String quote = quote(page, m.start(), m.end());
                Field<LocalDate> from = start;
                if (from == null && signed != null && FROM_SIGNING.matcher(m.group()).find()) {
                    from = new Field<>(signed.value(), quote, p + 1, true, "The term runs from the agreement date.");
                }
                if (from == null) {
                    continue;
                }
                int count = Integer.parseInt(m.group(1));
                LocalDate end = (m.group(2).equalsIgnoreCase("year") ? from.value().plusYears(count)
                        : from.value().plusMonths(count)).minusDays(1);
                return new Period(from, new Field<>(end, quote, p + 1, true,
                        "Worked out from a term of " + count + " " + m.group(2).toLowerCase() + "(s)."));
            }
        }
        return new Period(start, null);
    }

    /** No dates, but one financial year: suggest 1 April to 31 March of it. */
    private Period financialYear() {
        Map<Integer, Field<LocalDate>> starts = new LinkedHashMap<>();
        for (int p = 0; p < pages.size(); p++) {
            String page = pages.get(p);
            for (Matcher m = FINANCIAL_YEAR.matcher(page); m.find();) {
                int year = Integer.parseInt(m.group(1));
                if (Integer.parseInt(m.group(2)) == (year + 1) % 100) {
                    starts.putIfAbsent(year, new Field<>(LocalDate.of(year, 4, 1), quote(page, m.start(), m.end()), p + 1,
                            true, "The document only gives a financial year."));
                }
            }
        }
        if (starts.size() != 1) {
            return new Period(null, null);
        }
        Field<LocalDate> start = starts.values().iterator().next();
        return new Period(start, new Field<>(start.value().plusYears(1).minusDays(1), start.quote(), start.page(), true,
                start.warning()));
    }

    private Field<LocalDate> dateField(int page, DocumentDates.Found date, boolean inferred) {
        return new Field<>(date.date(), quote(pages.get(page), date.start(), date.end()), page + 1, inferred, ambiguity(date));
    }

    private static String ambiguity(DocumentDates.Found date) {
        return date.ambiguous() ? "Read as day/month/year. Check the day and month." : null;
    }

    // ---------- amount ----------

    private record Money(Field<BigDecimal> amount, String currency) {
    }

    private Money amount() {
        record Candidate(int score, Field<BigDecimal> field, String currency) {
        }
        Map<String, Candidate> candidates = new LinkedHashMap<>();
        for (int p = 0; p < pages.size(); p++) {
            String page = pages.get(p);
            for (DocumentAmounts.Found found : DocumentAmounts.find(page)) {
                String lead = before(page, found.start(), 90);
                int score = 0;
                score += TOTAL_BEFORE.matcher(lead).find() ? 5 : 0;
                score += GRANT_BEFORE.matcher(lead).find() ? 3 : 0;
                score -= PART_BEFORE.matcher(lead).find() ? 4 : 0;
                score -= RATE_AFTER.matcher(page.substring(found.end())).find() ? 4 : 0;
                if (score <= 0) {
                    continue;
                }
                String warning = found.wordsDisagree() ? "The amount in words looks different." : null;
                if (UP_TO_BEFORE.matcher(lead).find()) {
                    warning = (warning == null ? "" : warning + " ") + "The document says \"up to\" this amount.";
                }
                Candidate next = new Candidate(score,
                        new Field<>(found.value(), quote(page, found.start(), found.end()), p + 1, false, warning),
                        found.currency());
                candidates.merge(found.currency() + found.value(), next,
                        (a, b) -> new Candidate(Math.max(a.score(), b.score()),
                                a.field().warning() != null || b.field().warning() == null ? a.field() : b.field(), a.currency()));
            }
        }
        List<Candidate> ranked = candidates.values().stream().sorted((a, b) -> b.score() - a.score()).toList();
        if (ranked.isEmpty()) {
            return new Money(null, null);
        }
        if (ranked.size() > 1 && ranked.get(0).score() == ranked.get(1).score()) {
            notes.add("Several amounts could be the total. Enter the total by hand.");
            return new Money(null, null);
        }
        return new Money(ranked.get(0).field(), ranked.get(0).currency());
    }

    // ---------- terms ----------

    private Field<String> purpose() {
        for (Pattern label : PURPOSE_LABELS) {
            Field<String> found = purpose(label);
            if (found != null) {
                return found;
            }
        }
        return purpose(SUBJECT);
    }

    private Field<String> purpose(Pattern label) {
        for (int p = 0; p < rawPages.size(); p++) {
            Matcher m = label.matcher(rawPages.get(p));
            while (m.find()) {
                String text = m.group(1).replaceAll("\\s+", " ").trim();
                String value = TO_RECIPIENT.matcher(GREETING.matcher(text).replaceFirst("")).replaceFirst("")
                        .replaceAll("^[\\s\"']+|[\\s\"'.,;]+$", "");
                if (value.length() <= 250 && READABLE.matcher(value).find()) {
                    return new Field<>(value, mask(m.group().replaceAll("\\s+", " ").trim()), p + 1, false, null);
                }
            }
        }
        return null;
    }

    private Field<FundMode> fundMode() {
        Field<FundMode> unrestricted = first(UNRESTRICTED, FundMode.UNRESTRICTED);
        Field<FundMode> restricted = first(RESTRICTED, FundMode.RESTRICTED);
        if (unrestricted != null && restricted != null) {
            notes.add("The document has both restricted and unrestricted wording. Choose the fund mode by hand.");
            return null;
        }
        return unrestricted != null ? unrestricted : restricted;
    }

    private Field<ReportingFrequency> reportingFrequency() {
        List<Field<ReportingFrequency>> found = new ArrayList<>();
        Set<String> labels = new LinkedHashSet<>();
        REPORTS.forEach((frequency, pattern) -> {
            Field<ReportingFrequency> field = first(pattern, frequency);
            if (field != null) {
                found.add(field);
                labels.add(frequency.getLabel().toLowerCase());
            }
        });
        if (found.size() > 1) {
            notes.add("The document asks for " + String.join(" and ", labels)
                    + " reports. The form holds one reporting frequency, so choose it by hand.");
            return null;
        }
        // A scan can lose a word, so a second frequency may have been missed.
        return found.isEmpty() ? null : found.get(0).withWarning("Check whether other reports are asked for too.");
    }

    private <T> Field<T> first(Pattern pattern, T value) {
        for (int p = 0; p < pages.size(); p++) {
            Matcher m = pattern.matcher(pages.get(p));
            if (m.find()) {
                return new Field<>(value, quote(pages.get(p), m.start(), m.end()), p + 1, false, null);
            }
        }
        return null;
    }

    // ---------- text helpers ----------

    private static Pattern phrase(String regex) {
        return Pattern.compile(regex, Pattern.CASE_INSENSITIVE);
    }

    private static Map<ReportingFrequency, Pattern> reports() {
        Map<ReportingFrequency, Pattern> map = new LinkedHashMap<>();
        map.put(ReportingFrequency.QUARTERLY, phrase("\\bquarterly" + REPORT_AFTER));
        map.put(ReportingFrequency.HALF_YEARLY, phrase("\\b(?:half[\\s-]*yearly|six[\\s-]*monthly|semi[\\s-]*annual|bi[\\s-]*annual)" + REPORT_AFTER));
        map.put(ReportingFrequency.ANNUAL, phrase("(?<!semi[\\s-])(?<!bi[\\s-])(?<!half[\\s-])\\b(?:annual|yearly)" + REPORT_AFTER));
        return map;
    }

    private static String plainQuotes(String text) {
        return text.replaceAll("[“”„]", "\"").replaceAll("[‘’]", "'");
    }

    private static String before(String text, int at, int length) {
        return text.substring(Math.max(0, at - length), at);
    }

    /** The text leading up to a position, back to the start of its sentence (at most 250 characters). */
    private static String sentenceBefore(String text, int at) {
        String lead = before(text, at, 250);
        Matcher m = Pattern.compile("[.;]\\s+(?=[A-Z(])").matcher(lead);
        int from = 0;
        while (m.find()) {
            from = m.end();
        }
        return lead.substring(from);
    }

    /** The words around a value, for the user to check it against. */
    private static String quote(String text, int start, int end) {
        int from = Math.max(0, start - 70);
        int to = Math.min(text.length(), end + 40);
        while (from > 0 && text.charAt(from - 1) != ' ') {
            from--;
        }
        while (to < text.length() && text.charAt(to) != ' ') {
            to++;
        }
        return mask((from > 0 ? "…" : "") + text.substring(from, to).trim() + (to < text.length() ? "…" : ""));
    }

    /** Tax numbers never leave the document. */
    private static String mask(String text) {
        return PAN.matcher(text).replaceAll("[PAN hidden]");
    }
}
