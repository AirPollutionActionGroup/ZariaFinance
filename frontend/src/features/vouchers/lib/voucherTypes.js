/**
 * The voucher types. Receipt and Payment move money in or out of one cash / bank
 * account; Contra moves it between cash / bank accounts; Journal moves amounts
 * between other ledgers and must balance.
 */
export const VOUCHER_TYPES = Object.freeze({
  receipt: {
    key: 'receipt',
    // Asks for the Book (LC / FC); the account, ledgers and donor come from that book.
    book: true,
    // Asks for the Tally voucher type and number (Vch Type / Vch No).
    tally: true,
    tallyTypes: ['Receipt', 'Bank Receipt', 'Cash Receipt'],
    // Cost centre: links to a donor and fund profile only (no tranche).
    funding: true,
    disbursement: false,
    label: 'Receipt',
    title: 'Receipt vouchers',
    subtitle: 'Money received into a cash or bank account',
    prefix: 'RV',
    path: '/receipt-vouchers',
    accountLabel: 'Received in',
    linesLabel: 'Received from',
    lineSide: 'Cr',
    accountSide: 'Dr',
    hue: '#1E7A50',
  },
  payment: {
    key: 'payment',
    // Asks for the Book (LC / FC); a payment can only pay journals of the same book.
    book: true,
    // Asks for the Tally voucher type and number (Vch Type / Vch No).
    tally: true,
    tallyTypes: ['Payment', 'Bank Payment', 'Cash Payment'],
    // Can link to a donor, fund profile and tranche.
    funding: false,
    label: 'Payment',
    title: 'Payment vouchers',
    subtitle: 'Money paid out of a cash or bank account',
    prefix: 'PV',
    path: '/payment-vouchers',
    accountLabel: 'Paid from',
    linesLabel: 'Paid to',
    lineSide: 'Dr',
    accountSide: 'Cr',
    hue: '#B4561E',
  },
  contra: {
    key: 'contra',
    book: false,
    // Asks for the Tally voucher type and number (Vch Type / Vch No).
    tally: true,
    tallyTypes: ['Contra'],
    // Can link to a donor, fund profile and tranche.
    funding: false,
    label: 'Contra',
    title: 'Contra vouchers',
    subtitle: 'Transfers between your own cash and bank accounts',
    prefix: 'CV',
    path: '/contra-vouchers',
    accountLabel: 'Transfer from',
    linesLabel: 'Transfer to',
    lineSide: 'Dr',
    accountSide: 'Cr',
    hue: '#0E7C86',
  },
  journal: {
    key: 'journal',
    // Asks for the Book (LC / FC) and limits donors to that book.
    book: true,
    // Asks for the Tally voucher type and number (Vch Type / Vch No).
    tally: true,
    tallyTypes: ['Journal', 'Payroll', 'Debit Note', 'Credit Note', 'Reversing Journal'],
    // Can link to a donor and fund profile (no tranche / lump-sum check on a journal).
    funding: true,
    disbursement: false,
    label: 'Journal',
    title: 'Journal vouchers',
    subtitle: 'Adjustments between ledgers, without cash or bank',
    prefix: 'JV',
    path: '/journal-vouchers',
    accountLabel: null,
    linesLabel: 'Entries',
    lineSide: null,
    accountSide: null,
    hue: '#2F6DB5',
  },
});

export const PAYMENT_MODES = Object.freeze(['Cash', 'Cheque', 'NEFT', 'RTGS', 'IMPS', 'UPI', 'Demand Draft']);

/** Modes whose reference (cheque / DD number) must be entered. */
export const MODES_NEEDING_REFERENCE = new Set(['Cheque', 'Demand Draft']);

export function referenceLabel(mode) {
  if (mode === 'Cheque') return 'Cheque no.';
  if (mode === 'Demand Draft') return 'DD no.';
  return 'UTR / reference no.';
}

/** A voucher type's Tally voucher type: the one chosen, else its first (default) one. */
export const tallyTypeOf = (type, chosen) => chosen || VOUCHER_TYPES[type].tallyTypes?.[0] || '';
