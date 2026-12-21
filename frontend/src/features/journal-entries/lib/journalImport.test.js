import { describe, expect, it } from 'vitest';
import { checkJournalImport, fundIdsInRows, parseImportAmount, parseImportDate, readImportFile, templateCsv } from './journalImport.js';

const masters = {
  lines: [
    { id: 'BUD-2026-001-BL01-Q1', line: 'Salaries', book: 'LC' },
    { id: 'BUD-2026-002-BL01-Q1', line: 'Travel', book: 'FC' },
  ],
  employees: [
    { id: 11, empId: 'EMP-001', name: 'Asha Rao', status: 'Active' },
    { id: 12, empId: 'EMP-002', name: 'Old Hand', status: 'Exited' },
  ],
  vendors: [{ id: 'v1', vendorCode: 'VEN-001', legalName: 'Apex Solar', status: 'Active' }],
  groups: [
    { id: 3, name: 'Balance Sheet', status: 'ACTIVE' },
    { id: 4, name: 'Retired group', status: 'INACTIVE' },
  ],
  donors: [{ id: 7, donorCode: 'DNR-CD-001', donorName: 'Greenline', contributionType: 'LC', book: 'LC' }],
  funds: [{ profileId: 9, profileCode: 'FP-2026-001', donorId: 7, donorName: 'Greenline', title: 'CSR 2026' }],
};

const row = (n, over = {}) => ({
  rowNumber: n,
  tallyVoucherNo: null,
  tallyVoucherType: null,
  date: '2026-11-20',
  book: null,
  outflowLineId: 'BUD-2026-001-BL01-Q1',
  amountInr: '1,500',
  donorCode: null,
  fundProfileCode: null,
  payeeCategory: 'Vendor',
  payeeCode: 'VEN-001',
  paymentGroup: 'balance sheet',
  remarks: null,
  ...over,
});

describe('parsers', () => {
  it('reads ISO and day-first dates, rejecting impossible ones', () => {
    expect(parseImportDate('2026-11-20')).toBe('2026-11-20');
    expect(parseImportDate('5-1-2026')).toBe('2026-01-05');
    expect(parseImportDate('20/11/2026')).toBe('2026-11-20');
    expect(parseImportDate('31-02-2026')).toBeNull();
    expect(parseImportDate('Nov 20')).toBeNull();
  });

  it('reads amounts with commas and the rupee sign', () => {
    expect(parseImportAmount('₹ 25,000.50')).toBe(25000.5);
    expect(parseImportAmount('')).toBeNaN();
  });

  it('reads its own template back', () => {
    const { rows, error } = readImportFile(templateCsv());
    expect(error).toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ rowNumber: 2, tallyVoucherNo: 'JV-118', outflowLineId: 'BUD-2026-001-BL01-Q3' });
  });
});

