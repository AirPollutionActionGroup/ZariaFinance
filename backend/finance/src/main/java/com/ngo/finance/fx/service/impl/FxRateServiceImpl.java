package com.ngo.finance.fx.service.impl;

import com.ngo.finance.fx.dto.FxRateResponse;
import com.ngo.finance.fx.service.FxRateProvider;
import com.ngo.finance.fx.service.FxRateService;
import com.ngo.finance.fx.service.ProviderRate;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * Resolves a rate: INR at par, else a live provider lookup (FBIL, else ECB),
 * returned as-is and <b>not stored</b>. A rate dated before the requested date
 * is flagged stale so the form can say which day it is from. When the live
 * lookup fails the rate comes back empty and the form asks for it by hand.
 */
@Slf4j
@Service
public class FxRateServiceImpl implements FxRateService {

    static final String INR = "INR";

    @Autowired
    private FxRateProvider provider;

    @Override
    public FxRateResponse getRate(String currency, LocalDate date) {
        String code = currency == null ? INR : currency.trim().toUpperCase();
        LocalDate on = date != null ? date : LocalDate.now();

        if (INR.equals(code)) {
            return response(code, on, on, BigDecimal.ONE, "PAR", false);
        }

        // Live: the rate's own date may be days before the request (weekends,
        //     holidays, FBIL publication lag), so it is passed through as-is.
        Optional<ProviderRate> fetched = provider.fetchRate(code, on);
        if (fetched.isPresent()) {
            ProviderRate rate = fetched.get();
            return response(code, on, rate.rateDate(), rate.rateToInr().setScale(4, RoundingMode.HALF_UP),
                    rate.source(), rate.rateDate().isBefore(on));
        }

        log.warn("No FX rate available for {} on {} — falling back to manual entry", code, on);
        return response(code, on, null, null, "UNAVAILABLE", false);
    }

    private FxRateResponse response(String currency, LocalDate requested, LocalDate rateDate,
            BigDecimal rate, String source, boolean stale) {
        return FxRateResponse.builder()
                .currency(currency)
                .requestedDate(requested)
                .rateDate(rateDate)
                .rateToInr(rate)
                .source(source)
                .stale(stale)
                .build();
    }
}
