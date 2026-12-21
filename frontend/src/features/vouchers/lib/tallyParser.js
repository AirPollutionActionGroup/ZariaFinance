/**
 * Reads a Tally export (Day Book, Payment / Receipt Register, Ledger vouchers —
 * as CSV or Excel) into vouchers. Pure functions, no React.
 *
 * Tally's exports differ by report and settings, so the reader is forgiving:
 *  - title rows above the header (company name, report name, period) are skipped;
 *  - the header row is found by its names ("Date", "Particulars", "Vch Type",
 *    "Vch No.", "Debit", "Credit" …, in any case);
 *  - a voucher may run over several rows — rows with no date / voucher no.
 *    belong to the voucher above (its other ledgers, its narration);
 *  - amounts like "1,23,456.00 Dr", "(500)", "₹ 1,000" and dates like
 *    "1-Apr-2026", "1-Apr-26", "01/04/2026", "2026-04-01" or an Excel date number;
 *  - total / opening / closing balance rows are dropped.
 */
import { parseCsv } from '../../../lib/import/csv.js';

export const MAX_TALLY_VOUCHERS = 500;

const norm = (h) =>
  String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Header names each column may have, after norm(). */
const COLUMN_NAMES = {
  date: ['date', 'voucher_date', 'vch_date', 'txn_date', 'transaction_date'],
  particulars: ['particulars', 'ledger', 'ledger_name', 'account', 'account_name', 'party', 'party_name', 'party_ledger', 'name'],
  vchType: ['vch_type', 'voucher_type', 'vouchertype', 'type', 'voucher_type_name'],
  vchNo: ['vch_no', 'voucher_no', 'voucher_number', 'vch_number', 'vchno', 'voucherno', 'no'],
  debit: ['debit', 'debit_amount', 'dr', 'dr_amount', 'debit_amt', 'debit_inr', 'withdrawal', 'withdrawals', 'payment'],
  credit: ['credit', 'credit_amount', 'cr', 'cr_amount', 'credit_amt', 'credit_inr', 'deposit', 'deposits', 'receipt'],
  amount: ['amount', 'amount_inr', 'value', 'net_amount'],
  narration: ['narration', 'remarks', 'remark', 'description'],
  costCentre: ['cost_centre', 'cost_center', 'cost_centre_name', 'cost_center_name', 'cost_category'],
  reference: ['reference', 'reference_no', 'ref', 'ref_no', 'bill_no', 'bill_ref', 'cheque_no', 'chq_no', 'instrument_no', 'inst_no', 'utr', 'utr_no'],
};

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const validDate = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** Tally / Excel date text → 'YYYY-MM-DD', or null when it isn't a date. Day comes before month (Indian order). */
export function parseTallyDate(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{1,2})[-/.\s]([A-Za-z]{3,9})[-/.\s,]*(\d{2}|\d{4})$/);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase().slice(0, m[2].toLowerCase().startsWith('sept') ? 4 : 3)];
    const [y, d] = [fullYear(Number(m[3])), Number(m[1])];
    return mo && validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    const [y, mo, d] = [fullYear(Number(m[3])), Number(m[2]), Number(m[1])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  // An Excel date number (days since 1899-12-30), e.g. 46143 = 2026-05-01.
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n > 20000 && n < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
      return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    }
  }
  return null;
}

/**
 * "1,23,456.50 Dr" → { value: 123456.5, side: 'DR' }; "(500)" / "-500" → { value: 500, side: 'NEG' };
 * "500" → { value: 500, side: null }; blank or text → null.
 */
export function parseTallyAmount(value) {
  let s = String(value ?? '').trim();
  if (!s) return null;
  let side = null;
  const suffix = s.match(/\s*\b(dr|cr)\.?$/i) || s.match(/^(dr|cr)\.?\s*/i);
  if (suffix) {
    side = suffix[1].toUpperCase();
    s = s.replace(suffix[0], '').trim();
  }
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/₹|rs\.?|inr|,|\s/gi, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s);
  if (n === 0) return null;
  return { value: Math.round(n * 100) / 100, side: side || (negative ? 'NEG' : null) };
}

/** Payment, Receipt, or something else (Contra, Journal, Sales …) from Tally's voucher type name. */
export function voucherKind(type) {
  const t = String(type ?? '').toLowerCase();
  if (/payment|pymt|\bpmt\b/.test(t)) return 'PAYMENT';
  if (/receipt|rcpt/.test(t)) return 'RECEIPT';
  return 'OTHER';
}

const TOTAL_ROW = /^(grand\s+)?total\b|opening\s+balance|closing\s+balance|carried\s+over|brought\s+forward|^c\/o$|^b\/f$|^as\s+per\b/i;

/** Index of the header row in the first rows, and where each column is. */
function findHeader(table) {
  for (let r = 0; r < Math.min(table.length, 30); r += 1) {
    const names = table[r].map(norm);
    const at = {};
    for (const [key, options] of Object.entries(COLUMN_NAMES)) {
      const i = options.map((o) => names.indexOf(o)).find((x) => x >= 0);
      if (i != null) at[key] = i;
    }
    const hasAmount = at.debit != null || at.credit != null || at.amount != null;
    if (at.date != null && at.particulars != null && hasAmount) return { row: r, at };
  }
  return null;
}

