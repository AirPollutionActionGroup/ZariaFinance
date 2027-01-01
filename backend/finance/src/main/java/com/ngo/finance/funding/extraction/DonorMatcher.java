package com.ngo.finance.funding.extraction;

import com.ngo.finance.funding.extraction.AgreementExtraction.DonorMatch;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Finds which donors from the donor list are named in a document. */
final class DonorMatcher {

    record Donor(Long id, String name, String code) {
    }

    private static final int MAX_MATCHES = 3;
    private static final Set<String> COMPANY_SUFFIXES = Set.of("limited", "private", "llp", "inc", "incorporated");

    private DonorMatcher() {
    }

    /** Donors named in the pages: full names first, then the earliest mention, then the longer name. */
    static List<DonorMatch> match(List<String> pages, Collection<Donor> donors) {
        List<String> texts = pages.stream().map(page -> " " + normalise(page) + " ").toList();
        record Hit(DonorMatch match, int position, int length) {
        }
        List<Hit> hits = new ArrayList<>();
        for (Donor donor : donors) {
            String full = normalise(donor.name());
            String core = withoutSuffix(full);
            if (core.length() < 4) {
                continue; // too short to tell from ordinary words
            }
            boolean exact = texts.stream().anyMatch(text -> text.contains(" " + full + " "));
            String wanted = " " + (exact ? full : core) + " ";
            for (int i = 0; i < texts.size(); i++) {
                int at = texts.get(i).indexOf(wanted);
                if (at >= 0) {
                    hits.add(new Hit(new DonorMatch(donor.id(), donor.name(), donor.code(), i + 1, exact),
                            i * 1_000_000 + at, wanted.length()));
                    break;
                }
            }
        }
        return hits.stream()
                .sorted(Comparator.comparing((Hit h) -> !h.match().exact())
                        .thenComparingInt(Hit::position)
                        .thenComparing(Comparator.comparingInt(Hit::length).reversed()))
                .limit(MAX_MATCHES)
                .map(Hit::match)
                .toList();
    }

    /** Lower case words only, with Ltd / Pvt spelled out. */
    private static String normalise(String text) {
        return (text == null ? "" : text).toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}]+", " ")
                .replaceAll("\\bltd\\b", "limited")
                .replaceAll("\\bpvt\\b", "private")
                .trim();
    }

    private static String withoutSuffix(String name) {
        List<String> words = new ArrayList<>(List.of(name.split(" ")));
        while (words.size() > 1 && COMPANY_SUFFIXES.contains(words.get(words.size() - 1))) {
            words.remove(words.size() - 1);
        }
        return String.join(" ", words);
    }
}
