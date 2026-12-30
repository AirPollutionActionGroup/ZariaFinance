/**
 * Receipt, Payment, Contra and Journal vouchers: their shape and rules. The server
 * keeps the vouchers (voucherApi.js) and checks the same rules (VoucherRules.java).
 * These pure functions over a Storage-like object ({ getItem, setItem }) give the
 * screens balances and what is open to pay, work out sample vouchers on a copy, read
 * a browser's old store for its one-time upload, and back the test stand-in.
 * Ledgers come from the Payment Master.
 *
 * Stored voucher: { id, type, number, date, accountId, mode, reference, narration,
 *   lines: [{ ledgerId, side: 'Dr' | 'Cr', amount, note }], status, createdBy, createdAt, … }
 * For a receipt / payment / contra the account (cash or bank) is accountId; lines hold the other side.
 * A journal holds one or more entries, each with its own donor / fund and balanced lines:
 *   entries: [{ funding }], and each line carries `entry` (its entry's index). Older journals
 *   have no entries: they read as one entry with the voucher's funding (see journalEntries).
 *   Each journal line has an id, so a payment can be made against it.
 * A payment line may be paid against a journal's payable line:
 *   against: { voucherId, lineId, number, entry, funding } (number / entry / funding kept for display).
 * A payment line paid directly (no against) may carry its own cost centre:
 *   funding: { donorId, donorName, fundId, fundLabel } — a line against a journal takes the journal's.
 */
import { BUILT_IN, isCashOrBankLedger, isUnderBuiltIn, ValidationError } from '../../payment-master/lib/accountStore.js';
import { MODES_NEEDING_REFERENCE, PAYMENT_MODES, tallyTypeOf, VOUCHER_TYPES } from './voucherTypes.js';
import { BOOKS } from '../../donor-management/lib/donorBook.js';

export const STORAGE_KEY = 'zariya_vouchers_v1';

export const VOUCHER_STATUS = Object.freeze({
  POSTED: 'POSTED',
  CANCELLED: 'CANCELLED',
});

// ── Storage ─────────────────────────────────────────────────────────────────

/** Every stored voucher, newest date first. A missing or corrupt store reads as empty. */
export function loadVouchers(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? sortVouchers(list) : [];
  } catch {
    return [];
  }
}

