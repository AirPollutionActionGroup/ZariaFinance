import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useVouchers } from '../../vouchers/hooks/useVouchers.js';
import { fundTransactions } from '../../vouchers/lib/voucherStore.js';
import { fundingService } from '../services/fundingService.js';

/** Every funding record (fund profile + its agreement), joined and staged by the server. */
export function useFundingRecords(filters = {}) {
  const query = useQuery({
    queryKey: queryKeys.funding.list(filters),
    queryFn: () => fundingService.list(filters),
  });
  return {
    records: query.data || [],
    isPending: query.isPending,
    error: query.isError ? query.error : null,
    refetch: query.refetch,
  };
}

/** A donor's funding records (list rows) — e.g. the fund pickers on credit / debit notes. Off until a donor is chosen. */
export function useDonorFunding(donorId) {
  return useQuery({
    queryKey: queryKeys.funding.list({ donorId }),
    queryFn: () => fundingService.list({ donorId }),
    enabled: donorId != null && donorId !== '',
  });
}

/**
 * The agreement's status steps on funding record `profileId`:
 * mutate({ action: 'approve' | 'activate' | 'hold' | 'resume' | 'complete' | 'close', payload, actor }).
 */
export function useFundingStatusStep(profileId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, payload, actor } = {}) => fundingService.statusStep(profileId, action, payload, actor),
    onSuccess: () => {
      // The record, its list row, its history and the dashboard all show the stage.
      queryClient.invalidateQueries({ queryKey: queryKeys.funding.all() });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/**
 * One funding record, keyed by fund profile id: { profile, grant, stage }.
 * `grant` is null until an agreement exists. Disabled when profileId is empty.
 */
/** A funding record's change history (each save and status step), newest first. */
export function useFundingHistory(profileId) {
  return useQuery({
    queryKey: queryKeys.funding.history(profileId),
    queryFn: () => fundingService.history(profileId),
    enabled: profileId != null && profileId !== '',
  });
}

export function useFundingRecord(profileId) {
  const query = useQuery({
    queryKey: queryKeys.funding.detail(profileId),
    queryFn: () => fundingService.get(profileId),
    enabled: profileId != null && profileId !== '',
  });
  return {
    profile: query.data?.profile || null,
    grant: query.data?.grant || null,
    stage: query.data?.stage || null,
    query,
  };
}

/**
 * Money that has moved against a grant. Credit and debit notes have been
 * removed, so there are no transactions and nothing spent until vouchers are
 * linked to grants; received still comes from the inflow-budget lines (zero for now).
 */
export function useFundingMoney(grant, profile) {
  const inflowLinesQuery = useInflowBudgetLines();

  const trancheIds = new Set(
    (profile?.disbursementRules || []).flatMap((r) => (r.trancheCriteria || []).map((t) => String(t.id))),
  );
  const trancheLines = (inflowLinesQuery.data || []).filter((line) => trancheIds.has(String(line.id)));
  const received = trancheLines.reduce((sum, line) => sum + (Number(line.actualAmount) || 0), 0);
  // Per tranche (inflow line id = tranche id): what came in and when.
  const receivedByTranche = Object.fromEntries(
    trancheLines.map((line) => [String(line.id), { amount: Number(line.actualAmount) || 0, date: line.actualDate || null }]),
  );

  // Money in / out: the posted receipts naming this fund and the payments charged to it.
  const vouchersQuery = useVouchers();
  const masterQuery = usePaymentMaster();
  const ledgerNames = new Map((masterQuery.data?.ledgers || []).map((l) => [l.id, l.name]));
  const transactions = fundTransactions(vouchersQuery.data || [], profile?.id, ledgerNames);
  const spent = transactions.filter((t) => t.type === 'DEBIT').reduce((sum, t) => sum + t.amount, 0);
  const failed = [inflowLinesQuery, vouchersQuery].find((q) => q.isError);

  return {
    transactions,
    received,
    receivedByTranche,
    spent,
    isLoading: inflowLinesQuery.isPending || vouchersQuery.isPending,
    error: failed ? failed.error : null,
    retry: () => {
      inflowLinesQuery.refetch();
      vouchersQuery.refetch();
    },
  };
}
