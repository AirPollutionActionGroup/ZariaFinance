/**
 * Connecting payment vouchers to the journals they pay.
 *
 * A payment's lines are grouped by ledger and note. Each group has a total; part of it may pay journal
 * payables ("allocations": { item, amount }), the rest is paid directly. Saving rebuilds the lines from
 * the groups: one line per allocation, then one for what is left, so the payment's total never changes.
 */
import { isPayableLedger, payableItems, round2, VOUCHER_STATUS } from './voucherStore.js';
import { tallyTypeOf } from './voucherTypes.js';

/** A stored payment as a form (for updateVoucher), with other lines when given. */
export function paymentForm(payment, lines = null) {
  return {
    book: payment.book || 'LC',
    tallyVoucherType: tallyTypeOf(payment.type, payment.tallyVoucherType),
    tallyVoucherNo: payment.tallyVoucherNo || '',
    date: payment.date,
    accountId: payment.accountId || '',
    mode: payment.mode || '',
    reference: payment.reference || '',
    narration: payment.narration || '',
    lines: lines || payment.lines.map((l) => ({ ledgerId: l.ledgerId, amount: String(l.amount), note: l.note || '', ...(l.against ? { against: l.against } : l.funding ? { funding: l.funding } : {}) })),
  };
}

const paise = (n) => Math.round((Number(n) || 0) * 100);
const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number), undefined, { numeric: true });

/** How a suggestion was found. */
export const MATCH_KINDS = {
  exact: { label: 'Exact', help: 'One journal with the same amount open' },
  sum: { label: 'Adds up', help: 'Several journals whose open amounts add up to the payment' },
  oldest: { label: 'Oldest first', help: 'The oldest open journals, the last one in part' },
  part: { label: 'Part', help: 'All that is open; the rest of the payment stays direct' },
};

/** The payment's lines grouped by ledger and note → [{ key, ledgerId, note, total, allocations: [{ against, amount }] }]. */
export function paymentGroups(lines) {
  const groups = [];
  const at = new Map();
  (lines || []).forEach((l) => {
    const key = `${l.ledgerId}|${String(l.note || '').trim()}`;
    let g = at.get(key);
    if (!g) {
      g = { key, ledgerId: l.ledgerId, note: String(l.note || '').trim(), total: 0, allocations: [] };
      at.set(key, g);
      groups.push(g);
    }
    const amount = Number(l.amount) || 0;
    g.total = round2(g.total + amount);
    // The part paid directly keeps its cost centre (the first one found on the group's direct lines).
    if (!l.against && l.funding && !g.funding) g.funding = l.funding;
    if (l.against) {
      const same = g.allocations.find((a) => a.against.voucherId === l.against.voucherId && a.against.lineId === l.against.lineId);
      if (same) same.amount = round2(same.amount + amount);
      else g.allocations.push({ against: l.against, amount });
    }
  });
  return groups;
}

/** Linked part of a group. */
export const linkedOf = (g) => round2(g.allocations.reduce((t, a) => t + a.amount, 0));

/** Lines from groups: each allocation, then the direct rest. Amounts are strings (form shape). */
export function linesFromGroups(groups) {
  return groups.flatMap((g) => {
    const linked = g.allocations.filter((a) => a.amount > 0);
    const rest = round2(g.total - linked.reduce((t, a) => t + a.amount, 0));
    return [
      ...linked.map((a) => ({ ledgerId: g.ledgerId, amount: String(a.amount), note: g.note, against: a.against })),
      ...(rest > 0.004 || !linked.length ? [{ ledgerId: g.ledgerId, amount: String(rest), note: g.note, ...(g.funding ? { funding: g.funding } : {}) }] : []),
    ];
  });
}

/** The `against` saved on a payment line for an open payable item. */
export const againstOf = (item) => ({ voucherId: item.voucherId, lineId: item.lineId, number: item.number, entry: item.entry, funding: item.funding || null });

/** The payable items a payment can pay (its book; what it already pays counts as open), oldest first. */
export function openItemsFor(master, vouchers, payment) {
  return payableItems(master, vouchers, { book: payment.book || null, exceptId: payment.id })
    .filter((item) => item.open > 0)
    .sort(byDate);
}

