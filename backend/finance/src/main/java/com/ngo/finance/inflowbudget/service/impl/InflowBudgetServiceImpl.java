package com.ngo.finance.inflowbudget.service.impl;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse;
import com.ngo.finance.inflowbudget.mapper.InflowBudgetMapper;
import com.ngo.finance.inflowbudget.repository.InflowBudgetLineRepository;
import com.ngo.finance.inflowbudget.service.FundReceipts;
import com.ngo.finance.inflowbudget.service.InflowBudgetService;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Inflow Budget lines are the donor tranche schedule. What a line has received
 * comes from the posted receipt vouchers on its fund, shared out over the fund's
 * tranches in expected order ({@link FundReceipts}).
 */
@Service
@Transactional(readOnly = true)
public class InflowBudgetServiceImpl implements InflowBudgetService {

    private final InflowBudgetLineRepository repository;
    private final InflowBudgetMapper mapper;
    private final FundReceipts fundReceipts;

    @Autowired
    public InflowBudgetServiceImpl(InflowBudgetLineRepository repository, InflowBudgetMapper mapper, FundReceipts fundReceipts) {
        this.repository = repository;
        this.mapper = mapper;
        this.fundReceipts = fundReceipts;
    }

    @Override
    public List<InflowBudgetLineResponse> getAllLines() {
        List<DonorTrancheCriterion> lines = repository.findAllInflowLines();
        Map<Long, FundReceipts.Received> received = fundReceipts.receivedByTranche(lines);
        return lines.stream().map(c -> mapper.toResponse(c, received.getOrDefault(c.getId(), FundReceipts.Received.NONE))).toList();
    }

    @Override
    public InflowBudgetLineResponse getLineById(Long id) {
        DonorTrancheCriterion criterion = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Inflow budget line", id));
        // Read with the rest of its fund's tranches: earlier ones fill first.
        Long fund = criterion.getDonorDisbursementRule().getFundProfile().getId();
        Map<Long, FundReceipts.Received> received = fundReceipts.receivedByTranche(repository.findInflowLinesOfFund(fund));
        return mapper.toResponse(criterion, received.getOrDefault(id, FundReceipts.Received.NONE));
    }
}
