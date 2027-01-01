package com.ngo.finance.funding.extraction;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds money amounts: Rs. 48,00,000 · Rs 90 Lacs · ₹1.25 crore · USD 120,000. */
final class DocumentAmounts {

    /** @param wordsDisagree the amount in words next to it says something else */
    record Found(BigDecimal value, String currency, int start, int end, boolean wordsDisagree) {
    }

    private static final Pattern AMOUNT = Pattern.compile(
            "(?<![A-Za-z])(Rs|INR|₹|Rupees|US\\$|USD|EUR|€|GBP|£|CHF|JPY|AUD|CAD|SGD|\\$)\\s*\\.?\\s*:?\\s*"
                    + "(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:(lakh|lac|crore|cr|million|mn|thousand)s?\\b)?",
            Pattern.CASE_INSENSITIVE);
    /** Commas must sit where Indian (48,00,000) or western (4,800,000) numbers put them; else OCR misread it. */
    private static final Pattern GROUPED = Pattern.compile("\\d+|\\d{1,2}(?:,\\d{2})*,\\d{3}|\\d{1,3}(?:,\\d{3})+");
    private static final Pattern IN_WORDS = Pattern.compile(
            "^[\\s/=-]*\\(?\\s*(?:Indian\\s+)?(?:Rupees|INR|Rs\\.?)\\s+([A-Za-z][A-Za-z\\s-]*?)\\s*(?:only\\b|[).,;])",
            Pattern.CASE_INSENSITIVE);
    private static final BigDecimal SMALLEST = BigDecimal.valueOf(1000);

    private static final Map<String, Long> UNITS = Map.of("lakh", 100_000L, "lac", 100_000L, "crore", 10_000_000L,
            "cr", 10_000_000L, "million", 1_000_000L, "mn", 1_000_000L, "thousand", 1_000L);
    private static final Map<String, String> CURRENCIES = Map.of("RS", "INR", "₹", "INR", "RUPEES", "INR",
            "$", "USD", "US$", "USD", "€", "EUR", "£", "GBP");
    private static final List<String> SMALL_NUMBERS = List.of("zero", "one", "two", "three", "four", "five", "six",
            "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
            "seventeen", "eighteen", "nineteen");
    private static final List<String> TENS =
            List.of("twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety");

    private DocumentAmounts() {
    }

    static List<Found> find(String text) {
        List<Found> found = new ArrayList<>();
        for (Matcher m = AMOUNT.matcher(text); m.find();) {
            String digits = m.group(2).replaceAll(",+$", "");
            if (!GROUPED.matcher(digits.replaceAll("\\.\\d+$", "")).matches()) {
                continue;
            }
            long unit = m.group(3) == null ? 1 : UNITS.get(m.group(3).toLowerCase(Locale.ROOT));
            BigDecimal value = new BigDecimal(digits.replace(",", "")).multiply(BigDecimal.valueOf(unit))
                    .setScale(2, RoundingMode.HALF_UP);
            if (value.compareTo(SMALLEST) < 0) {
                continue; // stamp duty, clause numbers
            }
            String symbol = m.group(1).toUpperCase(Locale.ROOT);
            Matcher words = IN_WORDS.matcher(text.substring(m.end(), Math.min(text.length(), m.end() + 160)));
            BigDecimal inWords = words.find() ? fromWords(words.group(1)) : null;
            found.add(new Found(value, CURRENCIES.getOrDefault(symbol, symbol), m.start(), m.end(),
                    inWords != null && inWords.compareTo(value) != 0));
        }
        return found;
    }

    /** "Forty-Eight Lakhs Fifty Thousand" → 4850000; null when any word isn't part of a number. */
    static BigDecimal fromWords(String words) {
        long total = 0;
        long group = 0;
        boolean any = false;
        for (String word : words.toLowerCase(Locale.ROOT).split("[\\s-]+")) {
            String singular = word.replaceAll("s$", "");
            if (word.isEmpty() || word.equals("and")) {
                continue;
            }
            if (SMALL_NUMBERS.contains(word)) {
                group += SMALL_NUMBERS.indexOf(word);
            } else if (TENS.contains(word)) {
                group += 20 + 10L * TENS.indexOf(word);
            } else if (singular.equals("hundred")) {
                group *= 100;
            } else if (UNITS.containsKey(singular)) {
                total += group * UNITS.get(singular);
                group = 0;
            } else {
                return null;
            }
            any = true;
        }
        return any ? BigDecimal.valueOf(total + group) : null;
    }
}
