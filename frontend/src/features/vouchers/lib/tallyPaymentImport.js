/**
 * Import payment vouchers from a Tally Day Book (read by readDayBook). Pure functions, no React.
 *
 * A Tally payment credits one cash / bank account (the "Paid from") and debits the
 * ledgers paid (the "Paid to" lines). The Day Book has no mode or UTR, so a bank
 * payment takes the mode chosen for the import and a cash one is Cash. A line can be
 * linked to the open journal payable it pays (same ledger and book, enough still open).
 * A payment line booked to one Tally cost centre takes that cost centre's donor and fund
 * profile, unless it is linked to a journal (then the journal's donor applies).
 */
import { isCashOrBankLedger, masterForBook } from '../../payment-master/lib/accountStore.js';
import { isCashAccount, payableItems, round2, VOUCHER_STATUS } from './voucherStore.js';
import { VOUCHER_TYPES } from './voucherTypes.js';
import { ledgerKey, readableErrors, withNewLedgers } from './tallyJournalImport.js';
import { againstOf, matchAmount } from './journalConnect.js';

export const PAYMENT_TALLY_TYPES = VOUCHER_TYPES.payment.tallyTypes;

/** Tally's voucher type → the payment type it is ("payment" → "Payment"), or null. */
export function paymentTallyType(type) {
  return PAYMENT_TALLY_TYPES.find((t) => ledgerKey(t) === ledgerKey(type)) || null;
}

export const isPaymentVoucher = (v) => Boolean(paymentTallyType(v.type));

/** Tally's voucher type → the contra type it is ("contra" → "Contra"), or null. */
export function contraTallyType(type) {
  return VOUCHER_TYPES.contra.tallyTypes.find((t) => ledgerKey(t) === ledgerKey(type)) || null;
}

export const isContraVoucher = (v) => Boolean(contraTallyType(v.type));

/** A Tally payment → { account, lines, note }: the one credit line and the debit lines (null account when not one credit). */
function sides(voucher) {
  const credits = voucher.lines.filter((l) => l.cr);
  const debits = voucher.lines.filter((l) => l.dr);
  return { credits, debits };
}

/**
 * What importing the Day Book's payments into one book would do.
 * master: both books' charts; existing: the stored vouchers (journals to pay against, payments already in);
 * ledgerFor(name) / newLedgers / edits: as for journals (planJournalImport);
 * mode: the mode of a bank payment (the Day Book has none); link: link lines to open journal payables;
 * donorFor(costCentre) → { donorId, donorName, fundId?, fundLabel? } | null, for a payment line's cost centre.
 * → rows: [{ id, voucher, status, reasons, notes, form, creates, edited, linked, accountName }]
 */
