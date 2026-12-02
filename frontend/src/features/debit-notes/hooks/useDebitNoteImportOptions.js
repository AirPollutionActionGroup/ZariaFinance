import { useMemo } from 'react';
import { useOutflowRows } from '../../outflow-budget/hooks/useOutflow.js';
import { useActiveOverBudgetReasons } from '../../masters/hooks/useOverBudgetReasons.js';
import { useEmployees } from '../../employee-list/hooks/useEmployees.js';
import { useVendors } from '../../vendor-registration/hooks/useVendors.js';
import { usePaymentModes } from '../../payment-mode/hooks/usePaymentModes.js';
import { useBankDetails } from '../../bank-details/hooks/useBankDetails.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { usePaymentTypeLedgers } from '../../payment-type/hooks/usePaymentTypeLedgers.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { formatInrExact } from '../../../lib/format/currency.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const typed = (v) => String(v ?? '').trim();
const isActive = (x) => x.status === 'ACTIVE' || x.status === true || x.status === 'Active';
const last4 = (n) => String(n ?? '').slice(-4);
/** An employee on notice is still on the payroll, so can still be paid (as on the New Debit Note form). */
const PAYABLE_EMPLOYEE = ['Active', 'On Notice'];

/**
 * The debit note import row editor's lists, from the masters — what the server
 * matches the row against: outflow lines (with what is left on each); active
 * over-budget reasons; employees or vendors by payee category; payment modes;
 * bank accounts and donors of the note's book (the row's book, else its
 * outflow line's); payment groups and the group's ledgers; the donor's funds.
 * Each value is still typed or picked, and the row is checked again on save.
 */
