import { describe, expect, it } from 'vitest';
import { parseTallyAmount, parseTallyDate, readTallyCsv, voucherKind } from './tallyParser.js';
import { DEFAULT_BANK, convertVouchers } from './tallyConvert.js';
import { readImportFile as readDebitFile, rowsToCsv as debitCsv } from '../../debit-notes/lib/debitNoteImport.js';
import { readImportFile as readCreditFile, rowsToCsv as creditCsv } from '../../credit-notes/lib/creditNoteImport.js';

/** A Day Book export in Tally's detailed layout: title rows, one row per ledger, narration under the voucher. */
const DAY_BOOK = [
  'Zariya Foundation,,,,,',
  'Day Book,,,,,',
  '1-Nov-2026 to 30-Nov-2026,,,,,',
  ',,,,,',
  'Date,Particulars,Vch Type,Vch No.,Debit Amount,Credit Amount',
  '3-Nov-2026,Office Rent,Payment,118,"25,000.00",',
  ',TDS Payable,,,,"2,500.00"',
  ',HDFC Bank A/c 1412,,,,"22,500.00"',
  ',Being rent for November,,,,',
  '4-Nov-26,HDFC Bank A/c 1412,Receipt,45,"50,000.00",',
  ',Clean Air Trust,,,,"50,000.00"',
  ',Cash,Contra,46,"10,000.00",',
  '05/11/2026,Asha Rao,Payment,119,"3,200",',
  ',Cash,,,,"3,200"',
  ',Grand Total,,,"88,200.00","88,200.00"',
].join('\n');

const MAPPINGS = [
  { tallyName: 'office rent', kind: 'PAYMENT', payeeCategory: 'Vendor', payeeCode: 'VEN-001', paymentGroup: 'Income & Expenditure Heads', ledger: 'Rent', outflowLineId: 'BUD-2026-001-BL01-Q3' },
  { tallyName: 'TDS Payable', kind: 'BANK', ignored: true },
  { tallyName: 'HDFC Bank A/c 1412', kind: 'BANK', paidVia: 'NEFT', bankAccount: '1412' },
  { tallyName: 'Clean Air Trust', kind: 'RECEIPT', donorCode: 'DNR-CD-001', fundProfileCode: 'FP-2026-001', book: 'LC' },
];

describe('Tally values', () => {
  it('reads Tally dates', () => {
    expect(parseTallyDate('1-Apr-2026')).toBe('2026-04-01');
    expect(parseTallyDate('1-Apr-26')).toBe('2026-04-01');
    expect(parseTallyDate('15-Sept-2026')).toBe('2026-09-15');
    expect(parseTallyDate('01/04/2026')).toBe('2026-04-01');
    expect(parseTallyDate('2026-04-01')).toBe('2026-04-01');
    expect(parseTallyDate('46143')).toBe('2026-05-01');
    expect(parseTallyDate('31-02-2026')).toBeNull();
    expect(parseTallyDate('Particulars')).toBeNull();
  });

  it('reads Tally amounts', () => {
    expect(parseTallyAmount('1,23,456.50 Dr')).toEqual({ value: 123456.5, side: 'DR' });
    expect(parseTallyAmount('500 Cr')).toEqual({ value: 500, side: 'CR' });
    expect(parseTallyAmount('(500)')).toEqual({ value: 500, side: 'NEG' });
    expect(parseTallyAmount('-500')).toEqual({ value: 500, side: 'NEG' });
    expect(parseTallyAmount('₹ 1,000')).toEqual({ value: 1000, side: null });
    expect(parseTallyAmount('')).toBeNull();
    expect(parseTallyAmount('0.00')).toBeNull();
    expect(parseTallyAmount('abc')).toBeNull();
  });

  it('tells payments from receipts', () => {
    expect(voucherKind('Payment')).toBe('PAYMENT');
    expect(voucherKind('Bank Payment')).toBe('PAYMENT');
    expect(voucherKind('Receipt')).toBe('RECEIPT');
    expect(voucherKind('Contra')).toBe('OTHER');
    expect(voucherKind('Journal')).toBe('OTHER');
  });
});

