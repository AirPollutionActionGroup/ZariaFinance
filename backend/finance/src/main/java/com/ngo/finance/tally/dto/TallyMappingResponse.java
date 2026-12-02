package com.ngo.finance.tally.dto;

import com.ngo.finance.tally.entity.TallyLedgerMapping;
import com.ngo.finance.tally.enums.TallyMappingKind;
import java.time.LocalDateTime;
import lombok.Builder;
import lombok.Value;

@Value
@Builder
public class TallyMappingResponse {
    Long id;
    String tallyName;
    TallyMappingKind kind;
    boolean ignored;
    String payeeCategory;
    String payeeCode;
    String paymentGroup;
    String ledger;
    String outflowLineId;
    String paidVia;
    String bankAccount;
    String donorCode;
    String fundProfileCode;
    String trancheCode;
    String book;
    String updatedBy;
    LocalDateTime updatedAt;

    public static TallyMappingResponse of(TallyLedgerMapping m) {
        return TallyMappingResponse.builder()
                .id(m.getId())
                .tallyName(m.getTallyName())
                .kind(m.getKind())
                .ignored(Boolean.TRUE.equals(m.getIgnored()))
                .payeeCategory(m.getPayeeCategory())
                .payeeCode(m.getPayeeCode())
                .paymentGroup(m.getPaymentGroup())
                .ledger(m.getLedger())
                .outflowLineId(m.getOutflowLineId())
                .paidVia(m.getPaidVia())
                .bankAccount(m.getBankAccount())
                .donorCode(m.getDonorCode())
                .fundProfileCode(m.getFundProfileCode())
                .trancheCode(m.getTrancheCode())
                .book(m.getBook())
                .updatedBy(m.getUpdatedBy())
                .updatedAt(m.getUpdatedAt())
                .build();
    }
}
