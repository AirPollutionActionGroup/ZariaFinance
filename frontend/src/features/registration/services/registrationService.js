import { userRegisterApi } from '../api/userRegisterApi.js';

/**
 * Registration service. Maps form values → CreateUserRegisterRequest verbatim
 * (field names owned by the backend: emailId, mobileNo, username…).
 */
export const registrationService = {
  /**
   * Extended registration (register-extended) — same account fields plus
   * the applicant's selected Role Directory role and Organisation, posted
   * to the dedicated userRegister endpoint (CreateUserRegisterRequest).
   */
  async registerExtended(values) {
    const dto = {
      firstName: values.firstName.trim(),
      lastName: values.lastName?.trim() || null,
      emailId: values.emailId.trim(),
      mobileNo: values.mobileNo.trim(),
      username: values.username.trim(),
      password: values.password,
      roleId: Number(values.role),
      organisationId: Number(values.organisation),
    };
    return userRegisterApi.register(dto);
  },

  /** Resolves true when username is not already registered (extended flow). */
  async isUsernameAvailable(username) {
    const { exists } = await userRegisterApi.verifyUsername(username);
    return !exists;
  },
};
