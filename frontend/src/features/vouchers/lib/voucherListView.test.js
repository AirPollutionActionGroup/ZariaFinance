import { describe, expect, it } from 'vitest';
import { datePresets, donorTotals, matchesDonor, monthlyTotals, shortINR } from './voucherListView.js';

const receipt = (id, date, amount, donor = null, status = 'POSTED') => ({
  id,
  type: 'receipt',
  date,
  status,
  lines: [{ ledgerId: 'l', side: 'Cr', amount }],
  funding: donor ? { donorId: donor[0], donorName: donor[1] } : null,
});

describe('datePresets', () => {
  it('gives this and last month and financial year, across a year end', () => {
    const p = Object.fromEntries(datePresets('2027-01-15').map((x) => [x.key, x]));
    expect(p.ALL).toMatchObject({ from: '', to: '' });
    expect(p.MONTH).toMatchObject({ from: '2027-01-01', to: '2027-01-31' });
    expect(p.LAST_MONTH).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(p.FY).toMatchObject({ label: 'FY 2026-27', from: '2026-04-01', to: '2027-03-31' });
    expect(p.LAST_FY).toMatchObject({ label: 'FY 2025-26', from: '2025-04-01', to: '2026-03-31' });
  });

  it('knows February in a leap year', () => {
    const p = Object.fromEntries(datePresets('2028-03-02').map((x) => [x.key, x]));
    expect(p.LAST_MONTH).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('monthlyTotals', () => {
  it('sums posted receipts per month up to the latest, empty months included', () => {
    const months = monthlyTotals(
      [receipt(1, '2026-12-03', 100), receipt(2, '2026-12-20', 50), receipt(3, '2026-10-01', 70), receipt(4, '2026-11-02', 999, null, 'CANCELLED'), receipt(5, '2026-01-05', 5)],
      { count: 3 },
    );
    expect(months.map((m) => [m.month, m.amount, m.count])).toEqual([
      ['2026-10', 70, 1],
      ['2026-11', 0, 0],
      ['2026-12', 150, 2],
    ]);
    expect(months[2]).toMatchObject({ label: 'Dec 2026', short: 'Dec' });
  });

  it('crosses a year and falls back to today without receipts', () => {
    expect(monthlyTotals([], { count: 2, today: '2027-01-10' }).map((m) => m.month)).toEqual(['2026-12', '2027-01']);
    expect(monthlyTotals([])).toEqual([]);
  });
});

describe('donor filter and totals', () => {
  const a = receipt(1, '2026-12-01', 300, [7, 'Asha Trust']);
  const b = receipt(2, '2026-12-02', 500, [8, 'Mehta Foundation']);
  const c = receipt(3, '2026-12-03', 200, [7, 'Asha Trust']);
  const none = receipt(4, '2026-12-04', 90);

  it('matches all, linked, unlinked or one donor', () => {
    expect([a, none].filter((v) => matchesDonor(v, 'ALL'))).toHaveLength(2);
    expect([a, none].filter((v) => matchesDonor(v, 'LINKED'))).toEqual([a]);
    expect([a, none].filter((v) => matchesDonor(v, 'UNLINKED'))).toEqual([none]);
    expect([a, b, c].filter((v) => matchesDonor(v, '7'))).toEqual([a, c]);
  });

  it('totals posted receipts by donor, largest first', () => {
    const cancelled = receipt(5, '2026-12-05', 10000, [8, 'Mehta Foundation'], 'CANCELLED');
    expect(donorTotals([a, b, c, none, cancelled])).toEqual([
      { id: 7, name: 'Asha Trust', amount: 500, count: 2 },
      { id: 8, name: 'Mehta Foundation', amount: 500, count: 1 },
    ]);
  });
});

describe('shortINR', () => {
  it('shortens to K, L and Cr', () => {
    expect(shortINR(900)).toBe('₹900');
    expect(shortINR(45500)).toBe('₹45.5 K');
    expect(shortINR(250000)).toBe('₹2.5 L');
    expect(shortINR(36300000)).toBe('₹3.63 Cr');
  });
});
