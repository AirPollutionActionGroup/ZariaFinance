/**
 * The Tally Day Book chosen on the Tally Import page, shared by its journal, payment,
 * receipt and contra imports so the file is chosen once. Kept in memory for this visit
 * only (a reload asks for it again); the vouchers themselves are saved as usual.
 */
import { parseCsv } from '../../../lib/import/csv.js';
import { readXlsx } from './xlsxReader.js';
import { journalTallyType, ledgerKey, readDayBook } from './tallyJournalImport.js';
import { contraTallyType, paymentTallyType } from './tallyPaymentImport.js';
import { receiptTallyType } from './tallyReceiptImport.js';
import { VOUCHER_STATUS } from './voucherStore.js';

/** Tally's voucher type → the type it is for each import ('Bank Payment' → 'Bank Payment'), or null. */
export const TALLY_TYPE_OF = { journal: journalTallyType, payment: paymentTallyType, receipt: receiptTallyType, contra: contraTallyType };

/** The import order: journals first, so payments can be linked to the journals they pay. */
export const IMPORT_ORDER = ['journal', 'payment', 'receipt', 'contra'];

let remembered = null; // { name, dayBook }

/** Read a Day Book file (.xlsx / .csv) → { name, dayBook }. Throws with a readable message. */
export async function readDayBookFile(picked) {
  const table = /\.csv$/i.test(picked.name) ? parseCsv(await picked.text()) : await readXlsx(await picked.arrayBuffer());
  const dayBook = readDayBook(table);
  if (dayBook.error) throw new Error(dayBook.error);
  return { name: picked.name, dayBook };
}

/** Keep (or with null, forget) the Day Book for the other imports of this visit. */
export function rememberDayBook(file) {
  remembered = file;
}

/** The Day Book chosen earlier in this visit, or null. */
export function rememberedDayBook() {
  return remembered;
}

/**
 * Per voucher type: how many the Day Book has and how many of them are already imported
 * (same Tally Vch Type and Vch No on a voucher that isn't cancelled).
 * → { journal: { inFile, already }, payment: …, receipt: …, contra: … }
 */
export function dayBookCounts(dayBook, vouchers = []) {
  const taken = new Set(
    vouchers.filter((v) => v.status !== VOUCHER_STATUS.CANCELLED && v.tallyVoucherNo).map((v) => `${v.type}|${ledgerKey(v.tallyVoucherType)}|${ledgerKey(v.tallyVoucherNo)}`),
  );
  return Object.fromEntries(
    IMPORT_ORDER.map((type) => {
      const mine = dayBook.vouchers.filter((v) => TALLY_TYPE_OF[type](v.type));
      const already = mine.filter((v) => v.number && taken.has(`${type}|${ledgerKey(TALLY_TYPE_OF[type](v.type))}|${ledgerKey(v.number)}`)).length;
      return [type, { inFile: mine.length, already }];
    }),
  );
}