/** The rows after the header → vouchers. */
function collectVouchers(table, header) {
  const { at } = header;
  const cell = (cells, key) => (at[key] != null ? String(cells[at[key]] ?? '').trim() : '');
  const vouchers = [];
  const ignoredRows = [];
  let current = null;
  let lastDate = null;

  const amountOf = (cells) => {
    const dr = parseTallyAmount(cell(cells, 'debit'));
    const cr = parseTallyAmount(cell(cells, 'credit'));
    if (dr || cr) {
      // A negative number in the Debit column is a credit, and the other way round.
      return {
        dr: dr && dr.side !== 'NEG' && dr.side !== 'CR' ? dr.value : cr && (cr.side === 'NEG' || cr.side === 'DR') ? cr.value : 0,
        cr: cr && cr.side !== 'NEG' && cr.side !== 'DR' ? cr.value : dr && (dr.side === 'NEG' || dr.side === 'CR') ? dr.value : 0,
      };
    }
    const a = parseTallyAmount(cell(cells, 'amount'));
    if (!a) return null;
    return a.side === 'CR' || a.side === 'NEG' ? { dr: 0, cr: a.value } : { dr: a.value, cr: 0 };
  };

  for (let r = header.row + 1; r < table.length; r += 1) {
    const cells = table[r];
    const fileRow = r + 1;
    const particulars = cell(cells, 'particulars');
    const dateText = cell(cells, 'date');
    const type = cell(cells, 'vchType');
    const number = cell(cells, 'vchNo');
    const money = amountOf(cells);
    const narration = cell(cells, 'narration');
    const costCentre = cell(cells, 'costCentre');
    const reference = cell(cells, 'reference');

    if (!particulars && !dateText && !type && !number && !money && !narration) continue;
    if (TOTAL_ROW.test(particulars) || TOTAL_ROW.test(dateText)) {
      ignoredRows.push({ fileRow, reason: 'Total / balance row' });
      continue;
    }

    const date = parseTallyDate(dateText);
    if (date) lastDate = date;
    const startsVoucher =
      (number && (!current || number !== current.number || (type && type !== current.type) || (date && date !== current.date))) ||
      (!number && at.vchNo == null && type) ||
      (!number && date && type) ||
      !current;

    if (startsVoucher) {
      current = {
        key: `${type || '?'}#${number || fileRow}`,
        fileRow,
        date: date || lastDate,
        dateText: date ? null : dateText || null,
        type: type || null,
        kind: voucherKind(type),
        number: number || null,
        reference: reference || null,
        narration: narration || null,
        lines: [],
      };
      vouchers.push(current);
    } else {
      if (reference && !current.reference) current.reference = reference;
      if (narration) current.narration = current.narration ? `${current.narration} ${narration}` : narration;
    }

    if (particulars && money) {
      current.lines.push({ ledger: particulars.replace(/\s+/g, ' '), dr: money.dr, cr: money.cr, costCentre: costCentre || null, fileRow });
    } else if (particulars && !money && !startsVoucher) {
      // A row with text but no amount under a voucher: Tally puts the narration there,
      // or a cost centre under the ledger above.
      const last = current.lines[current.lines.length - 1];
      if (at.costCentre == null && last && !last.costCentre && /cost\s*cent/i.test(particulars)) last.costCentre = particulars;
      else current.narration = current.narration ? `${current.narration} ${particulars}` : particulars;
    } else if (costCentre && current.lines.length) {
      const last = current.lines[current.lines.length - 1];
      if (!last.costCentre) last.costCentre = costCentre;
    }
  }
  return { vouchers: vouchers.filter((v) => v.lines.length), ignoredRows };
}

/**
 * A table of cells (from CSV or Excel) → { vouchers, ignoredRows, error }.
 * Each voucher: { key, fileRow, date, type, kind, number, reference, narration,
 * lines: [{ ledger, dr, cr, costCentre }] }.
 */
export function readTallyTable(table) {
  const rows = (table || []).filter((cells) => cells.some((c) => String(c ?? '').trim() !== ''));
  if (!rows.length) return { vouchers: [], ignoredRows: [], error: 'The file is empty.' };
  const header = findHeader(rows);
  if (!header) {
    return {
      vouchers: [],
      ignoredRows: [],
      error:
        'Could not find the column headings. The export needs at least Date, Particulars and a Debit / Credit (or Amount) column — export the Day Book or a Payment / Receipt Register from Tally.',
    };
  }
  if (header.at.vchType == null) {
    return {
      vouchers: [],
      ignoredRows: [],
      error: 'The file has no "Vch Type" column, so payments can’t be told from receipts. In Tally, turn on Voucher Type in the report (F12 / Alt+F12) and export again.',
    };
  }
  const { vouchers, ignoredRows } = collectVouchers(rows, header);
  if (!vouchers.length) return { vouchers, ignoredRows, error: 'No vouchers with an amount were found below the headings.' };
  if (vouchers.length > MAX_TALLY_VOUCHERS) {
    return { vouchers: [], ignoredRows, error: `The file has ${vouchers.length} vouchers — the limit is ${MAX_TALLY_VOUCHERS}. Export a shorter period.` };
  }
  return { vouchers, ignoredRows, error: null };
}

/** CSV text → readTallyTable. */
export const readTallyCsv = (text) => readTallyTable(parseCsv(text));
