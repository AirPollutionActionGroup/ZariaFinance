package com.ngo.finance.masters.releasecriteriontype.repository;

import com.ngo.finance.masters.releasecriteriontype.entity.ReleaseCriterionType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ReleaseCriterionTypeRepository extends JpaRepository<ReleaseCriterionType, Long> {

    Optional<ReleaseCriterionType> findByCode(String code);

    boolean existsByCode(String code);

    boolean existsByNameIgnoreCase(String name);

    List<ReleaseCriterionType> findAllByOrderBySortOrderAscNameAsc();

    List<ReleaseCriterionType> findByStatusTrueOrderBySortOrderAscNameAsc();

    @Query("SELECT t FROM ReleaseCriterionType t WHERE LOWER(t.name) LIKE LOWER(CONCAT('%', :term, '%'))"
            + " OR LOWER(COALESCE(t.description, '')) LIKE LOWER(CONCAT('%', :term, '%'))"
            + " ORDER BY t.sortOrder, t.name")
    List<ReleaseCriterionType> search(@Param("term") String term);

    @Query("SELECT COALESCE(MAX(t.sortOrder), 0) FROM ReleaseCriterionType t")
    int maxSortOrder();

    /** How many release criteria use each type: [code, count]. */
    @Query("SELECT r.releaseCriteria, COUNT(r) FROM DonorReleaseCriteria r"
            + " WHERE r.releaseCriteria IS NOT NULL GROUP BY r.releaseCriteria")
    List<Object[]> countCriteriaByCode();
}
