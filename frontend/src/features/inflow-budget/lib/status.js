import { OVERDUE_THRESHOLD_DAYS, RECEIPT_STATUS } from '../constants.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Receipt status is derived, never stored: Received once the expected amount
 * has come in, Part received when some (but not all) of it has, otherwise
 * Due / Pending / Overdue depending on how far past the expected receipt date
 * the "as at" reference has moved. */
export function getRowStatus(row, asAt) {
  const received = Number(row.actualAmount) || 0;
  if (received > 0) {
    const expected = Number(row.expectedAmount) || 0;
    return expected > 0 && received < expected ? RECEIPT_STATUS.PARTIAL : RECEIPT_STATUS.RECEIVED;
  }
  const daysLate = Math.floor((asAt - new Date(row.expectedDate)) / DAY_MS);
  if (daysLate <= 0) return RECEIPT_STATUS.DUE;
  if (daysLate <= OVERDUE_THRESHOLD_DAYS) return RECEIPT_STATUS.PENDING;
  return RECEIPT_STATUS.OVERDUE;
}
