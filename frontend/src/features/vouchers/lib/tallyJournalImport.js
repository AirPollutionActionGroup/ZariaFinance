/**
 * Import journal vouchers from a Tally Day Book (or Journal Register) exported
 * to Excel / CSV. Pure functions, no React.
 *
 * The Day Book lists each voucher as: a first row with the date, ledger,
 * Vch Type, Vch No. and amount; a row for each other ledger (Debit or Credit);
 * under a ledger, its cost centre allocation — a category row ("Donor") and a
 * row per cost centre with its amount and Dr / Cr; a note in a column to the
 * right of Credit; and the narration as the last row.
 *
 * Only journals are taken (Vch Type Journal, Payroll, Debit Note, Credit Note,
 * Reversing Journal); payments, receipts and contras are counted and left out.
 * Each journal becomes one voucher with one entry; its ledgers are found by
 * name in the chosen book's chart, and its donor comes from its cost centre.
 */
import { parseTallyAmount, parseTallyDate } from '../../tally-import/lib/tallyParser.js';
import { masterForBook } from '../../payment-master/lib/accountStore.js';
import { formatINR, parseAmount, validateVoucher, VOUCHER_STATUS } from './voucherStore.js';
import { VOUCHER_TYPES } from './voucherTypes.js';

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const key = (s) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const HEADERS = {
  date: ['date', 'voucher_date', 'vch_date'],
  particulars: ['particulars', 'ledger', 'ledger_name', 'account'],
  vchType: ['vch_type', 'voucher_type'],
  vchNo: ['vch_no', 'voucher_no', 'voucher_number', 'vch_number'],
  debit: ['debit', 'debit_amount', 'dr'],
  credit: ['credit', 'credit_amount', 'cr'],
};

const TOTAL_ROW = /^(grand\s+)?total\b|opening\s+balance|closing\s+balance|carried\s+over|brought\s+forward/i;

export const JOURNAL_TALLY_TYPES = VOUCHER_TYPES.journal.tallyTypes;

/** Tally's voucher type → the journal type it is ("journal" → "Journal"), or null for a payment, receipt … */
export function journalTallyType(type) {
  return JOURNAL_TALLY_TYPES.find((t) => norm(t) === norm(type)) || null;
}

function findHeader(rows) {
  for (let r = 0; r < Math.min(rows.length, 30); r += 1) {
    const names = rows[r].map(key);
    const at = {};
    Object.entries(HEADERS).forEach(([field, options]) => {
      const i = options.map((o) => names.indexOf(o)).find((x) => x >= 0);
      if (i != null) at[field] = i;
    });
    if (Object.keys(HEADERS).every((f) => at[f] != null)) return { row: r, at };
  }
  return null;
}

/**
 * Rows of cells (readXlsx / parseCsv) → { company, period, vouchers, error }.
 * voucher: { fileRow, date, type, number, narration, lines: [{ ledger, dr, cr, note, costCentres: [{ category, name, amount, side }] }] }
 */
