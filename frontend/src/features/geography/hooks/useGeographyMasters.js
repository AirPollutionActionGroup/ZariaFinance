import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { geographyMasterApi } from '../api/geographyMasterApi.js';

/** Every country / state / district / city (level), active or not. */
export function useGeographyMasters(level) {
  return useQuery({
    queryKey: queryKeys.geographyMasters.list(level),
    queryFn: () => geographyMasterApi.list(level),
  });
}

/** A change refreshes the masters and the form dropdowns (the active-only lookups). */
function useInvalidating(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.geographyMasters.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.geography.all() });
    },
  });
}

export function useCreateGeography(level) {
  return useInvalidating((payload) => geographyMasterApi.create(level, payload));
}

export function useUpdateGeography(level) {
  return useInvalidating(({ id, values }) => geographyMasterApi.update(level, id, values));
}

/** { id, action: 'activate' | 'deactivate' }. */
export function useGeographyLifecycle(level) {
  return useInvalidating(({ id, action }) => geographyMasterApi.setStatus(level, id, action));
}
