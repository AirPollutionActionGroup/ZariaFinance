/**
 * Journal entry CSV import — its columns, template, and the row checks.
 *
 * The server has no journal API, so rows are checked here against the masters
 * the app already loads (outflow lines, employees, vendors, payment groups,
 * donors, funding records, over-budget reasons, and the debit notes for Spent),
 * with the same rules as the New Journal Entry form.
 * The result has the shape CsvImportPage expects from a server import:
 * { dryRun, createdCount, rows: [{ rowNumber, status, errors, warnings, duplicate, … }] }.
 */
import * as csvImport from '../../../lib/import/csvImport.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { rowRemaining } from '../../outflow-budget/lib/spent.js';
import { JOURNAL_STATUS } from './journalStore.js';
import { bookMixMessage, fundShortMessage, grantLimitMessage, lineOverMessage, sameEntryKey as sameKey, tallyKey, tallyLabel } from './journalRules.js';

/** Template columns, in order, with the row field each one fills. The Tally voucher comes first. */
export const IMPORT_COLUMNS = [
  ...csvImport.TALLY_COLUMNS,
  { header: 'date', field: 'date', required: true, hint: 'YYYY-MM-DD or DD-MM-YYYY' },
  { header: 'book', field: 'book', hint: 'LC or FC — blank uses the outflow line’s book', options: ['LC', 'FC'] },
  { header: 'outflow_line_id', field: 'outflowLineId', required: true, hint: 'Outflow row, e.g. BUD-2026-001-BL01-Q2' },
  { header: 'amount_inr', field: 'amountInr', required: true, hint: 'Amount, in ₹' },
  {
    header: 'over_budget_reason',
    field: 'overBudgetReason',
    hint: 'Needed only when the row takes its outflow line over budget — a reason from Masters → Over-budget reasons',
  },
  { header: 'donor_code', field: 'donorCode', hint: 'e.g. DNR-CD-005 — optional' },
  {
    header: 'fund_profile_code',
    field: 'fundProfileCode',
    hint: 'e.g. FP-2026-024 — needed when a donor is given; a row for more than the fund has available gets a warning',
  },
  { header: 'payee_category', field: 'payeeCategory', required: true, hint: 'Employee or Vendor', options: ['Employee', 'Vendor'] },
  { header: 'payee_code', field: 'payeeCode', required: true, hint: 'Employee ID (e.g. EMP-001) or vendor code (e.g. VEN-001)' },
  { header: 'payment_group', field: 'paymentGroup', required: true, hint: 'Payment group name, e.g. Balance Sheet' },
  { header: 'remarks', field: 'remarks', hint: '' },
];

/** The template file: the header row plus two example rows. */
export function templateCsv() {
  return csvImport.templateCsv(IMPORT_COLUMNS, [
    {
      tallyVoucherNo: 'JV-118',
      tallyVoucherType: 'Journal',
      date: '2026-11-20',
      outflowLineId: 'BUD-2026-001-BL01-Q3',
      amountInr: '25000',
      donorCode: 'DNR-CD-001',
      fundProfileCode: 'FP-2026-001',
      payeeCategory: 'Vendor',
      payeeCode: 'VEN-001',
      paymentGroup: 'Balance Sheet',
      remarks: 'Reclass of solar panel bill',
    },
    {
      date: '21-11-2026',
      outflowLineId: 'BUD-2026-001-BL02-Q3',
      amountInr: '3200',
      payeeCategory: 'Employee',
      payeeCode: 'EMP-001',
      paymentGroup: 'Balance Sheet',
      remarks: 'Travel adjustment',
    },
  ]);
}

export const readImportFile = (text) => csvImport.readImportFile(text, IMPORT_COLUMNS);
export const errorReportCsv = (results, sourceRows) => csvImport.errorReportCsv(IMPORT_COLUMNS, results, sourceRows);
export const rowsToCsv = (rows) => csvImport.rowsToCsv(IMPORT_COLUMNS, rows);

// ── Row checks ──────────────────────────────────────────────────────────────

const typed = (v) => String(v ?? '').trim();
const same = (a, b) => typed(a).toLowerCase() === typed(b).toLowerCase();
const isActive = (x) => x.status === 'ACTIVE' || x.status === true || x.status === 'Active';
/** An employee on notice is still on the payroll (as on the New Journal Entry form). */
export const PAYABLE_EMPLOYEE = ['Active', 'On Notice'];

