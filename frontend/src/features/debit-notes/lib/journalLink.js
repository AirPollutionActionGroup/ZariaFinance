/**
 * Debit note import rows ↔ journal entries (frontend only, as on the New Debit Note form).
 *
 * A row is connected to its journal entries by their codes (journal_entries, e.g. "JE-2026-001; JE-2026-004"),
 * or, when that is blank, by its Tally voucher: posted entries carrying the same voucher no. (and type, when
 * the row gives one). A connected row takes its outflow line, book, payee, donor, fund and over-budget reason
 * from the entries — as the form does — its reference becomes their codes (that is what links the note to
 * them), and a blank amount is their total. A row connected to no journal entry is an error.
 */
import { JOURNAL_STATUS } from '../../journal-entries/lib/journalStore.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { parseImportAmount, parseImportDate } from '../../journal-entries/lib/journalImport.js';
import { canCombine, journalCodesOf, journalTotal, MAX_MAPPED_JOURNALS } from './journalMapping.js';

const typed = (v) => String(v ?? '').trim();
const upper = (v) => typed(v).toUpperCase();

/** "JE-2026-001; je-2026-004, JE-2026-001" → ['JE-2026-001', 'JE-2026-004'] (any of , ; space or new line between). */
export function parseJournalCodes(text) {
  const seen = new Set();
  return typed(text)
    .split(/[\s,;]+/)
    .map(upper)
    .filter((c) => c && !seen.has(c) && seen.add(c));
}

/** Journal entry code → the debit note it is already on. */
export function noteByJournalCode(notes) {
  const map = new Map();
  (notes || []).forEach((n) => journalCodesOf(n.reference).forEach((code) => map.set(code, n.id)));
  return map;
}

/**
 * Codes of masters, by id: { employees, vendors, donors, funds } → lookups for the import's columns.
 * funds are funding records ({ profileId, profileCode }).
 */
function codeLookups({ employees = [], vendors = [], donors = [], funds = [] }) {
  const by = (list, id, code) => new Map(list.filter((x) => x[id] != null && x[code]).map((x) => [String(x[id]), x[code]]));
  return {
    employee: by(employees, 'id', 'empId'),
    vendor: by(vendors, 'id', 'vendorCode'),
    donor: by(donors, 'id', 'donorCode'),
    fund: by(funds, 'profileId', 'profileCode'),
  };
}

/**
 * The journal entries a row names → { by: 'code' | 'tally' | null, codes, found }: by its codes (found has
 * null for an unknown code), else the entries carrying its Tally voucher.
 */
export function journalEntriesForRow(row, entries) {
  const codes = parseJournalCodes(row.journalEntries);
  if (codes.length) return { by: 'code', codes, found: codes.map((c) => entries.find((e) => upper(e.id) === c) || null) };
  const no = upper(row.tallyVoucherNo);
  if (!no) return { by: null, codes: [], found: [] };
  const type = upper(row.tallyVoucherType);
  const found = entries.filter((e) => e.status !== JOURNAL_STATUS.CANCELLED && upper(e.tallyVoucherNo) === no && (!type || upper(e.tallyVoucherType) === type));
  return { by: 'tally', codes: found.map((e) => e.id), found };
}

const voucherText = (row) => [typed(row.tallyVoucherType), typed(row.tallyVoucherNo)].filter(Boolean).join(' ');

/**
 * Connect each row to its journal entries → [{ rowNumber, row, errors, warnings, codes }], in file order.
 * `row` is what is sent to the server: the original row, filled from the entries when connected.
 * Rows with errors here are not sent. ctx: { entries, notes (debit notes), employees, vendors, donors, funds }.
 */
