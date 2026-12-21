import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, filterJournalEntries, hasActiveFilters } from './filterJournalEntries.js';

const entries = [
  {
    id: 'JE-2026-001',
    date: '2026-05-01',
    book: 'LC',
    status: 'POSTED',
    outflowLineId: 'BL-01',
    lineDescription: 'Office rent',
    payee: { name: 'Apex Solar' },
  },
  { id: 'JE-2026-002', date: '2026-06-15', book: 'FC', status: 'CANCELLED', tallyVoucherNo: '118', fundProfile: { name: 'Greenline CSR' } },
  { id: 'JE-2026-003', date: '2026-06-30', book: 'LC', status: 'POSTED', group: { name: 'Admin expenses' }, remarks: 'Q2 adjustment' },
];
const ids = (list) => list.map((e) => e.id);

describe('filterJournalEntries', () => {
  it('returns everything with empty filters', () => {
    expect(ids(filterJournalEntries(entries, EMPTY_FILTERS))).toEqual(['JE-2026-001', 'JE-2026-002', 'JE-2026-003']);
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
  });

  it('filters by book, status, date range and financial year', () => {
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, book: 'LC' }))).toEqual(['JE-2026-001', 'JE-2026-003']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, status: 'CANCELLED' }))).toEqual(['JE-2026-002']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, from: '2026-06-15', to: '2026-06-30' }))).toEqual(['JE-2026-002', 'JE-2026-003']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, fy: { startDate: '2026-04-01', endDate: '2026-05-31' } }))).toEqual(['JE-2026-001']);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, status: 'POSTED' })).toBe(true);
  });

  it('searches line, payee, group, fund, Tally no. and remarks', () => {
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: 'office' }))).toEqual(['JE-2026-001']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: 'apex' }))).toEqual(['JE-2026-001']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: '118' }))).toEqual(['JE-2026-002']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: 'greenline' }))).toEqual(['JE-2026-002']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: 'admin' }))).toEqual(['JE-2026-003']);
    expect(ids(filterJournalEntries(entries, { ...EMPTY_FILTERS, query: 'q2' }))).toEqual(['JE-2026-003']);
  });
});
