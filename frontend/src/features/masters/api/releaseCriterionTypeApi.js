import { http } from '../../../lib/api/apiClient.js';

/**
 * Repository for /api/v1/release-criterion-types (ReleaseCriterionTypeController).
 * One function per backend endpoint — nothing more, nothing invented.
 */
export const releaseCriterionTypeApi = {
  /** GET /api/v1/release-criterion-types[?search=&activeOnly=] → ReleaseCriterionTypeResponse[], in list order. */
  list: (search, activeOnly) => {
    const params = {};
    if (search) params.search = search;
    if (activeOnly) params.activeOnly = true;
    return http.get('/v1/release-criterion-types', { params });
  },

  /** POST /api/v1/release-criterion-types — body: { name, description?, form, needsReminder?, sortOrder?, status? } → 201. */
  create: (payload) => http.post('/v1/release-criterion-types', payload),

  /** PUT /api/v1/release-criterion-types/{id} — same body; a built-in type keeps its form. */
  update: (id, payload) => http.put(`/v1/release-criterion-types/${id}`, payload),

  /** PATCH /api/v1/release-criterion-types/{id}/activate → 204. */
  activate: (id) => http.patch(`/v1/release-criterion-types/${id}/activate`),

  /** PATCH /api/v1/release-criterion-types/{id}/deactivate → 204. */
  deactivate: (id) => http.patch(`/v1/release-criterion-types/${id}/deactivate`),

  /** DELETE /api/v1/release-criterion-types/{id} → 204 (only a custom type no criterion uses). */
  remove: (id) => http.delete(`/v1/release-criterion-types/${id}`),
};
