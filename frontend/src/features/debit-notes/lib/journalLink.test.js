import { describe, expect, it } from 'vitest';
import { linkJournalRows, mergeLinkResults, parseJournalCodes } from './journalLink.js';

const je = (id, over = {}) => ({
  id,
  status: 'POSTED',
  book: 'LC',
  outflowLineId: 'BUD-2026-001-BL01-Q3',
  amount: 1000,
  payeeCategory: 'VENDOR',
  payee: { id: 'v1', name: 'Apex Solar' },
  donor: { id: 7, name: 'Greenline' },
  fundProfile: { id: 9, name: 'CSR 2026' },
  overBudgetReason: null,
  tallyVoucherNo: null,
  tallyVoucherType: null,
  ...over,
});

const ctx = (entries, notes = []) => ({
  entries,
  notes,
  employees: [{ id: 11, empId: 'EMP-001' }],
  vendors: [{ id: 'v1', vendorCode: 'VEN-001' }],
  donors: [{ id: 7, donorCode: 'DNR-CD-001' }],
  funds: [{ profileId: 9, profileCode: 'FP-2026-001' }],
});

const row = (n, over = {}) => ({ rowNumber: n, date: '2026-11-20', paymentGroup: 'Balance Sheet', ...over });

describe('parseJournalCodes', () => {
  it('reads codes separated by ; , or spaces, once each', () => {
    expect(parseJournalCodes('je-2026-001; JE-2026-004,JE-2026-001  JE-2026-009')).toEqual(['JE-2026-001', 'JE-2026-004', 'JE-2026-009']);
    expect(parseJournalCodes('')).toEqual([]);
  });
});

describe('linkJournalRows', () => {
  it('fills line, payee, donor, fund, book, amount and reference from the journal entry codes', () => {
    const [l] = linkJournalRows([row(2, { journalEntries: 'JE-2026-001; JE-2026-002' })], ctx([je('JE-2026-001'), je('JE-2026-002', { amount: 500 })]));
    expect(l.errors).toEqual([]);
    expect(l.row).toMatchObject({
      outflowLineId: 'BUD-2026-001-BL01-Q3',
      book: 'LC',
      payeeCategory: 'Vendor',
      payeeCode: 'VEN-001',
      donorCode: 'DNR-CD-001',
      fundProfileCode: 'FP-2026-001',
      amountInr: '1500',
      reference: 'JE-2026-001, JE-2026-002',
    });
  });

  it('finds the journal entry by Tally voucher no. when no code is given', () => {
    const entries = [je('JE-2026-003', { tallyVoucherNo: 'JV-100', tallyVoucherType: 'Journal' })];
    const [l] = linkJournalRows([row(2, { tallyVoucherNo: 'jv-100' })], ctx(entries));
    expect(l.errors).toEqual([]);
    expect(l.codes).toEqual(['JE-2026-003']);
    expect(l.warnings).toEqual(['Connected by Tally voucher jv-100 to JE-2026-003']);
    // A different voucher type doesn't match.
    const [other] = linkJournalRows([row(2, { tallyVoucherNo: 'JV-100', tallyVoucherType: 'Payment' })], ctx(entries));
    expect(other.codes).toEqual([]);
    expect(other.errors).toEqual(['No journal entry has Tally voucher Payment JV-100 — give the journal entry codes in journal_entries']);
  });

  it('needs journal entries (or a Tally voucher on one), even when old columns are filled', () => {
    const [l] = linkJournalRows([row(2, { outflowLineId: 'BUD-1', payeeCode: 'VEN-001', amountInr: '10' })], ctx([]));
    expect(l.errors[0]).toMatch(/^journal_entries is required/);
  });

  it('rejects unknown, cancelled, already-noted and repeated entries', () => {
    const entries = [je('JE-2026-001'), je('JE-2026-002', { status: 'CANCELLED' }), je('JE-2026-003')];
    const notes = [{ id: 'DN-2026-004', reference: 'JE-2026-003' }];
    const links = linkJournalRows(
      [row(2, { journalEntries: 'JE-2026-001' }), row(3, { journalEntries: 'JE-2026-001; JE-2026-002; JE-2026-003; JE-2026-099' })],
      ctx(entries, notes),
    );
    expect(links[0].errors).toEqual([]);
    expect(links[1].errors).toEqual([
      'journal_entries: JE-2026-001 is already on row 2 of this file',
      'journal_entries: JE-2026-002 is cancelled',
      'journal_entries: JE-2026-003 is already on debit note DN-2026-004',
      'journal_entries: JE-2026-099 is not a journal entry',
    ]);
  });

  it('rejects entries that would need separate notes, and columns that disagree with them', () => {
    const entries = [je('JE-2026-001'), je('JE-2026-002', { outflowLineId: 'BUD-2026-001-BL02-Q3' })];
    const [mixed] = linkJournalRows([row(2, { journalEntries: 'JE-2026-001; JE-2026-002' })], ctx(entries));
    expect(mixed.errors[0]).toMatch(/JE-2026-001 and JE-2026-002 differ .* put them on separate rows/);
    const [clash] = linkJournalRows([row(2, { journalEntries: 'JE-2026-001', book: 'FC' })], ctx(entries));
    expect(clash.errors).toEqual(['book is FC, but JE-2026-001 is on the LC book — leave book blank or use LC']);
  });

  it('sends only the template columns and what the entries give, ignoring stray fields', () => {
    const [l] = linkJournalRows(
      [row(2, { journalEntries: 'JE-2026-001', outflowLineId: 'BUD-9', payeeCode: 'VEN-9', reference: 'X' })],
      ctx([je('JE-2026-001')]),
    );
    expect(l.errors).toEqual([]);
    expect(l.row).toMatchObject({ outflowLineId: 'BUD-2026-001-BL01-Q3', payeeCode: 'VEN-001', reference: 'JE-2026-001' });
    expect(l.row).not.toHaveProperty('journalEntries');
  });
});

describe('mergeLinkResults', () => {
  it('adds unsent error rows and link warnings, in file order', () => {
    const links = [
      { rowNumber: 2, row: { outflowLineId: 'BUD-1' }, errors: [], warnings: ['Connected by Tally voucher 1 to JE-2026-001'], codes: ['JE-2026-001'] },
      { rowNumber: 3, row: {}, errors: ['journal_entries is required'], warnings: [], codes: [] },
    ];
    const res = mergeLinkResults({ dryRun: true, rows: [{ rowNumber: 2, status: 'READY', errors: [], warnings: [] }] }, links);
    expect(res.rows.map((r) => [r.rowNumber, r.status])).toEqual([
      [2, 'WARNING'],
      [3, 'ERROR'],
    ]);
    expect(res.rows[0].journalCodes).toEqual(['JE-2026-001']);
  });
});
