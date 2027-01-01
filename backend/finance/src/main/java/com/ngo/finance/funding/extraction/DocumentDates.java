package com.ngo.finance.funding.extraction;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds dates as they are written in agreements, allowing for common OCR slips. */
final class DocumentDates {

    /** @param ambiguous written as 03/04/2026, where day and month could be swapped */
    record Found(LocalDate date, int start, int end, boolean ambiguous) {
    }

    private static final String MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?"
            + "|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
    /** st / nd / rd / th — or the stray marks OCR makes of them when raised (14" January). */
    private static final String ORDINAL = "(?:\\s?(?:st|nd|rd|th)\\b|[^\\w\\s,.;:()/-]{1,2})?";
    private static final List<String> MONTHS =
            List.of("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec");

    /** 14th January 2026 · 1st day of April, 2026 · 01-Apr-2026. */
    private static final Pattern DAY_FIRST = Pattern.compile(
            "\\b(\\d{1,2})" + ORDINAL + "\\s*(?:day\\s+of\\s+)?[-\\s]?" + MONTH + "[-,\\s]{0,3}(\\d{4})\\b",
            Pattern.CASE_INSENSITIVE);
    /** July 1, 2026 — OCR sometimes reads the 1 as a bar or a letter. */
    private static final Pattern MONTH_FIRST = Pattern.compile(
            "\\b" + MONTH + "\\s*([\\d|lI]{1,2})" + ORDINAL + "\\s*,?\\s*(\\d{4})\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern ISO = Pattern.compile("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b");
    /** Day first, as written in India. */
    private static final Pattern NUMERIC = Pattern.compile("\\b(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})\\b");

    private DocumentDates() {
    }

    /** Every valid date in the text, in the order they appear. */
    static List<Found> find(String text) {
        List<Found> found = new ArrayList<>();
        for (Matcher m = DAY_FIRST.matcher(text); m.find();) {
            add(found, m, m.group(3), month(m.group(2)), m.group(1), false);
        }
        for (Matcher m = MONTH_FIRST.matcher(text); m.find();) {
            add(found, m, m.group(3), month(m.group(1)), m.group(2).replaceAll("[|lI]", "1"), false);
        }
        for (Matcher m = ISO.matcher(text); m.find();) {
            add(found, m, m.group(1), Integer.parseInt(m.group(2)), m.group(3), false);
        }
        for (Matcher m = NUMERIC.matcher(text); m.find();) {
            int day = Integer.parseInt(m.group(1));
            int month = Integer.parseInt(m.group(2));
            add(found, m, m.group(3), month, m.group(1), day <= 12 && month <= 12 && day != month);
        }
        found.sort(Comparator.comparingInt(Found::start));
        return found;
    }

    private static int month(String name) {
        return MONTHS.indexOf(name.substring(0, 3).toLowerCase(Locale.ROOT)) + 1;
    }

    private static void add(List<Found> found, Matcher m, String year, int month, String day, boolean ambiguous) {
        int y = Integer.parseInt(year);
        if (y < 2000 || y > 2100) {
            return;
        }
        try {
            found.add(new Found(LocalDate.of(y, month, Integer.parseInt(day)), m.start(), m.end(), ambiguous));
        } catch (DateTimeException e) {
            // not a real date (31/02/2026): ignore it
        }
    }
}
