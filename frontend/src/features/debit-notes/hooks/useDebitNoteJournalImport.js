import { useEmployees } from '../../employee-list/hooks/useEmployees.js';
import { useVendors } from '../../vendor-registration/hooks/useVendors.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { journalEntryApi } from '../../journal-entries/api/journalEntryApi.js';
import { useJournalEntries } from '../../journal-entries/hooks/useJournalEntries.js';
import { linkJournalRows, mergeLinkResults } from '../lib/journalLink.js';
import { debitNoteApi } from '../api/debitNoteApi.js';
import { fromNoteResponse } from '../mappers/noteMapper.js';
import { useDebitNotes, useImportDebitNotes } from './useDebitNotes.js';

/** The masters a row's journal entries are turned into codes with, and whether they have loaded. */
function useLinkMasters() {
  const employees = useEmployees();
  const vendors = useVendors();
  const donors = useDonors();
  const funding = useFundingRecords();
  const sources = [
    ['employees', employees],
    ['vendors', vendors],
    ['donors', donors],
  ];
  return {
    masters: { employees: employees.data || [], vendors: vendors.data || [], donors: donors.data || [], funds: funding.records || [] },
    ready: sources.every(([, q]) => q.isSuccess) && !funding.isPending && !funding.error,
    failed: [...sources.filter(([, q]) => q.isError).map(([n]) => n), ...(funding.error ? ['funding records'] : [])],
  };
}

/**
 * The debit note import, with each row connected to its journal entries (by code or Tally voucher) before it
 * goes to the server — as the New Debit Note form maps notes to entries. Rows that can't be connected are
 * reported here and not sent; the rest are checked and saved by the server.
 */
export function useImportDebitNotesWithJournals() {
  const { masters, ready, failed } = useLinkMasters();
  return useImportDebitNotes(async (payload) => {
    if (failed.length) throw new Error(`Could not load ${failed.join(', ')} from the server, so rows can't be connected to journal entries. Reload the page.`);
    if (!ready) throw new Error('Still loading payees, donors and funds — try again in a moment.');
    // Fresh lists: journal entries (this browser) and debit notes (which entries are already on one).
    const [entries, notes] = await Promise.all([journalEntryApi.list(), debitNoteApi.list().then((list) => list.map(fromNoteResponse))]);
    const links = linkJournalRows(payload.rows, { ...masters, entries, notes });
    const sendable = links.filter((l) => !l.errors.length);
    const sent = new Set(sendable.map((l) => l.rowNumber));
    // Each row as the server takes it: its own columns plus what its journal entries give.
    const rows = sendable.map((l) => l.row);
    return {
      payload: { ...payload, rows, selected: payload.selected ? payload.selected.filter((n) => sent.has(n)) : payload.selected },
      finish: (response) => mergeLinkResults(response, links),
    };
  });
}

/** Lists for the row editor: posted journal entries not yet on a debit note (codes to pick from). */
export function useOpenJournalEntries() {
  const entries = useJournalEntries();
  const notes = useDebitNotes();
  return { entries: entries.data || [], notes: notes.data || [], pending: entries.isPending || notes.isPending };
}
