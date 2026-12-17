package com.ngo.finance.reports.service.impl;

import com.ngo.finance.reports.dto.FcraRegisterEntry;
import com.ngo.finance.funding.entity.GrantAgreement;
import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.funding.repository.GrantRepository;
import com.ngo.finance.reports.service.ReportsService;
import java.util.ArrayList;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read-only reporting aggregations over the donor module.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class ReportsServiceImpl implements ReportsService {

    @Autowired
    private GrantRepository grantRepository;

    @Override
    public List<FcraRegisterEntry> getFcraRegister() {
        List<FcraRegisterEntry> entries = new ArrayList<>();
        for (GrantAgreement grant : grantRepository.findAll()) {
            var donor = grant.getDonor();
            if (donor == null) continue;
            boolean foreign = Boolean.TRUE.equals(donor.getFcraApplicable())
                    || donor.getFundSourceDomicile() == FundSourceDomicile.FOREIGN;
            if (!foreign) continue;

            entries.add(FcraRegisterEntry.builder()
                    .donorCode(donor.getDonorCode())
                    .donorName(donor.getDonorName())
                    .foreignFundSourceType(donor.getForeignFundSourceType())
                    .foreignCountryName(donor.getForeignCountryId())
                    .grantId(grant.getId())
                    .fundingCode(grant.getFundProfile() != null ? grant.getFundProfile().getProfileCode() : null)
                    .agreementName(grant.getAgreementName())
                    .totalGrantAmount(grant.getTotalGrantAmount())
                    .build());
        }
        return entries;
    }
}
