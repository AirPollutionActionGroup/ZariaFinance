package com.ngo.finance.inflowbudget.service;

import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse.ReceiptItem;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * What has been received on each tranche, read from receipt vouchers. A receipt names a fund
 * (receipt_voucher.fund_id), not a tranche, so a fund's posted receipts, oldest first, fill its
 * tranches in the order they are expected (earliest expected date first): a tranche takes money
 * up to its expected amount, the rest goes on to the next. Money left after the last tranche is
 * full stays on the last one, where it shows as received over what was expected.
 */
@Component
public class FundReceipts {

    /** Posted receipts on these funds with their totals, oldest first. */
    private static final String RECEIPTS = """
            SELECT r.id, r.number, r.voucher_date, r.reference, r.fund_id, SUM(l.amount) AS amount
            FROM receipt_voucher r JOIN receipt_voucher_line l ON l.voucher_id = r.id
            WHERE r.status = 'POSTED' AND r.fund_id IN (:funds)
            GROUP BY r.id, r.number, r.voucher_date, r.reference, r.fund_id
            ORDER BY r.voucher_date, r.id""";

    /** What a tranche has received: the total, the last day money came in, and each receipt's share. */
    public record Received(BigDecimal amount, LocalDate lastDate, List<ReceiptItem> receipts) {
        public static final Received NONE = new Received(BigDecimal.ZERO, null, List.of());
    }

    private record Receipt(Long id, String number, LocalDate date, String reference, Long fundId, BigDecimal amount) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public FundReceipts(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Tranche id → what it has received, for every tranche given. Pass all of a fund's tranches
     * together: how much one tranche gets depends on the tranches expected before it.
     */
    public Map<Long, Received> receivedByTranche(Collection<DonorTrancheCriterion> tranches) {
        Map<Long, List<DonorTrancheCriterion>> byFund = tranches.stream()
                .filter(t -> t.getId() != null && fundOf(t) != null)
                .collect(Collectors.groupingBy(FundReceipts::fundOf, LinkedHashMap::new, Collectors.toList()));
        if (byFund.isEmpty()) return Map.of();
        Map<Long, List<Receipt>> receiptsByFund = jdbc.query(RECEIPTS, Map.of("funds", byFund.keySet()),
                        (rs, i) -> new Receipt(rs.getLong("id"), rs.getString("number"), rs.getObject("voucher_date", LocalDate.class),
                                rs.getString("reference"), rs.getLong("fund_id"), rs.getBigDecimal("amount")))
                .stream().collect(Collectors.groupingBy(Receipt::fundId));
        Map<Long, Received> out = new HashMap<>();
        byFund.forEach((fund, list) -> out.putAll(allocate(list, receiptsByFund.getOrDefault(fund, List.of()))));
        return out;
    }

    /** One fund: its receipts (oldest first) fill its tranches in expected order. */
    private static Map<Long, Received> allocate(List<DonorTrancheCriterion> fundTranches, List<Receipt> receipts) {
        List<DonorTrancheCriterion> order = fundTranches.stream()
                .sorted(Comparator.comparing(DonorTrancheCriterion::getExpectedReleaseDate, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(DonorTrancheCriterion::getId))
                .toList();
        Map<Long, List<ReceiptItem>> pieces = new LinkedHashMap<>();
        order.forEach(t -> pieces.put(t.getId(), new ArrayList<>()));
        if (order.isEmpty()) return Map.of();

        BigDecimal[] room = order.stream().map(t -> Objects.requireNonNullElse(t.getAmountCriteria(), BigDecimal.ZERO)).toArray(BigDecimal[]::new);
        int at = 0;
        for (Receipt r : receipts) {
            BigDecimal left = Objects.requireNonNullElse(r.amount(), BigDecimal.ZERO);
            while (left.signum() > 0) {
                while (at < order.size() - 1 && room[at].signum() <= 0) at++;
                // The last tranche takes whatever is left, even past what it expected.
                BigDecimal take = at == order.size() - 1 ? left : left.min(room[at]);
                room[at] = room[at].subtract(take);
                left = left.subtract(take);
                pieces.get(order.get(at).getId()).add(ReceiptItem.builder()
                        .voucherId(String.valueOf(r.id())).number(r.number()).date(r.date())
                        .reference(r.reference() == null || r.reference().isBlank() ? null : r.reference()).amount(take).build());
            }
        }

        Map<Long, Received> out = new HashMap<>();
        pieces.forEach((tranche, items) -> out.put(tranche, items.isEmpty() ? Received.NONE
                : new Received(items.stream().map(ReceiptItem::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add),
                        items.stream().map(ReceiptItem::getDate).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null),
                        List.copyOf(items))));
        return out;
    }

    private static Long fundOf(DonorTrancheCriterion t) {
        return t.getDonorDisbursementRule() == null || t.getDonorDisbursementRule().getFundProfile() == null ? null
                : t.getDonorDisbursementRule().getFundProfile().getId();
    }
}
