import { describe, expect, it } from 'vitest';
import { loadMaster, ledgerDeleteBlocker, seedDefaults, ValidationError } from '../../payment-master/lib/accountStore.js';
import {
  cancelVoucher,
  createVoucher,
  deleteVouchersOfType,
  financialYear,
  financialYearCode,
  fundReceived,
  fundTransactions,
  formatBalance,
  fundingText,
  journalEntries,
  journalPayStatuses,
  payableItems,
  paymentsAgainst,
  ledgerBalances,
  loadVouchers,
  nextNumber,
  parseAmount,
  postings,
  updateVoucher,
  usedLedgerIds,
  validateVoucher,
  voucherFundings,
  voucherTotal,
} from './voucherStore.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

/** Starter accounts in both books; id(name) is the ledger of that name in `book`'s chart. */
function setup(book = 'LC') {
  const accounts = memoryStorage();
  seedDefaults(accounts);
  const master = loadMaster(accounts);
  const id = (name) => master.ledgers.find((l) => l.name === name && (!l.book || l.book === book)).id;
  return { storage: memoryStorage(), master, id };
}

describe('numbers and amounts', () => {
  it('uses the April–March financial year', () => {
    expect(financialYear('2026-04-01')).toBe('2026-27');
    expect(financialYear('2027-03-31')).toBe('2026-27');
    expect(financialYear('2026-12-14')).toBe('2026-27');
  });

  it('numbers each type and book separately within a financial year', () => {
    const list = [
      { type: 'receipt', number: 'RVLC2627-0007' },
      { type: 'receipt', number: 'RVFC2627-0003' },
      { type: 'payment', number: 'PVFC2627-0002' },
      { type: 'receipt', number: 'RVLC2526-0040' },
      { type: 'receipt', number: 'RV/2026-27/0099' },
    ];
    expect(financialYearCode('2027-03-31')).toBe('2627');
    expect(nextNumber(list, 'receipt', '2026-12-14', 'LC')).toBe('RVLC2627-0008');
    expect(nextNumber(list, 'receipt', '2026-12-14', 'FC')).toBe('RVFC2627-0004');
    expect(nextNumber(list, 'payment', '2026-12-14', 'LC')).toBe('PVLC2627-0001');
    expect(nextNumber(list, 'journal', '2026-12-14', 'FC')).toBe('JVFC2627-0001');
    expect(nextNumber(list, 'receipt', '2027-04-02', 'LC')).toBe('RVLC2728-0001');
    // A cash account kept in both books: no book in the number.
    expect(nextNumber(list, 'receipt', '2026-12-14')).toBe('RV2627-0001');
  });

  it('reads amounts with commas and rejects text', () => {
    expect(parseAmount('1,25,000.50')).toBe(125000.5);
    expect(parseAmount('')).toBe(0);
    expect(parseAmount('12a')).toBeNaN();
  });
});

