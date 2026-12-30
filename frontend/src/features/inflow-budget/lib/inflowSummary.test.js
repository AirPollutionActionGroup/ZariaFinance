import { describe, expect, it } from 'vitest';
import { RECEIPT_STATUS } from '../constants.js';
import { lateDonors, statusSplit } from './inflowSummary.js';

const row = (donor, status, expected, received = 0) => ({ donor, status, expected, received, outstanding: Math.max(0, expected - received) });

describe('statusSplit', () => {
  it('splits expected money into received and what is owed by status, adding up to expected', () => {
    const rows = [
      row('Asha Trust', RECEIPT_STATUS.RECEIVED, 1000, 1200), // over-received: capped at 1000
      row('Asha Trust', RECEIPT_STATUS.PARTIAL, 600, 500),
      row('Mehta Foundation', RECEIPT_STATUS.OVERDUE, 2000),
      row('Mehta Foundation', RECEIPT_STATUS.PENDING, 300),
      row('Kiran Fund', RECEIPT_STATUS.DUE, 400),
    ];
    const s = statusSplit(rows);
    expect(s).toEqual({ received: 1500, overdue: 2000, pending: 300, partial: 100, due: 400 });
    expect(Object.values(s).reduce((a, b) => a + b, 0)).toBe(4300);
  });
});

describe('lateDonors', () => {
  it('sums overdue and pending money per donor, most owed first', () => {
    const rows = [
      row('Asha Trust', RECEIPT_STATUS.OVERDUE, 100),
      row('Mehta Foundation', RECEIPT_STATUS.OVERDUE, 500),
      row('Asha Trust', RECEIPT_STATUS.PENDING, 50),
      row('Kiran Fund', RECEIPT_STATUS.DUE, 9000),
      row('Kiran Fund', RECEIPT_STATUS.PARTIAL, 900, 100),
    ];
    expect(lateDonors(rows)).toEqual([
      { donor: 'Mehta Foundation', amount: 500, count: 1 },
      { donor: 'Asha Trust', amount: 150, count: 2 },
    ]);
    expect(lateDonors(rows, 1)).toHaveLength(1);
  });
});
