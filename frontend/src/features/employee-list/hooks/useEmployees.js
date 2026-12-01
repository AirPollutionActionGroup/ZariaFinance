import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { employeeService } from '../services/employeeService.js';

export function useEmployees(search) {
  return useQuery({
    queryKey: queryKeys.employees.list(search),
    queryFn: () => employeeService.listEmployees(search),
  });
}

export function useEmployee(id) {
  return useQuery({
    queryKey: queryKeys.employees.detail(id),
    queryFn: () => employeeService.getEmployee(id),
    enabled: id != null,
  });
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (formValues) => employeeService.createEmployee(formValues),
    // onSettled: a failed document upload still leaves a saved employee behind.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.employees.all() }),
  });
}

export function useUpdateEmployee(id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (formValues) => employeeService.updateEmployee(id, formValues),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.updateLogs(id) });
    },
  });
}

export function useUpdateEmployeeStatus(id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status) => employeeService.updateEmployeeStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.updateLogs(id) });
    },
  });
}

export function useEmployeeUpdateLogs(id) {
  return useQuery({
    queryKey: queryKeys.employees.updateLogs(id),
    queryFn: () => employeeService.getEmployeeUpdateLogs(id),
    enabled: id != null,
  });
}

/** Check (dryRun) or import employees from CSV rows; a real import refreshes the employee list. */
export function useImportEmployees() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => employeeService.importEmployees(payload),
    onSuccess: (data) => {
      if (!data?.dryRun) queryClient.invalidateQueries({ queryKey: queryKeys.employees.all() });
    },
  });
}
