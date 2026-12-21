import { describe, expect, it } from 'vitest';
import { columnLabel, messageField } from './CsvImportPage.jsx';

const columns = [
  { header: 'tally_voucher_no', field: 'tallyVoucherNo' },
  { header: 'tally_voucher_type', field: 'tallyVoucherType' },
  { header: 'date', field: 'date' },
  { header: 'outflow_line_id', field: 'outflowLineId' },
  { header: 'amount_inr', field: 'amountInr' },
  { header: 'over_budget_reason', field: 'overBudgetReason' },
  { header: 'payee_code', field: 'payeeCode' },
];

describe('row editor helpers', () => {
  it('turns column names into plain labels', () => {
    expect(columnLabel(columns[0])).toBe('Tally voucher no.');
    expect(columnLabel(columns[3])).toBe('Outflow line ID');
    expect(columnLabel(columns[4])).toBe('Amount (₹)');
    expect(columnLabel({ header: 'x_y', label: 'Custom' })).toBe('Custom');
  });

  it('finds the field a message is about', () => {
    expect(messageField('payee_code "VEN-9" is not a vendor code', columns)).toBe('payeeCode');
    expect(messageField('tally_voucher_no is required when tally_voucher_type is given', columns)).toBe('tallyVoucherNo');
    expect(
      messageField(
        'Takes BUD-1 over budget by ₹50 — only ₹100 is left (₹300 after debit notes, less ₹200 on entries waiting for a debit note) — over_budget_reason is required',
        columns,
      ),
    ).toBe('overBudgetReason');
    expect(messageField('Something about the whole row', columns)).toBeNull();
    expect(messageField('More than the FP-1 grant', columns, (m) => (/grant/.test(m) ? 'amountInr' : null))).toBe('amountInr');
  });
});
