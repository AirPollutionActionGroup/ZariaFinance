import { describe, expect, it } from 'vitest';
import { duplicateWarnings, fundShortMessage, grantLimitMessage } from './journalRules.js';

describe('journal rules', () => {
  it('words the grant limit the same for the form and the import', () => {
    expect(grantLimitMessage('FP-2026-001', 4000, 10000)).toBe('More than the FP-2026-001 grant — only ₹4,000 of ₹10,000 is left');
    expect(grantLimitMessage('FP-2026-001', 0, 10000)).toBe(
      'Nothing is left of the FP-2026-001 grant (₹10,000) — debit notes and entries waiting for one already use it all',
    );
    expect(fundShortMessage('FP-2026-001', 0, 500)).toMatch(/^FP-2026-001 has nothing left of the money received — ₹500 short/);
    expect(fundShortMessage('FP-2026-015', 0, 900, 0)).toBe(
      'Nothing received into FP-2026-015 yet — this entry is ₹900 more than it holds. It is imported; its debit note can be issued once money is received.',
    );
  });

  it('flags the same Tally voucher, or the same date + line + amount, on saved entries', () => {
    const saved = [
      { id: 'JE-1', status: 'POSTED', date: '2026-12-01', outflowLineId: 'L1', amount: 100, tallyVoucherNo: '118', tallyVoucherType: 'Journal' },
      { id: 'JE-2', status: 'CANCELLED', date: '2026-12-02', outflowLineId: 'L1', amount: 200 },
    ];
    expect(duplicateWarnings({ date: '2026-12-05', outflowLineId: 'L1', amount: 50, tallyVoucherNo: ' 118', tallyVoucherType: 'journal' }, saved)).toEqual([
      'Possible duplicate: Tally voucher journal 118 is already on JE-1',
    ]);
    expect(duplicateWarnings({ date: '2026-12-01', outflowLineId: 'l1', amount: 100 }, saved)).toEqual([
      'Possible duplicate: JE-1 has the same date, outflow line and amount',
    ]);
    // Cancelled entries and the entry being edited don't count.
    expect(duplicateWarnings({ date: '2026-12-02', outflowLineId: 'L1', amount: 200 }, saved)).toEqual([]);
    expect(
      duplicateWarnings({ date: '2026-12-01', outflowLineId: 'L1', amount: 100, tallyVoucherNo: '118', tallyVoucherType: 'Journal' }, saved, 'JE-1'),
    ).toEqual([]);
  });
});