export function readDayBook(table) {
  const rows = (table || []).map((cells) => (cells || []).map((c) => String(c ?? '').trim()));
  const header = findHeader(rows);
  if (!header) {
    return {
      company: '',
      vouchers: [],
      error: 'Could not find the column headings Date, Particulars, Vch Type, Vch No., Debit and Credit. In Tally, open the Day Book (or Journal Register), show Vch Type and Vch No., and export it to Excel.',
    };
  }
  const { at } = header;
  const company = rows.slice(0, header.row).map((r) => r.find(Boolean)).find(Boolean) || '';
  const period = rows.slice(0, header.row).map((r) => r.find(Boolean)).find((t) => /\bto\b/i.test(t || '')) || '';
  const firstAmountCol = Math.min(at.vchType, at.vchNo, at.debit, at.credit);
  // Columns between Particulars and Vch Type hold a cost centre's amount and Dr / Cr; columns after Credit, a note.
  const allocCols = rows[header.row].map((_, i) => i).filter((i) => i > at.particulars && i < firstAmountCol);
  const lastAmountCol = Math.max(at.debit, at.credit);

  const vouchers = [];
  let current = null;
  let lastDate = null;
  let pending = null; // a text-only row: a cost category if allocations follow it, else narration
  let category = null;

  const addNarration = (text) => {
    if (!current || !text) return;
    current.narration = current.narration ? `${current.narration} ${text}` : text;
  };
  const flush = () => {
    addNarration(pending);
    pending = null;
  };

  for (let r = header.row + 1; r < rows.length; r += 1) {
    const cells = rows[r];
    const cell = (i) => cells[i] || '';
    const particulars = cell(at.particulars).replace(/\s+/g, ' ');
    const dateText = cell(at.date);
    const type = cell(at.vchType);
    const number = cell(at.vchNo);
    const dr = parseTallyAmount(cell(at.debit));
    const cr = parseTallyAmount(cell(at.credit));
    const note = cells.slice(lastAmountCol + 1).filter(Boolean).join(' ');
    if (!cells.some(Boolean)) continue;
    if (TOTAL_ROW.test(particulars) || TOTAL_ROW.test(dateText)) continue;

    const money = dr || cr;
    const date = parseTallyDate(dateText);
    if (money && particulars) {
      // A negative amount, or one marked the other side, belongs to the other column.
      const side = dr ? (dr.side === 'CR' || dr.side === 'NEG' ? 'cr' : 'dr') : cr.side === 'DR' || cr.side === 'NEG' ? 'dr' : 'cr';
      const amount = (dr || cr).value;
      const line = { ledger: particulars, dr: side === 'dr' ? amount : 0, cr: side === 'cr' ? amount : 0, note: note || '', costCentres: [], fileRow: r + 1 };
      if (type || number || date) {
        flush();
        if (date) lastDate = date;
        current = { fileRow: r + 1, date: date || lastDate, type, number, narration: '', lines: [] };
        vouchers.push(current);
      } else {
        flush();
      }
      category = null;
      if (current) current.lines.push(line);
      continue;
    }

    // A cost centre row: a name with an amount in the columns before Vch Type.
    const allocAmount = allocCols.map((i) => parseTallyAmount(cell(i))).find(Boolean);
    if (particulars && allocAmount && current?.lines.length) {
      if (pending) category = pending;
      pending = null;
      const sideText = allocCols.map((i) => cell(i)).find((t) => /^(dr|cr)$/i.test(t));
      const side = sideText ? sideText[0].toUpperCase() + sideText[1].toLowerCase() : allocAmount.side === 'CR' ? 'Cr' : 'Dr';
      current.lines[current.lines.length - 1].costCentres.push({ category: category || '', name: particulars, amount: allocAmount.value, side });
      continue;
    }

    if (particulars) {
      flush();
      pending = particulars;
    }
  }
  flush();
  return { company, period, vouchers: vouchers.filter((v) => v.lines.length), error: vouchers.length ? null : 'No vouchers with an amount were found below the headings.' };
}

/** The book a Day Book most likely belongs to: FC when the company name says FCRA / FC. */
export function guessDayBookBook(company) {
  return /\bfc(ra)?\b/i.test(company || '') ? 'FC' : 'LC';
}

/** The cost centres a journal's lines are booked to (names, in order, no repeats). */
export function costCentresOf(voucher) {
  return [...new Set(voucher.lines.flatMap((l) => l.costCentres.map((c) => c.name)))];
}

/** A ledger name as matched against the chart (case and spacing ignored). */
export const ledgerKey = norm;

/** Tally ledger names in the Day Book's vouchers of one kind (journals unless `isMine` says) that are not in the book's chart (in file order). */
export function missingLedgers(dayBook, master, book, isMine = (v) => journalTallyType(v.type)) {
  const names = new Set(masterForBook(master, book).ledgers.map((l) => norm(l.name)));
  return [
    ...new Set(
      dayBook.vouchers
        .filter(isMine)
        .flatMap((v) => v.lines.map((l) => l.ledger))
        .filter((n) => !names.has(norm(n))),
    ),
  ];
}

const words = (s) => new Set(norm(s).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !/^\d+$/.test(w)));
const numbered = (s) => /^\s*\d+\s*[.)-]/.test(s);

/**
 * Where each Tally ledger that is not in the chart most likely belongs → Map(name → { groupId, groupName, why }).
 * A name that starts with a group's name goes under that group ("Salary Payable-Mohan" → Salary Payable);
 * otherwise under the group of the most alike ledger ("08. Communication Expense" → where "03. Rent Expense" is).
 * Built-in groups that hold no ledgers of their own (the primary groups) are suggested only by name.
 */
