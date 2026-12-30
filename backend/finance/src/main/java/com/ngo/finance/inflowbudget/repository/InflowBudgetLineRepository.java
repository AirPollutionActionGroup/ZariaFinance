package com.ngo.finance.inflowbudget.repository;

import java.util.Optional;
import com.ngo.finance.funding.entity.DonorTrancheCriterion;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

/**
 * Reads the donor tranche schedule as Inflow Budget lines. A tranche
 * criterion IS the expected receipt row; what it has received is read from
 * receipt vouchers (see {@link com.ngo.finance.inflowbudget.service.FundReceipts}).
 */
@Repository
public interface InflowBudgetLineRepository extends JpaRepository<DonorTrancheCriterion, Long> {

    @Query("SELECT c FROM DonorTrancheCriterion c "
            + "JOIN FETCH c.donorDisbursementRule r "
            + "JOIN FETCH r.fundProfile p "
            + "JOIN FETCH p.donor d "
            + "LEFT JOIN FETCH p.programme "
            + "ORDER BY c.expectedReleaseDate ASC")
    List<DonorTrancheCriterion> findAllInflowLines();

    /** Every tranche of one fund profile (what one line receives depends on the others). */
    @Query("SELECT c FROM DonorTrancheCriterion c "
            + "JOIN FETCH c.donorDisbursementRule r "
            + "JOIN FETCH r.fundProfile p "
            + "JOIN FETCH p.donor d "
            + "LEFT JOIN FETCH p.programme "
            + "WHERE p.id = :profileId")
    List<DonorTrancheCriterion> findInflowLinesOfFund(@org.springframework.data.repository.query.Param("profileId") Long profileId);

    /** A tranche by its permanent code (FPLC-2627-001-T2) — used to match rows in a CSV import. */
    Optional<DonorTrancheCriterion> findByTrancheCode(String trancheCode);
}
