import { http } from '../../../lib/api/apiClient.js';

/**
 * Repository for /api/v1/geography/masters/{level} (GeographyController).
 * level: 'countries' | 'states' | 'districts' | 'cities'.
 */
export const geographyMasterApi = {
  /** GET → GeographyMasterResponse[] (active and inactive). */
  list: (level) => http.get(`/v1/geography/masters/${level}`),

  /** POST — body: { name, code?, parentId?, active?, actor } → GeographyMasterResponse (201). */
  create: (level, payload) => http.post(`/v1/geography/masters/${level}`, payload),

  /** PUT /{id} — body: { name, code?, actor } → GeographyMasterResponse. */
  update: (level, id, payload) => http.put(`/v1/geography/masters/${level}/${id}`, payload),

  /** PATCH /{id}/activate | /{id}/deactivate → 204. */
  setStatus: (level, id, action) => http.patch(`/v1/geography/masters/${level}/${id}/${action}`),
};
