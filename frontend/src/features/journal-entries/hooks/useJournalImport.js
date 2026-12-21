import { useMemo } from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { useOutflowRows } from '../../outflow-budget/hooks/useOutflow.js';
import { useEmployees } from '../../employee-list/hooks/useEmployees.js';
import { useVendors } from '../../vendor-registration/hooks/useVendors.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { useActiveOverBudgetReasons } from '../../masters/hooks/useOverBudgetReasons.js';
import { useDebitNotes } from '../../debit-notes/hooks/useDebitNotes.js';
import { debitTotalsByLine } from '../../debit-notes/lib/debitTotals.js';
import { mappedJournalCodes } from '../../debit-notes/lib/journalMapping.js';
import { journalEntryApi } from '../api/journalEntryApi.js';
import { checkJournalImport, fundIdsInRows, PAYABLE_EMPLOYEE } from '../lib/journalImport.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { useCreditNotes } from '../../credit-notes/hooks/useCreditNotes.js';
import { fundingService } from '../../funding-agreements/services/fundingService.js';
import { computeGrantBalance } from '../../debit-notes/lib/grantBalance.js';
import { useJournalEntries } from './useJournalEntries.js';
import { rowRemaining } from '../../outflow-budget/lib/spent.js';
import { JOURNAL_STATUS } from '../lib/journalStore.js';

/**
 * The masters import rows are matched against (all read-only server lists).
 * `ready` is false until every one has loaded; `failed` names any that didn't.
 */
export function useJournalImportMasters() {
  const outflow = useOutflowRows();
  const employees = useEmployees();
  const vendors = useVendors();
  const groups = usePaymentTypeGroups();
  const donors = useDonors();
  const funding = useFundingRecords();
  const reasons = useActiveOverBudgetReasons();
  const debitNotes = useDebitNotes();
  // For fund balances: receipts on each fund's tranches, and credit notes received into funds.
  const inflowLines = useInflowBudgetLines();
  const creditNotes = useCreditNotes();
  // Spent on each line, and the journal entries already on a debit note (for the budget check).
  const debitTotals = useMemo(() => debitTotalsByLine(debitNotes.data || []), [debitNotes.data]);
  const mappedCodes = useMemo(() => mappedJournalCodes(debitNotes.data || []), [debitNotes.data]);
  const sources = [
    ['over-budget reasons', reasons],
    ['debit notes', debitNotes],
    ['inflow budget receipts', inflowLines],
    ['credit notes', creditNotes],
    ['outflow lines', outflow],
    ['employees', employees],
    ['vendors', vendors],
    ['payment groups', groups],
    ['donors', donors],
  ];
  return {
    masters: {
      lines: outflow.data || [],
      employees: employees.data || [],
      vendors: vendors.data || [],
      groups: groups.data || [],
      donors: donors.data || [],
      funds: funding.records,
      reasons: reasons.data || [],
      debitTotals,
      mappedCodes,
      debitNotes: debitNotes.data || [],
      creditNotes: creditNotes.data || [],
      inflowLines: inflowLines.data || [],
    },
    ready: sources.every(([, q]) => q.isSuccess) && !funding.isPending && !funding.error,
    failed: [...sources.filter(([, q]) => q.isError).map(([name]) => name), ...(funding.error ? ['funding records'] : [])],
  };
}

/**
 * The import for CsvImportPage: mutate({ dryRun, actor, rows, selected? }) →
 * { dryRun, createdCount, rows }. Checks run here against the masters; an
 * import saves the ticked rows to this browser in one write.
 */
