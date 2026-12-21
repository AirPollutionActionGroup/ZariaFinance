import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { paymentMasterApi } from '../api/paymentMasterApi.js';

const KEY = ['payment-master'];

/** → { groups, ledgers }, built-ins included. */
export function usePaymentMaster() {
  return useQuery({ queryKey: KEY, queryFn: paymentMasterApi.get });
}

function useMasterMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }) });
}

/** mutate({ id?, form }) → the saved group. Without id it creates one. */
export function useSaveGroup() {
  return useMasterMutation(({ id, form }) => (id ? paymentMasterApi.updateGroup(id, form) : paymentMasterApi.createGroup(form)));
}

/** mutate({ id?, form }) → the saved ledger. Without id it creates one. */
export function useSaveLedger() {
  return useMasterMutation(({ id, form }) => (id ? paymentMasterApi.updateLedger(id, form) : paymentMasterApi.createLedger(form)));
}

/** mutate([form]) → { created, failed }: several new ledgers at once. */
export function useCreateLedgers() {
  return useMasterMutation((forms) => paymentMasterApi.createLedgers(forms));
}

/** mutate({ plan, replace }) → { groups, ledgers, replaced, skipped, cleared }: a Tally "List of Ledgers" import into one book. */
export function useImportTally() {
  return useMasterMutation(({ plan, replace }) => paymentMasterApi.importTally(plan, { replace }));
}

/** mutate(book) → { groups, ledgers, keptLedgers }: empties one book's chart (built-ins stay). */
export function useClearBook() {
  return useMasterMutation((book) => paymentMasterApi.clearBook(book));
}

/** mutate({ kind: 'group' | 'ledger', id }) */
export function useDeleteAccount() {
  return useMasterMutation(({ kind, id }) => (kind === 'group' ? paymentMasterApi.deleteGroup(id) : paymentMasterApi.deleteLedger(id)));
}
