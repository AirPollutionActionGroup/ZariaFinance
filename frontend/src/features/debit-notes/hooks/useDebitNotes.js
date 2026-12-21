import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { debitNoteApi } from '../api/debitNoteApi.js';
import { fromNoteResponse, toCreateNoteRequest } from '../mappers/noteMapper.js';
import { paymentModeService } from '../../payment-mode/services/paymentModeService.js';
import { explainMissingPaidVia, fillBlankPaidVia, hasBlankPaidVia, notSpecifiedMode } from '../lib/paymentModeFallback.js';

export function useDebitNotes() {
  return useQuery({
    queryKey: queryKeys.debitNotes.list(),
    queryFn: async () => (await debitNoteApi.list()).map(fromNoteResponse),
  });
}

export function useDebitNote(code) {
  return useQuery({
    queryKey: queryKeys.debitNotes.detail(code),
    queryFn: async () => fromNoteResponse(await debitNoteApi.getByCode(code)),
    enabled: Boolean(code),
  });
}

/** A debit note changes the outflow row's Spent — refresh notes and the schedule. */
function useInvalidateNotesAndOutflow() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.debitNotes.all() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.creditNotes.all() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.outflow.all() }),
    ]);
}

export function useCreateDebitNote() {
  const invalidate = useInvalidateNotesAndOutflow();
  return useMutation({
    mutationFn: async ({ input, actor }) => fromNoteResponse(await debitNoteApi.create(toCreateNoteRequest(input, { actor }))),
    onSuccess: invalidate,
  });
}

/** Check (dryRun) or import CSV rows. Caches are refreshed only after a real import. */
/**
 * Sends import rows to the server. paid_via is optional: blank rows are sent with the "Not specified"
 * payment mode when Masters has one active; otherwise the server's "paid_via is required" error says how to add it.
 */
export async function sendDebitNoteImport(queryClient, payload) {
  if (!hasBlankPaidVia(payload.rows)) return debitNoteApi.importRows(payload);
  const modes = await queryClient.fetchQuery({ queryKey: queryKeys.paymentModes.list(undefined), queryFn: () => paymentModeService.listPaymentModes() });
  const fallback = notSpecifiedMode(modes);
  if (fallback) return debitNoteApi.importRows({ ...payload, rows: fillBlankPaidVia(payload.rows, fallback.name) });
  return explainMissingPaidVia(await debitNoteApi.importRows(payload));
}

/**
 * The import for CsvImportPage. `prepare(payload)` (optional, async) → { payload, finish(response) }: changes
 * the rows before they are sent and the response after (used to connect rows to journal entries).
 */
export function useImportDebitNotes(prepare = null) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateNotesAndOutflow();
  return useMutation({
    mutationFn: async (payload) => {
      if (!prepare) return sendDebitNoteImport(queryClient, payload);
      const step = await prepare(payload);
      const response = step.payload.rows.length
        ? await sendDebitNoteImport(queryClient, step.payload)
        : { dryRun: payload.dryRun, createdCount: 0, rows: [] };
      return step.finish(response);
    },
    onSuccess: (data) => {
      if (data?.dryRun) return;
      invalidate();
      // Debits charged to a fund change its balance on the funding records.
      queryClient.invalidateQueries({ queryKey: queryKeys.funding.all() });
    },
  });
}