export function suggestLedgerGroups(names, master, book) {
  const chart = masterForBook(master, book);
  const groupName = new Map(chart.groups.map((g) => [g.id, g.name]));
  const groups = [...chart.groups].sort((a, b) => b.name.length - a.name.length);
  const ledgers = chart.ledgers.filter((l) => l.groupId && !l.builtIn).map((l) => ({ l, w: words(l.name), n: numbered(l.name) }));
  const out = new Map();
  names.forEach((name) => {
    const key = norm(name).replace(/[^a-z0-9]+/g, ' ').trim();
    const byName = groups.find((g) => {
      const gk = norm(g.name).replace(/[^a-z0-9]+/g, ' ').trim();
      return gk && key.startsWith(gk) && key.length > gk.length;
    });
    if (byName) {
      out.set(name, { groupId: byName.id, groupName: byName.name, why: `Name starts with “${byName.name}”` });
      return;
    }
    const w = words(name);
    const n = numbered(name);
    let best = null;
    ledgers.forEach((x) => {
      const shared = [...w].filter((t) => x.w.has(t)).length;
      const score = shared / Math.max(w.size, x.w.size, 1) + (n && x.n ? 0.5 : 0);
      if (score > 0 && (!best || score > best.score)) best = { score, l: x.l };
    });
    if (best) out.set(name, { groupId: best.l.groupId, groupName: groupName.get(best.l.groupId) || '', why: `Like “${best.l.name}”` });
  });
  return out;
}

const toPaise = (n) => Math.round(n * 100);