export function useImportJournalEntries() {
  const queryClient = useQueryClient();
  const { masters, ready, failed } = useJournalImportMasters();
  return useMutation({
    mutationFn: async ({ dryRun, actor, rows, selected }) => {
      if (failed.length) throw new Error(`Could not load ${failed.join(', ')} from the server, so rows can't be checked. Reload the page.`);
      if (!ready) throw new Error('Still loading outflow lines, payees, groups, funds and over-budget reasons — try again in a moment.');
      const existing = await journalEntryApi.list();
      const fundAvailable = await loadFundBalances(queryClient, fundIdsInRows(rows, masters.funds), masters);
      const checked = checkJournalImport(rows, { ...masters, fundAvailable }, existing, { dryRun, selected });
      if (dryRun || !checked.toCreate.length) return { dryRun, createdCount: 0, rows: checked.rows };

      const saved = await journalEntryApi.createMany(
        checked.toCreate.map((c) => c.entry),
        { actor },
      );
      const codeByRow = new Map(checked.toCreate.map((c, i) => [c.rowNumber, saved[i].id]));
      return {
        dryRun,
        createdCount: saved.length,
        rows: checked.rows.map((r) => (codeByRow.has(r.rowNumber) ? { ...r, status: 'IMPORTED', noteCode: codeByRow.get(r.rowNumber) } : r)),
      };
    },
    onSuccess: (data) => {
      if (!data.dryRun) queryClient.invalidateQueries({ queryKey: queryKeys.journalEntries.all() });
    },
  });
}

/**
 * Balance available on each fund the file names (profile id → received − debit notes), worked out
 * as on the debit note and journal forms. Fund details come from the server (cached).
 */
/** One fund's figures for checkJournalImport: available = received − debit notes; grantLeft = grant total − debit notes. */
function fundBalanceOf(record, id, masters, inflowLinesById) {
  const balance = computeGrantBalance({
    fundProfile: record?.profile || { id },
    grant: record?.grant || null,
    inflowLinesById,
    notes: masters.debitNotes,
    credits: masters.creditNotes,
  });
  return {
    available: balance.available,
    received: balance.received,
    grantLeft: balance.total != null ? balance.total - balance.debited : null,
    grantTotal: balance.total,
  };
}

/**
 * The row editor's live check: `draft` checked as Save & recheck would (same rules, the saved entries,
 * and `rowsAbove` in the file counted first) → { pending } or { pending: false, status, errors, warnings }.
 */
export function useJournalRowCheck(draft, rowsAbove = []) {
  const { masters, ready } = useJournalImportMasters();
  const entriesQuery = useJournalEntries();
  const rows = [...rowsAbove, draft];
  const fundIds = fundIdsInRows(rows, masters.funds);
  const fundQueries = useQueries({
    queries: fundIds.map((id) => ({ queryKey: queryKeys.funding.detail(id), queryFn: () => fundingService.get(id) })),
  });
  if (!ready || !entriesQuery.data || fundQueries.some((q) => q.isPending)) return { pending: true };
  const inflowLinesById = new Map(masters.inflowLines.map((l) => [Number(l.id), l]));
  // A fund that failed to load isn't checked here; Save & recheck reports it.
  const fundAvailable = new Map(
    fundIds.flatMap((id, i) => (fundQueries[i].isSuccess ? [[String(id), fundBalanceOf(fundQueries[i].data, id, masters, inflowLinesById)]] : [])),
  );
  const checked = checkJournalImport(rows, { ...masters, fundAvailable }, entriesQuery.data, { dryRun: true });
  return { pending: false, ...checked.rows[checked.rows.length - 1] };
}

async function loadFundBalances(queryClient, profileIds, masters) {
  const inflowLinesById = new Map(masters.inflowLines.map((l) => [Number(l.id), l]));
  const balances = new Map();
  for (const id of profileIds) {
    let record;
    try {
      record = await queryClient.fetchQuery({ queryKey: queryKeys.funding.detail(id), queryFn: () => fundingService.get(id) });
    } catch {
      const code = masters.funds.find((f) => f.profileId === id)?.profileCode || `fund ${id}`;
      throw new Error(`Could not load ${code} from the server, so its balance can't be checked. Try again.`);
    }
    balances.set(String(id), fundBalanceOf(record, id, masters, inflowLinesById));
  }
  return balances;
}