describe('checkJournalImport', () => {
  it('turns a good row into the stored entry, taking the book from the line', () => {
    const { rows, toCreate } = checkJournalImport([row(2)], masters, [], { dryRun: false });
    expect(rows[0]).toMatchObject({ status: 'READY', book: 'LC', amount: 1500, lineName: 'Salaries', payeeName: 'Apex Solar' });
    expect(toCreate[0].entry).toMatchObject({
      date: '2026-11-20',
      book: 'LC',
      outflowLineId: 'BUD-2026-001-BL01-Q1',
      lineDescription: 'Salaries',
      amount: 1500,
      payeeCategory: 'VENDOR',
      payee: { id: 'v1', name: 'Apex Solar' },
      group: { id: 3, name: 'Balance Sheet' },
      donor: null,
      fundProfile: null,
      attachment: null,
    });
  });

  it('collects every problem on a row', () => {
    const [r] = checkJournalImport(
      [
        row(2, {
          date: '31-02-2026',
          outflowLineId: 'NOPE',
          amountInr: '-4',
          payeeCategory: 'Donor',
          paymentGroup: 'Retired group',
          tallyVoucherType: 'Journal',
        }),
      ],
      masters,
    ).rows;
    expect(r.status).toBe('ERROR');
    expect(r.errors).toEqual([
      'tally_voucher_no is required when tally_voucher_type is given',
      'date "31-02-2026" isn\'t a date — use YYYY-MM-DD or DD-MM-YYYY',
      'outflow_line_id "NOPE" is not an outflow line',
      'amount_inr "-4" must be a number above zero',
      'payee_category "Donor" must be Employee or Vendor',
      'payment_group "Retired group" is not an active payment group',
    ]);
  });

  it('checks payees, donors and funds against each other', () => {
    const check = (over) => checkJournalImport([row(2, over)], masters).rows[0];
    expect(check({ payeeCategory: 'Employee', payeeCode: 'EMP-002' }).errors).toEqual(["Old Hand is Exited and can't be paid"]);
    expect(check({ donorCode: 'DNR-CD-001' }).errors).toEqual(['fund_profile_code is required when donor_code is given']);
    // A fund alone brings its donor.
    expect(check({ fundProfileCode: 'FP-2026-001' })).toMatchObject({ status: 'READY', donorName: 'Greenline', fundProfileCode: 'FP-2026-001' });
    // An LC donor can't go on an FC line.
    expect(check({ outflowLineId: 'BUD-2026-002-BL01-Q1', fundProfileCode: 'FP-2026-001' }).errors).toEqual(['Greenline is on the LC book, not FC']);
  });

  it('flags possible duplicates as warnings and leaves them unticked on import', () => {
    const existing = [{ id: 'JE-2026-001', status: 'POSTED', date: '2026-11-20', outflowLineId: 'BUD-2026-001-BL01-Q1', amount: 1500 }];
    const rows = [row(2), row(3, { amountInr: '99', tallyVoucherNo: 'JV-1' }), row(4, { amountInr: '77', tallyVoucherNo: 'jv-1' })];
    const res = checkJournalImport(rows, masters, existing, { dryRun: false });
    expect(res.rows.map((r) => r.status)).toEqual(['SKIPPED', 'READY', 'SKIPPED']);
    expect(res.rows[0].warnings[0]).toMatch(/JE-2026-001 has the same date/);
    expect(res.rows[2].warnings[0]).toMatch(/also on row 3/);
    expect(res.toCreate.map((c) => c.rowNumber)).toEqual([3]);
    // Ticked by the user, a duplicate is imported after all.
    expect(checkJournalImport(rows, masters, existing, { dryRun: false, selected: [2, 3] }).toCreate.map((c) => c.rowNumber)).toEqual([2, 3]);
  });

  it('ignores cancelled entries when looking for duplicates, and saves nothing on a dry run', () => {
    const existing = [{ id: 'JE-2026-001', status: 'CANCELLED', date: '2026-11-20', outflowLineId: 'BUD-2026-001-BL01-Q1', amount: 1500 }];
    const res = checkJournalImport([row(2)], masters, existing, { dryRun: true });
    expect(res.rows[0].status).toBe('READY');
    expect(res.toCreate).toEqual([]);
  });
});