describe('reading a Tally export', () => {
  it('finds the header below the title rows and groups lines into vouchers', () => {
    const { vouchers, ignoredRows, error } = readTallyCsv(DAY_BOOK);
    expect(error).toBeNull();
    expect(vouchers.map((v) => `${v.type} ${v.number}`)).toEqual(['Payment 118', 'Receipt 45', 'Contra 46', 'Payment 119']);
    expect(vouchers[0]).toMatchObject({ date: '2026-11-03', kind: 'PAYMENT', narration: 'Being rent for November' });
    expect(vouchers[0].lines).toEqual([
      expect.objectContaining({ ledger: 'Office Rent', dr: 25000, cr: 0 }),
      expect.objectContaining({ ledger: 'TDS Payable', dr: 0, cr: 2500 }),
      expect.objectContaining({ ledger: 'HDFC Bank A/c 1412', dr: 0, cr: 22500 }),
    ]);
    expect(vouchers[1].date).toBe('2026-11-04');
    expect(vouchers[2].date).toBe('2026-11-04'); // no date on the row → the one above
    expect(vouchers[3].date).toBe('2026-11-05');
    expect(ignoredRows).toEqual([expect.objectContaining({ reason: 'Total / balance row' })]);
  });

  it('needs the headings and a Vch Type column', () => {
    expect(readTallyCsv('a,b\n1,2\n').error).toMatch(/column headings/);
    expect(readTallyCsv('Date,Particulars,Debit\n1-Apr-2026,Rent,100\n').error).toMatch(/Vch Type/);
    expect(readTallyCsv('').error).toMatch(/empty/);
  });

  it('reads a register with an Amount column and Dr / Cr', () => {
    const { vouchers } = readTallyCsv(
      ['Date,Particulars,Voucher Type,Voucher No,Amount,Narration', '1-Apr-2026,Asha Rao,Payment,7,"1,000.00 Dr",Travel'].join('\n'),
    );
    expect(vouchers).toHaveLength(1);
    expect(vouchers[0]).toMatchObject({ number: '7', narration: 'Travel', lines: [expect.objectContaining({ ledger: 'Asha Rao', dr: 1000 })] });
  });
});

