import { describe, expect, it } from 'vitest';
import { readDayBook } from './tallyJournalImport.js';
import { dayBookCounts, rememberDayBook, rememberedDayBook } from './dayBookFile.js';

const HEAD = ['Date', 'Particulars', '', '', 'Vch Type', 'Vch No.', 'Debit', 'Credit'];
const dayBook = () =>
  readDayBook([
    ['Sample Trust 2026-27'],
    ['Day Book'],
    HEAD,
    ['9-Apr-26', 'Rent Payable', '', '', 'Payment', '1', '9,000.00', ''],
    ['', 'Local Bank Account', '', '', '', '', '', '9,000.00'],
    ['10-Apr-26', 'Office Rent', '', '', 'Journal', '5', '100.00', ''],
    ['', 'Rent Payable', '', '', '', '', '', '100.00'],
    ['11-Apr-26', 'Office Rent', '', '', 'Bank Payment', '2', '250.00', ''],
    ['', 'Local Bank Account', '', '', '', '', '', '250.00'],
    ['12-Apr-26', 'Local Bank Account', '', '', 'Receipt', '3', '50.00', ''],
    ['', 'Donations', '', '', '', '', '', '50.00'],
  ]);

describe('the Day Book on the Tally Import page', () => {
  it('counts each type in the file and how many are already imported', () => {
    const existing = [
      { type: 'payment', tallyVoucherType: 'Payment', tallyVoucherNo: '1', status: 'POSTED' },
      // a cancelled one doesn't count as imported
      { type: 'payment', tallyVoucherType: 'Bank Payment', tallyVoucherNo: '2', status: 'CANCELLED' },
    ];
    expect(dayBookCounts(dayBook(), existing)).toEqual({
      journal: { inFile: 1, already: 0 },
      payment: { inFile: 2, already: 1 },
      receipt: { inFile: 1, already: 0 },
      contra: { inFile: 0, already: 0 },
    });
  });

  it('remembers the chosen file for the other imports', () => {
    const file = { name: 'daybook.xlsx', dayBook: dayBook() };
    rememberDayBook(file);
    expect(rememberedDayBook()).toBe(file);
    rememberDayBook(null);
    expect(rememberedDayBook()).toBeNull();
  });
});
