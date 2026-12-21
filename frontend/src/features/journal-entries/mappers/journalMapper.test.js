import { describe, expect, it } from 'vitest';
import { fromStoredEntry, snapshot, toStoredEntry } from './journalMapper.js';
import { emptyJournalForm } from '../lib/validateJournal.js';

const options = {
  payeeOptions: [{ value: 'V1', name: 'Apex Solar', label: 'Apex Solar (VEN-1)' }],
  groupOptions: [{ value: 3, label: 'Admin expenses' }],
  donorOptions: [{ value: 7, label: 'Greenline' }],
  fundOptions: [{ value: 9, label: 'FP-9 · CSR 2026' }],
};

describe('journalMapper', () => {
  it('snapshots an option as { id, name }, preferring name over label', () => {
    expect(snapshot(options.payeeOptions, 'V1')).toEqual({ id: 'V1', name: 'Apex Solar' });
    expect(snapshot(options.groupOptions, 3)).toEqual({ id: 3, name: 'Admin expenses' });
    expect(snapshot(options.groupOptions, 99)).toBeNull();
  });

  it('turns the form into the stored entry with all 12 fields', () => {
    const form = {
      ...emptyJournalForm('2026-12-09'),
      book: 'FC',
      line: { id: 'BL-01', line: 'Rent' },
      amount: '1500.5',
      donorId: 7,
      fundId: 9,
      payeeId: 'V1',
      groupId: 3,
      tallyVoucherNo: ' 118 ',
      tallyVoucherType: 'Journal',
      remarks: ' Q2 rent ',
    };
    const attachment = { name: 'bill.pdf', type: 'application/pdf', size: 10, dataUrl: 'data:application/pdf;base64,AA==' };
    expect(toStoredEntry(form, options, attachment)).toEqual({
      date: '2026-12-09',
      book: 'FC',
      outflowLineId: 'BL-01',
      lineDescription: 'Rent',
      amount: 1500.5,
      overBudgetReason: null,
      donor: { id: 7, name: 'Greenline' },
      fundProfile: { id: 9, name: 'FP-9 · CSR 2026' },
      payeeCategory: 'VENDOR',
      payee: { id: 'V1', name: 'Apex Solar' },
      group: { id: 3, name: 'Admin expenses' },
      tallyVoucherNo: '118',
      tallyVoucherType: 'Journal',
      remarks: 'Q2 rent',
      attachment,
    });
  });

  it('reads the stored amount as a number', () => {
    expect(fromStoredEntry({ id: 'JE-2026-001', amount: '250' }).amount).toBe(250);
    expect(fromStoredEntry({ id: 'JE-2026-001' }).amount).toBe(0);
  });
});

describe('journalMapper over-budget reason', () => {
  const reasonOptions = [{ value: '4', label: 'Price rise' }];
  const form = { ...emptyJournalForm('2026-12-10'), line: { id: 'L1', line: 'Rent' }, amount: '900', reasonId: '4' };

  it('keeps the reason as { id, name } when the entry is over budget', () => {
    expect(toStoredEntry(form, { reasonOptions, overBudget: true }).overBudgetReason).toEqual({ id: '4', name: 'Price rise' });
  });

  it('drops a stale reason when the entry is within budget', () => {
    expect(toStoredEntry(form, { reasonOptions, overBudget: false }).overBudgetReason).toBeNull();
  });
});