describe('over_budget_reason', () => {
  // Salaries has ₹10,000 budgeted and ₹6,000 already debited, so ₹4,000 is left.
  const budgeted = {
    ...masters,
    lines: [{ ...masters.lines[0], expectedAmount: 10000, actualAmount: 0 }, masters.lines[1]],
    debitTotals: { 'BUD-2026-001-BL01-Q1': 6000 },
    mappedCodes: new Set(),
    reasons: [{ id: 4, name: 'Price rise' }],
  };

  it('needs a reason only when the row takes the line over budget', () => {
    expect(checkJournalImport([row(2, { amountInr: '4000' })], budgeted).rows[0].status).toBe('READY');
    const over = checkJournalImport([row(2, { amountInr: '4500' })], budgeted).rows[0];
    expect(over.status).toBe('ERROR');
    expect(over.errors[0]).toBe('Takes BUD-2026-001-BL01-Q1 over budget by ₹500 — only ₹4,000 is left — over_budget_reason is required');
  });

  it('says how much entries waiting and rows above take off what is left', () => {
    const waiting = [{ id: 'JE-2026-009', status: 'POSTED', outflowLineId: 'BUD-2026-001-BL01-Q1', amount: 1000 }];
    const res = checkJournalImport([row(2, { amountInr: '2000' }), row(3, { amountInr: '2000' })], budgeted, waiting).rows[1];
    expect(res.errors[0]).toBe(
      'Takes BUD-2026-001-BL01-Q1 over budget by ₹1,000 — only ₹1,000 is left (₹4,000 after debit notes, less ₹1,000 on entries waiting for a debit note and ₹2,000 on rows above in this file) — over_budget_reason is required',
    );
  });

  it('keeps a matching reason on an over-budget row, and drops it within budget', () => {
    const { rows, toCreate } = checkJournalImport(
      [
        row(2, { amountInr: '4500', overBudgetReason: 'price RISE' }),
        row(3, { amountInr: '100', overBudgetReason: 'Price rise', outflowLineId: 'BUD-2026-002-BL01-Q1' }),
      ],
      budgeted,
      [],
      { dryRun: false },
    );
    expect(rows[0].reason).toBe('Price rise');
    expect(toCreate[0].entry.overBudgetReason).toEqual({ id: '4', name: 'Price rise' });
    // The second line has no budget figure, so its reason isn't checked and is kept as given.
    expect(toCreate[1].entry.overBudgetReason).toEqual({ id: '4', name: 'Price rise' });
  });

  it('drops the reason when the row is within budget', () => {
    const { toCreate } = checkJournalImport([row(2, { amountInr: '100', overBudgetReason: 'Price rise' })], budgeted, [], { dryRun: false });
    expect(toCreate[0].entry.overBudgetReason).toBeNull();
  });

  it('rejects a reason that is not an active one', () => {
    const res = checkJournalImport([row(2, { amountInr: '4500', overBudgetReason: 'Because' })], budgeted).rows[0];
    expect(res.errors[0]).toMatch(/not an active over-budget reason — use one of: Price rise/);
  });

  it('counts rows above in the file and pending journal entries against the budget', () => {
    const twoRows = checkJournalImport([row(2, { amountInr: '3000' }), row(3, { amountInr: '1500', date: '2026-11-21' })], budgeted).rows;
    expect(twoRows.map((r) => r.status)).toEqual(['READY', 'ERROR']);
    const pending = [{ id: 'JE-2026-001', status: 'POSTED', outflowLineId: 'BUD-2026-001-BL01-Q1', amount: 3500, date: '2026-11-01' }];
    expect(checkJournalImport([row(2, { amountInr: '1000' })], budgeted, pending).rows[0].status).toBe('ERROR');
    // Once a debit note maps that entry, it no longer counts as pending.
    expect(checkJournalImport([row(2, { amountInr: '1000' })], { ...budgeted, mappedCodes: new Set(['JE-2026-001']) }, pending).rows[0].status).toBe('READY');
  });
});

