import { describe, expect, it } from 'vitest';
import { loadMaster, seedDefaults } from '../../payment-master/lib/accountStore.js';
import { readDayBook } from './tallyJournalImport.js';
import { paymentTallyType, planPaymentImport } from './tallyPaymentImport.js';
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

const HEAD = ['Date', 'Particulars', '', '', 'Vch Type', 'Vch No.', 'Debit', 'Credit'];
const dayBook = () => [
  ['Sample Trust 2026-27'],
  ['Day Book'],
  HEAD,
  ['9-Apr-26', 'Rent Payable', '', '', 'Payment', '1', '9,000.00', ''],
  ['', 'Local Bank Account', '', '', '', '', '', '9,000.00', '', 'Paid against April rent'],
  ['', 'Being rent paid', '', '', '', '', '', ''],
  ['10-Apr-26', 'Office Rent', '', '', 'Journal', '5', '100.00', ''],
  ['', 'Cash', '', '', '', '', '', '100.00'],
  ['11-Apr-26', 'Printing & Stationery', '', '', 'Payment', '2', '250.00', ''],
  ['', 'Cash', '', '', '', '', '', '250.00'],
  ['12-Apr-26', 'Some Vendor Ltd', '', '', 'Payment', '3', '50.00', ''],
  ['', 'Local Bank Account', '', '', '', '', '', '30.00'],
  ['', 'Petty Cash', '', '', '', '', '', '20.00'],
];

