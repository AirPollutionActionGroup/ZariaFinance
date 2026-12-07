/**
 * Tally vouchers + saved ledger mappings → debit / credit note import rows
 * (the same fields the Debit Note and Credit Note CSV imports take).
 * Pure functions, no React.
 *
 *  Payment voucher → one debit note.  Debit lines = the payee / expense ledger(s),
 *                                     credit lines = the bank / cash ledger(s).
 *  Receipt voucher → one credit note. Credit lines = the donor / party ledger(s),
 *                                     debit lines = the bank / cash ledger(s).
 *  Anything else (Contra, Journal, Sales …) is left out, with the reason.
 *
 * Each Tally voucher becomes one note, because a Tally voucher number can be
 * imported only once. When a voucher debits more than one ledger, the note is
 * booked on the largest and the row says so. A ledger mapped "leave out" (TDS,
 * bank charges, round-off …) is ignored.
 */
import { IMPORT_COLUMNS as DEBIT_COLUMNS } from '../../debit-notes/lib/debitNoteImport.js';
import { IMPORT_COLUMNS as CREDIT_COLUMNS } from '../../credit-notes/lib/creditNoteImport.js';

/** The mapping used when a voucher has no bank / cash line (e.g. a register with one row per voucher). */
export const DEFAULT_BANK = '(Default bank)';

export const KIND_LABEL = {
  BANK: 'Bank / cash',
  PAYMENT: 'Paid to (payee / expense)',
  RECEIPT: 'Received from (donor / party)',
  COST_CENTRE: 'Cost centre',
};

const keyOf = (kind, name) => `${kind}|${String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`;

/** Saved mappings → a lookup by kind and Tally name (any case and spacing). */
export function indexMappings(mappings) {
  const byKey = new Map();
  for (const m of mappings || []) byKey.set(keyOf(m.kind, m.tallyName), m);
  return (kind, name) => byKey.get(keyOf(kind, name)) || null;
}

const money = (n) => {
  const v = Math.round(n * 100) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};
const sum = (lines, side) => lines.reduce((t, l) => t + l[side], 0);
const largest = (lines, side) => lines.reduce((best, l) => (!best || l[side] > best[side] ? l : best), null);

/** Required import fields still blank in a row → their CSV headers. */
const missingOf = (columns, row) => columns.filter((c) => c.required && (row[c.field] == null || row[c.field] === '')).map((c) => c.header);

/**
 * `overrides` sets a receipt's own donor / fund / tranche / book, by voucher key —
 * one ledger (e.g. "Donation Received") can hold many donors' money, named
 * only in the narration. They win over the ledger's mapping.
 *
 * Each entry also says whether its Tally ledger is mapped (partyMapped), and a
 * receipt whether it has a donor fund (noDonor) or its own one (overridden).
 *
 * @returns {{
 *   debit: Array<{ row, voucher, party, bank, warnings, missing, partyKind, partyMapped }>,
 *   credit: Array<{ row, voucher, party, bank, warnings, missing, partyKind, partyMapped, noDonor, overridden }>,
 *   skipped: Array<{ voucher, reason }>,
 *   needed: Array<{ kind, name, vouchers, mapping }>,
 * }}
 */
