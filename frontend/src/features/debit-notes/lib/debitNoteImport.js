/**
 * Debit note CSV import — its columns and template. Reading, the error report
 * and the edited file come from the shared CSV import helpers.
 */
import * as csvImport from '../../../lib/import/csvImport.js';

/**
 * Template columns, in order, with the request field each one fills — the New Debit Note form's fields:
 * Tally voucher, date, book, journal entries, payment. Outflow line, payee, donor, fund, over-budget reason
 * and reference come from the row's journal entries (see journalLink.js).
 */
export const IMPORT_COLUMNS = [
  ...csvImport.TALLY_COLUMNS,
  { header: 'date', field: 'date', required: true, hint: 'YYYY-MM-DD or DD-MM-YYYY' },
  { header: 'book', field: 'book', hint: 'LC or FC — blank uses the journal entries’ book', options: ['LC', 'FC'] },
  {
    header: 'journal_entries',
    field: 'journalEntries',
    hint: 'Journal entry codes, e.g. JE-2026-001; JE-2026-004 — blank: the journal entry with this Tally voucher no.',
  },
  { header: 'amount_inr', field: 'amountInr', hint: 'Amount paid, in ₹ — blank: the journal entries’ total' },
  { header: 'paid_via', field: 'paidVia', hint: 'Payment mode name, e.g. NEFT — leave blank for "Not specified"' },
  { header: 'bank_account', field: 'bankAccount', hint: 'Account number, or its last 4 digits — an account of the note’s book' },
  { header: 'payment_group', field: 'paymentGroup', required: true, hint: 'Payment group name, e.g. Income & Expenditure Heads' },
  { header: 'ledger', field: 'ledger', hint: 'Ledger name under that group' },
  { header: 'remarks', field: 'remarks', hint: '' },
];

/** The template file: the header row plus two example rows (one naming its journal entries, one found by Tally voucher). */
export function templateCsv() {
  return csvImport.templateCsv(IMPORT_COLUMNS, [
    {
      tallyVoucherNo: '118',
      tallyVoucherType: 'Payment',
      date: '2026-11-20',
      journalEntries: 'JE-2026-001; JE-2026-004',
      paidVia: 'NEFT',
      bankAccount: '1412',
      paymentGroup: 'Income & Expenditure Heads',
      remarks: 'Solar panel installation',
    },
    {
      tallyVoucherNo: '119',
      tallyVoucherType: 'Journal',
      date: '2026-11-21',
      paidVia: 'NEFT',
      paymentGroup: 'Income & Expenditure Heads',
      remarks: 'Pays the journal entry with Tally voucher Journal 119',
    },
  ]);
}

export const readImportFile = (text) => csvImport.readImportFile(text, IMPORT_COLUMNS);
export const errorReportCsv = (results, sourceRows) => csvImport.errorReportCsv(IMPORT_COLUMNS, results, sourceRows);
export const rowsToCsv = (rows) => csvImport.rowsToCsv(IMPORT_COLUMNS, rows);
