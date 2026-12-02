package com.ngo.finance.dashboard.service;

import com.ngo.finance.dashboard.dto.DashboardSummaryResponse;

/**
 * Service for the dashboard summary aggregation.
 */
public interface DashboardService {

    DashboardSummaryResponse getSummary();
}
