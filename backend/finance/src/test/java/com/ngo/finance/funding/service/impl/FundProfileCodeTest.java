package com.ngo.finance.funding.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.funding.service.ProfileCodes;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** FPFC-2627-001 / FPLC-2627-002 generation in {@link FundProfileServiceImpl#nextProfileCode}. */
@ExtendWith(MockitoExtension.class)
class FundProfileCodeTest {

    private static final LocalDate IN_FY_2627 = LocalDate.of(2026, 12, 29);

    @Mock
    private DonorFundProfileRepository profileRepository;

    @InjectMocks
    private FundProfileServiceImpl service;

    @Test
    void startsAtOneForANewFinancialYear() {
        when(profileRepository.findProfileCodesByPrefix("FPFC-2627-")).thenReturn(List.of());
        when(profileRepository.findProfileCodesByPrefix("FPLC-2627-")).thenReturn(List.of());
        assertEquals("FPFC-2627-001", service.nextProfileCode(true, IN_FY_2627));
        assertEquals("FPLC-2627-001", service.nextProfileCode(false, IN_FY_2627));
    }

    @Test
    void foreignAndLocalShareOneCounter() {
        when(profileRepository.findProfileCodesByPrefix("FPFC-2627-")).thenReturn(List.of("FPFC-2627-001"));
        when(profileRepository.findProfileCodesByPrefix("FPLC-2627-")).thenReturn(List.of("FPLC-2627-002"));
        assertEquals("FPFC-2627-003", service.nextProfileCode(true, IN_FY_2627));
        assertEquals("FPLC-2627-003", service.nextProfileCode(false, IN_FY_2627));
    }

    @Test
    void followsTheHighestNumberNotTheLastInStringOrder() {
        when(profileRepository.findProfileCodesByPrefix("FPFC-2627-")).thenReturn(List.of("FPFC-2627-999"));
        when(profileRepository.findProfileCodesByPrefix("FPLC-2627-"))
                .thenReturn(List.of("FPLC-2627-1000", "FPLC-2627-007"));
        assertEquals("FPLC-2627-1001", service.nextProfileCode(false, IN_FY_2627));
    }

    @Test
    void ignoresCodesWithANonNumericSuffix() {
        when(profileRepository.findProfileCodesByPrefix("FPFC-2627-")).thenReturn(List.of("FPFC-2627-X1"));
        when(profileRepository.findProfileCodesByPrefix("FPLC-2627-")).thenReturn(List.of("FPLC-2627-004"));
        assertEquals("FPFC-2627-005", service.nextProfileCode(true, IN_FY_2627));
    }

    @Test
    void theYearIsTheFinancialYearAprilToMarch() {
        assertEquals("2627", ProfileCodes.financialYear(LocalDate.of(2026, 4, 1)));
        assertEquals("2627", ProfileCodes.financialYear(LocalDate.of(2027, 3, 31)));
        assertEquals("2728", ProfileCodes.financialYear(LocalDate.of(2027, 4, 1)));
        assertEquals("9900", ProfileCodes.financialYear(LocalDate.of(2099, 6, 1)));
    }

    @Test
    void foreignMeansFcraOrTheFcBook() {
        assertTrue(ProfileCodes.isForeign(true, FundSourceDomicile.DOMESTIC));
        assertTrue(ProfileCodes.isForeign(false, FundSourceDomicile.FOREIGN));
        assertFalse(ProfileCodes.isForeign(null, FundSourceDomicile.DOMESTIC));
    }
}
