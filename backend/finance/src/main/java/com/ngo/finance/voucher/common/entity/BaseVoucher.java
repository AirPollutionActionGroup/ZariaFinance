package com.ngo.finance.voucher.common.entity;

import com.ngo.finance.common.entity.AuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import lombok.Getter;
import lombok.Setter;

@MappedSuperclass
@Getter
@Setter
public abstract class BaseVoucher extends AuditEntity {

    @Column(nullable = false, length = 30)
    private String number;

    @Column(name = "voucher_date", nullable = false)
    private LocalDate date;

    @Column(columnDefinition = "TEXT")
    private String narration;

    @Column(name = "tally_voucher_type", length = 40)
    private String tallyVoucherType;

    @Column(name = "tally_voucher_no", length = 30)
    private String tallyVoucherNo;

    @Column(nullable = false, length = 10)
    private String status;

    @Column(nullable = false)
    private boolean sample;

    @Column(name = "cancel_reason", columnDefinition = "TEXT")
    private String cancelReason;

    @Column(name = "cancelled_by")
    private String cancelledBy;

    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;

    /** The voucher's lines, in order. */
    public abstract List<? extends BaseVoucherLine> getLines();
}
