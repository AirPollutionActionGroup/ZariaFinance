import { describe, expect, it } from 'vitest';
import { loadMaster, masterForBook, seedDefaults } from '../../payment-master/lib/accountStore.js';
import { costCentresOf, guessDayBookBook, journalTallyType, missingLedgers, planJournalImport, readDayBook, rowTotal, splitByCostCentre, suggestLedgerGroups, isPendingLedger } from './tallyJournalImport.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

const master = () => {
  const s = memoryStorage();
  seedDefaults(s);
  return loadMaster(s);
};

// A Tally Day Book as exported to Excel: title rows, the headings, then vouchers.
const HEAD = ['Date', 'Particulars', '', '', 'Vch Type', 'Vch No.', 'Debit', 'Credit'];
const dayBook = () => [
  ['Sample Trust (FCRA) 2026-27'],
  ['Day Book'],
  ['1-Apr-26 to 30-Apr-26'],
  HEAD,
  ['', '', '', '', '', '', 'Amount', 'Amount'],
  ['2-Apr-26', 'Office Rent', '', '', 'Journal', '7', '10,000.00', ''],
  ['', 'Donor', '', '', '', '', '', ''],
  ['', 'CC-A', '10000', 'Dr', '', '', '', ''],
  ['', 'Rent Payable', '', '', '', '', '', '9,000.00', '', 'Note for April'],
  ['', 'TDS Payable', '', '', '', '', '', '1,000.00'],
  ['', 'Being rent for April', '', '', '', '', '', ''],
  ['3-Apr-26', 'Office Rent', '', '', 'Payment', '1', '500.00', ''],
  ['', 'Cash', '', '', '', '', '', '500.00'],
  ['', 'Being paid', '', '', '', '', '', ''],
  ['4-Apr-26', 'Audit Fees', '', '', 'Journal', '8', '3,000.00', ''],
  ['', 'Donor', '', '', '', '', '', ''],
  ['', 'CC-A', '1000', 'Dr', '', '', '', ''],
  ['', 'CC-B', '2000', 'Dr', '', '', '', ''],
  ['', 'Some Vendor Ltd', '', '', '', '', '', '3,000.00'],
  ['', 'Being audit fees', '', '', '', '', '', ''],
  ['', 'Grand Total', '', '', '', '', '13,500.00', '13,500.00'],
];

describe('reading a Tally Day Book', () => {
  it('reads vouchers, lines, cost centres, notes and narration', () => {
    const book = readDayBook(dayBook());
    expect(book.error).toBeNull();
    expect(book.company).toBe('Sample Trust (FCRA) 2026-27');
    expect(book.period).toBe('1-Apr-26 to 30-Apr-26');
    expect(book.vouchers).toHaveLength(3);
    const [jv, pv, jv2] = book.vouchers;
    expect(jv).toMatchObject({ date: '2026-04-02', type: 'Journal', number: '7', narration: 'Being rent for April' });
    expect(jv.lines.map((l) => [l.ledger, l.dr, l.cr])).toEqual([
      ['Office Rent', 10000, 0],
      ['Rent Payable', 0, 9000],
      ['TDS Payable', 0, 1000],
    ]);
    expect(jv.lines[0].costCentres).toEqual([{ category: 'Donor', name: 'CC-A', amount: 10000, side: 'Dr' }]);
    expect(jv.lines[1].note).toBe('Note for April');
    expect(pv.type).toBe('Payment');
    expect(costCentresOf(jv2)).toEqual(['CC-A', 'CC-B']);
  });

  it('explains a file without the headings', () => {
    expect(readDayBook([['Date', 'Ledger'], ['1-Apr-26', 'x']]).error).toMatch(/Vch Type/);
  });

  it('guesses the book and the journal type', () => {
    expect(guessDayBookBook('APAG (FCRA) 2026-27')).toBe('FC');
    expect(guessDayBookBook('APAG Local 2026-27')).toBe('LC');
    expect(journalTallyType('journal')).toBe('Journal');
    expect(journalTallyType('Payment')).toBeNull();
  });
});

