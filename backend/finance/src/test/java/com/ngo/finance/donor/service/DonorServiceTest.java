package com.ngo.finance.donor.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.ngo.finance.donor.dto.request.CreateDonorRequest;
import com.ngo.finance.donor.dto.request.DonorContactItem;
import com.ngo.finance.donor.dto.response.DonorResponse;
import com.ngo.finance.donor.entity.DonorMaster;
import com.ngo.finance.donor.mapper.DonorMapper;
import com.ngo.finance.geography.repository.CityRepository;
import com.ngo.finance.geography.repository.CountryRepository;
import com.ngo.finance.donor.repository.DonorContactRepository;
import com.ngo.finance.donor.repository.DonorRepository;
import com.ngo.finance.funding.repository.DonorFundProfileRepository;
import com.ngo.finance.geography.repository.StateRepository;
import com.ngo.finance.donor.service.impl.DonorServiceImpl;
import com.ngo.finance.masters.documenttype.service.DocumentTypeService;
import com.ngo.finance.masters.donortype.entity.DonorTypeMaster;
import com.ngo.finance.masters.donortype.repository.DonorTypeMasterRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
public class DonorServiceTest {

    @Mock
    private DonorRepository donorRepository;

    @Mock
    private DonorFundProfileRepository fundProfileRepository;

    @Mock
    private CountryRepository countryRepository;

    @Mock
    private StateRepository stateRepository;

    @Mock
    private CityRepository cityRepository;

    @Mock
    private DonorMapper donorMapper;

    @Mock
    private DonorContactRepository donorContactRepository;

    @Mock
    private DonorTypeMasterRepository donorTypeMasterRepository;

    @Mock
    private DocumentTypeService documentTypeService;

    @InjectMocks
    private DonorServiceImpl donorService;

    @Test
    public void testCreateDonor_Success() {
        // Arrange
        CreateDonorRequest request = new CreateDonorRequest();
        request.setDonorCode("D001");
        request.setDonorName("Test Donor");
        request.setDonorTypeId(1L);
        request.setContacts(java.util.List.of(
                DonorContactItem.builder().name(" Asha Rao ").email("asha@example.com").build()));

        DonorTypeMaster donorType = DonorTypeMaster.builder().name("Corporate CSR").status(true).build();
        donorType.setId(1L);

        DonorMaster donorEntity = new DonorMaster();
        donorEntity.setDonorCode("D001");
        donorEntity.setDonorName("Test Donor");

        DonorMaster savedEntity = new DonorMaster();
        savedEntity.setId(1L);
        savedEntity.setDonorCode("D001");
        savedEntity.setDonorName("Test Donor");

        DonorResponse expectedResponse = new DonorResponse();
        expectedResponse.setId(1L);
        expectedResponse.setDonorCode("D001");
        expectedResponse.setDonorName("Test Donor");

        when(donorTypeMasterRepository.findById(1L)).thenReturn(Optional.of(donorType));
        when(donorMapper.toEntity(request)).thenReturn(donorEntity);
        when(donorRepository.save(any(DonorMaster.class))).thenReturn(savedEntity);
        when(donorMapper.toResponse(savedEntity)).thenReturn(expectedResponse);

        // Act
        DonorResponse result = donorService.createDonor(request);

        // Assert
        assertNotNull(result);
        assertEquals(1L, result.getId());
        assertEquals("D001", result.getDonorCode());
        assertEquals("Test Donor", result.getDonorName());
        // The contact is attached to the donor, trimmed, and made primary (none was marked).
        assertEquals(1, donorEntity.getContacts().size());
        assertEquals("Asha Rao", donorEntity.getContacts().get(0).getName());
        assertEquals(Boolean.TRUE, donorEntity.getContacts().get(0).getIsPrimary());
        assertEquals(donorEntity, donorEntity.getContacts().get(0).getDonor());

        verify(donorMapper).toEntity(request);
        verify(donorRepository).save(any(DonorMaster.class));
        verify(donorMapper).toResponse(savedEntity);
    }

    private static DonorMaster donorWithCode(String code) {
        DonorMaster donor = new DonorMaster();
        donor.setDonorCode(code);
        return donor;
    }

    @Test
    public void nextDonorCode_startsAt001WhenNoDonorsExist() {
        when(donorRepository.findTopByDonorCodeStartingWithOrderByDonorCodeDesc("DNR-CD-"))
                .thenReturn(Optional.empty());

        assertEquals("DNR-CD-001", donorService.nextDonorCode());
    }

    @Test
    public void nextDonorCode_isOneMoreThanTheHighestCode() {
        when(donorRepository.findTopByDonorCodeStartingWithOrderByDonorCodeDesc("DNR-CD-"))
                .thenReturn(Optional.of(donorWithCode("DNR-CD-014")));

        assertEquals("DNR-CD-015", donorService.nextDonorCode());
    }

    @Test
    public void nextDonorCode_skipsACodeThatIsAlreadyTaken() {
        when(donorRepository.findTopByDonorCodeStartingWithOrderByDonorCodeDesc("DNR-CD-"))
                .thenReturn(Optional.of(donorWithCode("DNR-CD-014")));
        when(donorRepository.findByDonorCode("DNR-CD-015")).thenReturn(Optional.of(donorWithCode("DNR-CD-015")));

        assertEquals("DNR-CD-016", donorService.nextDonorCode());
    }

    @Test
    public void nextDonorCode_ignoresAHighestCodeThatIsNotNumeric() {
        when(donorRepository.findTopByDonorCodeStartingWithOrderByDonorCodeDesc("DNR-CD-"))
                .thenReturn(Optional.of(donorWithCode("DNR-CD-ABC")));

        assertEquals("DNR-CD-001", donorService.nextDonorCode());
    }
}
