package com.ngo.finance.reports.service;

import com.ngo.finance.reports.dto.FcraRegisterEntry;
import java.util.List;

/**
 * Read-only reporting aggregations over the donor module.
 */
public interface ReportsService {

    List<FcraRegisterEntry> getFcraRegister();
}