describe('planning the import', () => {
  it('makes ready journals, leaves out others and flags unknown ledgers', () => {
    const m = master();
    const rows = planJournalImport(readDayBook(dayBook()), m, 'FC', { donorFor: (c) => (c === 'CC-A' ? { donorId: 5, donorName: 'Asha Trust' } : null) });
    expect(rows.map((r) => r.status)).toEqual(['READY', 'OTHER', 'ERROR']);
    const form = rows[0].form;
    expect(form).toMatchObject({ date: '2026-04-02', book: 'FC', tallyVoucherType: 'Journal', tallyVoucherNo: '7', narration: 'Being rent for April' });
    expect(form.entries[0]).toMatchObject({ donorId: 5, donorName: 'Asha Trust' });
    expect(form.entries[0].lines.map((l) => [l.debit, l.credit])).toEqual([
      ['10000', ''],
      ['', '9000'],
      ['', '1000'],
    ]);
    // FC ledgers are the FC copies.
    const fc = new Set(masterForBook(m, 'FC').ledgers.filter((l) => l.book === 'FC').map((l) => l.id));
    expect(form.entries[0].lines.every((l) => fc.has(l.ledgerId))).toBe(true);
    expect(rows[2].reasons).toEqual(['Ledger “Some Vendor Ltd” is not in the FC chart']);
    expect(rows[2].notes[0]).toMatch(/Split into 2 entries/);
    expect(planJournalImport(readDayBook(dayBook()), m, 'FC', { split: false })[2].notes[0]).toMatch(/Several cost centres/);
  });

  it('skips a journal already imported or repeated in the file', () => {
    const existing = [{ type: 'journal', status: 'POSTED', tallyVoucherType: 'Journal', tallyVoucherNo: '7' }];
    const rows = planJournalImport(readDayBook(dayBook()), master(), 'LC', { existing });
    expect(rows[0].status).toBe('DUPLICATE');

    const twice = dayBook().slice(0, 11).concat(dayBook().slice(5, 11));
    const again = planJournalImport(readDayBook(twice), master(), 'LC');
    expect(again.map((r) => r.status)).toEqual(['READY', 'DUPLICATE']);
  });

  it('uses the ledger the user matched to a Tally name', () => {
    const m = master();
    const day = readDayBook(dayBook());
    expect(missingLedgers(day, m, 'LC')).toEqual(['Some Vendor Ltd']);
    const vendor = m.ledgers.find((l) => l.name === 'Vendor Payable' && l.book === 'LC').id;
    const rows = planJournalImport(day, m, 'LC', { ledgerFor: (n) => (n === 'Some Vendor Ltd' ? vendor : '') });
    expect(rows[2].status).toBe('READY');
    expect(rows[2].form.entries[0].lines[1].ledgerId).toBe(vendor);
    // A ledger from the other book is not used.
    const fcVendor = m.ledgers.find((l) => l.name === 'Vendor Payable' && l.book === 'FC').id;
    expect(planJournalImport(day, m, 'LC', { ledgerFor: () => fcVendor })[2].status).toBe('ERROR');
  });

  it('uses an edited journal as it is and checks it again', () => {
    const m = master();
    const day = readDayBook(dayBook());
    const first = planJournalImport(day, m, 'LC')[0];
    const changed = { ...first.form, narration: 'Changed', entries: [{ ...first.form.entries[0], lines: first.form.entries[0].lines.map((l, i) => (i === 0 ? { ...l, debit: '12000' } : l)) }] };
    let row = planJournalImport(day, m, 'LC', { edits: new Map([[first.id, changed]]) })[0];
    expect(row).toMatchObject({ edited: true, status: 'ERROR' });
    expect(row.reasons.join(' ')).toMatch(/balance|equal|match/i);
    const fixed = { ...changed, entries: [{ ...changed.entries[0], lines: changed.entries[0].lines.map((l, i) => (i === 1 ? { ...l, credit: '11000' } : l)) }] };
    row = planJournalImport(day, m, 'LC', { edits: new Map([[first.id, fixed]]) })[0];
    expect(row).toMatchObject({ edited: true, status: 'READY' });
    expect(row.form.narration).toBe('Changed');
    expect(rowTotal(row)).toMatch(/12,000/);
  });
});

describe('suggesting a group for a ledger not in the chart', () => {
  it('uses a group the name starts with, else the group of the most alike ledger', () => {
    const m = master();
    const s = suggestLedgerGroups(['Staff Costs - Ravi', 'Printing Charges Extra', 'zzz'], m, 'LC');
    expect(s.get('Staff Costs - Ravi')).toMatchObject({ groupName: 'Staff Costs' });
    expect(s.get('Printing Charges Extra').groupName).toBe('Administrative Expenses');
    expect(s.has('zzz')).toBe(false);
  });
});

