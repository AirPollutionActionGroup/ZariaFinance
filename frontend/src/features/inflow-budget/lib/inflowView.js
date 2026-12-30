/**
 * An inflow line (grant tranche) from the API → the view row the pages and
 * exports share: status, amounts as numbers, outstanding, year, quarter and
 * days late, all worked out "as at" one moment so every figure agrees.
 */
import { financialYearOf } from '../../budget/lib/financialYear.js';
import { OVERDUE_THRESHOLD_DAYS, RECEIPT_STATUS } from '../constants.js';
import { getRowStatus } from './status.js';

const DAY = 24 * 60 * 60 * 1000;

/** Indian FY quarter key (q1 = Apr–Jun … q4 = Jan–Mar) for a date string. */
export function quarterOf(date) {
  if (!date) return null;
  const m = new Date(date).getMonth(); // 0 = Jan
  return `q${m >= 3 ? Math.floor((m - 3) / 3) + 1 : 4}`;
}

/**
 * Is a view row's unpaid money late, and how late: 'overdue', 'pending' or null.
 * Overdue / Pending rows are; a Part received row is too once its expected date has
 * passed (same 15-day line), so the money still owed on it counts as late.
 */
export function lateBucket(r) {
  if (!(r.outstanding > 0)) return null;
  if (r.status === RECEIPT_STATUS.OVERDUE) return 'overdue';
  if (r.status === RECEIPT_STATUS.PENDING) return 'pending';
  if (r.status === RECEIPT_STATUS.PARTIAL && r.daysLate > 0) return r.daysLate > OVERDUE_THRESHOLD_DAYS ? 'overdue' : 'pending';
  return null;
}

/** "10 tranches · 1 part received" for a list of late rows. */
export function lateCountText(rows) {
  const part = rows.filter((r) => r.status === RECEIPT_STATUS.PARTIAL).length;
  const whole = rows.length - part;
  return `${whole} ${whole === 1 ? 'tranche' : 'tranches'}${part ? ` · ${part} part received` : ''}`;
}

export function toInflowView(row, asAt) {
  const status = getRowStatus(row, asAt);
  const expected = Number(row.expectedAmount || 0);
  const received = row.actualAmount != null ? Number(row.actualAmount) : 0;
  return {
    ...row,
    status,
    expected,
    received,
    outstanding: Math.max(0, expected - received),
    extra: Math.max(0, received - expected),
    fy: row.expectedDate ? financialYearOf(new Date(row.expectedDate)) : '',
    quarter: quarterOf(row.expectedDate),
    daysLate:
      status === RECEIPT_STATUS.RECEIVED || !row.expectedDate
        ? 0
        : Math.max(0, Math.floor((asAt - new Date(row.expectedDate)) / DAY)),
  };
}

/**
 * A tranche's line ("Final tranche — Clean Air Programme") split for display:
 * whether it is the final tranche, what it is for, and its number from the code (…-T2 → 2).
 */
export function trancheParts(row) {
  const m = /^(Final|Grant) tranche — (.*)$/.exec(row.line || '');
  const num = /-T(\d+)$/.exec(row.trancheCode || '');
  return {
    final: m ? m[1] === 'Final' : false,
    subject: m ? m[2] : row.line || '',
    number: num ? Number(num[1]) : null,
  };
}
