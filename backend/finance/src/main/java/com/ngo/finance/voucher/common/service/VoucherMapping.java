package com.ngo.finance.voucher.common.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.EntryView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.entity.BaseVoucher;
import com.ngo.finance.voucher.common.entity.CashBankVoucher;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Entity ↔ VoucherView for the parts all voucher tables share; a payment line's funding is JSON text. */
@Component
@RequiredArgsConstructor
public class VoucherMapping {

    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };

    private final JsonMapper jsonMapper;

    public String json(Object value) {
        return value == null ? null : jsonMapper.writeValueAsString(value);
    }

    public Map<String, Object> map(String json) {
        return json == null || json.isEmpty() ? null : jsonMapper.readValue(json, MAP);
    }

    /** The shared columns, from the view. */
    public void header(BaseVoucher e, VoucherView v) {
        e.setNumber(v.number());
        e.setDate(LocalDate.parse(v.date()));
        e.setNarration(v.narration());
        e.setTallyVoucherType(v.tallyVoucherType());
        e.setTallyVoucherNo(v.tallyVoucherNo());
        e.setStatus(v.status());
        e.setSample(Boolean.TRUE.equals(v.sample()));
        // createdAt / updatedAt are AuditEntity's, set when the row is written.
        e.setCreatedBy(v.createdBy());
        e.setUpdatedBy(v.updatedBy());
        e.setCancelReason(v.cancelReason());
        e.setCancelledBy(v.cancelledBy());
        e.setCancelledAt(time(v.cancelledAt()));
    }

    /** The cash or bank account, mode and reference, from the view. */
    public void cashBank(CashBankVoucher e, VoucherView v) {
        e.setAccountId(Chart.id(v.accountId()));
        e.setMode(v.mode());
        e.setReference(v.reference());
    }

    /** A view of the shared columns plus what the type adds. */
    public VoucherView view(BaseVoucher e, String type, String accountId, String mode, String reference, List<LineView> lines,
            String book, Map<String, Object> funding, List<EntryView> entries) {
        return new VoucherView(Chart.key(e.getId()), type, e.getNumber(), e.getDate().toString(), accountId, mode, reference, e.getNarration(),
                lines, book, e.getTallyVoucherType(), e.getTallyVoucherNo(), funding, entries, e.getStatus(), e.getCreatedBy(),
                // updatedAt is always set; only an edited voucher (updatedBy) shows it.
                iso(e.getCreatedAt()), e.getUpdatedBy(), e.getUpdatedBy() == null ? null : iso(e.getUpdatedAt()), e.getCancelReason(), e.getCancelledBy(),
                iso(e.getCancelledAt()), e.isSample() ? Boolean.TRUE : null);
    }

    public VoucherView view(CashBankVoucher e, String type, List<LineView> lines, String book, Map<String, Object> funding) {
        return view(e, type, Chart.key(e.getAccountId()), e.getMode(), e.getReference(), lines, book, funding, null);
    }

    /** ISO time (UTC, with Z) → LocalDateTime in UTC. */
    public static LocalDateTime time(String iso) {
        if (iso == null || iso.isEmpty()) return null;
        try {
            return LocalDateTime.ofInstant(Instant.parse(iso), ZoneOffset.UTC);
        } catch (DateTimeParseException e) {
            return LocalDateTime.now(ZoneOffset.UTC);
        }
    }

    public static String iso(LocalDateTime t) {
        return t == null ? null : t.toInstant(ZoneOffset.UTC).toString();
    }
}