describe('cost centres', () => {
  const voucher = (lines) => ({ fileRow: 1, date: '2026-04-01', type: 'Journal', number: '9', narration: '', lines });
  const line = (ledger, dr, cr, costCentres = []) => ({ ledger, dr, cr, note: '', costCentres });
  const cc = (name, amount, side = 'Dr') => ({ category: 'Donor', name, amount, side });

  it('splits a journal into one balanced part per cost centre', () => {
    const v = voucher([
      line('Travel', 100, 0, [cc('A', 100)]),
      line('Travel', 50.01, 0, [cc('B', 50.01)]),
      line('TDS', 0, 15.01),
      line('Vendor', 0, 135),
    ]);
    const parts = splitByCostCentre(v);
    expect(parts.map((p) => p.centre)).toEqual(['A', 'B']);
    parts.forEach((p) => {
      const dr = p.lines.reduce((t, l) => t + l.dr, 0);
      const cr = p.lines.reduce((t, l) => t + l.cr, 0);
      expect(Math.round(dr * 100)).toBe(Math.round(cr * 100));
    });
    // Each file line's parts add up to it.
    const sum = (i) => parts.flatMap((p) => p.lines.filter((l) => l.index === i)).reduce((t, l) => t + l.dr + l.cr, 0);
    expect(Math.round(sum(2) * 100)).toBe(1501);
    expect(Math.round(sum(3) * 100)).toBe(13500);
  });

  it('does not split one cost centre or a centre with nothing net', () => {
    expect(splitByCostCentre(voucher([line('X', 10, 0, [cc('A', 10)]), line('Y', 0, 10)]))).toBeNull();
    expect(splitByCostCentre(voucher([line('X', 10, 0, [cc('A', 10)]), line('Y', 0, 10, [cc('B', 10, 'Cr')])]))).toBeNull();
  });

  it('gives each entry its cost centre’s donor and fund', () => {
    const funding = { 'CC-A': { donorId: 1, donorName: 'Asha', fundId: 7, fundLabel: 'FP-7' }, 'CC-B': { donorId: 2, donorName: 'Bela', fundId: '', fundLabel: '' } };
    const m = master();
    const vendor = m.ledgers.find((l) => l.name === 'Vendor Payable' && l.book === 'LC').id;
    const rows = planJournalImport(readDayBook(dayBook()), m, 'LC', { donorFor: (c) => funding[c] || null, ledgerFor: () => vendor });
    expect(rows[0].form.entries[0]).toMatchObject({ donorId: 1, fundId: 7, fundLabel: 'FP-7' });
    const split = rows[2];
    expect(split.status).toBe('READY');
    expect(split.entryCentres).toEqual(['CC-A', 'CC-B']);
    expect(split.form.entries.map((e) => [e.donorName, e.fundLabel])).toEqual([
      ['Asha', 'FP-7'],
      ['Bela', ''],
    ]);
    expect(split.form.entries.map((e) => e.lines.map((l) => l.debit || l.credit))).toEqual([
      ['1000', '1000'],
      ['2000', '2000'],
    ]);
  });
});

describe('ledgers made at import', () => {
  it('counts a journal as ready when its missing ledger will be created', () => {
    const m = master();
    const group = m.groups.find((g) => g.name === 'Vendor & Consultant Payables');
    const rows = planJournalImport(readDayBook(dayBook()), m, 'LC', { newLedgers: new Map([['Some Vendor Ltd', group.id]]) });
    const row = rows[2];
    expect(row.status).toBe('READY');
    expect(row.creates).toEqual(['Some Vendor Ltd']);
    expect(row.form.entries.flatMap((e) => e.lines).some((l) => isPendingLedger(l.ledgerId))).toBe(true);
    expect(rows[0].creates).toEqual([]);
  });

  it('ignores a new ledger whose group is not in the book', () => {
    const rows = planJournalImport(readDayBook(dayBook()), master(), 'LC', { newLedgers: new Map([['Some Vendor Ltd', 'no-such-group']]) });
    expect(rows[2].status).toBe('ERROR');
  });
});
