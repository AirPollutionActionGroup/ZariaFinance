/**
 * Import receipt vouchers from a Tally Day Book (read by readDayBook). Pure functions, no React.
 *
 * A Tally receipt debits one cash / bank account (the "Received in") and credits the
 * ledgers received from (the lines). The Day Book has no mode or UTR, so a bank receipt
 * takes the mode chosen for the import and a cash one is Cash. A receipt booked to one
 * cost centre is linked to that cost centre's donor and fund profile.
 */
import { isCashOrBankLedger, masterForBook } from '../../payment-master/lib/accountStore.js';
import { isCashAccount, round2, VOUCHER_STATUS } from './voucherStore.js';
import { VOUCHER_TYPES } from './voucherTypes.js';
import { costCentresOf, ledgerKey, readableErrors, withNewLedgers } from './tallyJournalImport.js';

export const RECEIPT_TALLY_TYPES = VOUCHER_TYPES.receipt.tallyTypes;

/** Tally's voucher type → the receipt type it is ("receipt" → "Receipt"), or null. */
export function receiptTallyType(type) {
  return RECEIPT_TALLY_TYPES.find((t) => ledgerKey(t) === ledgerKey(type)) || null;
}

export const isReceiptVoucher = (v) => Boolean(receiptTallyType(v.type));

const NO_FUNDING = { donorId: '', donorName: '', fundId: '', fundLabel: '', disbursementType: '', trancheId: '', trancheLabel: '' };

/**
 * What importing the Day Book's receipts into one book would do.
 * master: both books' charts; existing: the stored vouchers (receipts already in);
 * donorFor(costCentre) → { donorId, donorName, fundId?, fundLabel? } | null;
 * ledgerFor(name) / newLedgers / edits: as for journals (planJournalImport);
 * mode: the mode of a bank receipt (the Day Book has none).
 * → rows: [{ id, voucher, status, reasons, notes, form, creates, edited, accountName, donorName, fundLabel }]
 */
export function planReceiptImport(dayBook, master, book, { existing = [], donorFor = () => null, ledgerFor = () => '', edits = new Map(), newLedgers = null, mode = 'NEFT' } = {}) {
  master = withNewLedgers(master, book, newLedgers);
  const chart = masterForBook(master, book);
  const ledgerByName = new Map(chart.ledgers.map((l) => [ledgerKey(l.name), l.id]));
  const ledgerById = new Map(master.ledgers.map((l) => [l.id, l]));
  const inChart = new Set(chart.ledgers.map((l) => l.id));
  const ledgerIdOf = (name) => ledgerByName.get(ledgerKey(name)) || (inChart.has(ledgerFor(name)) ? ledgerFor(name) : '');
  const pendingName = new Map(master.ledgers.filter((l) => l.pending).map((l) => [l.id, l.name]));
  const taken = new Set(
    existing
      .filter((v) => v.type === 'receipt' && v.status !== VOUCHER_STATUS.CANCELLED)
      .map((v) => `${ledgerKey(v.tallyVoucherType)}|${ledgerKey(v.tallyVoucherNo)}`),
  );
  const seen = new Set();

  return dayBook.vouchers.map((voucher) => {
    const id = voucher.fileRow;
    const tallyType = receiptTallyType(voucher.type);
    if (!tallyType) return { id, voucher, status: 'OTHER', reasons: [`${voucher.type || 'No Vch Type'} — not a receipt`], notes: [], creates: [] };

    const edited = edits.get(id) || null;
    const debits = voucher.lines.filter((l) => l.dr);
    const credits = voucher.lines.filter((l) => l.cr);
    const reasons = [];
    const notes = [];
    let form;
    if (edited) form = { ...edited, book };
    else {
      const account = debits.length === 1 ? debits[0] : null;
      const accountId = account ? ledgerIdOf(account.ledger) : '';
      const cash = accountId && ledgerById.get(accountId) && isCashOrBankLedger(master.groups, ledgerById.get(accountId)) && isCashAccount(master, accountId);
      // The bank line's note goes on the one line received, else after the narration.
      const bankNote = account?.note || '';
      const oneLine = credits.length === 1 && !credits[0].note;
      // One cost centre → its donor and fund profile; several can't share one receipt's link.
      const centres = costCentresOf(voucher);
      const funding = centres.length === 1 ? donorFor(centres[0]) : null;
      if (centres.length === 1 && !funding) notes.push(`Cost centre “${centres[0]}” has no donor chosen; choose one under Cost centres or in Edit`);
      if (centres.length > 1) notes.push(`Booked to ${centres.length} cost centres (${centres.join(', ')}); a receipt links to one donor, so choose it in Edit`);
      form = {
        date: voucher.date || '',
        book,
        accountId,
        mode: cash ? 'Cash' : mode,
        reference: '',
        tallyVoucherType: tallyType,
        tallyVoucherNo: voucher.number || '',
        narration: [voucher.narration, bankNote && !oneLine ? bankNote : ''].filter(Boolean).join(' — '),
        ...NO_FUNDING,
        ...(funding ? { donorId: funding.donorId, donorName: funding.donorName || '', fundId: funding.fundId ?? '', fundLabel: funding.fundLabel || '' } : {}),
        lines: credits.map((l) => ({ ledgerId: ledgerIdOf(l.ledger), amount: String(l.cr), note: l.note || (oneLine ? bankNote : '') })),
      };
      if (debits.length !== 1) reasons.push(`A receipt goes into one cash or bank account; this one debits ${debits.length} ledgers (${debits.map((l) => l.ledger).join(', ')})`);
      const drTotal = debits.reduce((t, l) => t + l.dr, 0);
      const crTotal = credits.reduce((t, l) => t + l.cr, 0);
      if (debits.length === 1 && round2(crTotal) !== round2(drTotal)) reasons.push(`Received ${crTotal} but the account takes ${drTotal}`);
    }
    const creates = [...new Set([form.accountId, ...(form.lines || []).map((l) => l.ledgerId)].map((x) => pendingName.get(x)).filter(Boolean))];
    const base = {
      id,
      voucher,
      form,
      creates,
      edited: Boolean(edited),
      accountName: ledgerById.get(form.accountId)?.name || '',
      donorName: form.donorId !== '' && form.donorId != null ? form.donorName || '' : '',
      fundLabel: form.fundId !== '' && form.fundId != null ? form.fundLabel || '' : '',
    };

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
    if (!missing.length && !reasons.length) reasons.push(...readableErrors('receipt', form, master, { vouchers: existing }));
    return { ...base, status: reasons.length ? 'ERROR' : 'READY', reasons, notes };
  });
}