describe('receipt and payment', () => {
  it('saves a receipt: bank Dr, the lines Cr', () => {
    const { storage, master, id } = setup();
    const v = createVoucher(
      storage,
      'receipt',
      { date: '2026-12-14', book: 'LC', accountId: id('FCRA Designated Account'), mode: 'NEFT', reference: 'UTR123', lines: [{ ledgerId: id('Foreign Contribution Grants (FCRA)'), amount: '5,00,000' }, { ledgerId: '', amount: '' }] },
      master,
      { actor: 'Asha' },
    );
    expect(v).toMatchObject({ number: 'RVLC2627-0001', status: 'POSTED', createdBy: 'Asha' });
    expect(v.lines).toHaveLength(1);
    expect(voucherTotal(v)).toBe(500000);
    expect(postings(v).map((p) => `${p.side} ${p.amount}`)).toEqual(['Dr 500000', 'Cr 500000']);
  });

  it('requires a cash / bank account, a mode, a cheque number for cheques, and positive amounts', () => {
    const { master, id } = setup();
    const e = validateVoucher('payment', { date: '', accountId: id('Office Rent'), mode: 'Cheque', reference: '', lines: [{ ledgerId: id('Office Rent'), amount: '0' }] }, master);
    expect(Object.keys(e).sort()).toEqual(['accountId', 'book', 'date', 'lines.0.amount', 'reference']);
  });

  it('keeps cash and bank ledgers out of the lines, and Cash mode to cash accounts', () => {
    const { master, id } = setup();
    const bad = validateVoucher('payment', { date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'NEFT', lines: [{ ledgerId: id('Petty Cash'), amount: '10' }] }, master);
    expect(bad.mode).toMatch(/cash account/);
    expect(bad['lines.0.ledgerId']).toBeTruthy();
    expect(validateVoucher('payment', { date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Office Rent'), amount: '10' }] }, master)).toEqual({});
  });
});

describe('receipt funding link', () => {
  const receipt = (id, funding) => ({
    date: '2026-12-14',
    book: 'LC',
    accountId: id('FCRA Designated Account'),
    mode: 'NEFT',
    lines: [{ ledgerId: id('Foreign Contribution Grants (FCRA)'), amount: '1,00,000' }],
    ...funding,
  });

  it('keeps only the donor and fund profile (no tranche, even for a tranched fund)', () => {
    const { storage, master, id } = setup();
    const tranched = { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031 · Education', disbursementType: 'Tranches', trancheId: '' };
    expect(validateVoucher('receipt', receipt(id, tranched), master)).toEqual({});
    const v = createVoucher(storage, 'receipt', receipt(id, { ...tranched, trancheId: 0, trancheLabel: 'TR-1 — ₹1,00,000.00' }), master);
    expect(v.funding).toEqual({
      donorId: 7,
      donorName: 'Asha Trust',
      fundId: 31,
      fundLabel: 'FP-031 · Education',
      disbursementType: null,
      trancheId: null,
      trancheLabel: '',
    });
  });

  it('a donor alone is fine; a fund needs a donor', () => {
    const { storage, master, id } = setup();
    const donorOnly = createVoucher(storage, 'receipt', receipt(id, { donorId: 9, donorName: 'R. Mehta' }), master);
    expect(donorOnly.funding).toMatchObject({ donorId: 9, fundId: null, disbursementType: null });
    expect(validateVoucher('receipt', receipt(id, { fundId: 32 }), master).donorId).toBeTruthy();
    expect(createVoucher(storage, 'receipt', receipt(id, {}), master).funding).toBeNull();
  });

  it('journals keep only donor and fund (no tranche / lump-sum check); payments don’t link', () => {
    const { storage, master, id } = setup('FC');
    const journal = {
      date: '2026-12-31',
      narration: 'Consultant cost charged to the education grant',
      lines: [
        { ledgerId: id('Consultant Fees'), debit: '1,00,000', credit: '' },
        { ledgerId: id('Consultant Fees Payable'), debit: '', credit: '1,00,000' },
      ],
      donorId: 7,
      donorName: 'Asha Trust',
      fundId: 31,
      fundLabel: 'FP-031 · Education',
      disbursementType: 'Tranches',
      trancheId: '',
    };
    expect(validateVoucher('journal', { ...journal, book: 'FC', tallyVoucherType: 'Journal' }, master)).toEqual({});
    const j = createVoucher(storage, 'journal', { ...journal, book: 'FC', tallyVoucherType: 'Journal', trancheId: 501, trancheLabel: 'TR-1' }, master);
    expect(j.funding).toBeNull();
    expect(j.entries[0].funding).toEqual({
      donorId: 7,
      donorName: 'Asha Trust',
      fundId: 31,
      fundLabel: 'FP-031 · Education',
      disbursementType: null,
      trancheId: null,
      trancheLabel: '',
    });

    const p = createVoucher(storage, 'payment', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', book: 'FC', donorId: 7, lines: [{ ledgerId: id('Office Rent'), amount: '10' }] }, master);
    expect(p.funding).toBeNull();
  });
});

describe('contra', () => {
  it('moves money between own accounts: to-account Dr, from-account Cr', () => {
    const { storage, master, id } = setup();
    const v = createVoucher(
      storage,
      'contra',
      { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Local Bank Account'), amount: '20,000' }] },
      master,
    );
    expect(v.number).toBe('CV2627-0001'); // from Cash: kept in both books
    expect(postings(v).map((p) => `${p.side} ${p.amount}`)).toEqual(['Dr 20000', 'Cr 20000']);
    const balances = ledgerBalances(master, loadVouchers(storage));
    expect(formatBalance(balances.get(id('Local Bank Account')))).toBe('₹20,000.00 Dr');
    expect(formatBalance(balances.get(id('Cash')))).toBe('₹20,000.00 Cr');
  });

  it('only allows other cash / bank accounts as the destination', () => {
    const { master, id } = setup();
    const base = { date: '2026-12-14', accountId: id('FCRA Designated Account'), mode: 'NEFT' };
    expect(validateVoucher('contra', { ...base, lines: [{ ledgerId: id('FCRA Designated Account'), amount: '5' }] }, master)['lines.0.ledgerId']).toMatch(/different account/);
    expect(validateVoucher('contra', { ...base, lines: [{ ledgerId: id('Office Rent'), amount: '5' }] }, master)['lines.0.ledgerId']).toMatch(/cash or bank/);
    expect(validateVoucher('contra', { ...base, lines: [{ ledgerId: id('FCRA Utilisation Account'), amount: '5' }] }, master)).toEqual({});
    // A payment points cash / bank lines to Contra.
    expect(validateVoucher('payment', { ...base, lines: [{ ledgerId: id('Petty Cash'), amount: '5' }] }, master)['lines.0.ledgerId']).toMatch(/contra/);
  });
});

describe('journal', () => {
  const lines = (id) => [
    { ledgerId: id('Salaries & Wages'), debit: '50,000', credit: '' },
    { ledgerId: id('Salary Payable'), debit: '', credit: '45,000' },
    { ledgerId: id('TDS Payable'), debit: '', credit: '5,000' },
  ];

  it('balances debits and credits', () => {
    const { storage, master, id } = setup();
    const v = createVoucher(storage, 'journal', { date: '2026-12-31', book: 'LC', tallyVoucherType: 'Journal', narration: 'December salary', lines: lines(id) }, master);
    expect(v.number).toBe('JVLC2627-0001');
    expect(v.book).toBe('LC');
    expect(voucherTotal(v)).toBe(50000);
    expect(v.lines.map((l) => l.side)).toEqual(['Dr', 'Cr', 'Cr']);
  });

  it('needs a Book (LC or FC) on journals, payments and receipts; contras don’t save one', () => {
    const { storage, master, id } = setup('FC');
    expect(validateVoucher('journal', { date: '2026-12-31', lines: lines(id) }, master).book).toMatch(/book/);
    expect(validateVoucher('journal', { date: '2026-12-31', book: 'XX', lines: lines(id) }, master).book).toBeTruthy();
    const p = createVoucher(storage, 'payment', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', book: 'FC', lines: [{ ledgerId: id('Office Rent'), amount: '10' }] }, master);
    expect(p.book).toBe('FC');
    expect(validateVoucher('payment', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Office Rent'), amount: '10' }] }, master).book).toMatch(/book/);
    const r = createVoucher(storage, 'receipt', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', book: 'FC', lines: [{ ledgerId: id('Donations'), amount: '10' }] }, master);
    expect(r.book).toBe('FC');
    expect(validateVoucher('receipt', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Donations'), amount: '10' }] }, master).book).toMatch(/book/);
    const c = createVoucher(storage, 'contra', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', tallyVoucherNo: '9', lines: [{ ledgerId: id('Petty Cash'), amount: '10' }] }, master);
    // A contra keeps its Tally Vch Type / No (to match Tally on import).
    expect(c).toMatchObject({ tallyVoucherType: 'Contra', tallyVoucherNo: '9' });
  });

  it('keeps the Tally Vch Type / Vch No and blocks the same Tally voucher twice', () => {
    const { storage, master, id } = setup();
    const base = { date: '2026-12-31', book: 'LC', lines: lines(id) };
    // No Vch Type means the default (Journal); an unknown one is refused.
    expect(createVoucher(storage, 'journal', base, master).tallyVoucherType).toBe('Journal');
    expect(validateVoucher('journal', { ...base, tallyVoucherType: 'Receipt' }, master).tallyVoucherType).toBeTruthy();
    expect(validateVoucher('journal', { ...base, tallyVoucherType: 'Journal', tallyVoucherNo: 'x'.repeat(31) }, master).tallyVoucherNo).toBeTruthy();
    const a = createVoucher(storage, 'journal', { ...base, tallyVoucherType: 'Payroll', tallyVoucherNo: ' 118 ' }, master);
    expect(a).toMatchObject({ tallyVoucherType: 'Payroll', tallyVoucherNo: '118' });
    expect(() => createVoucher(storage, 'journal', { ...base, tallyVoucherType: 'Payroll', tallyVoucherNo: '118' }, master)).toThrow(ValidationError);
    // Another type with the same number, or no number at all, is fine.
    createVoucher(storage, 'journal', { ...base, tallyVoucherType: 'Journal', tallyVoucherNo: '118' }, master);
    createVoucher(storage, 'journal', { ...base, tallyVoucherType: 'Payroll' }, master);
    createVoucher(storage, 'journal', { ...base, tallyVoucherType: 'Payroll' }, master);
    // Editing a voucher keeps its own number.
    expect(updateVoucher(storage, a.id, { ...base, tallyVoucherType: 'Payroll', tallyVoucherNo: '118', narration: 'Edited' }, master).narration).toBe('Edited');
  });

  it('receipts keep a Tally Vch Type / Vch No, defaulting to Receipt', () => {
    const { storage, master, id } = setup();
    const rec = (extra) => ({ date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Donations'), amount: '10' }], ...extra });
    expect(createVoucher(storage, 'receipt', rec({}), master)).toMatchObject({ tallyVoucherType: 'Receipt', tallyVoucherNo: '' });
    expect(createVoucher(storage, 'receipt', rec({ tallyVoucherType: 'Cash Receipt', tallyVoucherNo: '12' }), master)).toMatchObject({ tallyVoucherType: 'Cash Receipt', tallyVoucherNo: '12' });
    expect(() => createVoucher(storage, 'receipt', rec({ tallyVoucherType: 'Cash Receipt', tallyVoucherNo: '12' }), master)).toThrow(ValidationError);
    expect(validateVoucher('receipt', rec({ tallyVoucherType: 'Payment' }), master).tallyVoucherType).toBeTruthy();
  });

  it('payments keep a Tally Vch Type / Vch No too', () => {
    const { storage, master, id } = setup();
    const pay = (extra) => ({ date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Office Rent'), amount: '10' }], ...extra });
    expect(createVoucher(storage, 'payment', pay({}), master)).toMatchObject({ tallyVoucherType: 'Payment', tallyVoucherNo: '' });
    expect(createVoucher(storage, 'payment', pay({ tallyVoucherType: 'Cash Payment', tallyVoucherNo: '77' }), master)).toMatchObject({ tallyVoucherType: 'Cash Payment', tallyVoucherNo: '77' });
    expect(() => createVoucher(storage, 'payment', pay({ tallyVoucherType: 'Cash Payment', tallyVoucherNo: '77' }), master)).toThrow(ValidationError);
    expect(validateVoucher('payment', pay({ tallyVoucherType: 'Journal' }), master).tallyVoucherType).toBeTruthy();
    // A journal may use the same Tally number: the check is per voucher type.
    createVoucher(storage, 'journal', { date: '2026-12-31', book: 'LC', tallyVoucherType: 'Journal', tallyVoucherNo: '77', lines: lines(id) }, master);
  });

  it('rejects unbalanced entries, a line with both sides, and cash / bank ledgers', () => {
    const { master, id } = setup();
    const unbalanced = lines(id).slice(0, 2);
    expect(validateVoucher('journal', { date: '2026-12-31', lines: unbalanced }, master)['entries.0.lines']).toMatch(/must be equal/);
    expect(validateVoucher('journal', { date: '2026-12-31', lines: [{ ledgerId: id('Audit Fees'), debit: '5', credit: '5' }] }, master)['entries.0.lines.0.amount']).toMatch(/not both/);
    expect(validateVoucher('journal', { date: '2026-12-31', lines: [{ ledgerId: id('Audit Fees'), debit: '', credit: '' }] }, master)['entries.0.lines.0.amount']).toBe('Enter a debit or a credit.');
    expect(validateVoucher('journal', { date: '2026-12-31', lines: [{ ledgerId: id('Cash'), debit: '5' }, { ledgerId: id('Donations'), credit: '5' }] }, master)['entries.0.lines.0.ledgerId']).toBeTruthy();
  });

  it('saves several entries, each with its own donor / fund, and each must balance', () => {
    const { storage, master, id } = setup('FC');
    const line = (name, side, amt) => ({ ledgerId: id(name), debit: side === 'Dr' ? amt : '', credit: side === 'Cr' ? amt : '' });
    const form = {
      date: '2026-12-31',
      book: 'FC',
      tallyVoucherType: 'Journal',
      narration: 'December salary split by grant',
      entries: [
        { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031 · Education', lines: [line('Salaries & Wages', 'Dr', '50,000'), line('Staff Welfare', 'Dr', '5,000'), line('Salary Payable', 'Cr', '52,000'), line('TDS Payable', 'Cr', '3,000')] },
        // A blank entry is skipped.
        { donorId: '', fundId: '', lines: [{ ledgerId: '', debit: '', credit: '' }] },
        { donorId: 8, donorName: 'Mehta Foundation', fundId: '', fundLabel: '', lines: [line('Audit Fees', 'Dr', '10,000'), line('Audit Fees Payable', 'Cr', '10,000')] },
      ],
    };
    expect(validateVoucher('journal', form, master)).toEqual({});
    const v = createVoucher(storage, 'journal', form, master);
    expect(v.funding).toBeNull();
    expect(v.entries.map((e) => e.funding?.donorName)).toEqual(['Asha Trust', 'Mehta Foundation']);
    expect(v.lines.map((l) => l.entry)).toEqual([0, 0, 0, 0, 1, 1]);
    expect(voucherTotal(v)).toBe(65000);
    const entries = journalEntries(v);
    expect(entries.map((e) => e.lines.length)).toEqual([4, 2]);
    expect(fundingText(entries[0].funding)).toBe('Asha Trust · FP-031 · Education');
    expect(voucherFundings(v)).toHaveLength(2);

    // Each entry balances by itself, even when the voucher as a whole would.
    const crossed = { ...form, entries: [{ ...form.entries[0], lines: [line('Salaries & Wages', 'Dr', '100')] }, { ...form.entries[2], lines: [line('Salary Payable', 'Cr', '100')] }] };
    const errors = validateVoucher('journal', crossed, master);
    expect(errors['entries.0.lines']).toMatch(/at least one debit and one credit/);
    expect(errors['entries.1.lines']).toMatch(/at least one debit and one credit/);
    // A fund needs its donor.
    expect(validateVoucher('journal', { ...form, entries: [{ ...form.entries[0], donorId: '' }] }, master)['entries.0.donorId']).toBeTruthy();
  });

  it('reads an older journal (no entries) as one entry with its voucher funding', () => {
    const old = { type: 'journal', funding: { donorName: 'Asha Trust' }, lines: [{ ledgerId: 'a', side: 'Dr', amount: 5 }, { ledgerId: 'b', side: 'Cr', amount: 5 }] };
    // Older lines get an id from their position, so payments can point at them.
    expect(journalEntries(old)).toEqual([{ funding: old.funding, lines: old.lines.map((l, i) => ({ ...l, id: `L${i}` })) }]);
  });
});

describe('editing, cancelling and balances', () => {
  it('edits keep the number; cancelled vouchers drop out of balances but stay on record', () => {
    const { storage, master, id } = setup();
    const form = { date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Office Rent'), amount: '1,000' }] };
    const v = createVoucher(storage, 'payment', form, master);
    const edited = updateVoucher(storage, v.id, { ...form, lines: [{ ledgerId: id('Office Rent'), amount: '1,200' }] }, master);
    expect(edited.number).toBe(v.number);

    let balances = ledgerBalances(master, loadVouchers(storage));
    expect(formatBalance(balances.get(id('Cash')))).toBe('₹1,200.00 Cr');
    expect(balances.get(id('Office Rent'))).toBe(1200);

    expect(() => cancelVoucher(storage, v.id, { reason: '' })).toThrow(/why/);
    cancelVoucher(storage, v.id, { reason: 'Duplicate' });
    balances = ledgerBalances(master, loadVouchers(storage));
    expect(balances.get(id('Cash'))).toBe(0);
    expect(() => updateVoucher(storage, v.id, form, master)).toThrow(/cancelled/);
    expect(loadVouchers(storage)).toHaveLength(1);
  });

  it('a ledger used in any voucher can’t be deleted from the Payment Master', () => {
    const { storage, master, id } = setup();
    createVoucher(storage, 'payment', { date: '2026-12-14', accountId: id('Cash'), mode: 'Cash', book: 'LC', lines: [{ ledgerId: id('Office Rent'), amount: '10' }] }, master);
    const withUsage = { ...master, usedLedgerIds: usedLedgerIds(loadVouchers(storage)) };
    expect(ledgerDeleteBlocker(withUsage, id('Office Rent'))).toMatch(/used in vouchers/);
    expect(ledgerDeleteBlocker(withUsage, id('Audit Fees'))).toBeNull();
  });
});

describe('payment line cost centre', () => {
  const asha = { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031 · Education' };

  it('saves a donor and fund on each line paid directly; lines without one stay unlinked', () => {
    const { storage, master, id } = setup();
    const p = createVoucher(
      storage,
      'payment',
      {
        date: '2026-12-14',
        book: 'LC',
        accountId: id('Cash'),
        mode: 'Cash',
        lines: [
          { ledgerId: id('Office Rent'), amount: '500', funding: asha },
          { ledgerId: id('Office Rent'), amount: '20', note: 'Charges', funding: { donorId: '', donorName: '', fundId: '', fundLabel: '' } },
        ],
      },
      master,
    );
    expect(p.funding).toBeNull();
    expect(p.lines[0].funding).toEqual({ ...asha, disbursementType: null, trancheId: null, trancheLabel: '' });
    expect(p.lines[1].funding).toBeUndefined();
    expect(voucherFundings(p).map(fundingText)).toEqual(['Asha Trust · FP-031 · Education']);
  });

  it('a fund needs its donor; a donor alone is fine', () => {
    const { master, id } = setup();
    const form = (funding) => ({ date: '2026-12-14', book: 'LC', accountId: id('Cash'), mode: 'Cash', lines: [{ ledgerId: id('Office Rent'), amount: '10', funding }] });
    expect(validateVoucher('payment', form({ donorId: '', fundId: 31 }), master)).toEqual({ 'lines.0.donorId': 'Choose the donor first.' });
    expect(validateVoucher('payment', form({ donorId: 7, donorName: 'Asha Trust', fundId: '' }), master)).toEqual({});
  });
});

describe('paying against a journal', () => {
  // An FC journal: salary 1,000 booked, 900 payable to staff and 100 TDS withheld.
  function booked() {
    const ctx = setup('FC');
    const { storage, master, id } = ctx;
    const jv = createVoucher(
      storage,
      'journal',
      {
        date: '2026-12-10',
        book: 'FC',
        entries: [
          {
            lines: [
              { ledgerId: id('Salaries & Wages'), debit: '1000' },
              { ledgerId: id('Salary Payable'), credit: '900' },
              { ledgerId: id('TDS Payable'), credit: '100' },
            ],
          },
        ],
      },
      master,
    );
    const items = payableItems(master, loadVouchers(storage));
    const salary = items.find((i) => i.ledgerId === id('Salary Payable'));
    const pay = (amount, extra = {}) => ({
      date: '2026-12-12',
      book: 'FC',
      accountId: id('Cash'),
      mode: 'Cash',
      lines: [{ ledgerId: id('Salary Payable'), amount: String(amount), against: { voucherId: jv.id, lineId: salary.lineId, number: jv.number, entry: 0 } }],
      ...extra,
    });
    return { ...ctx, jv, items, salary, pay };
  }

  it('lists the credits a journal put into payables, each with a line id', () => {
    const { jv, items, id } = booked();
    expect(items.map((i) => [i.ledgerId, i.amount, i.open])).toEqual([
      [id('Salary Payable'), 900, 900],
      [id('TDS Payable'), 100, 100],
    ]);
    expect(items.every((i) => i.voucherId === jv.id && i.lineId && i.book === 'FC')).toBe(true);
  });

  it('a payment pays part, then the rest; it can’t pay more than is open', () => {
    const { storage, master, jv, salary, pay } = booked();
    const p1 = createVoucher(storage, 'payment', pay(600), master);
    expect(p1.lines[0].against).toMatchObject({ voucherId: jv.id, lineId: salary.lineId, number: jv.number });
    expect(journalPayStatuses(master, loadVouchers(storage)).get(jv.id)).toMatchObject({ total: 1000, paid: 600, open: 400, state: 'PART' });

    expect(() => createVoucher(storage, 'payment', pay(400), master)).toThrow(ValidationError);
    expect(validateVoucher('payment', pay(400), master, { vouchers: loadVouchers(storage) })['lines.0.amount']).toMatch(/₹300\.00 is still open/);
    // Two lines of one payment count together.
    const twice = pay(200);
    twice.lines = [twice.lines[0], { ...twice.lines[0] }];
    expect(validateVoucher('payment', twice, master, { vouchers: loadVouchers(storage) })['lines.1.amount']).toBeTruthy();

    createVoucher(storage, 'payment', pay(300), master);
    expect(payableItems(master, loadVouchers(storage), { openOnly: true }).map((i) => i.amount)).toEqual([100]);
    expect(paymentsAgainst(loadVouchers(storage), jv.id)).toHaveLength(2);
    // Editing a payment counts its own amount back in.
    expect(updateVoucher(storage, p1.id, pay(550), master).lines[0].amount).toBe(550);
  });

  it('needs the same book and the journal line’s ledger', () => {
    const { storage, master, id, pay } = booked();
    const vouchers = loadVouchers(storage);
    expect(validateVoucher('payment', pay(100, { book: 'LC' }), master, { vouchers })['lines.0.ledgerId']).toMatch(/FC book/);
    const wrong = pay(100);
    wrong.lines[0].ledgerId = id('TDS Payable');
    expect(validateVoucher('payment', wrong, master, { vouchers })['lines.0.ledgerId']).toMatch(/needs its ledger/);
    // Without the other vouchers (e.g. a quick form check) the link isn't checked, but the ledger's book is.
    expect(validateVoucher('payment', pay(100, { book: 'LC' }), master)).toEqual({ 'lines.0.ledgerId': '“Salary Payable” is in the FC chart; this voucher is LC.' });
    expect(validateVoucher('payment', pay(100), master)).toEqual({});
  });

  it('deletes every voucher of a type; journals that payments pay go only after those payments', () => {
    const { storage, jv, pay, master } = booked();
    createVoucher(storage, 'payment', pay(400), master);
    expect(() => deleteVouchersOfType(storage, 'journal')).toThrow(ValidationError);
    expect(deleteVouchersOfType(storage, 'payment')).toBe(1);
    expect(loadVouchers(storage).map((v) => v.id)).toEqual([jv.id]);
    expect(deleteVouchersOfType(storage, 'journal')).toBe(1);
    expect(loadVouchers(storage)).toEqual([]);
  });

  it('a journal with payments can’t be cancelled or lose its paid lines; cancelling the payment frees it', () => {
    const { storage, master, jv, pay, id } = booked();
    const p = createVoucher(storage, 'payment', pay(600), master);
    expect(() => cancelVoucher(storage, jv.id, { reason: 'Wrong' })).toThrow(/PVFC2627-0001 is paid against this journal/);

    // The edit form carries each line's id (lineId), so the payment stays linked.
    const form = (salaryCredit) => ({
      date: '2026-12-10',
      book: 'FC',
      entries: [
        {
          lines: journalEntries(jv)[0].lines.map((l) => ({
            lineId: l.id,
            ledgerId: l.ledgerId,
            debit: l.side === 'Dr' ? String(salaryCredit + 100) : '',
            credit: l.side === 'Cr' ? String(l.ledgerId === id('Salary Payable') ? salaryCredit : l.amount) : '',
          })),
        },
      ],
    });
    expect(() => updateVoucher(storage, jv.id, form(500), master)).toThrow(/₹600\.00 paid against it/);
    const edited = updateVoucher(storage, jv.id, form(800), master);
    expect(edited.lines.map((l) => l.id)).toEqual(jv.lines.map((l) => l.id));
    expect(journalPayStatuses(master, loadVouchers(storage)).get(jv.id)).toMatchObject({ open: 300, state: 'PART' });

    cancelVoucher(storage, p.id, { reason: 'Paid twice' });
    expect(journalPayStatuses(master, loadVouchers(storage)).get(jv.id)).toMatchObject({ paid: 0, state: 'UNPAID' });
    expect(cancelVoucher(storage, jv.id, { reason: 'Wrong' }).status).toBe('CANCELLED');
    // A cancelled journal is no longer open to pay.
    expect(() => createVoucher(storage, 'payment', pay(100), master)).toThrow(ValidationError);
  });
});

describe('fund received', () => {
  it('adds up posted receipts naming the fund, leaving out cancelled ones and the one being edited', () => {
    const receipt = (id, fundId, amount, status = 'POSTED', type = 'receipt') => ({
      id,
      type,
      status,
      funding: fundId == null ? null : { donorId: 1, fundId },
      lines: [{ side: 'Cr', amount }],
    });
    const list = [
      receipt('a', 31, 100000),
      receipt('b', '31', 50000.5),
      receipt('c', 31, 70000, 'CANCELLED'),
      receipt('d', 32, 9000),
      receipt('e', null, 4000),
      receipt('f', 31, 1000, 'POSTED', 'payment'),
    ];
    expect(fundReceived(list, 31)).toEqual({ amount: 150000.5, count: 2 });
    expect(fundReceived(list, '31', 'a')).toEqual({ amount: 50000.5, count: 1 });
    expect(fundReceived(list, '')).toEqual({ amount: 0, count: 0 });
  });
});

describe('fundTransactions', () => {
  const fund = { donorId: 7, donorName: 'Synthetic Donor', fundId: 31, fundLabel: 'SYN-FP · Test' };
  const other = { ...fund, fundId: 32 };
  const list = [
    { id: 'r1', type: 'receipt', number: 'RVLC2627-0001', date: '2026-06-01', mode: 'NEFT', reference: 'UTR1', status: 'POSTED', funding: fund, lines: [{ ledgerId: 'don', amount: 500 }] },
    { id: 'r2', type: 'receipt', number: 'RVLC2627-0002', date: '2026-06-02', status: 'CANCELLED', funding: fund, lines: [{ ledgerId: 'don', amount: 900 }] },
    { id: 'r3', type: 'receipt', number: 'RVLC2627-0003', date: '2026-06-03', status: 'POSTED', funding: other, lines: [{ ledgerId: 'don', amount: 900 }] },
    {
      id: 'p1', type: 'payment', number: 'PVLC2627-0001', date: '2026-06-05', mode: 'UPI', status: 'POSTED',
      lines: [
        { ledgerId: 'rent', amount: 100, funding: fund },
        { ledgerId: 'pay', amount: 40, against: { voucherId: 'j1', lineId: 'x', funding: fund } },
        { ledgerId: 'rent', amount: 999, funding: other },
      ],
    },
    // A journal charging the fund is not money out by itself.
    { id: 'j1', type: 'journal', number: 'JVLC2627-0001', date: '2026-06-04', status: 'POSTED', entries: [{ funding: fund }], lines: [{ ledgerId: 'sal', side: 'Dr', amount: 40, entry: 0 }, { ledgerId: 'pay', side: 'Cr', amount: 40, entry: 0 }] },
  ];

  it('lists the posted receipts naming the fund and the payment lines charged to it', () => {
    const rows = fundTransactions(list, '31', new Map([['rent', 'Office Rent'], ['pay', 'Salary Payable']]));
    expect(rows.map((r) => [r.type, r.id, r.amount, r.partyName])).toEqual([
      ['CREDIT', 'RVLC2627-0001', 500, 'Synthetic Donor'],
      ['DEBIT', 'PVLC2627-0001', 140, 'Office Rent, Salary Payable'],
    ]);
    expect(rows[0]).toMatchObject({ date: '2026-06-01', paymentModeLabel: 'NEFT', reference: 'UTR1', href: '/receipt-vouchers/r1' });
    expect(rows[1].href).toBe('/payment-vouchers/p1');
    expect(fundTransactions(list, null)).toEqual([]);
  });
});