function sortVouchers(list) {
  return [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function saveVouchers(storage, list) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (err) {
    throw new Error('This browser has no room left to save vouchers.', {
      cause: err,
    });
  }
}

/**
 * Point the vouchers that pass `which` at other ledgers: idMap is Map(old ledger id → new id),
 * for the account and every line (and what a payment line pays against stays as it is).
 * Used when the chart of accounts was split by book. → how many vouchers changed.
 */
export function moveLedgerIds(storage, idMap, which = () => true) {
  let changed = 0;
  const to = (id) => (id && idMap.has(id) ? idMap.get(id) : id);
  const list = loadVouchers(storage).map((v) => {
    if (!which(v)) return v;
    const next = { ...v, accountId: to(v.accountId), lines: (v.lines || []).map((l) => ({ ...l, ledgerId: to(l.ledgerId) })) };
    if (JSON.stringify(next) === JSON.stringify(v)) return v;
    changed += 1;
    return next;
  });
  if (changed) saveVouchers(storage, list);
  return changed;
}

/**
 * The book whose chart a voucher's ledgers come from: a payment / journal's own book; a receipt /
 * contra the book of its cash or bank account (null for one in both books, like Cash, or none yet).
 */
export function voucherBook(type, form, master) {
  if (VOUCHER_TYPES[type].book) return form.book || null;
  return master.ledgers.find((l) => l.id === form.accountId)?.book || null;
}

/** The other book a ledger belongs to, when it isn't in `book` (built-ins are in both). */
const otherBook = (ledger, book) => (ledger && book && ledger.book && ledger.book !== book ? ledger.book : null);

export function findVoucher(storage, id) {
  return loadVouchers(storage).find((v) => v.id === id) || null;
}

// ── Numbers and amounts ─────────────────────────────────────────────────────

/** Indian financial year (April–March) of an ISO date: '2026-05-10' → '2026-27'. */
export function financialYear(date) {
  const [y, m] = String(date).split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** The financial year as four digits: '2026-05-10' → '2627'. */
export function financialYearCode(date) {
  const fy = financialYear(date);
  return fy.slice(2, 4) + fy.slice(5, 7);
}

/**
 * Next number for the type in the book and the date's financial year: PVFC2627-0001, … (type, book, year, serial).
 * Without a book (a cash account kept in both books) the book is left out: RV2627-0001.
 */
export function nextNumber(vouchers, type, date, book = null) {
  const prefix = `${VOUCHER_TYPES[type].prefix}${book === 'LC' || book === 'FC' ? book : ''}${financialYearCode(date)}-`;
  const last = vouchers.filter((v) => v.type === type && String(v.number).startsWith(prefix)).reduce((max, v) => Math.max(max, Number(String(v.number).slice(prefix.length)) || 0), 0);
  return `${prefix}${String(last + 1).padStart(4, '0')}`;
}

/** '1,250.50' → 1250.5; '' → 0; anything else → NaN. Rounded to paise. */
export function parseAmount(value) {
  const raw = String(value ?? '')
    .replace(/,/g, '')
    .trim();
  if (raw === '') return 0;
  if (!/^\d*\.?\d*$/.test(raw)) return NaN;
  return Math.round(Number(raw) * 100) / 100;
}

export const round2 = (n) => Math.round(n * 100) / 100;

/** 125000.5 → '₹1,25,000.50' */
export function formatINR(amount) {
  return `₹${(Number(amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── Validation ──────────────────────────────────────────────────────────────

const isIsoDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d));
const isBlankLine = (l) => !l.ledgerId && !String(l.amount ?? '').trim() && !String(l.debit ?? '').trim() && !String(l.credit ?? '').trim();

/**
 * form for a receipt / payment: { date, accountId, mode, reference, narration, lines: [{ ledgerId, amount, note }] }
 * form for a journal: { date, book, tallyVoucherType, tallyVoucherNo, donorId, fundId, narration, lines: [{ ledgerId, debit, credit, note }] }
 * → { field: message } (line fields as 'lines.0.amount'), empty when it can be saved.
 */
export function validateVoucher(type, form, master, { vouchers = null, exceptId = null } = {}) {
  const errors = {};
  const ledgerById = new Map(master.ledgers.map((l) => [l.id, l]));
  const cashBank = (id) => isCashOrBankLedger(master.groups, ledgerById.get(id));
  // Every ledger must be in the voucher's book (a receipt / contra takes its account's book).
  const book = voucherBook(type, form, master);

  if (!isIsoDate(form.date)) errors.date = 'Enter the voucher date.';
  if (VOUCHER_TYPES[type].book && !BOOKS.some((b) => b.value === form.book)) errors.book = 'Choose the book (LC or FC).';
  if (VOUCHER_TYPES[type].tally) {
    // No Vch Type given means the type's default (Journal, Payment).
    if (!VOUCHER_TYPES[type].tallyTypes.includes(tallyTypeOf(type, form.tallyVoucherType))) errors.tallyVoucherType = 'Choose the voucher type.';
    if (String(form.tallyVoucherNo || '').trim().length > 30) errors.tallyVoucherNo = 'Keep the voucher number to 30 characters.';
  }

  if (type !== 'journal') {
    if (!form.accountId) errors.accountId = 'Choose the cash or bank account.';
    else if (!ledgerById.has(form.accountId)) errors.accountId = 'This account no longer exists.';
    else if (!cashBank(form.accountId)) errors.accountId = 'Choose a ledger under Cash-in-Hand, Bank Accounts or Bank OD A/c.';
    else if (otherBook(ledgerById.get(form.accountId), book)) errors.accountId = `This account is in the ${ledgerById.get(form.accountId).book} chart; this voucher is ${book}.`;
    const isCash = Boolean(form.accountId) && isCashAccount(master, form.accountId);
    if (!PAYMENT_MODES.includes(form.mode)) errors.mode = 'Choose how the money moved.';
    else if (isCash && form.mode !== 'Cash') errors.mode = 'A cash account can only use the Cash mode.';
    else if (!isCash && form.accountId && form.mode === 'Cash' && type === 'payment') errors.mode = 'Choose a bank mode for a bank account.';
    if (MODES_NEEDING_REFERENCE.has(form.mode) && !String(form.reference || '').trim()) errors.reference = `Enter the ${form.mode === 'Cheque' ? 'cheque' : 'DD'} number.`;
  }

  if (type === 'journal') {
    const entries = formEntries(form);
    const filled = entries.filter((e) => !isBlankEntry(e));
    // A blank entry is skipped, unless every entry is blank.
    (filled.length ? entries : entries.slice(0, 1)).forEach((entry, e) => {
      if (filled.length && isBlankEntry(entry)) return;
      const prefix = `entries.${e}.`;
      Object.entries(fundingErrors(entry, false)).forEach(([k, msg]) => (errors[prefix + k] = msg));
      checkLines(type, form, entry.lines, prefix, errors, ledgerById, cashBank, book);
    });
    return errors;
  }

  if (VOUCHER_TYPES[type].funding) Object.assign(errors, fundingErrors(form, VOUCHER_TYPES[type].disbursement));
  checkLines(type, form, form.lines, '', errors, ledgerById, cashBank, book);
  // A payment line paid directly may have its own cost centre (donor, then fund profile).
  if (type === 'payment') {
    (form.lines || []).forEach((l, i) => {
      if (isBlankLine(l) || l.against || !l.funding) return;
      Object.entries(fundingErrors(l.funding, false)).forEach(([k, msg]) => (errors[`lines.${i}.${k}`] = msg));
    });
  }
  // Paying against a journal needs the other vouchers to know what is still open.
  if (type === 'payment' && vouchers) checkAgainst(form, master, vouchers, exceptId, errors);
  return errors;
}

/** Each payment line paid against a journal: still open, same ledger, same book, and not more than is open. */
function checkAgainst(form, master, vouchers, exceptId, errors) {
  const open = new Map(payableItems(master, vouchers, { exceptId }).map((item) => [item.key, item]));
  const asked = new Map();
  (form.lines || []).forEach((l, i) => {
    if (!l.against) return;
    const key = `${l.against.voucherId}:${l.against.lineId}`;
    const item = open.get(key);
    const at = (f) => `lines.${i}.${f}`;
    if (!item) errors[at('ledgerId')] = `${l.against.number || 'That journal'} is no longer open to pay (cancelled or changed). Remove this line.`;
    else if (l.ledgerId !== item.ledgerId) errors[at('ledgerId')] = `Paying ${item.number} needs its ledger.`;
    else if (form.book && item.book && form.book !== item.book) errors[at('ledgerId')] = `${item.number} is in the ${item.book} book; this payment is ${form.book}.`;
    else {
      const amount = parseAmount(l.amount);
      if (Number.isNaN(amount)) return;
      const total = round2((asked.get(key) || 0) + amount);
      asked.set(key, total);
      if (total > item.open) errors[at('amount')] = `Only ${formatINR(item.open)} is still open on ${item.number}.`;
    }
  });
}

const isBlankEntry = (e) => !hasValue(e.donorId) && !hasValue(e.fundId) && (e.lines || []).every(isBlankLine);

/**
 * A journal form's entries. A form may give `entries` ([{ donorId, donorName, fundId, fundLabel, lines }])
 * or, for a single entry, the older shape: donor / fund on the form and `lines`.
 */
export function formEntries(form) {
  if (Array.isArray(form.entries)) return form.entries;
  return [
    {
      donorId: form.donorId,
      donorName: form.donorName,
      fundId: form.fundId,
      fundLabel: form.fundLabel,
      lines: form.lines || [],
    },
  ];
}

/** Check one set of lines into errors ('<prefix>lines.0.amount', and '<prefix>lines' for the set). */
function checkLines(type, form, rawLines, prefix, errors, ledgerById, cashBank, book) {
  const lines = (rawLines || []).map((l, i) => ({ ...l, i })).filter((l) => !isBlankLine(l));
  if (!lines.length) errors[`${prefix}lines`] = 'Add at least one line.';

  let dr = 0;
  let cr = 0;
  let amountErrors = false;
  lines.forEach((l) => {
    const key = (f) => `${prefix}lines.${l.i}.${f}`;
    if (!l.ledgerId) errors[key('ledgerId')] = 'Choose a ledger.';
    else if (!ledgerById.has(l.ledgerId)) errors[key('ledgerId')] = 'This ledger no longer exists.';
    else if (type === 'contra') {
      // Contra: both sides are the organisation's own cash / bank accounts.
      if (!cashBank(l.ledgerId)) errors[key('ledgerId')] = 'Transfer to a cash or bank account; use a payment for anything else.';
      else if (l.ledgerId === form.accountId) errors[key('ledgerId')] = 'Choose a different account from “Transfer from”.';
    } else if (cashBank(l.ledgerId)) {
      errors[key('ledgerId')] = type === 'journal' ? 'Cash and bank ledgers go in a receipt, payment or contra.' : 'Cash and bank accounts go in a contra voucher.';
    }
    if (!errors[key('ledgerId')] && l.ledgerId) {
      const other = otherBook(ledgerById.get(l.ledgerId), book);
      if (other) errors[key('ledgerId')] = `“${ledgerById.get(l.ledgerId).name}” is in the ${other} chart; this voucher is ${book}.`;
    }
    if (type === 'journal') {
      const d = parseAmount(l.debit);
      const c = parseAmount(l.credit);
      if (Number.isNaN(d) || Number.isNaN(c)) errors[key('amount')] = 'Enter a number.';
      else if (d <= 0 && c <= 0) errors[key('amount')] = 'Enter a debit or a credit.';
      else if (d > 0 && c > 0) errors[key('amount')] = 'Enter a debit or a credit, not both.';
      if (errors[key('amount')]) amountErrors = true;
      else {
        dr += d;
        cr += c;
      }
    } else {
      const a = parseAmount(l.amount);
      if (Number.isNaN(a) || a <= 0) errors[key('amount')] = 'Enter an amount above zero.';
      else dr += a;
    }
  });

  if (type === 'journal' && lines.length && !amountErrors) {
    if (dr === 0 || cr === 0) errors[`${prefix}lines`] = 'An entry needs at least one debit and one credit.';
    else if (round2(dr) !== round2(cr)) errors[`${prefix}lines`] = `Debits (${formatINR(dr)}) and credits (${formatINR(cr)}) must be equal.`;
  }
}

export const DISBURSEMENT = Object.freeze({
  TRANCHES: 'Tranches',
  LUMP_SUM: 'Lump Sum',
});

const hasValue = (v) => v !== '' && v != null;

/**
 * A receipt's or journal's link to the donor's funding (all optional): donorId, fundId and,
 * on a receipt whose fund is paid in tranches, trancheId. disbursementType comes
 * from the fund profile ('Tranches' | 'Lump Sum'); a lump-sum fund has no tranche.
 * Journals keep only the donor and fund (withDisbursement false).
 */
function fundingErrors(form, withDisbursement) {
  const errors = {};
  if (hasValue(form.fundId) && !hasValue(form.donorId)) errors.donorId = 'Choose the donor first.';
  if (withDisbursement && hasValue(form.fundId) && form.disbursementType === DISBURSEMENT.TRANCHES && !hasValue(form.trancheId)) {
    errors.trancheId = 'Choose the tranche this money is for.';
  }
  return errors;
}

/** The funding snapshot saved on a receipt / journal (names kept so it reads without the server), or null. */
function toFunding(form, withDisbursement) {
  if (!hasValue(form.donorId)) return null;
  const hasFund = hasValue(form.fundId);
  const tranched = withDisbursement && hasFund && form.disbursementType === DISBURSEMENT.TRANCHES;
  return {
    donorId: form.donorId,
    donorName: form.donorName || '',
    fundId: hasFund ? form.fundId : null,
    fundLabel: hasFund ? form.fundLabel || '' : '',
    disbursementType: withDisbursement && hasFund ? form.disbursementType || DISBURSEMENT.LUMP_SUM : null,
    trancheId: tranched ? form.trancheId : null,
    trancheLabel: tranched ? form.trancheLabel || '' : '',
  };
}

/** True when groupId is target or sits somewhere under it. */
/** True when groupId is the built-in group called name (found by name: ids are the server's), or sits under it. */
const lineIncludes = (master, groupId, name) => isUnderBuiltIn(master.groups, groupId, name);

/** True when the ledger sits under Cash-in-Hand (so the mode must be Cash). */
export function isCashAccount(master, ledgerId) {
  return lineIncludes(master, master.ledgers.find((l) => l.id === ledgerId)?.groupId, BUILT_IN.CASH_IN_HAND);
}

// ── Shape ───────────────────────────────────────────────────────────────────

function newLineId() {
  return `jl-${globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10)}`;
}

/** A journal line's id; older lines (saved before ids) use their position. */
export const journalLineId = (l, index) => l.id || `L${index}`;

function journalLine(l, entry) {
  const d = parseAmount(l.debit);
  return {
    id: l.lineId || newLineId(),
    ledgerId: l.ledgerId,
    side: d > 0 ? 'Dr' : 'Cr',
    amount: d > 0 ? d : parseAmount(l.credit),
    note: String(l.note || '').trim(),
    entry,
  };
}

function toStored(type, form) {
  const cfg = VOUCHER_TYPES[type];
  const entries = type === 'journal' ? formEntries(form).filter((e) => !isBlankEntry(e)) : null;
  const lines =
    type === 'journal'
      ? entries.flatMap((e, i) => e.lines.filter((l) => !isBlankLine(l)).map((l) => journalLine(l, i)))
      : (form.lines || [])
          .filter((l) => !isBlankLine(l))
          .map((l) => ({
            ledgerId: l.ledgerId,
            side: cfg.lineSide,
            amount: parseAmount(l.amount),
            note: String(l.note || '').trim(),
            ...(type === 'payment' && l.against
              ? { against: { voucherId: l.against.voucherId, lineId: l.against.lineId, number: l.against.number || '', entry: l.against.entry ?? 0, funding: l.against.funding || null } }
              : {}),
            ...(type === 'payment' && !l.against && l.funding && toFunding(l.funding, false) ? { funding: toFunding(l.funding, false) } : {}),
          }));
  return {
    date: form.date,
    accountId: type === 'journal' ? null : form.accountId,
    mode: type === 'journal' ? null : form.mode,
    reference: type === 'journal' ? '' : String(form.reference || '').trim(),
    narration: String(form.narration || '').trim(),
    lines,
    book: VOUCHER_TYPES[type].book ? form.book : null,
    tallyVoucherType: VOUCHER_TYPES[type].tally ? tallyTypeOf(type, form.tallyVoucherType) : null,
    tallyVoucherNo: VOUCHER_TYPES[type].tally ? String(form.tallyVoucherNo || '').trim() : null,
    funding: type === 'journal' ? null : VOUCHER_TYPES[type].funding ? toFunding(form, VOUCHER_TYPES[type].disbursement) : null,
    ...(type === 'journal' ? { entries: entries.map((e) => ({ funding: toFunding(e, false) })) } : {}),
  };
}

/** A journal's entries → [{ funding, lines }]. An older journal (no entries) is one entry with its voucher funding. */
export function journalEntries(v) {
  // Every line carries its id (older lines get one from their position).
  const lines = v.lines.map((l, i) => ({ ...l, id: journalLineId(l, i) }));
  if (!Array.isArray(v.entries) || !v.entries.length) return [{ funding: v.funding || null, lines }];
  return v.entries.map((e, i) => ({
    funding: e.funding || null,
    lines: lines.filter((l) => (l.entry ?? 0) === i),
  }));
}

// ── Paying journals ─────────────────────────────────────────────────────────

/** A ledger that holds money owed: anything under Current Liabilities (payables, TDS, PF, provisions…). */
export function isPayableLedger(master, ledgerId) {
  return lineIncludes(master, master.ledgers.find((l) => l.id === ledgerId)?.groupId, BUILT_IN.CURRENT_LIABILITIES);
}

/** Amount paid against each journal line by posted payments → Map('voucherId:lineId' → amount). */
export function paidAgainst(vouchers, { exceptId = null } = {}) {
  const paid = new Map();
  vouchers
    .filter((v) => v.type === 'payment' && v.status === VOUCHER_STATUS.POSTED && v.id !== exceptId)
    .forEach((v) =>
      v.lines.forEach((l) => {
        if (!l.against) return;
        const key = `${l.against.voucherId}:${l.against.lineId}`;
        paid.set(key, round2((paid.get(key) || 0) + l.amount));
      }),
    );
  return paid;
}

/**
 * Every payable line of posted journals: its credit to a payable ledger, what has been paid, what is open.
 * book limits to one book; exceptId leaves one payment out (the one being edited); openOnly drops paid ones.
 */
export function payableItems(master, vouchers, { book = null, exceptId = null, openOnly = false } = {}) {
  const paid = paidAgainst(vouchers, { exceptId });
  return vouchers
    .filter((v) => v.type === 'journal' && v.status === VOUCHER_STATUS.POSTED && (!book || v.book === book))
    .flatMap((v) => {
      const entries = journalEntries(v);
      return entries.flatMap((e, entry) =>
        e.lines
          .filter((l) => l.side === 'Cr' && isPayableLedger(master, l.ledgerId))
          .map((l) => {
            const key = `${v.id}:${l.id}`;
            const done = paid.get(key) || 0;
            return {
              key,
              voucherId: v.id,
              number: v.number,
              date: v.date,
              book: v.book,
              lineId: l.id,
              entry,
              entryCount: entries.length,
              ledgerId: l.ledgerId,
              amount: l.amount,
              paid: done,
              open: round2(l.amount - done),
              funding: e.funding,
            };
          }),
      );
    })
    .filter((item) => !openOnly || item.open > 0);
}

/**
 * How much of each journal's payables is paid → Map(journalId → { total, paid, open, state }).
 * state: 'UNPAID' | 'PART' | 'PAID'. A journal with nothing payable is not in the map.
 */
export function journalPayStatuses(master, vouchers) {
  const map = new Map();
  payableItems(master, vouchers).forEach((item) => {
    const s = map.get(item.voucherId) || { total: 0, paid: 0, open: 0 };
    map.set(item.voucherId, { total: round2(s.total + item.amount), paid: round2(s.paid + item.paid), open: round2(s.open + item.open) });
  });
  map.forEach((s) => (s.state = s.open <= 0 ? 'PAID' : s.paid > 0 ? 'PART' : 'UNPAID'));
  return map;
}

/** The posted payments made against a journal → [{ payment, line }]. */
export function paymentsAgainst(vouchers, journalId) {
  return vouchers
    .filter((v) => v.type === 'payment' && v.status === VOUCHER_STATUS.POSTED)
    .flatMap((payment) => payment.lines.filter((l) => l.against?.voucherId === journalId).map((line) => ({ payment, line })));
}

/** A payment line's cost centre: the journal's it pays, else its own; null when it has none. */
export const lineFunding = (l) => l.against?.funding || l.funding || null;

/** Every donor / fund link on a voucher: the voucher's own, each journal entry's, or each payment line's. */
export function voucherFundings(v) {
  if (v.type === 'journal') return journalEntries(v).map((e) => e.funding).filter(Boolean);
  if (v.type === 'payment') return v.lines.map(lineFunding).filter(Boolean);
  return [v.funding].filter(Boolean);
}

/** 'Asha Trust · FP-031 · Education'; '' when there is no funding. */
export const fundingText = (f) => (f ? [f.donorName, f.fundLabel].filter(Boolean).join(' · ') : '');

/** The voucher's amount: the receipt / payment total, or a journal's debits. */
export function voucherTotal(v) {
  return round2(v.lines.filter((l) => v.type !== 'journal' || l.side === 'Dr').reduce((sum, l) => sum + l.amount, 0));
}

/**
 * What has come in on a fund: the posted receipts that name it, as { amount, count }.
 * Cancelled receipts don't count; exceptId (the receipt being edited) is left out.
 */
export function fundReceived(vouchers, fundId, exceptId = null) {
  if (fundId == null || fundId === '') return { amount: 0, count: 0 };
  const key = String(fundId);
  const list = vouchers.filter(
    (v) => v.type === 'receipt' && v.status === VOUCHER_STATUS.POSTED && v.id !== exceptId && v.funding?.fundId != null && String(v.funding.fundId) === key,
  );
  return { amount: round2(list.reduce((sum, v) => sum + voucherTotal(v), 0)), count: list.length };
}

/**
 * A fund's money in and out, from posted vouchers, as the Funding page's transaction rows:
 *  - in (CREDIT): each receipt that names the fund;
 *  - out (DEBIT): each payment, for its lines whose cost centre is the fund (its own, or the
 *    journal's it pays). Journals are not counted: the payment that settles one is the money out.
 * ledgerNames (Map id → name) names a payment's payees; row = { key, id (number), type, date,
 * amount, partyName, purpose, paymentModeLabel, reference, href }.
 */
export function fundTransactions(vouchers, fundId, ledgerNames = new Map()) {
  if (fundId == null || fundId === '') return [];
  const key = String(fundId);
  const isFund = (f) => f?.fundId != null && String(f.fundId) === key;
  const row = (v, type, amount, partyName, purpose) => ({
    key: v.id,
    id: v.number,
    type,
    date: v.date,
    amount,
    partyName,
    purpose: purpose || '',
    paymentModeLabel: v.mode || '',
    reference: v.reference || '',
    href: `${VOUCHER_TYPES[v.type].path}/${v.id}`,
  });
  return vouchers
    .filter((v) => v.status === VOUCHER_STATUS.POSTED)
    .flatMap((v) => {
      if (v.type === 'receipt' && isFund(v.funding)) {
        return [row(v, 'CREDIT', voucherTotal(v), v.funding.donorName || 'Donor', v.narration)];
      }
      if (v.type === 'payment') {
        const lines = v.lines.filter((l) => isFund(lineFunding(l)));
        if (!lines.length) return [];
        const payees = [...new Set(lines.map((l) => ledgerNames.get(l.ledgerId) || 'Deleted ledger'))];
        return [row(v, 'DEBIT', round2(lines.reduce((s, l) => s + l.amount, 0)), payees.join(', '), v.narration)];
      }
      return [];
    });
}

/** Double-entry view: every Dr and Cr, the cash / bank side included. */
export function postings(v) {
  if (v.type === 'journal') return v.lines;
  const cfg = VOUCHER_TYPES[v.type];
  const account = {
    ledgerId: v.accountId,
    side: cfg.accountSide,
    amount: voucherTotal(v),
    note: '',
  };
  return cfg.accountSide === 'Dr' ? [account, ...v.lines] : [...v.lines, account];
}

// ── Writes ──────────────────────────────────────────────────────────────────

function newId() {
  return `v-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}`;
}

/** Save a new voucher → the stored voucher with its number. Throws ValidationError. */
export function createVoucher(storage, type, form, master, { actor = null, now = new Date(), sample = false } = {}) {
  const vouchers = loadVouchers(storage);
  const errors = validateVoucher(type, form, master, { vouchers });
  if (Object.keys(errors).length) throw new ValidationError(errors);
  tallyClash(vouchers, type, form, null);
  const saved = {
    id: newId(),
    type,
    number: nextNumber(vouchers, type, form.date, voucherBook(type, form, master)),
    ...toStored(type, form),
    status: VOUCHER_STATUS.POSTED,
    createdBy: actor,
    createdAt: now.toISOString(),
    ...(sample ? { sample: true } : {}),
  };
  saveVouchers(storage, [saved, ...vouchers]);
  return saved;
}

/** The same Tally voucher (type + number) can't be on two live vouchers. Throws ValidationError. */
function tallyClash(vouchers, type, form, exceptId) {
  const no = String(form.tallyVoucherNo || '')
    .trim()
    .toUpperCase();
  if (!VOUCHER_TYPES[type].tally || !no) return;
  const tallyType = tallyTypeOf(type, form.tallyVoucherType);
  const hit = vouchers.find(
    (v) => v.id !== exceptId && v.type === type && v.status !== VOUCHER_STATUS.CANCELLED && v.tallyVoucherType === tallyType && String(v.tallyVoucherNo || '').toUpperCase() === no,
  );
  if (hit)
    throw new ValidationError({
      tallyVoucherNo: `${tallyType} ${String(form.tallyVoucherNo).trim()} is already on ${hit.number}.`,
    });
}

/** Replace a posted voucher's details; its number and type stay. Throws ValidationError. */
export function updateVoucher(storage, id, form, master, { actor = null, now = new Date() } = {}) {
  const vouchers = loadVouchers(storage);
  const current = vouchers.find((v) => v.id === id);
  if (!current) throw new ValidationError({ form: 'This voucher no longer exists.' });
  if (current.status !== VOUCHER_STATUS.POSTED) throw new ValidationError({ form: 'A cancelled voucher can’t be edited.' });
  const errors = validateVoucher(current.type, form, master, { vouchers, exceptId: id });
  if (Object.keys(errors).length) throw new ValidationError(errors);
  tallyClash(vouchers, current.type, form, id);
  const stored = toStored(current.type, form);
  if (current.type === 'journal') keepPaidLines(master, vouchers, current, stored);
  const saved = {
    ...current,
    ...stored,
    updatedBy: actor,
    updatedAt: now.toISOString(),
  };
  saveVouchers(
    storage,
    vouchers.map((v) => (v.id === id ? saved : v)),
  );
  return saved;
}

/**
 * An edited journal must keep every line that payments were made against: same ledger, still a
 * credit, and not less than what was paid. Throws ValidationError otherwise.
 */
function keepPaidLines(master, vouchers, current, stored) {
  const paid = paidAgainst(vouchers);
  const before = journalEntries(current).flatMap((e) => e.lines);
  before.forEach((old) => {
    const done = paid.get(`${current.id}:${old.id}`) || 0;
    if (!done) return;
    const now = stored.lines.find((l) => l.id === old.id);
    const name = master.ledgers.find((l) => l.id === old.ledgerId)?.name || 'A payable line';
    if (!now || now.ledgerId !== old.ledgerId || now.side !== 'Cr' || now.amount < done) {
      throw new ValidationError({
        form: `${name} (${formatINR(old.amount)}) has ${formatINR(done)} paid against it. Keep that line with at least ${formatINR(done)}, or cancel the payment first.`,
      });
    }
  });
}

/**
 * Delete every voucher of one type for good (cancelled ones too) → how many went.
 * Journals that payments pay can't go: delete those payments first. Throws ValidationError.
 */
export function deleteVouchersOfType(storage, type) {
  const vouchers = loadVouchers(storage);
  if (type === 'journal') {
    const paying = vouchers.filter((v) => v.type === 'payment' && v.lines.some((l) => l.against));
    if (paying.length) {
      throw new ValidationError({
        form: `${paying.length} payment voucher${paying.length === 1 ? ' pays' : 's pay'} these journals. Delete the payment vouchers first, then the journals.`,
      });
    }
  }
  const kept = vouchers.filter((v) => v.type !== type);
  saveVouchers(storage, kept);
  return vouchers.length - kept.length;
}

/** Mark a voucher cancelled (it stays on record, out of balances). Throws ValidationError. */
export function cancelVoucher(storage, id, { reason, actor = null, now = new Date() } = {}) {
  const vouchers = loadVouchers(storage);
  const current = vouchers.find((v) => v.id === id);
  if (!current) throw new ValidationError({ form: 'This voucher no longer exists.' });
  if (current.status === VOUCHER_STATUS.CANCELLED) throw new ValidationError({ form: 'This voucher is already cancelled.' });
  if (!String(reason || '').trim())
    throw new ValidationError({
      reason: 'Say why the voucher is being cancelled.',
    });
  if (current.type === 'journal') {
    const numbers = [...new Set(paymentsAgainst(vouchers, id).map(({ payment }) => payment.number))];
    if (numbers.length) throw new ValidationError({ reason: `${numbers.join(', ')} ${numbers.length > 1 ? 'are' : 'is'} paid against this journal. Cancel ${numbers.length > 1 ? 'those payments' : 'that payment'} first.` });
  }
  const saved = {
    ...current,
    status: VOUCHER_STATUS.CANCELLED,
    cancelReason: String(reason).trim(),
    cancelledBy: actor,
    cancelledAt: now.toISOString(),
  };
  saveVouchers(
    storage,
    vouchers.map((v) => (v.id === id ? saved : v)),
  );
  return saved;
}

// ── Reads across vouchers ───────────────────────────────────────────────────

/** Every ledger any voucher (cancelled ones too) refers to; they can't be deleted. */
export function usedLedgerIds(vouchers) {
  const ids = new Set();
  vouchers.forEach((v) => {
    if (v.accountId) ids.add(v.accountId);
    v.lines.forEach((l) => ids.add(l.ledgerId));
  });
  return ids;
}

/**
 * Current balance of each ledger: its opening balance plus posted vouchers.
 * → Map(ledgerId → signed amount; Dr positive, Cr negative). exceptId leaves one voucher out (the one being edited).
 */
export function ledgerBalances(master, vouchers, { exceptId = null } = {}) {
  const map = new Map();
  master.ledgers.forEach((l) => map.set(l.id, (l.drCr === 'Cr' ? -1 : 1) * (Number(l.openingBalance) || 0)));
  vouchers
    .filter((v) => v.status === VOUCHER_STATUS.POSTED && v.id !== exceptId)
    .forEach((v) => postings(v).forEach((p) => map.set(p.ledgerId, round2((map.get(p.ledgerId) || 0) + (p.side === 'Dr' ? p.amount : -p.amount)))));
  return map;
}

/** -2500 → '₹2,500.00 Cr' */
export function formatBalance(signed) {
  const n = Number(signed) || 0;
  return `${formatINR(Math.abs(n))} ${n < 0 ? 'Cr' : 'Dr'}`;
}
