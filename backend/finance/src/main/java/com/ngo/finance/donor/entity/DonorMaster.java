package com.ngo.finance.donor.entity;

import com.ngo.finance.geography.entity.CityMaster;
import com.ngo.finance.geography.entity.CountryMaster;
import com.ngo.finance.geography.entity.StateMaster;
import com.ngo.finance.common.entity.AuditEntity;
import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.common.enums.FundSourceDomicile;
import com.ngo.finance.masters.donortype.entity.DonorTypeMaster;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import java.util.ArrayList;
import java.util.List;
import lombok.EqualsAndHashCode;
import lombok.ToString;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Donor Master entity - represents a donor organization
 */
@Entity
@Table(name = "donor_master")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DonorMaster extends AuditEntity {

    @Column(nullable = false, unique = true, length = 20)
    private String donorCode;

    @Column(nullable = false, length = 255)
    private String donorName;

    @ManyToOne
    @JoinColumn(name = "donor_type_id", foreignKey = @ForeignKey(name = "fk_donor_donor_type"))
    private DonorTypeMaster donorType;

    @Column(name = "fund_source_domicile", length = 20)
    @Enumerated(EnumType.STRING)
    private FundSourceDomicile fundSourceDomicile;

    @Column(name = "fcra_applicable")
    @Builder.Default
    private Boolean fcraApplicable = false;

    @Column(name = "book", length = 255)
    @Enumerated(EnumType.STRING)
    private ContributionType book;

    @Column(name = "foreign_fund_source_type", length = 50)
    private String foreignFundSourceType;

    @Column(name = "foreign_country_id", length = 100)
    private String foreignCountryId;

    @Column(name = "passport_id", length = 20)
    private String passportId;

    /** Id of the Document Type master row (PAN Card, …); null when no document is held. */
    @Column(name = "document_type_id")
    private Long documentTypeId;

    @Column(name = "document_number", length = 50)
    private String documentNumber;

    @Column(nullable = false, length = 255)
    private String email;

    @Column(length = 20)
    private String phoneNumber;

    @Column(length = 255)
    private String website;

    /** Points of contact — one or more, exactly one primary. Saved and removed with the donor. */
    @OneToMany(mappedBy = "donor", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("isPrimary DESC, sortOrder ASC, id ASC")
    @Builder.Default
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private List<DonorContact> contacts = new ArrayList<>();

    @Column(columnDefinition = "TEXT")
    private String address;

    @Column(name = "address2", nullable = true, columnDefinition = "TEXT")
    private String address2;

    @ManyToOne
    @JoinColumn(name = "city_id", foreignKey = @ForeignKey(name = "fk_donor_city"))
    private CityMaster city;

    @ManyToOne
    @JoinColumn(name = "state_id", foreignKey = @ForeignKey(name = "fk_donor_state"))
    private StateMaster state;

    @ManyToOne
    @JoinColumn(name = "country_id", foreignKey = @ForeignKey(name = "fk_donor_country"))
    private CountryMaster country;

    @Column(length = 20)
    private String postalCode;

    @Column(length = 100)
    private String registrationNumber; // Registration/Incorporation Number – The donor's registration or incorporation
                                       // number in its home country. This field is applicable only for organisations
                                       // (e.g., companies or foundations) and not for individual donors.

    @Column(nullable = false)
    @Builder.Default
    private Boolean isActive = true;

}
