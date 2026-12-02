package com.ngo.finance.funding.repository;

import java.util.Optional;
import com.ngo.finance.funding.entity.DonorFundProfile;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface DonorFundProfileRepository extends JpaRepository<DonorFundProfile, Long> {

    @Query("SELECT p FROM DonorFundProfile p WHERE p.donor.id = :donorId ORDER BY p.createdAt DESC")
    List<DonorFundProfile> findByDonorId(@Param("donorId") Long donorId);

    @Query("SELECT p.profileCode FROM DonorFundProfile p WHERE p.profileCode LIKE CONCAT(:prefix, '%')")
    List<String> findProfileCodesByPrefix(@Param("prefix") String prefix);

    @Query("SELECT p FROM DonorFundProfile p ORDER BY p.createdAt DESC")
    List<DonorFundProfile> findAllNewestFirst();

    /** A profile by its code (FP-2026-001) — used to match rows in a CSV import. */
    Optional<DonorFundProfile> findByProfileCode(String profileCode);
}
