import { useMemo } from 'react';
import { usePaymentModes } from '../../payment-mode/hooks/usePaymentModes.js';
import { useBankDetails } from '../../bank-details/hooks/useBankDetails.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { usePaymentTypeLedgers } from '../../payment-type/hooks/usePaymentTypeLedgers.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { JOURNAL_STATUS } from '../../journal-entries/lib/journalStore.js';
import { journalEntriesForRow, noteByJournalCode } from '../lib/journalLink.js';
import { journalTotal } from '../lib/journalMapping.js';
import { useOpenJournalEntries } from './useDebitNoteJournalImport.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const typed = (v) => String(v ?? '').trim();
const isActive = (x) => x.status === 'ACTIVE' || x.status === true || x.status === 'Active';
const last4 = (n) => String(n ?? '').slice(-4);

/**
 * The debit note import row editor's lists: open journal entries (posted, not yet on a debit note, of the
 * row's book) and what the row's entries give it; payment modes; bank accounts of the note's book; payment
 * groups and the group's ledgers. Each value is still typed or picked, and the row is checked again on save.
 */
export function useDebitNoteImportOptions(draft) {
  const modes = usePaymentModes();
  const banks = useBankDetails();
  const groups = usePaymentTypeGroups();
  const ledgers = usePaymentTypeLedgers();

  // The row's journal entries (by code, else by Tally voucher): they give it line, payee, donor and fund.
  const journal = useOpenJournalEntries();
  const onNote = useMemo(() => noteByJournalCode(journal.notes), [journal.notes]);
  const link = journalEntriesForRow(draft, journal.entries);
  const linked = link.found.filter(Boolean);
  const first = linked[0] || null;

  const rowBook = typed(draft.book).toUpperCase();
  const book = rowBook === 'LC' || rowBook === 'FC' ? rowBook : first?.book || null;
  const openEntries = journal.entries.filter((e) => e.status === JOURNAL_STATUS.POSTED && !onNote.has(e.id) && (!book || e.book === book));
  const unknownCode = link.by === 'code' ? link.codes.find((c, i) => !link.found[i]) : null;
  const takenCode = linked.find((e) => onNote.has(e.id));

  const activeBanks = (banks.data || []).filter(isActive);
  const bankText = typed(draft.bankAccount);
  const bankMatches = bankText
    ? activeBanks.filter((b) => same(b.accountNumber, bankText) || (bankText.length === 4 && last4(b.accountNumber) === bankText))
    : [];

  const groupList = (groups.data || []).filter(isActive);
  const group = groupList.find((g) => same(g.name, draft.paymentGroup)) || null;
  const groupLedgers = (ledgers.data || []).filter((l) => isActive(l) && (!group || l.groupId === group.id));

  const listError = (value, pending, found, message) => (typed(value) && !pending && !found ? message : null);

  return {
    // A blank book is the journal entries' (as on the form): say which.
    book: first ? { blankLabel: `${first.book} · from entries`, hint: rowBook ? null : `Blank — the note is booked as ${first.book}, from ${first.id}` } : {},
    journalEntries: {
      options: openEntries.map((e) => ({
        value: e.id,
        label: [e.lineDescription || e.outflowLineId, e.book, formatInrExact(Number(e.amount)), e.payee?.name].filter(Boolean).join(' · '),
      })),
      loading: journal.pending,
      hint: linked.length
        ? `${link.by === 'tally' ? `By Tally voucher: ${linked.map((e) => e.id).join(', ')} · ` : ''}${first.outflowLineId} · ${first.book} · ${formatInrExact(journalTotal(linked))} — line, payee, donor and fund come from ${linked.length > 1 ? 'them' : 'it'}`
        : typed(draft.tallyVoucherNo) && !typed(draft.journalEntries)
          ? 'No journal entry has this Tally voucher — give the journal entry codes'
          : 'Required — or a Tally voucher no. that is on a journal entry. Several codes: separate with ; or ,',
      error: journal.pending
        ? null
        : unknownCode
          ? `${unknownCode} is not a journal entry`
          : takenCode
            ? `${takenCode.id} is already on debit note ${onNote.get(takenCode.id)}`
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
  };
}
