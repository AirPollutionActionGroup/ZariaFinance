import { describe, expect, it } from 'vitest';
import { getRowStatus } from './status.js';
import { lateBucket, lateCountText, toInflowView } from './inflowView.js';

const asAt = new Date('2026-12-29T00:00:00');
const tranche = (actualAmount, expectedDate = '2026-09-28') => ({ expectedAmount: 600, expectedDate, actualAmount });

describe('getRowStatus', () => {
  it('is Received once the expected amount (or more) has come in', () => {
    expect(getRowStatus(tranche(600), asAt)).toBe('Received');
    expect(getRowStatus(tranche(650), asAt)).toBe('Received');
  });

  it('is Part received when some, but not all, has come in', () => {
    expect(getRowStatus(tranche(500), asAt)).toBe('Part received');
    expect(getRowStatus(tranche(500, '2027-02-01'), asAt)).toBe('Part received');
  });

  it('goes Due → Pending → Overdue while nothing has come in', () => {
    expect(getRowStatus(tranche(null, '2027-01-10'), asAt)).toBe('Due');
    expect(getRowStatus(tranche(null, '2026-12-20'), asAt)).toBe('Pending');
    expect(getRowStatus(tranche(null, '2026-09-28'), asAt)).toBe('Overdue');
  });

  it('keeps counting days late on a part-received tranche, not on a received one', () => {
    expect(toInflowView(tranche(500), asAt)).toMatchObject({ status: 'Part received', received: 500, outstanding: 100 });
    expect(toInflowView(tranche(500), asAt).daysLate).toBeGreaterThan(90);
    expect(toInflowView(tranche(600), asAt)).toMatchObject({ status: 'Received', outstanding: 0, daysLate: 0 });
  });
});

describe('lateBucket', () => {
  const view = (actual, expectedDate) => toInflowView({ expectedAmount: 600, expectedDate, actualAmount: actual }, asAt);

  it('counts what is still owed on a part-received tranche as late, by the same 15-day line', () => {
    expect(lateBucket(view(500, '2026-09-28'))).toBe('overdue');
    expect(lateBucket(view(500, '2026-12-20'))).toBe('pending');
    expect(lateBucket(view(500, '2027-02-01'))).toBe(null);
    expect(lateBucket(view(600, '2026-09-28'))).toBe(null);
    expect(lateBucket(view(null, '2026-09-28'))).toBe('overdue');
  });

  it('names part-received tranches apart in the count', () => {
    expect(lateCountText([view(null, '2026-09-28'), view(null, '2026-10-01'), view(500, '2026-09-28')])).toBe('2 tranches · 1 part received');
    expect(lateCountText([view(null, '2026-09-28')])).toBe('1 tranche');
  });
});
