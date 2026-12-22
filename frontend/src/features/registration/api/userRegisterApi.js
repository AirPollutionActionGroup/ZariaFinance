import { http } from '../../../lib/api/apiClient.js';

/**
 * Repository for /api/v1/user-registrations (UserRegisterController).
 * User registration — account fields plus the applicant's Role Directory role
 * and Organisation.
 */
export const userRegisterApi = {
  /** POST /api/v1/user-registrations — body: CreateUserRegisterRequest → UserRegisterResponse (201). */
  register: (payload) => http.post('/v1/user-registrations', payload),

  /** GET /api/v1/user-registrations/verify-username?username= → { username, exists }. */
  verifyUsername: (username) =>
    http.get('/v1/user-registrations/verify-username', { params: { username } }),
};
