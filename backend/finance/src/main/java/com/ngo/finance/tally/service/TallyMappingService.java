package com.ngo.finance.tally.service;

import com.ngo.finance.common.exception.ResourceNotFoundException;
import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.tally.dto.TallyMappingRequest;
import com.ngo.finance.tally.dto.TallyMappingResponse;
import com.ngo.finance.tally.entity.TallyLedgerMapping;
import com.ngo.finance.tally.repository.TallyLedgerMappingRepository;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Saved Tally ledger mappings. Only the shape is checked here (book, payee
 * category); the codes and names themselves are checked by the note import
 * when the converted rows are checked, against the masters as they are then.
 */
@Service
@RequiredArgsConstructor
public class TallyMappingService {

    private final TallyLedgerMappingRepository repository;

    @Transactional(readOnly = true)
    public List<TallyMappingResponse> list() {
        return repository.findAllByOrderByKindAscTallyNameAsc().stream().map(TallyMappingResponse::of).toList();
    }

    /** Creates the mapping for this Tally name and kind, or replaces the one already saved (any case). */
    @Transactional
    public TallyMappingResponse save(TallyMappingRequest req) {
        String name = req.getTallyName().trim().replaceAll("\\s+", " ");
        TallyLedgerMapping m = repository.findByTallyNameIgnoreCaseAndKind(name, req.getKind())
                .orElseGet(() -> {
                    TallyLedgerMapping created = TallyLedgerMapping.builder().kind(req.getKind()).build();
                    created.setCreatedBy(clean(req.getActor()));
                    return created;
                });
        m.setTallyName(name);
        m.setIgnored(Boolean.TRUE.equals(req.getIgnored()));
        m.setPayeeCategory(payeeCategory(req.getPayeeCategory()));
        m.setPayeeCode(upper(req.getPayeeCode()));
        m.setPaymentGroup(clean(req.getPaymentGroup()));
        m.setLedger(clean(req.getLedger()));
        m.setOutflowLineId(upper(req.getOutflowLineId()));
        m.setPaidVia(clean(req.getPaidVia()));
        m.setBankAccount(clean(req.getBankAccount()));
        m.setDonorCode(upper(req.getDonorCode()));
        m.setFundProfileCode(upper(req.getFundProfileCode()));
        m.setTrancheCode(upper(req.getTrancheCode()));
        m.setBook(book(req.getBook()));
        m.setUpdatedBy(clean(req.getActor()));
        return TallyMappingResponse.of(repository.saveAndFlush(m));
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("Tally mapping", id);
        }
        repository.deleteById(id);
    }

    private static String clean(String v) {
        if (v == null) {
            return null;
        }
        String t = v.trim();
        return t.isEmpty() ? null : t;
    }

    private static String upper(String v) {
        String t = clean(v);
        return t == null ? null : t.toUpperCase(Locale.ROOT);
    }

    private static String payeeCategory(String v) {
        String t = clean(v);
        if (t == null) {
            return null;
        }
        return switch (t.toLowerCase(Locale.ROOT)) {
            case "employee" -> "Employee";
            case "vendor" -> "Vendor";
            default -> throw new ValidationException("Payee category must be Employee or Vendor");
        };
    }

    private static String book(String v) {
        String t = upper(v);
        if (t != null && !t.equals("LC") && !t.equals("FC")) {
            throw new ValidationException("Book must be LC or FC");
        }
        return t;
    }
}
