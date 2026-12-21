package com.ngo.finance.inflowbudget.service.impl;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import com.ngo.finance.inflowbudget.dto.response.InflowBudgetLineResponse;
import com.ngo.finance.inflowbudget.mapper.InflowBudgetMapper;
import com.ngo.finance.inflowbudget.repository.InflowBudgetLineRepository;
import com.ngo.finance.inflowbudget.service.InflowBudgetService;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Inflow Budget lines are the donor tranche schedule. Credit notes, which used
 * to record what was received on a line, have been removed; until receipts are
 * read from vouchers, no line shows anything received.
 */
@Service
@Transactional(readOnly = true)
public class InflowBudgetServiceImpl implements InflowBudgetService {

    private final InflowBudgetLineRepository repository;
    private final InflowBudgetMapper mapper;

    @Autowired
    public InflowBudgetServiceImpl(InflowBudgetLineRepository repository, InflowBudgetMapper mapper) {
        this.repository = repository;
        this.mapper = mapper;
    }

    @Override
    public List<InflowBudgetLineResponse> getAllLines() {
        return repository.findAllInflowLines().stream().map(mapper::toResponse).toList();
    }

    @Override
    public InflowBudgetLineResponse getLineById(Long id) {
        DonorTrancheCriterion criterion = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Inflow budget line", id));
        return mapper.toResponse(criterion);
    }
}
