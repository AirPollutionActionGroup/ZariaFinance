import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { releaseCriterionTypeService } from '../services/releaseCriterionTypeService.js';

export function useReleaseCriterionTypes(search) {
  return useQuery({
    queryKey: queryKeys.releaseCriterionTypes.list(search, false),
    queryFn: () => releaseCriterionTypeService.listTypes(search),
  });
}

/**
 * Every type, active or not, for the funding form: it offers the active ones and
 * still names a saved criterion whose type was deactivated since.
 */
export function useAllReleaseCriterionTypes() {
  return useReleaseCriterionTypes('');
}

function useInvalidating(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.releaseCriterionTypes.all() }),
  });
}

export function useCreateReleaseCriterionType() {
  return useInvalidating((values) => releaseCriterionTypeService.createType(values));
}

export function useUpdateReleaseCriterionType() {
  return useInvalidating(({ id, values }) => releaseCriterionTypeService.updateType(id, values));
}

export function useDeleteReleaseCriterionType() {
  return useInvalidating((id) => releaseCriterionTypeService.deleteType(id));
}

/** activate | deactivate with shared invalidation. */
export function useReleaseCriterionTypeLifecycle() {
  return useInvalidating(({ id, action }) =>
    action === 'activate' ? releaseCriterionTypeService.activateType(id) : releaseCriterionTypeService.deactivateType(id),
  );
}
