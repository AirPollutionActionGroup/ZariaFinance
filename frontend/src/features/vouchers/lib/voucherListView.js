/**
 * Helpers for the voucher list page: quick date ranges, the per-month totals in the summary,
 * and the donor filter of receipts. Pure functions so they can be tested without the page.
 */
import { financialYear, round2, VOUCHER_STATUS, voucherTotal } from './voucherStore.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate(); // m is 1-12
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The quick date ranges for a day (yyyy-mm-dd): all time, this month, last month,
 * this financial year and the last one. → [{ key, label, from, to }] ('' = open end).
 */
export function datePresets(today) {
  const [y, m] = today.split('-').map(Number);
  const ly = m === 1 ? y - 1 : y;
  const lm = m === 1 ? 12 : m - 1;
  const fy = financialYear(today);
  const fyStart = Number(fy.slice(0, 4));
  const lastFy = `${fyStart - 1}-${pad(fyStart % 100)}`;
  return [
    { key: 'ALL', label: 'All time', from: '', to: '' },
    { key: 'MONTH', label: 'This month', from: iso(y, m, 1), to: iso(y, m, lastDay(y, m)) },
    { key: 'LAST_MONTH', label: 'Last month', from: iso(ly, lm, 1), to: iso(ly, lm, lastDay(ly, lm)) },
    { key: 'FY', label: `FY ${fy}`, from: iso(fyStart, 4, 1), to: iso(fyStart + 1, 3, 31) },
    { key: 'LAST_FY', label: `FY ${lastFy}`, from: iso(fyStart - 1, 4, 1), to: iso(fyStart, 3, 31) },
  ];
}

/**
 * Posted totals of the last `count` months up to the latest voucher (or today when there is none),
 * oldest first, empty months included. → [{ month: '2026-12', label: 'Dec 2026', short: 'Dec', amount, count }]
 */
export function monthlyTotals(vouchers, { count = 6, today } = {}) {
  const posted = vouchers.filter((v) => v.status === VOUCHER_STATUS.POSTED && v.date);
  const end = posted.reduce((max, v) => (v.date > max ? v.date : max), '') || today;
  if (!end) return [];
  let [y, m] = end.split('-').map(Number);
  const months = [];
  for (let i = 0; i < count; i += 1) {
    months.unshift({ month: `${y}-${pad(m)}`, label: `${MONTHS[m - 1]} ${y}`, short: MONTHS[m - 1], amount: 0, count: 0 });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  const byMonth = new Map(months.map((x) => [x.month, x]));
  posted.forEach((v) => {
    const slot = byMonth.get(v.date.slice(0, 7));
    if (!slot) return;
    slot.amount = round2(slot.amount + voucherTotal(v));
    slot.count += 1;
  });
  return months;
}

/** A receipt's donor id, or null when it is not linked to a donor. */
export const receiptDonorId = (v) => (v.funding?.donorId || v.funding?.donorId === 0 ? v.funding.donorId : null);

/**
 * Does a receipt pass the donor filter? 'ALL', 'LINKED' (has a donor), 'UNLINKED' (has none),
 * or a donor id as text.
 */
export function matchesDonor(v, filter) {
  if (!filter || filter === 'ALL') return true;
  const id = receiptDonorId(v);
  if (filter === 'LINKED') return id !== null;
  if (filter === 'UNLINKED') return id === null;
  return id !== null && String(id) === String(filter);
}

/** Posted receipts by donor, largest first. → [{ id, name, amount, count }] */
export function donorTotals(receipts) {
  const by = new Map();
  receipts
    .filter((v) => v.status === VOUCHER_STATUS.POSTED)
    .forEach((v) => {
      const id = receiptDonorId(v);
      if (id === null) return;
      const d = by.get(id) || { id, name: v.funding.donorName || 'Donor', amount: 0, count: 0 };
      d.amount = round2(d.amount + voucherTotal(v));
      d.count += 1;
      by.set(id, d);
    });
  return [...by.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** "₹3.63 L" / "₹1.2 Cr" / "₹45.5 K" / "₹900": a short amount for small labels. */
export function shortINR(amount) {
  const n = Number(amount) || 0;
  const a = Math.abs(n);
  const fmt = (x, unit) => `₹${Number(x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2))}${unit}`;
  if (a >= 1e7) return fmt(n / 1e7, ' Cr');
  if (a >= 1e5) return fmt(n / 1e5, ' L');
  if (a >= 1e3) return fmt(n / 1e3, ' K');
  return `₹${Math.round(n)}`;
}
