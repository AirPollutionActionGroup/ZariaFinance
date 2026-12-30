import { describe, expect, it } from 'vitest';
import { loadMaster, seedDefaults } from '../../payment-master/lib/accountStore.js';
import { addSampleVouchers, hasSampleVouchers, removeSampleVouchers } from './sampleVouchers.js';
import { createVoucher, journalPayStatuses, ledgerBalances, loadVouchers } from './voucherStore.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

function starterMaster() {
  const accounts = memoryStorage();
  seedDefaults(accounts);
  return loadMaster(accounts);
}

describe('sample vouchers', () => {
  it('all pass the voucher rules and cover every type, numbered in date order', () => {
    const storage = memoryStorage();
    const master = starterMaster();
    expect(addSampleVouchers(storage, master, { today: new Date('2026-12-14T10:00:00') })).toEqual({ added: 18, skipped: 0 });
    const list = loadVouchers(storage);
    expect(new Set(list.map((v) => v.type))).toEqual(new Set(['receipt', 'payment', 'contra', 'journal']));
    expect(list.every((v) => v.sample && v.status === 'POSTED')).toBe(true);
    const receipts = list.filter((v) => v.type === 'receipt').sort((a, b) => a.date.localeCompare(b.date));
    // Type, book (none for a cash account kept in both books), year, serial; each book's series runs 0001, 0002, … in date order.
    expect(receipts.every((v) => /^RV(LC|FC)?2627-\d{4}$/.test(v.number))).toBe(true);
    const series = {};
    for (const v of receipts) {
      const key = v.number.slice(0, v.number.indexOf('-'));
      series[key] = (series[key] || 0) + 1;
      expect(v.number).toBe(`${key}-${String(series[key]).padStart(4, '0')}`);
    }
    expect(hasSampleVouchers(storage)).toBe(true);
  });

  it('leaves the books consistent: payables booked by journal are cleared by payment', () => {
    const storage = memoryStorage();
    const master = starterMaster();
    addSampleVouchers(storage, master, { today: new Date('2026-12-14T10:00:00') });
    const bal = ledgerBalances(master, loadVouchers(storage));
    // Each book has its own copy of a ledger: add up both.
    const balance = (name) => master.ledgers.filter((l) => l.name === name).reduce((s, l) => s + (bal.get(l.id) || 0), 0);
    expect(balance('Salary Payable')).toBeCloseTo(0, 2);
    expect(balance('Consultant Fees Payable')).toBeCloseTo(0, 2);
    expect(balance('TDS Payable')).toBeCloseTo(0, 2);
    expect(balance('Petty Cash')).toBeGreaterThan(0);
    // Every Dr has a matching Cr across the whole set.
    expect([...bal.values()].reduce((s, n) => s + n, 0)).toBeCloseTo(0, 2);
  });

  it('sample payments of payables pay the journals that booked them, in the same book', () => {
    const storage = memoryStorage();
    const master = starterMaster();
    addSampleVouchers(storage, master, { today: new Date('2026-12-14T10:00:00') });
    const list = loadVouchers(storage);
    const payments = list.filter((v) => v.type === 'payment');
    expect(payments.every((v) => v.book === (v.accountId.includes('fcra') ? 'FC' : 'LC'))).toBe(true);
    const salary = payments.find((v) => v.narration === 'Net salary paid to staff');
    // 385,000 split over the salary journal's two entries.
    expect(salary.lines.map((l) => [l.amount, l.against?.entry])).toEqual([
      [230000, 0],
      [155000, 1],
    ]);
    const statuses = journalPayStatuses(master, list);
    const journal = (narration) => list.find((v) => v.type === 'journal' && v.narration.startsWith(narration)).id;
    // Salary and TDS paid; PF still owed.
    expect(statuses.get(journal('Salary for the month'))).toMatchObject({ open: 23000, state: 'PART' });
    expect(statuses.get(journal('Consultant'))).toMatchObject({ open: 0, state: 'PAID' });
    expect(statuses.get(journal('Audit fee'))).toMatchObject({ open: 35000, state: 'UNPAID' });
  });

  it('skips vouchers whose ledgers are gone, and removal keeps real vouchers', () => {
    const storage = memoryStorage();
    const master = starterMaster();
    const withoutPettyCash = { ...master, ledgers: master.ledgers.filter((l) => l.name !== 'Petty Cash') };
    expect(addSampleVouchers(storage, withoutPettyCash)).toEqual({ added: 15, skipped: 3 });

    const cash = master.ledgers.find((l) => l.name === 'Cash').id;
    const rent = master.ledgers.find((l) => l.name === 'Office Rent').id;
    createVoucher(storage, 'payment', { date: '2026-12-14', book: 'LC', accountId: cash, mode: 'Cash', lines: [{ ledgerId: rent, amount: '10' }] }, master);
    expect(removeSampleVouchers(storage)).toBe(15);
    expect(loadVouchers(storage)).toHaveLength(1);
    expect(hasSampleVouchers(storage)).toBe(false);
  });
});