/** Smallest set of candidates whose amounts (paise) add up to target exactly, or null. */
function exactSubset(cands, target) {
  if (cands.length <= 14) {
    let best = null;
    const n = cands.length;
    for (let mask = 1; mask < 1 << n; mask += 1) {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < n; i += 1)
        if (mask & (1 << i)) {
          sum += cands[i].p;
          count += 1;
        }
      if (sum === target && (!best || count < best.count)) best = { mask, count };
    }
    return best ? cands.filter((_, i) => best.mask & (1 << i)) : null;
  }
  // Many candidates: a run of neighbours in date order (journals split by cost centre sit together).
  for (let i = 0; i < cands.length; i += 1) {
    let sum = 0;
    for (let j = i; j < cands.length && sum < target; j += 1) {
      sum += cands[j].p;
      if (sum === target) return cands.slice(i, j + 1);
    }
  }
  return null;
}

/**
 * Which open items should pay `amount` for one ledger. items: open payables (any ledger);
 * left: Map(item.key → amount still free), not changed here; date: the payment's date (later journals are skipped).
 * → { allocations: [{ item, amount }], kind } or null when nothing fits.
 */
export function matchAmount(amount, ledgerId, items, left, date, { allowPart = true } = {}) {
  const target = paise(amount);
  if (target <= 0) return null;
  const cands = items
    .filter((item) => item.ledgerId === ledgerId && (!date || !item.date || item.date <= date))
    .map((item) => ({ item, p: paise(left.has(item.key) ? left.get(item.key) : item.open) }))
    .filter((c) => c.p > 0)
    .sort((a, b) => byDate(a.item, b.item));
  if (!cands.length) return null;
  const done = (list, kind) => ({ allocations: list.map((c) => ({ item: c.item, amount: Math.min(c.p, target) / 100 })), kind });

  const one = cands.filter((c) => c.p === target);
  if (one.length) return done([one[0]], 'exact');
  const several = exactSubset(cands, target);
  if (several) return done(several, 'sum');
  // Oldest first: fill until the payment is covered.
  const allocations = [];
  let need = target;
  for (const c of cands) {
    if (need <= 0) break;
    const take = Math.min(c.p, need);
    allocations.push({ item: c.item, amount: take / 100 });
    need -= take;
  }
  if (need > 0 && !allowPart) return null;
  return { allocations, kind: need > 0 ? 'part' : 'oldest' };
}

/**
 * Suggestions for connecting posted payments' direct amounts to open journal payables, oldest payment first.
 * payments: the payments to look at; vouchers: every voucher. Each journal amount is offered once.
 * → [{ key, payment, group, amount, allocations: [{ item, amount }], kind }]
 */
export function suggestConnections(master, vouchers, payments, { allowPart = true } = {}) {
  const items = payableItems(master, vouchers, { openOnly: true }).sort(byDate);
  const left = new Map(items.map((item) => [item.key, item.open]));
  const out = [];
  payments
    .filter((v) => v.type === 'payment' && v.status === VOUCHER_STATUS.POSTED)
    .slice()
    .sort(byDate)
    .forEach((payment) => {
      const mine = items.filter((item) => !payment.book || !item.book || item.book === payment.book);
      paymentGroups(payment.lines).forEach((group) => {
        const direct = round2(group.total - linkedOf(group));
        if (direct <= 0.004 || !isPayableLedger(master, group.ledgerId)) return;
        const match = matchAmount(direct, group.ledgerId, mine, left, payment.date, { allowPart });
        if (!match) return;
        match.allocations.forEach((a) => left.set(a.item.key, round2(left.get(a.item.key) - a.amount)));
        out.push({ key: `${payment.id}|${group.key}`, payment, group, amount: direct, ...match });
      });
    });
  return out;
}

/** A payment's lines with the chosen suggestions added → the new lines (form shape). */
export function linesWithSuggestions(payment, suggestions) {
  const groups = paymentGroups(payment.lines);
  suggestions.forEach((s) => {
    const g = groups.find((x) => x.key === s.group.key);
    if (!g) return;
    s.allocations.forEach((a) => {
      const same = g.allocations.find((x) => x.against.voucherId === a.item.voucherId && x.against.lineId === a.item.lineId);
      if (same) same.amount = round2(same.amount + a.amount);
      else g.allocations.push({ against: againstOf(a.item), amount: a.amount });
    });
  });
  return linesFromGroups(groups);
}
