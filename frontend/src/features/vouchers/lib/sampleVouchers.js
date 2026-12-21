/**
 * Sample (dummy) vouchers for trying the screens: about two months of a
 * non-profit's books, dated back from today, using the Payment Master's
 * starter ledgers. They are saved with sample: true so they can be removed in
 * one go. A voucher whose ledgers no longer exist (renamed or deleted) is skipped.
 * A payment from an FCRA account is in the FC book, any other in LC; a payment of a payable
 * (Salary Payable, TDS Payable…) pays the oldest open journal lines of that ledger and book.
 */
import { createVoucher, isPayableLedger, loadVouchers, payableItems, STORAGE_KEY } from './voucherStore.js';
import { tallyTypeOf, VOUCHER_TYPES } from './voucherTypes.js';
import { masterForBook } from '../../payment-master/lib/accountStore.js';

// [days before today, type, account (receipt / payment / contra), mode — or the Book (LC / FC) for a journal, reference, narration, lines]
// lines: receipt / payment / contra → [ledger, amount, note?]; journal → [ledger, 'Dr' | 'Cr', amount]
const SAMPLES = [
  [58, 'receipt', 'FCRA Designated Account', 'NEFT', 'UTR2611ABCD001', 'First tranche of the education grant', [['Foreign Contribution Grants (FCRA)', 2500000]]],
  [57, 'contra', 'FCRA Designated Account', 'NEFT', 'UTR2611ABCD014', 'Move grant funds to the utilisation account', [['FCRA Utilisation Account', 2000000]]],
  [55, 'receipt', 'Local Bank Account', 'NEFT', 'UTR2611CSR0042', 'CSR grant for Q3', [['CSR Contributions', 800000]]],
  [50, 'contra', 'Local Bank Account', 'Cheque', '000451', 'Cash withdrawn for petty cash', [['Petty Cash', 25000]]],
  [45, 'payment', 'FCRA Utilisation Account', 'NEFT', 'UTR2611RENT045', 'Office rent and electricity for the month', [['Office Rent', 45000, 'Monthly rent'], ['Electricity Charges', 6200]]],
  [40, 'receipt', 'Cash', 'Cash', '', 'Donation box collection at the community centre', [['Individual Donations', 15000]]],
  [39, 'contra', 'Cash', 'Cash', '', 'Donation cash deposited in the bank', [['Local Bank Account', 15000]]],
  // A journal's lines may be split into entries (a list of line lists), one per programme / grant.
  [36, 'journal', null, 'FC', '', 'Salary for the month booked in two entries; TDS and PF withheld', [
    [['Salaries & Wages', 'Dr', 250000], ['Salary Payable', 'Cr', 230000], ['TDS Payable', 'Cr', 7000], ['PF Payable', 'Cr', 13000]],
    [['Salaries & Wages', 'Dr', 170000], ['Salary Payable', 'Cr', 155000], ['TDS Payable', 'Cr', 5000], ['PF Payable', 'Cr', 10000]],
  ]],
  [35, 'payment', 'FCRA Utilisation Account', 'NEFT', 'UTR2612SAL0001', 'Net salary paid to staff', [['Salary Payable', 385000]]],
  [30, 'payment', 'Petty Cash', 'Cash', '', 'Small office spends', [['Printing & Stationery', 2350], ['Refreshments & Hospitality', 1800, 'Partner meeting'], ['Local Conveyance', 950]]],
  [27, 'journal', null, 'FC', '', 'Consultant’s evaluation bill booked; 10% TDS withheld', [['Consultant Fees', 'Dr', 100000], ['Consultant Fees Payable', 'Cr', 90000], ['TDS Payable', 'Cr', 10000]]],
  [25, 'payment', 'FCRA Utilisation Account', 'Cheque', '000112', 'Consultant paid for the baseline evaluation', [['Consultant Fees Payable', 90000]]],
  [20, 'receipt', 'Local Bank Account', 'UPI', 'UPI4512098811', 'Online donations from the year-end campaign', [['Online & Crowdfunding Donations', 42500]]],
  [15, 'payment', 'FCRA Utilisation Account', 'NEFT', 'UTR2612TRN0007', 'Teacher training workshop in Pune', [['Training & Workshops', 68000], ['Boarding & Lodging', 32500, '25 participants, 2 nights']]],
  [10, 'payment', 'FCRA Utilisation Account', 'NEFT', 'CHALLAN281', 'TDS deposited with the government', [['TDS Payable', 22000]]],
  [8, 'journal', null, 'LC', '', 'Audit fee for the year provided for', [['Audit Fees', 'Dr', 35000], ['Audit Fees Payable', 'Cr', 35000]]],
  [5, 'receipt', 'Local Bank Account', 'NEFT', '', 'Savings bank interest credited', [['Bank Interest', 3215.4]]],
  [3, 'payment', 'Petty Cash', 'Cash', '', 'Field visit travel claim', [['Travel Reimbursement', 4600, 'Bus and auto fares']]],
];