/**
 * " · ₹X left" for the row editor's outflow line hint, worked out as the row check does: budget − debit
 * notes, less saved entries no debit note has picked up yet (rows above in the file are in the error).
 */
function lineLeftText(line, masters, entries) {
  if (line.expectedAmount == null || !Number.isFinite(Number(line.expectedAmount))) return '';
  const remaining = rowRemaining(line, masters.debitTotals || {});
  const waiting = (entries || [])
    .filter((e) => e.status === JOURNAL_STATUS.POSTED && e.outflowLineId === line.id && !masters.mappedCodes?.has(e.id))
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const left = remaining - waiting;
  const leftText = left < 0 ? `−${formatInrExact(-left)}` : formatInrExact(left);
  return waiting > 0
    ? ` · ${leftText} left (${formatInrExact(remaining)} after debit notes, less ${formatInrExact(waiting)} on entries waiting for a debit note)`
    : ` · ${leftText} left`;
}

const same = (a, b) =>
  String(a ?? '')
    .trim()
    .toLowerCase() ===
  String(b ?? '')
    .trim()
    .toLowerCase();
const typed = (v) => String(v ?? '').trim();

/**
 * The row editor's pick-or-type lists: outflow lines, payees of the row's
 * category, active payment groups, donors of the row's book, and that donor's
 * funds. Each value is still checked again when the row is saved.
 */
export function useJournalImportOptions(draft) {
  const { masters } = useJournalImportMasters();
  const entriesQuery = useJournalEntries();
  const line = masters.lines.find((l) => same(l.id, draft.outflowLineId)) || null;
  const rowBook = typed(draft.book).toUpperCase();
  const book = rowBook === 'LC' || rowBook === 'FC' ? rowBook : line?.book || null;
  const category = typed(draft.payeeCategory).toUpperCase();
  const donor = masters.donors.find((d) => same(d.donorCode, draft.donorCode)) || null;

  const payees =
    category === 'EMPLOYEE'
      ? masters.employees.filter((e) => e.empId && PAYABLE_EMPLOYEE.includes(e.status)).map((e) => ({ value: e.empId, label: e.name }))
      : category === 'VENDOR'
        ? masters.vendors.filter((v) => v.vendorCode && v.status === 'Active').map((v) => ({ value: v.vendorCode, label: v.legalName }))
        : [];

  return {
    // Blank book = the outflow line's book: say which, and flag a book that differs from the line's.
    book: {
      blankLabel: line?.book ? `${line.book} — the outflow line's book` : 'Blank — uses the outflow line’s book',
      hint: !line?.book
        ? null
        : rowBook === 'LC' || rowBook === 'FC'
          ? rowBook === line.book
            ? `Same as the outflow line (${line.book})`
            : `The outflow line is ${line.book} — this row is booked as ${rowBook}`
          : `Blank — this row is booked as ${line.book}, the outflow line’s book`,
    },
    outflowLineId: {
      options: masters.lines.map((l) => ({ value: l.id, label: [l.line, l.categoryName, l.book].filter(Boolean).join(' · ') })),
      hint: line ? `${line.line} · ${line.book}${lineLeftText(line, masters, entriesQuery.data)}` : null,
    },
    payeeCode: { options: payees, hint: category ? null : 'Pick the payee category first' },
    paymentGroup: {
      options: masters.groups.filter((g) => g.status === 'ACTIVE').map((g) => ({ value: g.name })),
    },
    donorCode: {
      options: masters.donors.filter((d) => d.donorCode && (!book || donorBook(d) === book)).map((d) => ({ value: d.donorCode, label: d.donorName })),
    },
    overBudgetReason: {
      options: masters.reasons.map((r) => ({ value: r.name })),
      hint: 'Only needed if this row takes the line over budget',
    },
    fundProfileCode: {
      options: masters.funds
        .filter((f) => f.profileCode && f.profileId != null && (!donor || f.donorId === donor.id))
        .map((f) => ({ value: f.profileCode, label: [donor ? null : f.donorName, f.title].filter(Boolean).join(' · ') })),
    },
  };
}