export function convertVouchers(vouchers, mappings, overrides = {}) {
  const find = indexMappings(mappings);
  const needed = new Map();
  const need = (kind, name, voucherKey) => {
    const k = keyOf(kind, name);
    if (!needed.has(k)) needed.set(k, { kind, name, vouchers: new Set(), mapping: find(kind, name) });
    needed.get(k).vouchers.add(voucherKey);
  };
  const debit = [];
  const credit = [];
  const skipped = [];

  for (const v of vouchers) {
    if (v.kind === 'OTHER') {
      skipped.push({ voucher: v, reason: `${v.type || 'This voucher type'} isn’t a payment or receipt` });
      continue;
    }
    const isPayment = v.kind === 'PAYMENT';
    const partyKind = isPayment ? 'PAYMENT' : 'RECEIPT';
    const partySide = isPayment ? 'dr' : 'cr';
    const bankSide = isPayment ? 'cr' : 'dr';

    // One-sided voucher (one row per voucher, as in a register): its lines are the party; the bank is the default.
    const lines = v.lines.some((l) => l[partySide] > 0)
      ? v.lines
      : v.lines.map((l) => ({ ...l, [partySide]: l[bankSide], [bankSide]: 0 }));

    // Every ledger on the voucher is listed for mapping — so TDS, charges … can be marked "leave out".
    for (const l of lines) {
      if (l[partySide] > 0) need(partyKind, l.ledger, v.key);
      if (l[bankSide] > 0) need('BANK', l.ledger, v.key);
    }

    const partyLines = lines.filter((l) => l[partySide] > 0 && !find(partyKind, l.ledger)?.ignored);
    const bankLines = lines.filter((l) => l[bankSide] > 0 && !find('BANK', l.ledger)?.ignored);
    if (!partyLines.length) {
      skipped.push({ voucher: v, reason: 'Every ledger on it is marked "leave out"' });
      continue;
    }

    const warnings = [];
    const party = largest(partyLines, partySide);
    if (partyLines.length > 1) {
      warnings.push(`${partyLines.length} ledgers ${isPayment ? 'debited' : 'credited'} — booked on ${party.ledger}; mark the others "leave out" or fix the row on the import page`);
    }
    const bank = bankLines.length ? largest(bankLines, bankSide) : null;
    if (bankLines.length > 1) warnings.push(`${bankLines.length} bank / cash lines — the amount is their total`);
    if (!bank) need('BANK', DEFAULT_BANK, v.key);
    const amount = bankLines.length ? sum(bankLines, bankSide) : sum(partyLines, partySide);
    if (bankLines.length && Math.abs(amount - sum(partyLines, partySide)) > 0.009) {
      warnings.push(`Bank amount ${money(amount)} differs from the ${isPayment ? 'debited' : 'credited'} total ${money(sum(partyLines, partySide))} — check what's marked "leave out"`);
    }

    const costCentre = party.costCentre || v.lines.find((l) => l.costCentre)?.costCentre || null;
    if (costCentre) need('COST_CENTRE', costCentre, v.key);
    const pm = find(partyKind, party.ledger) || {};
    const bm = find('BANK', bank ? bank.ledger : DEFAULT_BANK) || {};
    const cm = (costCentre && find('COST_CENTRE', costCentre)) || {};
    if (!v.date) warnings.push(`Date "${v.dateText || ''}" not understood`);

    const common = {
      tallyVoucherNo: v.number,
      tallyVoucherType: v.type,
      date: v.date || v.dateText,
      amountInr: money(amount),
      bankAccount: bm.bankAccount || null,
      reference: v.reference,
      donorCode: cm.donorCode || pm.donorCode || null,
      fundProfileCode: cm.fundProfileCode || pm.fundProfileCode || null,
      remarks: v.narration ? v.narration.slice(0, 500) : null,
    };
    const entry = {
      voucher: v,
      party: party.ledger,
      partyKind,
      partyMapped: Boolean(find(partyKind, party.ledger)),
      bank: bank ? bank.ledger : null,
      costCentre,
      warnings,
    };
    if (isPayment) {
      const row = {
        ...common,
        outflowLineId: cm.outflowLineId || pm.outflowLineId || null,
        book: null,
        reason: null,
        payeeCategory: pm.payeeCategory || null,
        payeeCode: pm.payeeCode || null,
        paidVia: bm.paidVia || null,
        paymentGroup: pm.paymentGroup || null,
        ledger: pm.ledger || null,
      };
      debit.push({ ...entry, row, missing: missingOf(DEBIT_COLUMNS, row) });
    } else {
      const own = overrides[v.key] || null;
      const row = {
        ...common,
        book: (own && own.book) || pm.book || 'LC',
        receivedVia: bm.paidVia || null,
        trancheCode: pm.trancheCode || null,
        currency: null,
        foreignAmount: null,
        fxRate: null,
      };
      if (own) {
        row.donorCode = own.donorCode || null;
        row.fundProfileCode = own.fundProfileCode || null;
        row.trancheCode = own.trancheCode || null;
      }
      credit.push({ ...entry, row, missing: missingOf(CREDIT_COLUMNS, row), noDonor: !row.donorCode, overridden: Boolean(own) });
    }
  }

  // Row numbers as if each list were its own file (header = row 1).
  debit.forEach((e, i) => (e.row.rowNumber = i + 2));
  credit.forEach((e, i) => (e.row.rowNumber = i + 2));

  return {
    debit,
    credit,
    skipped,
    needed: [...needed.values()].map((n) => ({ ...n, vouchers: n.vouchers.size })),
  };
}
