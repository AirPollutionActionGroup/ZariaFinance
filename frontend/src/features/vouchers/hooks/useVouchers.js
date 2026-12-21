import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { voucherApi } from '../api/voucherApi.js';

const KEY = ['vouchers'];

/** Every voucher (all types); pages filter by type. */
export function useVouchers() {
  return useQuery({ queryKey: KEY, queryFn: voucherApi.list });
}

export function useVoucher(id) {
  return useQuery({ queryKey: [...KEY, id], queryFn: () => voucherApi.get(id), enabled: Boolean(id), retry: false });
}

/** Vouchers change balances and which ledgers are in use, so the Payment Master refreshes too. */
function useVoucherMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY });
      queryClient.invalidateQueries({ queryKey: ['payment-master'] });
    },
  });
}

/** mutate({ type, form, actor }) → saved voucher */
export function useCreateVoucher() {
  return useVoucherMutation(({ type, form, actor }) => voucherApi.create(type, form, { actor }));
}

/** mutate({ id, form, actor }) → saved voucher */
export function useUpdateVoucher() {
  return useVoucherMutation(({ id, form, actor }) => voucherApi.update(id, form, { actor }));
}

/** mutate({ id, reason, actor }) → cancelled voucher */
export function useCancelVoucher() {
  return useVoucherMutation(({ id, reason, actor }) => voucherApi.cancel(id, { reason, actor }));
}

/** mutate() → { added, skipped } */
export function useAddSampleVouchers() {
  return useVoucherMutation(() => voucherApi.addSamples());
}

/** mutate(type) → number deleted */
export function useDeleteVouchersOfType() {
  return useVoucherMutation((type) => voucherApi.removeAllOfType(type));
}

/** mutate() → number removed */
export function useRemoveSampleVouchers() {
  return useVoucherMutation(() => voucherApi.removeSamples());
}

/** mutate({ forms, actor }) → { added, failed } */
export function useImportJournals() {
  return useVoucherMutation(({ forms, actor }) => voucherApi.importJournals(forms, { actor }));
}

/** mutate({ type, forms, actor }) → { added, failed }: vouchers of one type read from Tally. */
export function useImportVouchers() {
  return useVoucherMutation(({ type, forms, actor }) => voucherApi.importVouchers(type, forms, { actor }));
}

/** mutate({ changes: [{ id, number, form }], actor }) → { saved, failed }: new lines on several vouchers. */
export function useUpdateVouchers() {
  return useVoucherMutation(({ changes, actor }) => voucherApi.updateMany(changes, { actor }));
}
