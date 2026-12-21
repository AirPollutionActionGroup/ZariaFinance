import { describe, expect, it } from 'vitest';
import { parseTallyAmount, parseTallyDate, readTallyCsv, voucherKind } from './tallyParser.js';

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
