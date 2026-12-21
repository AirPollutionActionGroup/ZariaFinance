import { describe, expect, it } from 'vitest';
import { loadMaster, seedDefaults } from '../../payment-master/lib/accountStore.js';
import { readDayBook } from './tallyJournalImport.js';
import { planReceiptImport, receiptTallyType } from './tallyReceiptImport.js';
import { createVoucher, loadVouchers } from './voucherStore.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

const setup = () => {
  const s = memoryStorage();
  seedDefaults(s);
  const master = loadMaster(s);
  const id = (name) => master.ledgers.find((l) => l.name === name && (!l.book || l.book === 'LC')).id;
  return { master, id };
};

// Cost centre rows carry their amount in the columns between Particulars and Vch Type.
const HEAD = ['Date', 'Particulars', '', '', 'Vch Type', 'Vch No.', 'Debit', 'Credit'];
const dayBook = () => [
  ['Sample Trust 2026-27'],
  ['Day Book'],
  HEAD,
  ['9-Apr-26', 'Donations', '', '', 'Receipt', '1', '', '5,000.00'],
  ['', 'Donor', '', '', '', '', '', ''],
  ['', 'Asha', '5,000.00', 'Cr', '', '', '', ''],
  ['', 'Local Bank Account', '', '', '', '', '5,000.00', ''],
  ['', 'Being donation received', '', '', '', '', '', ''],
  ['10-Apr-26', 'Office Rent', '', '', 'Journal', '5', '100.00', ''],
  ['', 'Cash', '', '', '', '', '', '100.00'],
  ['11-Apr-26', 'Bank Interest', '', '', 'Receipt', '2', '', '40.00'],
  ['', 'Cash', '', '', '', '', '40.00', ''],
  ['12-Apr-26', 'Donations', '', '', 'Receipt', '3', '', '50.00'],
  ['', 'Local Bank Account', '', '', '', '', '30.00', ''],
  ['', 'Petty Cash', '', '', '', '', '20.00', ''],
];

describe('importing Tally receipts', () => {
  it('knows the receipt types', () => {
    expect(receiptTallyType('receipt')).toBe('Receipt');
    expect(receiptTallyType('Bank Receipt')).toBe('Bank Receipt');
    expect(receiptTallyType('Payment')).toBeNull();
  });

  it('takes the debit as the account, the credits as lines, and the cost centre as donor and fund', () => {
    const { master, id } = setup();
    const donorFor = (c) => (c === 'Asha' ? { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031' } : null);
    const rows = planReceiptImport(readDayBook(dayBook()), master, 'LC', { mode: 'RTGS', donorFor });
    expect(rows.map((r) => r.status)).toEqual(['READY', 'OTHER', 'READY', 'ERROR']);
    expect(rows[0].form).toMatchObject({
      date: '2026-04-09',
      accountId: id('Local Bank Account'),
      mode: 'RTGS',
      tallyVoucherType: 'Receipt',
      tallyVoucherNo: '1',
      narration: 'Being donation received',
      donorId: 7,
      fundId: 31,
      lines: [{ ledgerId: id('Donations'), amount: '5000', note: '' }],
    });
    expect([rows[0].donorName, rows[0].fundLabel]).toEqual(['Asha Trust', 'FP-031']);
    // Into a cash account the mode is Cash; no cost centre, no donor.
    expect(rows[2].form).toMatchObject({ mode: 'Cash', donorId: '' });
    expect(rows[3].reasons.join(' ')).toMatch(/debits 2 ledgers/);
  });

  it('notes a cost centre with no donor, and saves; a receipt already in is a duplicate', () => {
    const { master } = setup();
    let rows = planReceiptImport(readDayBook(dayBook()), master, 'LC');
    expect(rows[0].status).toBe('READY');
    expect(rows[0].notes.join(' ')).toMatch(/Asha.*no donor/);
    const store = memoryStorage();
    const saved = createVoucher(store, 'receipt', rows[0].form, master);
    expect(saved.funding).toBeNull();
    rows = planReceiptImport(readDayBook(dayBook()), master, 'LC', { existing: loadVouchers(store) });
    expect(rows[0].status).toBe('DUPLICATE');
  });
});