describe('fund balance', () => {
  // FP-2026-001 has ₹5,000 available (received − debit notes).
  const funded = { ...masters, mappedCodes: new Set(), fundAvailable: new Map([['9', { available: 5000, grantLeft: null }]]) };
  const onFund = (n, amount, over = {}) => row(n, { fundProfileCode: 'FP-2026-001', amountInr: amount, date: `2026-11-${10 + n}`, ...over });

  it('finds the funds the file names', () => {
    expect(fundIdsInRows([onFund(2, '1'), onFund(3, '1'), row(4), row(5, { fundProfileCode: 'FP-NOPE' })], masters.funds)).toEqual([9]);
  });

  it('warns (but still imports) a row for more than the fund has available', () => {
    expect(checkJournalImport([onFund(2, '5000')], funded).rows[0].status).toBe('READY');
    const { rows, toCreate } = checkJournalImport([onFund(2, '5001')], funded, [], { dryRun: false });
    expect(rows[0].status).toBe('WARNING');
    expect(rows[0].warnings[0]).toMatch(/^FP-2026-001 has only ₹5,000 of the money received — ₹1 short/);
    expect(toCreate).toHaveLength(1);
    const empty = checkJournalImport([onFund(2, '1')], { ...funded, fundAvailable: new Map([['9', { available: 0, grantLeft: null }]]) }).rows[0];
    expect(empty.warnings[0]).toMatch(/^FP-2026-001 has nothing left of the money received — ₹1 short/);
  });

  it('counts rows above in the file and pending entries on the fund', () => {
    expect(checkJournalImport([onFund(2, '3000'), onFund(3, '2500')], funded).rows.map((r) => r.status)).toEqual(['READY', 'WARNING']);
    const pending = [{ id: 'JE-2026-001', status: 'POSTED', outflowLineId: 'BUD-2026-001-BL01-Q1', fundProfile: { id: 9 }, amount: 4000, date: '2026-11-01' }];
    expect(checkJournalImport([onFund(2, '1500')], funded, pending).rows[0].warnings[0]).toMatch(/only ₹1,000 of the money received/);
    expect(checkJournalImport([onFund(2, '1500')], { ...funded, mappedCodes: new Set(['JE-2026-001']) }, pending).rows[0].status).toBe('READY');
  });

  it("doesn't check rows without a fund, or funds with no balance loaded", () => {
    expect(checkJournalImport([row(2, { amountInr: '9999' })], funded).rows[0].status).toBe('READY');
    expect(checkJournalImport([onFund(2, '9999')], masters).rows[0].status).toBe('READY');
  });

  it('rejects a row for more than is left of the grant', () => {
    const granted = { ...funded, fundAvailable: new Map([['9', { available: 1000, grantLeft: 6000, grantTotal: 10000 }]]) };
    expect(checkJournalImport([onFund(2, '6000')], granted).rows[0].status).toBe('WARNING');
    const res = checkJournalImport([onFund(2, '6001')], granted).rows[0];
    expect(res.status).toBe('ERROR');
    expect(res.errors).toEqual(['More than the FP-2026-001 grant — only ₹6,000 of ₹10,000 is left']);
    expect(checkJournalImport([onFund(2, '4000'), onFund(3, '2500')], granted).rows.map((r) => r.status)).toEqual(['WARNING', 'ERROR']);
  });

  it('reports the grant and the line budget together', () => {
    const both = {
      ...funded,
      lines: [{ ...masters.lines[0], expectedAmount: 10000, actualAmount: 0 }, masters.lines[1]],
      debitTotals: {},
      reasons: [],
      fundAvailable: new Map([['9', { available: 1000, grantLeft: 6000, grantTotal: 10000 }]]),
    };
    const res = checkJournalImport([onFund(2, '20000')], both).rows[0];
    expect(res.errors).toEqual([
      'More than the FP-2026-001 grant — only ₹6,000 of ₹10,000 is left',
      'Takes BUD-2026-001-BL01-Q1 over budget by ₹10,000 — only ₹10,000 is left — over_budget_reason is required',
    ]);
  });
});

describe('one book per file', () => {
  it('only flags a row on a different book from the first row — it is still imported', () => {
    const { rows, toCreate } = checkJournalImport([row(2), row(3, { outflowLineId: 'BUD-2026-002-BL01-Q1' }), row(4, { amountInr: '700' })], masters, [], {
      dryRun: false,
    });
    expect(rows.map((r) => r.status)).toEqual(['READY', 'WARNING', 'READY']);
    expect(rows[1].warnings).toEqual([
      'Book: this row is FC, but the file is LC (from row 2) — import one book at a time: put FC rows in their own file, or use LC if that was meant',
    ]);
    expect(rows[1].book).toBe('FC');
    expect(toCreate.map((c) => c.rowNumber)).toEqual([2, 3, 4]);
  });
});