/** An amount in paise shared by weights (largest remainder, so the parts add up exactly). */
function share(total, weights) {
  const sum = weights.reduce((t, w) => t + w, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((t, p) => t + p, 0);
  raw
    .map((r, i) => [r - Math.floor(r), i])
    .sort((x, y) => y[0] - x[0])
    .forEach(([, i]) => {
      if (left > 0) {
        parts[i] += 1;
        left -= 1;
      }
    });
  return parts;
}

/**
 * A journal booked to several cost centres → one part per cost centre, each balanced, or null when it can't be split.
 * A line with an allocation is shared by its allocation; a line without one by each centre's share of all the
 * net allocations. Paise lost to rounding are evened out on a line every part has.
 * → [{ centre, lines: [{ index, ledger, dr, cr, note }] }]
 */
export function splitByCostCentre(voucher) {
  const centres = costCentresOf(voucher);
  if (centres.length < 2) return null;
  const allocOf = (line) => centres.map((c) => line.costCentres.filter((x) => x.name === c).reduce((t, x) => t + x.amount, 0));
  // Each centre's net allocation (debit lines add, credit lines take away) shares the lines that have none.
  const totals = centres.map((_, i) => voucher.lines.reduce((t, l) => t + (l.dr ? 1 : -1) * allocOf(l)[i], 0));
  if (totals.some((t) => t <= 0)) return null;
  const parts = voucher.lines.map((l) => {
    const amount = toPaise(l.dr || l.cr);
    const own = allocOf(l);
    return share(amount, own.some(Boolean) ? own : totals);
  });
  // Even out each part's Dr − Cr on a line shared by every centre.
  const diff = centres.map((_, c) => voucher.lines.reduce((t, l, i) => t + (l.dr ? parts[i][c] : -parts[i][c]), 0));
  if (diff.some(Boolean)) {
    if (diff.some((d) => Math.abs(d) > voucher.lines.length * centres.length)) return null; // not just rounding
    const fix = voucher.lines.findIndex((l, i) => parts[i].every((p, c) => p > 0 && (l.dr ? p - diff[c] : p + diff[c]) >= 0));
    if (fix < 0) return null;
    parts[fix] = parts[fix].map((p, c) => (voucher.lines[fix].dr ? p - diff[c] : p + diff[c]));
  }
  return centres.map((centre, c) => ({
    centre,
    lines: voucher.lines
      .map((l, i) => ({ index: i, ledger: l.ledger, dr: l.dr ? parts[i][c] / 100 : 0, cr: l.cr ? parts[i][c] / 100 : 0, note: l.note || '' }))
      .filter((l) => l.dr || l.cr),
  }));
}

/** Ids of ledgers that will be made when the journals are imported start with this. */
export const PENDING_LEDGER = 'new-ledger:';
export const isPendingLedger = (id) => String(id || '').startsWith(PENDING_LEDGER);

/**
 * The chart with the ledgers still to be made added, so journals using them can be checked now.
 * newLedgers: Map(Tally name → groupId).
 */
export function withNewLedgers(master, book, newLedgers) {
  if (!newLedgers?.size) return master;
  const groups = new Set(masterForBook(master, book).groups.map((g) => g.id));
  const extra = [...newLedgers]
    .filter(([, groupId]) => groups.has(groupId))
    .map(([name, groupId]) => ({ id: `${PENDING_LEDGER}${norm(name)}`, name: String(name).trim().replace(/\s+/g, ' '), groupId, book, openingBalance: 0, drCr: 'Dr', pending: true }));
  return { ...master, ledgers: [...master.ledgers, ...extra] };
}

const formLine = (ledgerIdOf) => (l) => ({ ledgerId: ledgerIdOf(l.ledger), debit: l.dr ? String(l.dr) : '', credit: l.cr ? String(l.cr) : '', note: l.note || '' });
const entryFunding = (f) => ({ donorId: f?.donorId ?? '', donorName: f?.donorName ?? '', fundId: f?.donorId ? (f?.fundId ?? '') : '', fundLabel: f?.donorId ? (f?.fundLabel ?? '') : '' });

/**
 * A journal read from the Day Book → { form, lineSource }: the voucher form it imports as (ledger ids '' when not found)
 * and, for each entry's line, the file line it came from. parts (splitByCostCentre) make one entry per cost centre.
 */
function formOf(voucher, tallyType, book, ledgerIdOf, funding, parts, fundingFor) {
  const entries = parts
    ? parts.map((p) => ({ ...entryFunding(fundingFor(p.centre)), lines: p.lines.map(formLine(ledgerIdOf)) }))
    : [{ ...entryFunding(funding), lines: voucher.lines.map(formLine(ledgerIdOf)) }];
  return {
    form: { date: voucher.date || '', book, tallyVoucherType: tallyType, tallyVoucherNo: voucher.number || '', narration: voucher.narration || '', entries },
    lineSource: parts ? parts.map((p) => p.lines.map((l) => l.index)) : [voucher.lines.map((_, i) => i)],
    centres: parts ? parts.map((p) => p.centre) : null,
  };
}

/** validateVoucher's errors → readable reasons ("Rent Payable: Enter an amount."). context: validateVoucher's (vouchers for a payment's "against"). */
export function readableErrors(type, form, master, context = {}) {
  const nameOf = new Map(master.ledgers.map((l) => [l.id, l.name]));
  const entries = form.entries || [];
  return Object.entries(validateVoucher(type, form, master, context)).map(([field, message]) => {
    const m = field.match(/^(?:entries\.(\d+)\.)?lines\.(\d+)\./);
    if (!m) return message;
    const line = m[1] != null ? entries[Number(m[1])]?.lines?.[Number(m[2])] : form.lines?.[Number(m[2])];
    const where = (line && nameOf.get(line.ledgerId)) || `Line ${Number(m[2]) + 1}`;
    return `${m[1] != null && entries.length > 1 ? `Entry ${Number(m[1]) + 1}, ` : ''}${where}: ${message}`;
  });
}

/**
 * What importing the Day Book's journals into one book would do.
 * master: both books' charts; existing: the stored vouchers;
 * donorFor(costCentre) → { donorId, donorName, fundId?, fundLabel? } | null;
 * split: a journal booked to several cost centres becomes one entry per cost centre (default true);
 * ledgerFor(tallyName) → a chart ledger id the user chose for a Tally ledger not in the chart, or '';
 * edits: Map(voucher.fileRow → form) — journals the user changed, used as they are;
 * newLedgers: Map(Tally name → groupId) — ledgers made at import (see withNewLedgers); a row lists them in `creates`.
 * → rows: [{ id, voucher, status: 'READY' | 'ERROR' | 'DUPLICATE' | 'OTHER', reasons, notes, form, edited, donorName }]
 */
export function planJournalImport(dayBook, master, book, { existing = [], donorFor = () => null, ledgerFor = () => '', edits = new Map(), split = true, newLedgers = null } = {}) {
  master = withNewLedgers(master, book, newLedgers);
  const pendingName = new Map(master.ledgers.filter((l) => l.pending).map((l) => [l.id, l.name]));
  const chart = masterForBook(master, book);
  const ledgerByName = new Map(chart.ledgers.map((l) => [norm(l.name), l.id]));
  const inChart = new Set(chart.ledgers.map((l) => l.id));
  const ledgerIdOf = (name) => ledgerByName.get(norm(name)) || (inChart.has(ledgerFor(name)) ? ledgerFor(name) : '');
  const taken = new Set(
    existing
      .filter((v) => v.type === 'journal' && v.status !== VOUCHER_STATUS.CANCELLED)
      .map((v) => `${norm(v.tallyVoucherType)}|${norm(v.tallyVoucherNo)}`),
  );
  const seen = new Set();

  return dayBook.vouchers.map((voucher) => {
    const id = voucher.fileRow;
    const tallyType = journalTallyType(voucher.type);
    if (!tallyType) return { id, voucher, status: 'OTHER', reasons: [`${voucher.type || 'No Vch Type'} — not a journal`], notes: [] };

    const edited = edits.get(id) || null;
    const centres = costCentresOf(voucher);
    const donor = centres.length === 1 ? donorFor(centres[0]) : null;
    const parts = !edited && split && centres.length > 1 ? splitByCostCentre(voucher) : null;
    const built = edited ? null : formOf(voucher, tallyType, book, ledgerIdOf, donor, parts, donorFor);
    const form = edited ? { ...edited, book } : built.form;
    const donorNames = [...new Set((form.entries || []).map((e) => e.donorName).filter(Boolean))];
    const fundNames = [...new Set((form.entries || []).map((e) => e.fundLabel).filter(Boolean))];
    const creates = [...new Set((form.entries || []).flatMap((e) => e.lines.map((l) => pendingName.get(l.ledgerId)).filter(Boolean)))];
    const base = { id, voucher, form, creates, edited: Boolean(edited), donorName: donorNames.join(', '), fundLabel: fundNames.join(', '), lineSource: built?.lineSource || null, entryCentres: built?.centres || null };

    const no = norm(form.tallyVoucherNo);
    const dupKey = `${norm(form.tallyVoucherType)}|${no}`;
    if (no && taken.has(dupKey)) return { ...base, status: 'DUPLICATE', reasons: [`${form.tallyVoucherType} ${form.tallyVoucherNo} is already imported`], notes: [] };
    if (no && seen.has(dupKey)) return { ...base, status: 'DUPLICATE', reasons: [`${form.tallyVoucherType} ${form.tallyVoucherNo} is in the file twice`], notes: [] };
    if (no) seen.add(dupKey);

    const reasons = [];
    let missing = [];
    if (!edited) {
      if (!voucher.date) reasons.push('The date was not understood');
      missing = [...new Set(voucher.lines.filter((l) => !ledgerIdOf(l.ledger)).map((l) => l.ledger))];
      missing.forEach((name) => reasons.push(`Ledger “${name}” is not in the ${book} chart`));
    }
    if (!missing.length) reasons.push(...readableErrors('journal', form, master).filter((r) => !reasons.includes(r)));

    const notes = [];
    if (!edited) {
      if (parts) {
        notes.push(`Split into ${parts.length} entries by cost centre (${centres.join(', ')})`);
        const blank = parts.filter((p) => !donorFor(p.centre)).map((p) => p.centre);
        if (blank.length) notes.push(`No donor chosen for ${blank.join(', ')}`);
      } else if (centres.length > 1) notes.push(`Several cost centres (${centres.join(', ')}) — ${split ? 'amounts don’t split evenly, ' : ''}donor left blank`);
      else if (centres.length === 1 && !donor) notes.push(`Cost centre “${centres[0]}” has no donor chosen`);
    }
    return { ...base, status: reasons.length ? 'ERROR' : 'READY', reasons, notes };
  });
}

/** A row's total (a journal's debits, a payment's lines): the form's, else the file's. */
export function rowAmount(row) {
  if (row.form?.entries) return row.form.entries.flatMap((e) => e.lines).reduce((t, l) => t + (parseAmount(l.debit) || 0), 0);
  // A payment / receipt: its lines' amounts.
  if (row.form?.lines) return row.form.lines.reduce((t, l) => t + (parseAmount(l.amount) || 0), 0);
  return row.voucher.lines.reduce((t, l) => t + l.dr, 0);
}
export const rowTotal = (row) => formatINR(rowAmount(row));