export function planPaymentImport(dayBook, master, book, { existing = [], ledgerFor = () => '', edits = new Map(), newLedgers = null, mode = 'NEFT', link = true, type = 'payment', donorFor = () => null } = {}) {
  // A contra reads the same way (credit: transfer from; debits: transfer to) but pays no journal.
  const contra = type === 'contra';
  if (contra) link = false;
  const typeOf = contra ? contraTallyType : paymentTallyType;
  master = withNewLedgers(master, book, newLedgers);
  const chart = masterForBook(master, book);
  const ledgerByName = new Map(chart.ledgers.map((l) => [ledgerKey(l.name), l.id]));
  const ledgerById = new Map(master.ledgers.map((l) => [l.id, l]));
  const inChart = new Set(chart.ledgers.map((l) => l.id));
  const ledgerIdOf = (name) => ledgerByName.get(ledgerKey(name)) || (inChart.has(ledgerFor(name)) ? ledgerFor(name) : '');
  const pendingName = new Map(master.ledgers.filter((l) => l.pending).map((l) => [l.id, l.name]));
  const taken = new Set(
    existing
      .filter((v) => v.type === type && v.status !== VOUCHER_STATUS.CANCELLED)
      .map((v) => `${ledgerKey(v.tallyVoucherType)}|${ledgerKey(v.tallyVoucherNo)}`),
  );
  const seen = new Set();
  // Open journal payables of this book, oldest first; what this import links takes from them in turn.
  const open = link
    ? payableItems(master, existing, { book, openOnly: true })
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)))
    : [];
  const left = new Map(open.map((item) => [item.key, item.open]));
  // What edited payments already pay is taken first, so no other line links to it too.
  edits.forEach((form) =>
    (form.lines || []).forEach((l) => {
      const key = l.against ? `${l.against.voucherId}:${l.against.lineId}` : null;
      if (key && left.has(key)) left.set(key, round2(left.get(key) - (Number(l.amount) || 0)));
    }),
  );
  // One journal with the same amount open, else several that add up, else the oldest open ones until the
  // line is covered (a line can become several, one per journal); a line nothing covers stays unlinked.
  const linkLine = (line, date) => {
    const match = matchAmount(Number(line.amount), line.ledgerId, open, left, date, { allowPart: false });
    if (!match) return [line];
    return match.allocations.map((a) => {
      left.set(a.item.key, round2((left.get(a.item.key) || 0) - a.amount));
      return { ...line, amount: match.allocations.length > 1 ? String(a.amount) : line.amount, against: againstOf(a.item), funding: undefined };
    });
  };

  return dayBook.vouchers.map((voucher) => {
    const id = voucher.fileRow;
    const tallyType = typeOf(voucher.type);
    if (!tallyType) return { id, voucher, status: 'OTHER', reasons: [`${voucher.type || 'No Vch Type'} — not a ${type}`], notes: [], creates: [] };

    const edited = edits.get(id) || null;
    const { credits, debits } = sides(voucher);
    const reasons = [];
    const notes = [];
    let form;
    if (edited) form = { ...edited, book };
    else {
      const account = credits.length === 1 ? credits[0] : null;
      const accountId = account ? ledgerIdOf(account.ledger) : '';
      const cash = accountId && ledgerById.get(accountId) && isCashOrBankLedger(master.groups, ledgerById.get(accountId)) && isCashAccount(master, accountId);
      // The bank line's note ("Paid against March booking") goes on the one line paid, else after the narration.
      const bankNote = account?.note || '';
      const oneLine = debits.length === 1 && !debits[0].note;
      form = {
        date: voucher.date || '',
        book,
        accountId,
        mode: cash ? 'Cash' : mode,
        reference: '',
        tallyVoucherType: tallyType,
        tallyVoucherNo: voucher.number || '',
        narration: [voucher.narration, bankNote && !oneLine ? bankNote : ''].filter(Boolean).join(' — '),
        lines: debits.map((l) => {
          const line = { ledgerId: ledgerIdOf(l.ledger), amount: String(l.dr), note: l.note || (oneLine ? bankNote : '') };
          const centres = contra ? [] : [...new Set(l.costCentres.map((c) => c.name))];
          const funding = centres.length === 1 ? donorFor(centres[0]) : null;
          return funding ? { ...line, funding: { donorId: funding.donorId, donorName: funding.donorName || '', fundId: funding.fundId ?? '', fundLabel: funding.fundLabel || '' } } : line;
        }),
      };
      if (credits.length !== 1) reasons.push(`A ${type} ${contra ? 'transfers' : 'pays'} from one cash or bank account; this one credits ${credits.length} ledgers (${credits.map((l) => l.ledger).join(', ')})`);
      const crTotal = credits.reduce((t, l) => t + l.cr, 0);
      const drTotal = debits.reduce((t, l) => t + l.dr, 0);
      if (credits.length === 1 && round2(crTotal) !== round2(drTotal)) reasons.push(`${contra ? 'Transferred' : 'Paid'} ${drTotal} but the account gives ${crTotal}`);
      if (contra) {
        if (voucher.lines.some((l) => l.costCentres.length)) notes.push(`Cost centres in Tally are not kept on a ${type}`);
      } else {
        debits.forEach((l) => {
          const centres = [...new Set(l.costCentres.map((c) => c.name))];
          if (centres.length === 1 && !donorFor(centres[0])) notes.push(`Cost centre “${centres[0]}” has no donor chosen; choose one under Cost centres or in Edit`);
          if (centres.length > 1) notes.push(`${l.ledger} is booked to ${centres.length} cost centres (${centres.join(', ')}); a line takes one, so choose it in Edit`);
        });
      }
      if (link && form.lines.every((l) => l.ledgerId)) form = { ...form, lines: form.lines.flatMap((l) => linkLine(l, form.date)) };
    }
    const linked = (form.lines || []).filter((l) => l.against).length;
    const creates = [...new Set([form.accountId, ...(form.lines || []).map((l) => l.ledgerId)].map((x) => pendingName.get(x)).filter(Boolean))];
    const base = { id, voucher, form, creates, edited: Boolean(edited), linked, accountName: ledgerById.get(form.accountId)?.name || '' };

    const no = ledgerKey(form.tallyVoucherNo);
    const dupKey = `${ledgerKey(form.tallyVoucherType)}|${no}`;
    if (no && taken.has(dupKey)) return { ...base, status: 'DUPLICATE', reasons: [`${form.tallyVoucherType} ${form.tallyVoucherNo} is already imported`], notes: [] };
    if (no && seen.has(dupKey)) return { ...base, status: 'DUPLICATE', reasons: [`${form.tallyVoucherType} ${form.tallyVoucherNo} is in the file twice`], notes: [] };
    if (no) seen.add(dupKey);

    let missing = [];
    if (!edited) {
      if (!voucher.date) reasons.push('The date was not understood');
      missing = [...new Set(voucher.lines.filter((l) => !ledgerIdOf(l.ledger)).map((l) => l.ledger))];
      missing.forEach((name) => reasons.push(`Ledger “${name}” is not in the ${book} chart`));
    }
    if (!missing.length && !reasons.length) reasons.push(...readableErrors(type, form, master, { vouchers: existing }));
    return { ...base, status: reasons.length ? 'ERROR' : 'READY', reasons, notes };
  });
}
