package com.ngo.finance.voucher.common.service;

import com.ngo.finance.paymentMaster.service.Chart;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Receipts and journal entries keep only donor_id and fund_id; the names shown with them are read here,
 * from donor_master and donor_fund_profile, so a renamed donor or fund shows its current name.
 */
@Component
public class FundingNames {

    /**
     * Fund label as the voucher form builds it: "profile code · title", the title being the purpose, else "Class A/B/C", else "Fund profile".
     */
    private static final String FUND_LABELS = """
            SELECT p.id, p.profile_code, p.fund_class,
                   p.purpose AS title
            FROM donor_fund_profile p WHERE p.id IN (:ids)""";

    private final NamedParameterJdbcTemplate jdbc;

    public FundingNames(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Donor and fund names for a set of vouchers, loaded in two queries. */
    public record Names(Map<Long, String> donors, Map<Long, String> funds) {
    }

    public Names names(Collection<Long> donorIds, Collection<Long> fundIds) {
        Set<Long> donors = nonNull(donorIds);
        Set<Long> funds = nonNull(fundIds);
        Map<Long, String> donorNames = new HashMap<>();
        if (!donors.isEmpty()) {
            jdbc.query("SELECT id, donor_name FROM donor_master WHERE id IN (:ids)", Map.of("ids", donors),
                    rs -> { donorNames.put(rs.getLong("id"), Objects.requireNonNullElse(rs.getString("donor_name"), "")); });
        }
        Map<Long, String> fundLabels = new HashMap<>();
        if (!funds.isEmpty()) {
            jdbc.query(FUND_LABELS, Map.of("ids", funds), rs -> {
                String code = rs.getString("profile_code");
                String title = rs.getString("title");
                String letter = classLetter(rs.getString("fund_class"));
                String shown = title != null && !title.isEmpty() ? title : letter != null ? "Class " + letter : "Fund profile";
                String label = Stream.of(code, shown)
                        .filter(s -> s != null && !s.isBlank()).collect(Collectors.joining(" · "));
                fundLabels.put(rs.getLong("id"), label);
            });
        }
        return new Names(donorNames, fundLabels);
    }

    /** The funding map the API has always returned for a receipt, or null without a donor. */
    public static Map<String, Object> view(Long donorId, Long fundId, Names names) {
        if (donorId == null) return null;
        return VoucherRules.toFunding(VoucherRules.fundingSource(donorId, names.donors().get(donorId), fundId,
                fundId == null ? null : names.funds().get(fundId), null, null, null), false);
    }

    /** A donor or fund id as sent by the browser (number or numeric text); null when absent or not an id. */
    public static Long id(Object value) {
        return value == null ? null : Chart.id(String.valueOf(value).trim());
    }

    /** Why this donor / fund pair can't be saved on a receipt, or null. Field → message. */
    public Map<String, String> problems(Object donorValue, Object fundValue) {
        Map<String, String> errors = new HashMap<>();
        boolean hasDonor = hasValue(donorValue);
        boolean hasFund = hasValue(fundValue);
        if (!hasDonor) return errors;
        Long donorId = id(donorValue);
        if (donorId == null || count("SELECT count(*) FROM donor_master WHERE id = :id", donorId) == 0) {
            errors.put("donorId", "This donor no longer exists.");
            return errors;
        }
        if (!hasFund) return errors;
        Long fundId = id(fundValue);
        List<Long> owner = fundId == null ? List.of()
                : jdbc.queryForList("SELECT donor_id FROM donor_fund_profile WHERE id = :id", Map.of("id", fundId), Long.class);
        if (owner.isEmpty()) errors.put("fundId", "This fund profile no longer exists.");
        else if (!donorId.equals(owner.get(0))) errors.put("fundId", "This fund profile belongs to another donor.");
        return errors;
    }

    private long count(String sql, Long id) {
        Long n = jdbc.queryForObject(sql, Map.of("id", id), Long.class);
        return n == null ? 0 : n;
    }

    private static boolean hasValue(Object v) {
        return v != null && !String.valueOf(v).isBlank();
    }

    /** CLASS_A_RESTRICTED → A, CLASS_B_UNRESTRICTED → B, CLASS_C_UNRESTRICTED → C; else null. */
    private static String classLetter(String fundClass) {
        if (fundClass == null) return null;
        if (fundClass.startsWith("CLASS_A")) return "A";
        if (fundClass.startsWith("CLASS_B")) return "B";
        if (fundClass.startsWith("CLASS_C")) return "C";
        return null;
    }

    private static Set<Long> nonNull(Collection<Long> ids) {
        return ids == null ? Set.of() : ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
    }
}