/** "2026-11-20", "20-11-2026" or "20/11/2026" → "2026-11-20"; null when it isn't a real date. */
export function parseImportDate(raw) {
  const text = typed(raw);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dayFirst = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dayFirst ? [dayFirst[3], dayFirst[2], dayFirst[1]] : null;
  if (!parts) return null;
  const [y, mo, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "25,000", "₹ 3200.50" → number; NaN when it isn't one. */
export function parseImportAmount(raw) {
  const text = typed(raw).replace(/[,₹\s]/g, '');
  return text === '' ? NaN : Number(text);
}

const fundName = (f) => [f.profileCode, f.title].filter(Boolean).join(' · ') || 'Fund profile';

/**
 * Check one row against the masters → { result, entry } where entry is the
 * stored-entry shape (as toStoredEntry makes), or null when the row has errors.
 */
export function checkRow(row, masters) {
  const errors = [];
  const result = { rowNumber: row.rowNumber, errors, warnings: [], duplicate: false };

  // Tally voucher: a type needs its number (as on the form).
  const voucherNo = typed(row.tallyVoucherNo);
  const voucherType = typed(row.tallyVoucherType);
  if (voucherType && !voucherNo) errors.push('tally_voucher_no is required when tally_voucher_type is given');
  if (voucherNo) result.tallyVoucher = tallyLabel(voucherType, voucherNo);

  const date = typed(row.date) ? parseImportDate(row.date) : null;
  if (!typed(row.date)) errors.push('date is required');
  else if (!date) errors.push(`date "${typed(row.date)}" isn't a date — use YYYY-MM-DD or DD-MM-YYYY`);
  result.date = date;

  const line = (masters.lines || []).find((l) => same(l.id, row.outflowLineId)) || null;
  if (!typed(row.outflowLineId)) errors.push('outflow_line_id is required');
  else if (!line) errors.push(`outflow_line_id "${typed(row.outflowLineId)}" is not an outflow line`);
  result.outflowLineId = line?.id ?? (typed(row.outflowLineId) || null);
  result.lineName = line?.line ?? null;

  const rawBook = typed(row.book).toUpperCase();
  const book = rawBook || line?.book || null;
  if (rawBook && rawBook !== 'LC' && rawBook !== 'FC') errors.push(`book "${typed(row.book)}" must be LC or FC`);
  // Only when the line was found: an unknown line already has its own error.
  else if (!book && line) errors.push('book is required (LC or FC) when the outflow line has none');
  result.book = book;

  const amount = parseImportAmount(row.amountInr);
  if (!typed(row.amountInr)) errors.push('amount_inr is required');
  else if (!Number.isFinite(amount) || amount <= 0) errors.push(`amount_inr "${typed(row.amountInr)}" must be a number above zero`);
  result.amount = Number.isFinite(amount) && amount > 0 ? amount : null;

  // Over-budget reason: optional here, matched by name to an active reason. Whether the row
  // needs one depends on the line's budget, which checkJournalImport works out.
  let reason = null;
  if (typed(row.overBudgetReason)) {
    reason = (masters.reasons || []).find((r) => same(r.name, row.overBudgetReason)) || null;
    if (!reason) {
      const names = (masters.reasons || []).map((r) => r.name).join(', ');
      errors.push(`over_budget_reason "${typed(row.overBudgetReason)}" is not an active over-budget reason${names ? ` — use one of: ${names}` : ''}`);
    }
  }

  // Donor and fund are optional; a fund alone brings its donor, a donor needs its fund.
  let donor = null;
  let fund = null;
  if (typed(row.donorCode)) {
    donor = (masters.donors || []).find((d) => same(d.donorCode, row.donorCode)) || null;
    if (!donor) errors.push(`donor_code "${typed(row.donorCode)}" is not a donor`);
  }
  if (typed(row.fundProfileCode)) {
    fund = (masters.funds || []).find((f) => f.profileId != null && same(f.profileCode, row.fundProfileCode)) || null;
    if (!fund) errors.push(`fund_profile_code "${typed(row.fundProfileCode)}" is not a fund profile`);
    else if (donor && fund.donorId !== donor.id) errors.push(`${fund.profileCode} isn't a fund of ${donor.donorName}`);
    else if (!donor) donor = (masters.donors || []).find((d) => d.id === fund.donorId) || null;
  } else if (donor) {
    errors.push('fund_profile_code is required when donor_code is given');
  }
  if (donor && book && donorBook(donor) && donorBook(donor) !== book) {
    errors.push(`${donor.donorName} is on the ${donorBook(donor)} book, not ${book}`);
  }
  result.donorName = donor?.donorName ?? null;
  result.fundProfileCode = fund?.profileCode ?? null;

  const category = typed(row.payeeCategory).toUpperCase();
  let payee = null;
  if (!category) errors.push('payee_category is required (Employee or Vendor)');
  else if (category !== 'EMPLOYEE' && category !== 'VENDOR') errors.push(`payee_category "${typed(row.payeeCategory)}" must be Employee or Vendor`);
  else if (!typed(row.payeeCode)) errors.push('payee_code is required');
  else if (category === 'EMPLOYEE') {
    const e = (masters.employees || []).find((x) => same(x.empId, row.payeeCode));
    if (!e) errors.push(`payee_code "${typed(row.payeeCode)}" is not an employee ID`);
    else if (!PAYABLE_EMPLOYEE.includes(e.status)) errors.push(`${e.name} is ${e.status} and can't be paid`);
    else payee = { id: e.id, name: e.name };
  } else {
    const v = (masters.vendors || []).find((x) => same(x.vendorCode, row.payeeCode));
    if (!v) errors.push(`payee_code "${typed(row.payeeCode)}" is not a vendor code`);
    else if (v.status !== 'Active') errors.push(`${v.legalName} is not an active vendor`);
    else payee = { id: v.id, name: v.legalName };
  }
  result.payeeCategory = category === 'EMPLOYEE' ? 'Employee' : category === 'VENDOR' ? 'Vendor' : null;
  result.payeeName = payee?.name ?? null;

  const group = (masters.groups || []).find((g) => isActive(g) && same(g.name, row.paymentGroup)) || null;
  if (!typed(row.paymentGroup)) errors.push('payment_group is required');
  else if (!group) errors.push(`payment_group "${typed(row.paymentGroup)}" is not an active payment group`);

  const entry = errors.length
    ? null
    : {
        date,
        book,
        outflowLineId: line.id,
        lineDescription: line.line ?? null,
        amount,
        overBudgetReason: reason ? { id: String(reason.id), name: reason.name } : null,
        donor: donor ? { id: donor.id, name: donor.donorName } : null,
        fundProfile: fund ? { id: fund.profileId, name: fundName(fund) } : null,
        payeeCategory: category,
        payee,
        group: { id: group.id, name: group.name },
        tallyVoucherNo: voucherNo,
        tallyVoucherType: voucherType,
        remarks: typed(row.remarks),
        attachment: null,
      };
  return { result, entry };
}

/**
 * The fund profiles the file names (by fund_profile_code) → their profile ids, so their balances
 * can be loaded before the rows are checked.
 */
export function fundIdsInRows(rows, funds = []) {
  const ids = new Set();
  for (const row of rows) {
    if (!typed(row.fundProfileCode)) continue;
    const fund = funds.find((f) => f.profileId != null && same(f.profileCode, row.fundProfileCode));
    if (fund) ids.add(fund.profileId);
  }
  return [...ids];
}

/**
 * Check every row (and, unless dryRun, say which to save) → { dryRun, rows, toCreate }.
 * Possible duplicates — the same Tally voucher, or the same date + outflow line +
 * amount, as an existing posted entry or an earlier row — are warnings, left
 * unticked by default. `selected`: the ticked row numbers (import only).
 */
export function checkJournalImport(rows, masters, existing = [], { dryRun = true, selected = null } = {}) {
  const posted = existing.filter((e) => e.status !== JOURNAL_STATUS.CANCELLED);
  const tallyTaken = new Map(posted.filter((e) => typed(e.tallyVoucherNo)).map((e) => [tallyKey(e.tallyVoucherType, e.tallyVoucherNo), e.id]));
  const keysTaken = new Map(posted.map((e) => [sameKey(e), e.id]));
  const tallyInFile = new Map();
  const keysInFile = new Map();
  const picked = selected ? new Set(selected) : null;

  // Budget left on each line: remaining after debit notes (masters.debitTotals), less posted entries
  // no debit note has picked up yet (masters.mappedCodes), less the rows above in this file.
  const mapped = masters.mappedCodes || new Set();
  const pendingByLine = new Map();
  posted
    .filter((e) => e.status === JOURNAL_STATUS.POSTED && !mapped.has(e.id))
    .forEach((e) => pendingByLine.set(e.outflowLineId, (pendingByLine.get(e.outflowLineId) || 0) + Number(e.amount)));
  const usedInFile = new Map();
  // Balance left on each fund: masters.fundAvailable (profile id → { available: received − debit notes,
  // grantLeft: grant total − debit notes, grantTotal }), less
  // posted entries on it no debit note has picked up yet, less the rows above in this file.
  // A fund missing from fundAvailable isn't checked.
  const fundAvailable = masters.fundAvailable || new Map();
  const fundKey = (id) => String(id);
  const pendingByFund = new Map();
  posted
    .filter((e) => e.status === JOURNAL_STATUS.POSTED && !mapped.has(e.id) && e.fundProfile?.id != null)
    .forEach((e) => pendingByFund.set(fundKey(e.fundProfile.id), (pendingByFund.get(fundKey(e.fundProfile.id)) || 0) + Number(e.amount)));
  const usedInFund = new Map();
  let fileBook = null;

  const out = [];
  const toCreate = [];
  for (const row of rows) {
    const checked = checkRow(row, masters);
    const { result } = checked;
    let { entry } = checked;
    const fundId = entry?.fundProfile?.id != null ? fundKey(entry.fundProfile.id) : null;
    // Past the grant: an error, but the line is still checked so both problems show (as on the form).
    let overGrant = false;
    if (entry && fundId && fundAvailable.has(fundId)) {
      const { available, grantLeft, grantTotal = null, received = null } = fundAvailable.get(fundId);
      const taken = (pendingByFund.get(fundId) || 0) + (usedInFund.get(fundId) || 0);
      const left = Math.max(available - taken, 0);
      const grantRest = grantLeft == null ? null : Math.max(grantLeft - taken, 0);
      // More than is left of the grant: an error, as on the form.
      if (grantRest != null && entry.amount > grantRest) {
        result.errors.push(grantLimitMessage(result.fundProfileCode, grantRest, grantTotal));
        overGrant = true;
      } else if (entry.amount > left) {
        // Not an error: the row is imported, but its debit note waits until the fund has received enough.
        result.warnings.push(fundShortMessage(result.fundProfileCode, left, entry.amount, received));
      }
    }
    const line = entry ? (masters.lines || []).find((l) => l.id === entry.outflowLineId) : null;
    if (entry && line && line.expectedAmount != null && Number.isFinite(Number(line.expectedAmount))) {
      const remaining = rowRemaining(line, masters.debitTotals || {});
      const waiting = pendingByLine.get(line.id) || 0;
      const above = usedInFile.get(line.id) || 0;
      const left = remaining - waiting - above;
      if (left - entry.amount < 0 && !entry.overBudgetReason) {
        result.errors.push(lineOverMessage(line.id, { remaining, waiting, above, amount: entry.amount }));
        entry = null;
      } else {
        if (left - entry.amount >= 0)
          entry.overBudgetReason = null; // within budget: no reason kept (as on the form)
        else result.reason = entry.overBudgetReason.name;
        if (!overGrant) usedInFile.set(line.id, (usedInFile.get(line.id) || 0) + entry.amount);
      }
    }
    if (overGrant) entry = null;
    if (entry && fundId) usedInFund.set(fundId, (usedInFund.get(fundId) || 0) + entry.amount);
    if (entry) {
      const notes = [];
      if (entry.tallyVoucherNo) {
        const key = tallyKey(entry.tallyVoucherType, entry.tallyVoucherNo);
        if (tallyTaken.has(key)) notes.push(`Possible duplicate: Tally voucher ${result.tallyVoucher} is already on ${tallyTaken.get(key)}`);
        else if (tallyInFile.has(key)) notes.push(`Possible duplicate: Tally voucher ${result.tallyVoucher} is also on row ${tallyInFile.get(key)}`);
        else tallyInFile.set(key, row.rowNumber);
      }
      const key = sameKey(entry);
      if (keysTaken.has(key)) notes.push(`Possible duplicate: ${keysTaken.get(key)} has the same date, outflow line and amount`);
      else if (keysInFile.has(key)) notes.push(`Possible duplicate: row ${keysInFile.get(key)} has the same date, outflow line and amount`);
      else keysInFile.set(key, row.rowNumber);
      if (notes.length) {
        result.duplicate = true;
        result.warnings.push(...notes);
      }
      // One book per file: the first good row sets it; a row on the other book is only flagged.
      if (entry.book && !fileBook) fileBook = { book: entry.book, rowNumber: row.rowNumber };
      else if (entry.book && entry.book !== fileBook.book) result.warnings.push(bookMixMessage(entry.book, fileBook.book, fileBook.rowNumber));
    }
    result.status = result.errors.length ? 'ERROR' : result.warnings.length ? 'WARNING' : 'READY';

    if (!dryRun && result.status !== 'ERROR') {
      const wanted = picked ? picked.has(row.rowNumber) : !result.duplicate;
      if (wanted) toCreate.push({ rowNumber: row.rowNumber, entry });
      else result.status = 'SKIPPED';
    }
    out.push(result);
  }
  return { dryRun, rows: out, toCreate };
}
