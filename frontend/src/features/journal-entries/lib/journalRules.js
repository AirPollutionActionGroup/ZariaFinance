/**
 * Rules and messages shared by the New Journal Entry form and the journal import, so both say the
 * same thing for the same problem.
 */
import { formatInrExact } from '../../../lib/format/currency.js';
import { JOURNAL_STATUS } from './journalStore.js';

const typed = (v) => String(v ?? '').trim();

/** An entry can't take a fund past its grant total: the message when it would. */
export function grantLimitMessage(fund, left, total) {
  const ofTotal = total != null ? ` of ${formatInrExact(total)}` : '';
  return left > 0
    ? `More than the ${fund} grant — only ${formatInrExact(left)}${ofTotal} is left`
    : `Nothing is left of the ${fund} grant${total != null ? ` (${formatInrExact(total)})` : ''} — debit notes and entries waiting for one already use it all`;
}

/**
 * An entry for more than the fund has received is saved, with this warning. `received`: what the fund
 * has received so far (0 → it says nothing has been received, rather than "no balance").
 */
export function fundShortMessage(fund, available, amount, received = null) {
  const left = Math.max(available, 0);
  const short = formatInrExact(amount - left);
  if (received === 0) {
    return `Nothing received into ${fund} yet — this entry is ${short} more than it holds. It is imported; its debit note can be issued once money is received.`;
  }
  return `${fund} has ${left > 0 ? `only ${formatInrExact(left)}` : 'nothing left'} of the money received — ${short} short. It is imported; its debit note can be issued once the fund receives more.`;
}

const signedInr = (n) => (n < 0 ? `−${formatInrExact(-n)}` : formatInrExact(n));

/**
 * A row that takes its outflow line over budget needs a reason: the message, with how the amount left
 * was worked out. `remaining`: budget − debit notes; `waiting`: entries no debit note has picked up yet;
 * `above`: earlier rows in the file on the same line.
 */
export function lineOverMessage(lineId, { remaining, waiting = 0, above = 0, amount }) {
  const left = remaining - waiting - above;
  const less = [
    waiting > 0 ? `${formatInrExact(waiting)} on entries waiting for a debit note` : null,
    above > 0 ? `${formatInrExact(above)} on rows above in this file` : null,
  ].filter(Boolean);
  const how = less.length ? ` (${signedInr(remaining)} after debit notes, less ${less.join(' and ')})` : '';
  return `Takes ${lineId} over budget by ${formatInrExact(amount - left)} — only ${signedInr(left)} is left${how} — over_budget_reason is required`;
}

/** A row on a different book from the rest of the file: a suggestion only — the row keeps its book. */
export function bookMixMessage(book, fileBook, fromRow) {
  return `Book: this row is ${book}, but the file is ${fileBook} (from row ${fromRow}) — import one book at a time: put ${book} rows in their own file, or use ${fileBook} if that was meant`;
}

export const tallyKey = (type, no) => `${typed(type)}|${typed(no)}`.toUpperCase();
export const tallyLabel = (type, no) => (typed(type) ? `${typed(type)} ${typed(no)}` : typed(no));
export const sameEntryKey = (e) => `${e.date}|${typed(e.outflowLineId).toUpperCase()}|${Number(e.amount).toFixed(2)}`;

/**
 * Possible duplicates of `entry` among saved entries (cancelled ones and `exceptId` left out): the same
 * Tally voucher, or the same date + outflow line + amount. Warnings only — they don't stop a save.
 */
export function duplicateWarnings(entry, existing = [], exceptId = null) {
  const others = existing.filter((e) => e.status !== JOURNAL_STATUS.CANCELLED && e.id !== exceptId);
  const out = [];
  if (typed(entry.tallyVoucherNo)) {
    const key = tallyKey(entry.tallyVoucherType, entry.tallyVoucherNo);
    const hit = others.find((e) => typed(e.tallyVoucherNo) && tallyKey(e.tallyVoucherType, e.tallyVoucherNo) === key);
    if (hit) out.push(`Possible duplicate: Tally voucher ${tallyLabel(entry.tallyVoucherType, entry.tallyVoucherNo)} is already on ${hit.id}`);
  }
  if (entry.date && entry.outflowLineId && Number(entry.amount) > 0) {
    const key = sameEntryKey(entry);
    const hit = others.find((e) => sameEntryKey(e) === key);
    if (hit) out.push(`Possible duplicate: ${hit.id} has the same date, outflow line and amount`);
  }
  return out;
}
