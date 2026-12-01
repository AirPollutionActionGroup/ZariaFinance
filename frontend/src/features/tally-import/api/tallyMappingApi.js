import { http } from '../../../lib/api/apiClient.js';

/** Repository for /api/v1/tally-mappings (TallyMappingController). */
export const tallyMappingApi = {
  /** GET /api/v1/tally-mappings → TallyMappingResponse[]. */
  list: () => http.get('/v1/tally-mappings'),

  /** PUT /api/v1/tally-mappings — body: TallyMappingRequest; creates or replaces the mapping for that name + kind. */
  save: (payload) => http.put('/v1/tally-mappings', payload),

  /** DELETE /api/v1/tally-mappings/{id} → 204. */
  remove: (id) => http.delete(`/v1/tally-mappings/${id}`),
};
