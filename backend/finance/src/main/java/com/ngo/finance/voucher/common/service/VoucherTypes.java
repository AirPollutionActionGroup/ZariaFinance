package com.ngo.finance.voucher.common.service;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** Every voucher type (one bean per folder: receipt, payment, contra, journal), by name. */
@Component
public class VoucherTypes {

    private final Map<String, VoucherType> byName;

    public VoucherTypes(List<VoucherType> types) {
        this.byName = types.stream().collect(Collectors.toUnmodifiableMap(VoucherType::type, Function.identity()));
    }

    /** Every type, the ones deleted last at the end. */
    public List<VoucherType> all() {
        return byName.values().stream().sorted(Comparator.comparing(VoucherType::deletedLast)).toList();
    }

    public boolean isType(String type) {
        return type != null && byName.containsKey(type);
    }

    /** The type, or null when unknown. */
    public VoucherType get(String type) {
        return type == null ? null : byName.get(type);
    }
}
