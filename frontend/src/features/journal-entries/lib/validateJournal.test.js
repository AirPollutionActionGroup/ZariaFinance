import { describe, expect, it } from 'vitest';
import { attachmentError, emptyJournalForm, isValidJournal, missingFields, validateJournal } from './validateJournal.js';

const filled = {
  ...emptyJournalForm('2026-12-09'),
  line: { id: 'BL-01', line: 'Rent' },
  amount: '1500',
  payeeId: 'V1',
  groupId: 3,
};

describe('validateJournal', () => {
  it('accepts a form with every required field', () => {
    expect(isValidJournal(validateJournal(filled))).toBe(true);
  });

  it('lists the missing required fields in page order', () => {
    const errors = validateJournal(emptyJournalForm(''));
    expect(missingFields(errors)).toEqual(['Date', 'Outflow line', 'Amount', 'Payee', 'Group']);
  });

  it('needs an amount above zero', () => {
    expect(validateJournal({ ...filled, amount: '0' }).amount).toBeTruthy();
    expect(validateJournal({ ...filled, amount: '-5' }).amount).toBeTruthy();
    expect(validateJournal({ ...filled, amount: 'abc' }).amount).toBeTruthy();
  });

  it('needs a fund profile once a donor is picked, but neither is required', () => {
    expect(validateJournal({ ...filled, donorId: 7 }).fundId).toMatch(/fund profile/);
    expect(validateJournal({ ...filled, donorId: 7, fundId: 3 }).fundId).toBeNull();
  });

  it('needs the Tally voucher no. when a voucher type is given', () => {
    expect(validateJournal({ ...filled, tallyVoucherType: 'Journal' }).tallyVoucherNo).toBeTruthy();
    expect(validateJournal({ ...filled, tallyVoucherType: 'Journal', tallyVoucherNo: '118' }).tallyVoucherNo).toBeNull();
    expect(validateJournal({ ...filled, tallyVoucherNo: '118' }).tallyVoucherNo).toBeNull();
  });
});

describe('attachmentError', () => {
  it('takes small PDF, JPG and PNG files only', () => {
    expect(attachmentError(null)).toBeNull();
    expect(attachmentError({ name: 'bill.PDF', size: 100 * 1024 })).toBeNull();
    expect(attachmentError({ name: 'bill.docx', size: 1024 })).toMatch(/PDF, JPG or PNG/);
    expect(attachmentError({ name: 'bill.jpg', size: 600 * 1024 })).toMatch(/500 KB/);
  });
});

describe('validateJournal over budget', () => {
  it('asks for a reason only when the entry takes the line over budget', () => {
    expect(validateJournal(filled).reasonId).toBeNull();
    expect(validateJournal(filled, { overBudget: true }).reasonId).toBe('Over budget — select why');
    expect(validateJournal({ ...filled, reasonId: '4' }, { overBudget: true }).reasonId).toBeNull();
    expect(missingFields(validateJournal(filled, { overBudget: true }))).toEqual(['Over-budget reason']);
  });
});

describe('validateJournal grant total', () => {
  const withFund = { ...filled, donorId: 7, fundId: 12, amount: '5000' };
  it('blocks an amount above what is left of the grant', () => {
    expect(validateJournal(withFund, { grantLeft: 5000 }).amount).toBeNull();
    expect(validateJournal(withFund, { grantLeft: 4000, grantTotal: 10000, fundCode: 'FP-2026-001' }).amount).toBe(
      'More than the FP-2026-001 grant — only ₹4,000 of ₹10,000 is left',
    );
    expect(validateJournal(withFund, { grantLeft: 0, grantTotal: 10000, fundCode: 'FP-2026-001' }).amount).toMatch(
      /^Nothing is left of the FP-2026-001 grant \(₹10,000\)/,
    );
  });
  it('skips the check with no fund or no grant', () => {
    expect(validateJournal(withFund).amount).toBeNull();
    expect(validateJournal({ ...withFund, donorId: '', fundId: '' }, { grantLeft: 0 }).amount).toBeNull();
  });
});
