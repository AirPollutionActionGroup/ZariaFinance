import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { tallyMappingApi } from '../api/tallyMappingApi.js';

/** Every saved Tally ledger mapping. */
export function useTallyMappings() {
  return useQuery({
    queryKey: queryKeys.tallyMappings.all(),
    queryFn: () => tallyMappingApi.list(),
  });
}

/** Save (create or replace) one mapping; the converted rows refresh from the new list. */
export function useSaveTallyMapping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => tallyMappingApi.save(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.tallyMappings.all() }),
  });
}

export function useDeleteTallyMapping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => tallyMappingApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.tallyMappings.all() }),
  });
}
