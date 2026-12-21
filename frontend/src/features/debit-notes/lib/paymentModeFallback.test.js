import { describe, expect, it } from 'vitest';
import { explainMissingPaidVia, fillBlankPaidVia, hasBlankPaidVia, MISSING_MODE_MESSAGE, notSpecifiedMode } from './paymentModeFallback.js';

describe('payment mode fallback', () => {
  it('finds only an active "Not specified" mode', () => {
    expect(notSpecifiedMode([{ id: 1, name: 'NEFT', status: 'ACTIVE' }])).toBeNull();
    expect(notSpecifiedMode([{ id: 2, name: 'not specified ', status: 'INACTIVE' }])).toBeNull();
    expect(notSpecifiedMode([{ id: 3, name: 'Not Specified', status: 'ACTIVE' }])).toMatchObject({ id: 3 });
  });

  it('fills blank paid_via only', () => {
    const rows = [{ rowNumber: 2, paidVia: 'NEFT' }, { rowNumber: 3, paidVia: '  ' }, { rowNumber: 4 }];
    expect(hasBlankPaidVia(rows)).toBe(true);
    expect(hasBlankPaidVia([rows[0]])).toBe(false);
    expect(fillBlankPaidVia(rows, 'Not specified').map((r) => r.paidVia)).toEqual(['NEFT', 'Not specified', 'Not specified']);
  });

  it("rewords the server's paid_via is required error", () => {
    const res = explainMissingPaidVia({ rows: [{ errors: ['paid_via is required (a payment mode, e.g. NEFT)', 'other'] }, { errors: [] }] });
    expect(res.rows[0].errors).toEqual([MISSING_MODE_MESSAGE, 'other']);
    expect(res.rows[1].errors).toEqual([]);
  });
});
