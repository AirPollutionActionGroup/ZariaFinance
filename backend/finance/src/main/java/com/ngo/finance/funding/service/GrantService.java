package com.ngo.finance.funding.service;

import com.ngo.finance.funding.dto.ApproveGrantRequest;
import com.ngo.finance.funding.dto.CreateGrantRequest;
import com.ngo.finance.funding.dto.GrantDetailsResponse;
import com.ngo.finance.funding.dto.GrantRemarksRequest;
import com.ngo.finance.funding.entity.DonorFundProfile;

/**
 * The signed agreement on a funding record. It lives on the fund profile's own row,
 * so every id here is the fund profile's (= the funding record's) id.
 */
public interface GrantService {

    /** Records the agreement on a fund profile that has none yet. */
    GrantDetailsResponse createGrant(CreateGrantRequest request);

    /** Updates the agreement on this funding record. */
    GrantDetailsResponse updateGrant(Long profileId, CreateGrantRequest request);

    /** The agreement on this funding record — 404 for an unknown record or one with no agreement yet. */
    GrantDetailsResponse getGrantById(Long profileId);

    /** The agreement as the API shows it, or null while the record has none. */
    GrantDetailsResponse toDetails(DonorFundProfile profile);

    /** After the terms change: the agreement's amount follows the payment schedule, when there is one. */
    void syncAmount(DonorFundProfile profile);

    void approveGrant(Long profileId, ApproveGrantRequest request, String actor);

    void activateGrant(Long profileId, String actor);

    void closeGrant(Long profileId, String actor);

    void holdGrant(Long profileId, GrantRemarksRequest request, String actor);

    void resumeGrant(Long profileId, String actor);

    void completeGrant(Long profileId, String actor);
}
