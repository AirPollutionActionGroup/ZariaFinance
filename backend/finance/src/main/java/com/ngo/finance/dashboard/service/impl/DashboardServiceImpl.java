package com.ngo.finance.dashboard.service.impl;

import com.ngo.finance.dashboard.dto.DashboardSummaryResponse;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.funding.entity.GrantAgreement;
import com.ngo.finance.funding.enums.GrantStatus;
import com.ngo.finance.donor.repository.DonorRepository;
import com.ngo.finance.funding.repository.GrantRepository;
import com.ngo.finance.dashboard.service.DashboardService;
import com.ngo.finance.transaction.entity.CreditNote;
import com.ngo.finance.transaction.repository.CreditNoteRepository;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Computes the dashboard summary from live donor / grant records.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class DashboardServiceImpl implements DashboardService {

    @Autowired
    private DonorRepository donorRepository;

    @Autowired
    private GrantRepository grantRepository;

    @Autowired
    private CreditNoteRepository creditNoteRepository;

    @Override
    public DashboardSummaryResponse getSummary() {
        List<DonorMaster> donors = donorRepository.findAll();
        List<GrantAgreement> grants = grantRepository.findAll();

        long activeDonors = donors.stream().filter(d -> !isInactive(d)).count();

        // Credit notes (INR, as booked) received on each grant.
        Map<String, BigDecimal> receivedByGrant = new HashMap<>();
        for (CreditNote note : creditNoteRepository.findAll()) {
            if (note.getGrantRef() != null) {
                receivedByGrant.merge(note.getGrantRef(), nz(note.getAmount()), BigDecimal::add);
            }
        }

        // The funding chain, per grant on an active donor (grants on an inactive donor are
        // "blocked" and left out of it):
        //   received  — what has come in on the grant, cancelled or not (it's real money);
        //   open      — on a grant still running: what's still to come;
        //   write-off — on a cancelled grant: what will now never come.
        // committed counts the grants still running, so committed = received on them + open.
        BigDecimal committed = BigDecimal.ZERO;
        BigDecimal blocked = BigDecimal.ZERO;
        BigDecimal received = BigDecimal.ZERO;
        BigDecimal open = BigDecimal.ZERO;
        BigDecimal writeOff = BigDecimal.ZERO;
        long blockedGrantCount = 0;
        long cancelledGrantCount = 0;

        for (GrantAgreement grant : grants) {
            BigDecimal amount = nz(grant.getTotalGrantAmount());

            if (isInactive(grant.getDonor())) {
                blocked = blocked.add(amount);
                blockedGrantCount++;
                continue;
            }

            BigDecimal got = receivedByGrant.getOrDefault(String.valueOf(grant.getId()), BigDecimal.ZERO);
            BigDecimal outstanding = amount.subtract(got).max(BigDecimal.ZERO);
            received = received.add(got);
            if (grant.getGrantStatus() == GrantStatus.CANCELLED) {
                writeOff = writeOff.add(outstanding);
                cancelledGrantCount++;
            } else {
                committed = committed.add(amount);
                open = open.add(outstanding);
            }
        }

        // Active count excludes blocked grants (active status but on an inactive
        // donor) so active / closed / blocked stay mutually exclusive.
        long activeGrants = grants.stream()
                .filter(g -> Boolean.TRUE.equals(g.getIsActive()) && !isInactive(g.getDonor()))
                .count();
        long closedGrants = grants.stream().filter(g -> Boolean.FALSE.equals(g.getIsActive())).count();

        return DashboardSummaryResponse.builder()
                .donorCount(donors.size())
                .activeDonorCount(activeDonors)
                .draftBlockingAmount(blocked)
                .grantCount(grants.size())
                .activeGrantCount(activeGrants)
                .closedGrantCount(closedGrants)
                .blockedGrantCount(blockedGrantCount)
                .committed(committed)
                .blocked(blocked)
                .received(received)
                .open(open)
                .writeOff(writeOff)
                .cancelledGrantCount(cancelledGrantCount)
                .build();
    }

    private boolean isInactive(DonorMaster donor) {
        if (donor == null)
            return false;
        return Boolean.FALSE.equals(donor.getIsActive());
    }

    private BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
