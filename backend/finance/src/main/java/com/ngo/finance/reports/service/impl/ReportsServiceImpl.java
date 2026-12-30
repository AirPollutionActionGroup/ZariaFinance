package com.ngo.finance.reports.service.impl;

import com.ngo.finance.reports.dto.FcraRegisterEntry;
import com.ngo.finance.funding.entity.DonorFundProfile;
import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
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
    private DonorFundProfileRepository profileRepository;

    @Override
    public List<FcraRegisterEntry> getFcraRegister() {
        List<FcraRegisterEntry> entries = new ArrayList<>();
        for (DonorFundProfile grant : profileRepository.findAllWithAgreement()) {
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
                    .fundProfileId(grant.getId())
                    .fundingCode(grant.getProfileCode())
                    .purpose(grant.getPurpose())
                    .totalGrantAmount(grant.committedAmount())
                    .build());
        }
        return entries;
    }
}
