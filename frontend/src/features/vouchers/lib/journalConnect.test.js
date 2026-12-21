import { describe, expect, it } from 'vitest';
import { loadMaster, seedDefaults } from '../../payment-master/lib/accountStore.js';
import { linesFromGroups, linesWithSuggestions, matchAmount, paymentForm, paymentGroups, suggestConnections } from './journalConnect.js';
import { createVoucher, loadVouchers, payableItems, updateVoucher } from './voucherStore.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

const setup = () => {
  const s = memoryStorage();
  seedDefaults(s);
  const master = loadMaster(s);
  const id = (name) => master.ledgers.find((l) => l.name === name && (!l.book || l.book === 'LC')).id;
  return { master, id, store: memoryStorage() };
};

const journal = (store, master, id, date, no, amount) =>
  createVoucher(
    store,
    'journal',
    {
      date,
      book: 'LC',
      tallyVoucherType: 'Journal',
      tallyVoucherNo: no,
      narration: '',
      entries: [{ donorId: '', lines: [{ ledgerId: id('Office Rent'), debit: String(amount), credit: '' }, { ledgerId: id('Rent Payable'), debit: '', credit: String(amount) }] }],
    },
    master,
  );

const payment = (store, master, id, date, amount, extra = []) =>
  createVoucher(
    store,
    'payment',
    { date, book: 'LC', accountId: id('Local Bank Account'), mode: 'NEFT', reference: '', tallyVoucherType: 'Payment', tallyVoucherNo: '', narration: '', lines: [{ ledgerId: id('Rent Payable'), amount: String(amount), note: '' }, ...extra] },
    master,
  );

describe('connecting payments to journals', () => {
  it('groups lines by ledger and note and rebuilds them without changing the total', () => {
    const lines = [
      { ledgerId: 'a', amount: 60, note: '', against: { voucherId: 'j1', lineId: 'l1', number: 'JV/1' } },
      { ledgerId: 'a', amount: 40, note: '' },
      { ledgerId: 'b', amount: 5, note: 'fee' },
    ];
    const groups = paymentGroups(lines);
    expect(groups.map((g) => [g.ledgerId, g.total, g.allocations.length])).toEqual([
      ['a', 100, 1],
      ['b', 5, 0],
    ]);
    expect(linesFromGroups(groups)).toEqual([
      { ledgerId: 'a', amount: '60', note: '', against: lines[0].against },
      { ledgerId: 'a', amount: '40', note: '' },
      { ledgerId: 'b', amount: '5', note: 'fee' },
    ]);
  });

  it('keeps the cost centre on the part still paid directly', () => {
    const funding = { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031' };
    const groups = paymentGroups([{ ledgerId: 'a', amount: 100, note: '', funding }]);
    groups[0].allocations.push({ against: { voucherId: 'j1', lineId: 'l1', number: 'JV/1' }, amount: 60 });
    expect(linesFromGroups(groups)).toEqual([
      { ledgerId: 'a', amount: '60', note: '', against: { voucherId: 'j1', lineId: 'l1', number: 'JV/1' } },
      { ledgerId: 'a', amount: '40', note: '', funding },
    ]);
  });

  it('matches one exact journal, else several that add up, else the oldest first', () => {
    const items = [
      { key: 'k1', ledgerId: 'p', date: '2026-04-01', number: 'JV/1', open: 300 },
      { key: 'k2', ledgerId: 'p', date: '2026-04-02', number: 'JV/2', open: 200.5 },
      { key: 'k3', ledgerId: 'p', date: '2026-04-03', number: 'JV/3', open: 100 },
      { key: 'k4', ledgerId: 'p', date: '2026-05-09', number: 'JV/4', open: 50 },
    ];
    const left = new Map();
    const pick = (m) => m && [m.kind, m.allocations.map((a) => [a.item.number, a.amount])];
    expect(pick(matchAmount(100, 'p', items, left, '2026-04-30'))).toEqual(['exact', [['JV/3', 100]]]);
    expect(pick(matchAmount(300.5, 'p', items, left, '2026-04-30'))).toEqual(['sum', [['JV/2', 200.5], ['JV/3', 100]]]);
    expect(pick(matchAmount(350, 'p', items, left, '2026-04-30'))).toEqual(['oldest', [['JV/1', 300], ['JV/2', 50]]]);
    // A journal dated after the payment is left out; more than is open is a part match, or none without parts.
    expect(pick(matchAmount(50, 'p', items, left, '2026-04-30'))).toEqual(['oldest', [['JV/1', 50]]]);
    expect(pick(matchAmount(700, 'p', items, left, '2026-04-30'))[0]).toBe('part');
    expect(matchAmount(700, 'p', items, left, '2026-04-30', { allowPart: false })).toBeNull();
    expect(matchAmount(10, 'other', items, left, '2026-04-30')).toBeNull();
  });

  it('suggests links for direct payments and saves them as lines that pay the journals', () => {
    const { master, id, store } = setup();
    journal(store, master, id, '2026-04-01', '1', 400);
    journal(store, master, id, '2026-04-01', '2', 600);
    const pv = payment(store, master, id, '2026-04-10', 1000, [{ ledgerId: id('Printing & Stationery'), amount: '25', note: '' }]);
    const suggestions = suggestConnections(master, loadVouchers(store), [pv]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].kind).toBe('sum');
    const lines = linesWithSuggestions(pv, suggestions);
    expect(lines.map((l) => [l.amount, l.against?.number || null])).toEqual([
      ['400', 'JV/2026-27/0001'],
      ['600', 'JV/2026-27/0002'],
      ['25', null],
    ]);
    updateVoucher(store, pv.id, paymentForm(pv, lines), master);
    const after = loadVouchers(store);
    expect(payableItems(master, after, { openOnly: true })).toHaveLength(0);
    // Nothing left to suggest; the payment total is unchanged.
    expect(suggestConnections(master, after, after.filter((v) => v.type === 'payment'))).toHaveLength(0);
    expect(after.find((v) => v.id === pv.id).lines.reduce((t, l) => t + l.amount, 0)).toBe(1025);
  });

  it('offers each journal amount once across payments', () => {
    const { master, id, store } = setup();
    journal(store, master, id, '2026-04-01', '1', 500);
    const a = payment(store, master, id, '2026-04-05', 500);
    const b = payment(store, master, id, '2026-04-06', 500);
    const suggestions = suggestConnections(master, loadVouchers(store), [b, a]);
    expect(suggestions.map((s) => s.payment.id)).toEqual([a.id]);
  });
});