export function useDebitNoteImportOptions(draft) {
  const outflow = useOutflowRows();
  const reasons = useActiveOverBudgetReasons();
  const employees = useEmployees();
  const vendors = useVendors();
  const modes = usePaymentModes();
  const banks = useBankDetails();
  const groups = usePaymentTypeGroups();
  const ledgers = usePaymentTypeLedgers();
  const donorsQuery = useDonors();
  const { records, isPending: fundsPending } = useFundingRecords();

  const lines = useMemo(() => outflow.data || [], [outflow.data]);
  const line = lines.find((l) => same(l.id, draft.outflowLineId)) || null;
  const rowBook = typed(draft.book).toUpperCase();
  const book = rowBook === 'LC' || rowBook === 'FC' ? rowBook : line?.book || null;

  const category = typed(draft.payeeCategory).toUpperCase();
  const payees =
    category === 'EMPLOYEE'
      ? (employees.data || []).filter((e) => e.empId && PAYABLE_EMPLOYEE.includes(e.status)).map((e) => ({ value: e.empId, label: e.name }))
      : category === 'VENDOR'
        ? (vendors.data || []).filter((v) => v.vendorCode && v.status === 'Active').map((v) => ({ value: v.vendorCode, label: v.legalName }))
        : [];
  const payeesPending = category === 'EMPLOYEE' ? employees.isPending : category === 'VENDOR' ? vendors.isPending : false;

  const activeBanks = (banks.data || []).filter(isActive);
  const bankText = typed(draft.bankAccount);
  const bankMatches = bankText
    ? activeBanks.filter((b) => same(b.accountNumber, bankText) || (bankText.length === 4 && last4(b.accountNumber) === bankText))
    : [];

  const groupList = (groups.data || []).filter(isActive);
  const group = groupList.find((g) => same(g.name, draft.paymentGroup)) || null;
  const groupLedgers = (ledgers.data || []).filter((l) => isActive(l) && (!group || l.groupId === group.id));

  const donors = donorsQuery.data || [];
  const donor = donors.find((d) => same(d.donorCode, draft.donorCode)) || null;
  const fund = records.find((r) => same(r.profileCode, draft.fundProfileCode)) || null;

  const listError = (value, pending, found, message) => (typed(value) && !pending && !found ? message : null);

  return {
    outflowLineId: {
      options: lines.map((l) => ({
        value: l.id,
        label: [l.line, l.categoryName, l.book, l.remaining != null ? `${formatInrExact(l.remaining)} left` : null].filter(Boolean).join(' · '),
      })),
      loading: outflow.isPending,
      hint: line ? `${line.line} · ${line.book} · ${formatInrExact(line.remaining ?? 0)} left` : null,
      error: listError(draft.outflowLineId, outflow.isPending, line, 'Not an outflow line — pick one'),
    },
    reason: {
      options: (reasons.data || []).map((r) => ({ value: r.name, label: r.description || '' })),
      loading: reasons.isPending,
      error: listError(draft.reason, reasons.isPending, (reasons.data || []).some((r) => same(r.name, draft.reason)), 'Not an active over-budget reason — pick one'),
    },
    payeeCode: {
      options: payees,
      loading: payeesPending,
      hint: !category ? 'Pick the payee category first' : null,
      error: category
        ? listError(draft.payeeCode, payeesPending, payees.some((p) => same(p.value, draft.payeeCode)),
            category === 'EMPLOYEE' ? 'Not a payable employee ID — pick one' : 'Not an active vendor code — pick one')
        : null,
    },
    paidVia: {
      options: (modes.data || []).filter(isActive).map((m) => ({ value: m.name })),
      loading: modes.isPending,
      error: listError(draft.paidVia, modes.isPending, (modes.data || []).some((m) => isActive(m) && same(m.name, draft.paidVia)), 'Not an active payment mode — pick one'),
    },
    bankAccount: {
      options: activeBanks
        .filter((b) => !book || b.book === book)
        .map((b) => ({ value: String(b.accountNumber), label: `${b.bankName} · ${b.book}` })),
      loading: banks.isPending,
      error: !bankText || banks.isPending
        ? null
        : !bankMatches.length
          ? 'Not an active bank account — pick one'
          : book && !bankMatches.some((b) => b.book === book)
            ? `This account is on the ${bankMatches[0].book} book, not ${book}`
            : null,
    },
    paymentGroup: {
      options: groupList.map((g) => ({ value: g.name })),
      loading: groups.isPending,
      error: listError(draft.paymentGroup, groups.isPending, group, 'Not an active payment group — pick one'),
    },
    ledger: {
      options: groupLedgers.map((l) => ({ value: l.name })),
      loading: ledgers.isPending,
      hint: group && !ledgers.isPending && !groupLedgers.length ? `No active ledgers under ${group.name}` : null,
      error: listError(draft.ledger, ledgers.isPending, groupLedgers.some((l) => same(l.name, draft.ledger)),
        group ? `Not a ledger under ${group.name} — pick one` : 'Not an active ledger — pick one'),
    },
    donorCode: {
      options: donors.filter((d) => d.donorCode && (!book || donorBook(d) === book)).map((d) => ({ value: d.donorCode, label: d.donorName })),
      loading: donorsQuery.isPending,
      error: !typed(draft.donorCode) || donorsQuery.isPending
        ? null
        : !donor
          ? 'Not a donor code — pick one'
          : book && donorBook(donor) !== book
            ? `${donor.donorName} is on the ${donorBook(donor)} book, not ${book}`
            : null,
    },
    fundProfileCode: {
      options: records
        .filter((r) => r.profileCode && (!donor || r.donorId === donor.id))
        .map((r) => ({ value: r.profileCode, label: [donor ? null : r.donorName, r.title].filter(Boolean).join(' · ') })),
      loading: fundsPending,
      hint: donor && !fundsPending && !records.some((r) => r.profileCode && r.donorId === donor.id) ? `${donor.donorName} has no fund profiles` : null,
      error: !typed(draft.fundProfileCode) || fundsPending
        ? null
        : !fund
          ? 'Not a fund profile code — pick one'
          : donor && fund.donorId !== donor.id
            ? `${fund.profileCode} isn't a fund of ${donor.donorName}`
            : null,
    },
  };
}