describe('importing Tally payments', () => {
  it('knows the payment types', () => {
    expect(paymentTallyType('payment')).toBe('Payment');
    expect(paymentTallyType('Bank Payment')).toBe('Bank Payment');
    expect(paymentTallyType('Journal')).toBeNull();
  });

  it('takes the credit as the account and the debits as the lines paid', () => {
    const { master, id } = setup();
    const rows = planPaymentImport(readDayBook(dayBook()), master, 'LC', { mode: 'RTGS' });
    expect(rows.map((r) => r.status)).toEqual(['READY', 'OTHER', 'READY', 'ERROR']);
    expect(rows[0].form).toMatchObject({
      date: '2026-04-09',
      book: 'LC',
      accountId: id('Local Bank Account'),
      mode: 'RTGS',
      tallyVoucherType: 'Payment',
      tallyVoucherNo: '1',
      narration: 'Being rent paid',
    });
    // The bank line's note goes on the one line paid.
    expect(rows[0].form.lines).toEqual([{ ledgerId: id('Rent Payable'), amount: '9000', note: 'Paid against April rent' }]);
    // From a cash account the mode is Cash.
    expect(rows[2].form.mode).toBe('Cash');
    expect(rows[3].reasons.join(' ')).toMatch(/credits 2 ledgers/);
  });

  it('gives a line booked to one cost centre that centre\'s donor and fund', () => {
    const { master, id } = setup();
    const book = [
      ['Sample Trust 2026-27'],
      ['Day Book'],
      HEAD,
      ['11-Apr-26', 'Printing & Stationery', '', '', 'Payment', '7', '250.00', ''],
      ['', 'Donor', '', '', '', '', '', ''],
      ['', 'Asha', '250.00', 'Dr', '', '', '', ''],
      ['', 'Office Rent', '', '', '', '', '40.00', ''],
      ['', 'Donor', '', '', '', '', '', ''],
      ['', 'Unknown Centre', '40.00', 'Dr', '', '', '', ''],
      ['', 'Cash', '', '', '', '', '', '290.00'],
    ];
    const donorFor = (centre) => (centre === 'Asha' ? { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031' } : null);
    const [row] = planPaymentImport(readDayBook(book), master, 'LC', { donorFor });
    expect(row.status).toBe('READY');
    expect(row.form.lines).toEqual([
      { ledgerId: id('Printing & Stationery'), amount: '250', note: '', funding: { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031' } },
      { ledgerId: id('Office Rent'), amount: '40', note: '' },
    ]);
    expect(row.notes.join(' ')).toMatch(/Unknown Centre” has no donor chosen/);
  });

  it('links a line to the open journal payable it pays and skips one already in', () => {
    const { master, id } = setup();
    const store = memoryStorage();
    const journal = createVoucher(
      store,
      'journal',
      {
        date: '2026-04-01',
        book: 'LC',
        tallyVoucherType: 'Journal',
        tallyVoucherNo: '1',
        narration: '',
        entries: [{ donorId: '', lines: [{ ledgerId: id('Office Rent'), debit: '9000', credit: '' }, { ledgerId: id('Rent Payable'), debit: '', credit: '9000' }] }],
      },
      master,
    );
    let rows = planPaymentImport(readDayBook(dayBook()), master, 'LC', { existing: loadVouchers(store) });
    expect(rows[0].linked).toBe(1);
    expect(rows[0].form.lines[0].against).toMatchObject({ voucherId: journal.id, number: journal.number });
    expect(rows[0].status).toBe('READY');
    expect(planPaymentImport(readDayBook(dayBook()), master, 'LC', { existing: loadVouchers(store), link: false })[0].linked).toBe(0);

    createVoucher(store, 'payment', rows[0].form, master, { vouchers: loadVouchers(store) });
    rows = planPaymentImport(readDayBook(dayBook()), master, 'LC', { existing: loadVouchers(store) });
    expect(rows[0].status).toBe('DUPLICATE');
  });

  it('does not link a second line to what an edited payment already pays', () => {
    const { master, id } = setup();
    const store = memoryStorage();
    createVoucher(
      store,
      'journal',
      {
        date: '2026-04-01',
        book: 'LC',
        tallyVoucherType: 'Journal',
        tallyVoucherNo: '1',
        entries: [{ donorId: '', lines: [{ ledgerId: id('Office Rent'), debit: '9000', credit: '' }, { ledgerId: id('Rent Payable'), debit: '', credit: '9000' }] }],
      },
      master,
    );
    const book = dayBook().concat([
      ['20-Apr-26', 'Rent Payable', '', '', 'Payment', '9', '9,000.00', ''],
      ['', 'Local Bank Account', '', '', '', '', '', '9,000.00'],
    ]);
    const first = planPaymentImport(readDayBook(book), master, 'LC', { existing: loadVouchers(store) });
    expect(first[4].linked).toBe(0); // the journal is taken by Payment 1
    const edited = { ...first[0].form, mode: 'RTGS' };
    const again = planPaymentImport(readDayBook(book), master, 'LC', { existing: loadVouchers(store), edits: new Map([[first[0].id, edited]]) });
    expect(again[0].linked).toBe(1);
    expect(again[4].linked).toBe(0);
  });
});

describe('importing Tally contras', () => {
  const contraBook = () => [
    ['Sample Trust 2026-27'],
    ['Day Book'],
    HEAD,
    ['9-Apr-26', 'Local Bank Account', '', '', 'Contra', '1', '', '500.00'],
    ['', 'Cash', '', '', '', '', '500.00', ''],
    ['', 'Cash withdrawn', '', '', '', '', '', ''],
    ['10-Apr-26', 'Rent Payable', '', '', 'Payment', '9', '100.00', ''],
    ['', 'Local Bank Account', '', '', '', '', '', '100.00'],
  ];

  it('reads a contra: the credit is the account it moves from, the debit the one it moves to', () => {
    const { master, id } = setup();
    const rows = planPaymentImport(readDayBook(contraBook()), master, 'LC', { type: 'contra', mode: 'NEFT' });
    expect(rows.map((r) => r.status)).toEqual(['READY', 'OTHER']);
    expect(rows[0].form).toMatchObject({
      accountId: id('Local Bank Account'),
      mode: 'NEFT',
      tallyVoucherType: 'Contra',
      tallyVoucherNo: '1',
      narration: 'Cash withdrawn',
      lines: [{ ledgerId: id('Cash'), amount: '500', note: '' }],
    });
    const store = memoryStorage();
    const saved = createVoucher(store, 'contra', rows[0].form, master);
    expect(saved).toMatchObject({ type: 'contra', tallyVoucherType: 'Contra', tallyVoucherNo: '1' });
    expect(planPaymentImport(readDayBook(contraBook()), master, 'LC', { type: 'contra', existing: loadVouchers(store) })[0].status).toBe('DUPLICATE');
  });
});
