import { departmentApi } from '../api/departmentApi.js';
import { fromDepartmentResponse, toCreateDepartmentRequest } from '../mappers/departmentMapper.js';

/**
 * Department domain service. All business behaviour lives here; hooks
 * and components call the service, never the repository directly.
 */
export const departmentService = {
  async listDepartments(search) {
    const dtos = await departmentApi.list(search);
    return dtos.map(fromDepartmentResponse);
  },

  async createDepartment(formValues) {
    return fromDepartmentResponse(await departmentApi.create(toCreateDepartmentRequest(formValues)));
  },

  /** Renames a department (status has its own activate / deactivate). */
  async updateDepartment(id, { name }) {
    return fromDepartmentResponse(await departmentApi.update(id, { name: name.trim() }));
  },

  async activateDepartment(id) {
    await departmentApi.activate(id);
  },

  async deactivateDepartment(id) {
    await departmentApi.deactivate(id);
  },
};
