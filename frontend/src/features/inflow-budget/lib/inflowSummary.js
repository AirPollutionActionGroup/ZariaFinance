/**
 * Figures for the inflow summary strip, from view rows (toInflowView). Each
 * piece lines up with a table filter, so clicking it shows exactly those rows.
 */
import { RECEIPT_STATUS } from '../constants.js';

/** Bar segments, in the order they are drawn. */
export const SPLIT_ORDER = Object.freeze([
  { key: 'received', label: 'Received', status: RECEIPT_STATUS.RECEIVED },
  { key: 'overdue', label: 'Overdue', status: RECEIPT_STATUS.OVERDUE },
  { key: 'pending', label: 'Pending', status: RECEIPT_STATUS.PENDING },
  { key: 'partial', label: 'Part received', status: RECEIPT_STATUS.PARTIAL },
  { key: 'due', label: 'Due later', status: RECEIPT_STATUS.DUE },
]);

const OUTSTANDING_KEY = {
  [RECEIPT_STATUS.OVERDUE]: 'overdue',
  [RECEIPT_STATUS.PENDING]: 'pending',
  [RECEIPT_STATUS.PARTIAL]: 'partial',
  [RECEIPT_STATUS.DUE]: 'due',
};

/**
 * The expected money split into what has come in and what is still owed, by status.
 * Received is capped at each tranche's expected amount, so the parts add up to expected.
 */
export function statusSplit(rows) {
  const split = { received: 0, overdue: 0, pending: 0, partial: 0, due: 0 };
  for (const r of rows) {
    split.received += Math.min(r.received, r.expected);
    const key = OUTSTANDING_KEY[r.status];
    if (key) split[key] += r.outstanding;
  }
  return split;
}

/** Donors with late money (Overdue or Pending), most owed first: [{ donor, amount, count }]. */
export function lateDonors(rows, limit = 3) {
  const byDonor = new Map();
  for (const r of rows) {
    if (r.status !== RECEIPT_STATUS.OVERDUE && r.status !== RECEIPT_STATUS.PENDING) continue;
    if (!(r.outstanding > 0)) continue;
    const name = r.donor || '—';
    const cur = byDonor.get(name) || { donor: name, amount: 0, count: 0 };
    cur.amount += r.outstanding;
    cur.count += 1;
    byDonor.set(name, cur);
  }
  return [...byDonor.values()].sort((a, b) => b.amount - a.amount || a.donor.localeCompare(b.donor)).slice(0, limit);
}
