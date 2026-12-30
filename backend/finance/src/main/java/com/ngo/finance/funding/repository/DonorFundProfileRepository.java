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

    /** Funding records that have a signed agreement (it lives on the same row). */
    @Query("SELECT p FROM DonorFundProfile p WHERE p.agreement.agreementDate IS NOT NULL ORDER BY p.id")
    List<DonorFundProfile> findAllWithAgreement();

    /** Whether the donor has any funding record — then its foreign / local status is fixed. */
    boolean existsByDonorId(Long donorId);

    /** A profile by its code (FPLC-2627-001) — used to match rows in a CSV import. */
    Optional<DonorFundProfile> findByProfileCode(String profileCode);
}
