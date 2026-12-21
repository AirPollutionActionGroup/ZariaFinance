import { describe, expect, it } from 'vitest';
import { errorReportCsv, readImportFile, rowsToCsv, templateCsv } from './debitNoteImport.js';

describe('debit note import file', () => {
  it('template starts with the Tally columns and reads back into rows', () => {
    expect(templateCsv().split('\r\n')[0]).toMatch(/^tally_voucher_no,tally_voucher_type,date,book,journal_entries,amount_inr,paid_via,bank_account,payment_group,ledger,remarks$/);
    const { rows, error } = readImportFile(templateCsv());
    expect(error).toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ rowNumber: 2, tallyVoucherNo: '118', journalEntries: 'JE-2026-001; JE-2026-004', book: null });
    expect(rows[1]).toMatchObject({ tallyVoucherNo: '119', tallyVoucherType: 'Journal', journalEntries: null });
  });

  it('needs only date and payment_group — the rest can come from journal entries', () => {
    expect(readImportFile('date,amount_inr\n2026-11-20,10\n').error).toMatch(/Missing column: payment_group/);
    expect(readImportFile('date,journal_entries,payment_group\n2026-11-20,JE-2026-001,G\n').error).toBeNull();
  });

  it("reads Tally's own voucher column names", () => {
    const head = 'Vch No.,Vch Type,date,amount_inr,paid_via,payment_group';
    const { rows } = readImportFile(`${head}\n118,Payment,2026-11-20,10,NEFT,G\n`);
    expect(rows[0]).toMatchObject({ tallyVoucherNo: '118', tallyVoucherType: 'Payment' });
  });

  it('edited file and error report keep the template layout', () => {
    const { rows } = readImportFile(templateCsv());
    expect(readImportFile(rowsToCsv(rows)).rows).toEqual(rows);
    const report = errorReportCsv([{ rowNumber: 3, status: 'ERROR', errors: ['journal_entries: JE-2026-099 is not a journal entry'] }], rows);
    expect(report.split('\r\n')[0]).toMatch(/^row,tally_voucher_no,.*,errors$/);
    expect(report).toContain('JE-2026-099 is not a journal entry');
  });
});