describe('converting vouchers to note import rows', () => {
  const { vouchers } = readTallyCsv(DAY_BOOK);

  it('makes a debit note per payment and a credit note per receipt from the mappings', () => {
    const out = convertVouchers(vouchers, MAPPINGS);
    expect(out.skipped).toEqual([expect.objectContaining({ reason: expect.stringMatching(/Contra/) })]);

    expect(out.debit).toHaveLength(2);
    const rent = out.debit[0];
    expect(rent.row).toMatchObject({
      rowNumber: 2,
      tallyVoucherNo: '118',
      tallyVoucherType: 'Payment',
      date: '2026-11-03',
      amountInr: '22500', // the bank amount — TDS is left out
      payeeCategory: 'Vendor',
      payeeCode: 'VEN-001',
      paymentGroup: 'Income & Expenditure Heads',
      ledger: 'Rent',
      outflowLineId: 'BUD-2026-001-BL01-Q3',
      paidVia: 'NEFT',
      bankAccount: '1412',
      remarks: 'Being rent for November',
    });
    expect(rent.missing).toEqual([]);
    expect(rent.warnings).toEqual([expect.stringMatching(/differs/)]);

    // Not mapped yet → its required fields are listed as missing.
    expect(out.debit[1].row).toMatchObject({ rowNumber: 3, tallyVoucherNo: '119', amountInr: '3200', payeeCode: null });
    // Debit notes take line and payee from the journal entry with the same Tally voucher, so only the group is missing.
    expect(out.debit[1].missing).toEqual(['payment_group']);

    expect(out.credit).toHaveLength(1);
    expect(out.credit[0].row).toMatchObject({
      rowNumber: 2,
      tallyVoucherNo: '45',
      book: 'LC',
      amountInr: '50000',
      receivedVia: 'NEFT',
      donorCode: 'DNR-CD-001',
      fundProfileCode: 'FP-2026-001',
    });
    expect(out.credit[0].missing).toEqual([]);

    const needed = Object.fromEntries(out.needed.map((n) => [`${n.kind} ${n.name}`, Boolean(n.mapping)]));
    expect(needed).toEqual({
      'PAYMENT Office Rent': true,
      'BANK TDS Payable': true,
      'BANK HDFC Bank A/c 1412': true,
      'RECEIPT Clean Air Trust': true,
      'PAYMENT Asha Rao': false,
      'BANK Cash': false,
    });
  });

  it('uses a cost centre mapping for the outflow line and the default bank for a one-row voucher', () => {
    const { vouchers: register } = readTallyCsv(
      ['Date,Particulars,Vch Type,Vch No.,Debit,Cost Centre', '1-Apr-2026,Asha Rao,Payment,7,1000,Field Delhi'].join('\n'),
    );
    const out = convertVouchers(register, [
      { tallyName: 'Asha Rao', kind: 'PAYMENT', payeeCategory: 'Employee', payeeCode: 'EMP-001', outflowLineId: 'BUD-X', paymentGroup: 'G' },
      { tallyName: 'Field Delhi', kind: 'COST_CENTRE', outflowLineId: 'BUD-2026-001-BL02-Q1' },
      { tallyName: DEFAULT_BANK, kind: 'BANK', paidVia: 'Cash' },
    ]);
    expect(out.debit[0].row).toMatchObject({ outflowLineId: 'BUD-2026-001-BL02-Q1', paidVia: 'Cash', amountInr: '1000' });
    expect(out.debit[0].missing).toEqual([]);
    expect(out.needed.map((n) => `${n.kind} ${n.name}`)).toEqual(['PAYMENT Asha Rao', `BANK ${DEFAULT_BANK}`, 'COST_CENTRE Field Delhi']);
  });

  it('warns when a payment debits more than one ledger', () => {
    const { vouchers: v } = readTallyCsv(
      ['Date,Particulars,Vch Type,Vch No.,Debit,Credit', '1-Apr-2026,Rent,Payment,9,800,', ',Electricity,,,200,', ',Bank,,,,1000'].join('\n'),
    );
    const out = convertVouchers(v, []);
    expect(out.debit[0].party).toBe('Rent');
    expect(out.debit[0].row.amountInr).toBe('1000');
    expect(out.debit[0].warnings[0]).toMatch(/2 ledgers debited — booked on Rent/);
  });

  it('a receipt can take its own donor fund, over the ledger mapping; without one it says so', () => {
    const noDonor = convertVouchers(vouchers, MAPPINGS.filter((m) => m.kind !== 'RECEIPT'));
    expect(noDonor.credit[0]).toMatchObject({ partyMapped: false, noDonor: true, overridden: false, missing: [] });
    expect(noDonor.credit[0].row.donorCode).toBeNull();

    const key = noDonor.credit[0].voucher.key;
    const own = convertVouchers(vouchers, MAPPINGS, {
      [key]: { donorCode: 'DNR-CD-005', fundProfileCode: 'FP-2026-024', trancheCode: 'FP-2026-024-T1', book: 'FC' },
    });
    expect(own.credit[0]).toMatchObject({ partyMapped: true, noDonor: false, overridden: true });
    expect(own.credit[0].row).toMatchObject({ donorCode: 'DNR-CD-005', fundProfileCode: 'FP-2026-024', trancheCode: 'FP-2026-024-T1', book: 'FC' });
    // The payment side isn't touched.
    expect(own.debit[0].partyMapped).toBe(true);
  });

  it('rows round-trip through the note import files', () => {
    const out = convertVouchers(vouchers, MAPPINGS);
    const debitRows = out.debit.map((e) => e.row);
    const creditRows = out.credit.map((e) => e.row);
    expect(readDebitFile(debitCsv(debitRows)).rows[0]).toMatchObject({ tallyVoucherNo: '118', tallyVoucherType: 'Payment', amountInr: '22500' });
    expect(readCreditFile(creditCsv(creditRows)).rows[0]).toMatchObject({ tallyVoucherNo: '45', donorCode: 'DNR-CD-001' });
  });
});
