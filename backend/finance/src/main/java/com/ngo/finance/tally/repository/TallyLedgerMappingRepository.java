package com.ngo.finance.tally.repository;

import com.ngo.finance.tally.entity.TallyLedgerMapping;
import com.ngo.finance.tally.enums.TallyMappingKind;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface TallyLedgerMappingRepository extends JpaRepository<TallyLedgerMapping, Long> {

    Optional<TallyLedgerMapping> findByTallyNameIgnoreCaseAndKind(String tallyName, TallyMappingKind kind);

    List<TallyLedgerMapping> findAllByOrderByKindAscTallyNameAsc();
}
