import { useMemo } from 'react';
import { usePaymentModes } from '../../payment-mode/hooks/usePaymentModes.js';
import { useBankDetails } from '../../bank-details/hooks/useBankDetails.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { formatInrExact } from '../../../lib/format/currency.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const typed = (v) => String(v ?? '').trim();
const isActive = (x) => x.status === 'ACTIVE' || x.status === true;
const last4 = (n) => String(n ?? '').slice(-4);

/**
 * The credit note import row editor's lists, from the masters — what the server
 * matches the row against: payment modes; bank accounts of the row's book;
 * donors of that book; the donor's fund profiles; the fund's tranches, with
 * what is still outstanding on each. Each value is still typed or picked, and
 * the row is checked again on save.
 */
export function useCreditNoteImportOptions(draft) {
  const modes = usePaymentModes();
  const banks = useBankDetails();
  const donorsQuery = useDonors();
  const { records, isPending: fundsPending } = useFundingRecords();
  const lines = useInflowBudgetLines();

  const book = ['LC', 'FC'].includes(typed(draft.book).toUpperCase()) ? typed(draft.book).toUpperCase() : null;
  const donors = useMemo(() => donorsQuery.data || [], [donorsQuery.data]);
  const donor = donors.find((d) => same(d.donorCode, draft.donorCode)) || null;
  const fund = records.find((r) => same(r.profileCode, draft.fundProfileCode)) || null;

  const activeBanks = (banks.data || []).filter(isActive);
  const bankText = typed(draft.bankAccount);
  const bankMatches = bankText
    ? activeBanks.filter((b) => same(b.accountNumber, bankText) || (bankText.length === 4 && last4(b.accountNumber) === bankText))
    : [];
  const fundTranches = (lines.data || []).filter((l) => fund && same(l.profileCode, fund.profileCode) && l.trancheCode);

  return {
    receivedVia: {
      options: (modes.data || []).filter(isActive).map((m) => ({ value: m.name })),
      loading: modes.isPending,
      error:
        typed(draft.receivedVia) && !modes.isPending && !(modes.data || []).some((m) => isActive(m) && same(m.name, draft.receivedVia))
          ? 'Not an active payment mode — pick one'
          : null,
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
    donorCode: {
      options: donors
        .filter((d) => d.donorCode && (!book || donorBook(d) === book))
        .map((d) => ({ value: d.donorCode, label: d.donorName })),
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
    trancheCode: {
      options: fundTranches.map((l) => {
        const outstanding = Math.max(0, Number(l.expectedAmount || 0) - Number(l.actualAmount || 0));
        return { value: l.trancheCode, label: `${formatInrExact(outstanding)} outstanding` };
      }),
      loading: Boolean(fund) && lines.isPending,
      error:
        typed(draft.trancheCode) && fund && !lines.isPending && !fundTranches.some((l) => same(l.trancheCode, draft.trancheCode))
          ? `Not a tranche of ${fund.profileCode} — pick one`
          : null,
    },
  };
}