/** The payment's lines, each payable one split across the oldest open journal lines it pays. */
function payAgainstJournals(storage, master, book, lines) {
  const open = payableItems(master, loadVouchers(storage), { book, openOnly: true }).sort((a, b) => a.date.localeCompare(b.date));
  return lines.flatMap((line) => {
    if (!isPayableLedger(master, line.ledgerId)) return [line];
    let left = Number(line.amount);
    const paid = [];
    open
      .filter((item) => item.ledgerId === line.ledgerId)
      .forEach((item) => {
        if (left <= 0) return;
        const amount = Math.min(left, item.open);
        left = Math.round((left - amount) * 100) / 100;
        paid.push({ ...line, amount: String(amount), against: { voucherId: item.voucherId, lineId: item.lineId, number: item.number, entry: item.entry, funding: item.funding } });
      });
    return left > 0 ? [...paid, { ...line, amount: String(left) }] : paid;
  });
}

function isoDaysAgo(today, days) {
  const d = new Date(today);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** True when this browser already has sample vouchers. */
export function hasSampleVouchers(storage) {
  return loadVouchers(storage).some((v) => v.sample);
}

/** Save the sample vouchers (oldest first, so numbers follow the dates) → { added, skipped }. */
export function addSampleVouchers(storage, master, { today = new Date(), actor = 'Sample data' } = {}) {
  // Each book has its own chart: a sample's ledgers come from its book's chart (FC for an FCRA account).
  const idsIn = (book) => new Map(masterForBook(master, book).ledgers.map((l) => [l.name, l.id]));
  const ids = { LC: idsIn('LC'), FC: idsIn('FC') };
  let added = 0;
  let skipped = 0;
  [...SAMPLES]
    .sort((a, b) => b[0] - a[0])
    .forEach(([days, type, account, mode, reference, narration, lines]) => {
      // A journal split into entries has a list of line lists.
      const entries = type === 'journal' ? (Array.isArray(lines[0][0]) ? lines : [lines]) : null;
      const book = type === 'journal' ? mode : String(account).startsWith('FCRA') ? 'FC' : 'LC';
      const idOf = ids[book];
      const names = [account, ...(entries ? entries.flat() : lines).map((l) => l[0])].filter(Boolean);
      if (names.some((n) => !idOf.has(n))) {
        skipped += 1;
        return;
      }
      const form = {
        date: isoDaysAgo(today, days),
        accountId: account ? idOf.get(account) : '',
        mode: type === 'journal' ? '' : mode || '',
        book: type === 'journal' || type === 'payment' ? book : undefined,
        tallyVoucherType: VOUCHER_TYPES[type].tally ? tallyTypeOf(type) : undefined,
        reference,
        narration,
        lines: entries ? [] : lines.map(([n, amt, note = '']) => ({ ledgerId: idOf.get(n), amount: String(amt), note })),
        ...(entries
          ? {
              entries: entries.map((ls) => ({
                lines: ls.map(([n, side, amt]) => ({ ledgerId: idOf.get(n), debit: side === 'Dr' ? String(amt) : '', credit: side === 'Cr' ? String(amt) : '' })),
              })),
            }
          : {}),
      };
      if (type === 'payment') form.lines = payAgainstJournals(storage, master, form.book, form.lines);
      createVoucher(storage, type, form, master, { actor, sample: true });
      added += 1;
    });
  return { added, skipped };
}

/** Delete every sample voucher → how many were removed. Real vouchers are untouched. */
export function removeSampleVouchers(storage) {
  const all = loadVouchers(storage);
  const kept = all.filter((v) => !v.sample);
  storage.setItem(STORAGE_KEY, JSON.stringify(kept));
  return all.length - kept.length;
}