export function linkJournalRows(rows, ctx) {
  const entries = ctx.entries || [];
  const onNote = noteByJournalCode(ctx.notes);
  const codesOf = codeLookups(ctx);
  const usedInFile = new Map(); // code → row number
  return (rows || []).map((row) => {
    const errors = [];
    const warnings = [];
    const { by, codes, found } = journalEntriesForRow(row, entries);

    if (!by || (by === 'tally' && !found.length)) {
      // Every debit note pays journal entries (as on the form).
      errors.push(
        by === 'tally'
          ? `No journal entry has Tally voucher ${voucherText(row)} — give the journal entry codes in journal_entries`
          : 'journal_entries is required — give the journal entry codes, or the Tally voucher no. that is on the journal entry',
      );
      return { rowNumber: row.rowNumber, row, errors, warnings, codes: [] };
    }

    const label = by === 'tally' ? `Tally voucher ${voucherText(row)}` : null;
    found.forEach((e, i) => {
      const code = codes[i];
      if (!e) errors.push(`journal_entries: ${code} is not a journal entry`);
      else if (e.status === JOURNAL_STATUS.CANCELLED) errors.push(`journal_entries: ${code} is cancelled`);
      else if (e.status !== JOURNAL_STATUS.POSTED) errors.push(`journal_entries: ${code} is not posted`);
      else if (onNote.has(upper(code)))
        errors.push(`${label ? `${label} is on ${code}, which` : `journal_entries: ${code}`} is already on debit note ${onNote.get(upper(code))}`);
      else if (usedInFile.has(upper(code))) errors.push(`journal_entries: ${code} is already on row ${usedInFile.get(upper(code))} of this file`);
    });
    if (codes.length > MAX_MAPPED_JOURNALS) errors.push(`journal_entries: at most ${MAX_MAPPED_JOURNALS} journal entries on one debit note`);
    const picked = found.filter(Boolean);
    const [first] = picked;
    const odd = first ? picked.find((e) => !canCombine(first, e)) : null;
    if (odd) {
      errors.push(
        `journal_entries: ${first.id} and ${odd.id} differ in outflow line, book, payee, donor or fund — one debit note is for one of each, so put them on separate rows`,
      );
    }
    if (first && upper(row.book) && upper(row.book) !== first.book) {
      errors.push(`book is ${upper(row.book)}, but ${first.id} is on the ${first.book} book — leave book blank or use ${first.book}`);
    }
    // Line, payee, donor and fund come from the entries, as codes the server matches.
    if (first && !odd) {
      const payeeCode = first.payee ? (first.payeeCategory === 'EMPLOYEE' ? codesOf.employee : codesOf.vendor).get(String(first.payee.id)) : null;
      const donorCode = first.donor ? codesOf.donor.get(String(first.donor.id)) : null;
      const fundCode = first.fundProfile ? codesOf.fund.get(String(first.fundProfile.id)) : null;
      if (first.payee && !payeeCode)
        errors.push(`${first.id}'s payee (${first.payee.name}) has no ${first.payeeCategory === 'EMPLOYEE' ? 'employee ID' : 'vendor code'}`);
      if (first.donor && !donorCode) errors.push(`${first.id}'s donor (${first.donor.name}) has no donor code`);
      if (first.fundProfile && !fundCode) errors.push(`${first.id}'s fund (${first.fundProfile.name}) has no fund profile code`);
      const from = {
        outflowLineId: first.outflowLineId,
        payeeCategory: first.payeeCategory === 'EMPLOYEE' ? 'Employee' : first.payeeCategory === 'VENDOR' ? 'Vendor' : null,
        payeeCode,
        donorCode,
        fundProfileCode: fundCode,
      };
      if (!errors.length) {
        const total = journalTotal(picked);
        const amount = typed(row.amountInr) ? Number(String(row.amountInr).replace(/[₹,\s]/g, '')) : total;
        if (Number.isFinite(amount) && amount > total) {
          warnings.push(`Amount ${formatInrExact(amount)} is more than its journal entries (${formatInrExact(total)})`);
        }
        if (by === 'tally') warnings.push(`Connected by Tally voucher ${voucherText(row)} to ${picked.map((e) => e.id).join(', ')}`);
        picked.forEach((e) => usedInFile.set(upper(e.id), row.rowNumber));
        const reason = picked.find((e) => e.overBudgetReason)?.overBudgetReason?.name || null;
        return {
          rowNumber: row.rowNumber,
          errors,
          warnings,
          codes: picked.map((e) => e.id),
          // Only the template's columns, plus what the entries give (rows from Tally may carry more).
          row: {
            rowNumber: row.rowNumber,
            tallyVoucherNo: row.tallyVoucherNo ?? null,
            tallyVoucherType: row.tallyVoucherType ?? null,
            date: row.date ?? null,
            book: first.book,
            amountInr: typed(row.amountInr) || String(total),
            paidVia: row.paidVia ?? null,
            bankAccount: row.bankAccount ?? null,
            paymentGroup: row.paymentGroup ?? null,
            ledger: row.ledger ?? null,
            remarks: row.remarks ?? null,
            ...from,
            reason,
            reference: picked.map((e) => e.id).join(', '),
          },
        };
      }
    }
    return { rowNumber: row.rowNumber, row, errors, warnings, codes: picked.map((e) => e.id), first, total: picked.length ? journalTotal(picked) : null };
  });
}

/**
 * The server's import response with the link results folded in: rows with link errors (not sent) are
 * ERROR; link warnings are added to the server's row (READY → WARNING). Rows keep file order.
 */
export function mergeLinkResults(response, links) {
  const byRow = new Map((response?.rows || []).map((r) => [r.rowNumber, r]));
  return {
    ...response,
    rows: links.map((l) => {
      const server = byRow.get(l.rowNumber);
      if (!server) {
        return {
          rowNumber: l.rowNumber,
          status: l.errors.length ? 'ERROR' : 'SKIPPED',
          errors: l.errors,
          warnings: l.warnings,
          duplicate: false,
          // What the row could be read as, so it can be told apart in the list.
          date: parseImportDate(l.row.date) || null,
          book: upper(l.row.book) || l.first?.book || null,
          amount: typed(l.row.amountInr)
            ? Number.isFinite(parseImportAmount(l.row.amountInr))
              ? parseImportAmount(l.row.amountInr)
              : null
            : (l.total ?? null),
          outflowLineId: l.first?.outflowLineId || null,
          lineName: l.first?.lineDescription || null,
          payeeCategory: l.first?.payeeCategory === 'EMPLOYEE' ? 'Employee' : l.first?.payeeCategory === 'VENDOR' ? 'Vendor' : null,
          payeeName: l.first?.payee?.name || null,
          tallyVoucher: [typed(l.row.tallyVoucherType), typed(l.row.tallyVoucherNo)].filter(Boolean).join(' ') || null,
          journalCodes: l.codes,
        };
      }
      const warnings = [...l.warnings, ...(server.warnings || [])];
      const status = server.status === 'READY' && warnings.length ? 'WARNING' : server.status;
      return { ...server, warnings, status, journalCodes: l.codes };
    }),
  };
}
