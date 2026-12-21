import { ATTACHMENT_ACCEPT } from '../../debit-notes/constants.js';
import { grantLimitMessage } from './journalRules.js';

/**
 * The bill / receipt is kept in the browser with the entry, and the browser
 * holds only about 5 MB for the whole site, so files are kept small.
 */
export const JOURNAL_ATTACHMENT_MAX_BYTES = 500 * 1024;
export const JOURNAL_ATTACHMENT_ACCEPT = ATTACHMENT_ACCEPT;

/** Field → label, for the "Still needed" summary (in on-page order). */
export const FIELD_LABELS = {
  date: 'Date',
  book: 'Book',
  line: 'Outflow line',
  amount: 'Amount',
  reasonId: 'Over-budget reason',
  fundId: 'Fund profile',
  payeeCategory: 'Payee category',
  payeeId: 'Payee',
  groupId: 'Group',
  tallyVoucherNo: 'Tally voucher no.',
};

export const emptyJournalForm = (date) => ({
  date,
  book: 'LC',
  line: null,
  amount: '',
  reasonId: '',
  donorId: '',
  fundId: '',
  payeeCategory: 'VENDOR',
  payeeId: '',
  groupId: '',
  tallyVoucherNo: '',
  tallyVoucherType: '',
  remarks: '',
  file: null,
});

/**
 * Field → message, or null when the field is fine. `overBudget`: the entry takes its
 * outflow line over budget, so a reason (Masters → Over-budget reasons) is required.
 * `grantLeft`: what's left of the chosen fund's grant (grant total − debit notes − entries waiting;
 * null when unknown or there's no grant) — an entry can't be for more than that. `grantTotal` and
 * `fundCode` go into the message (the import says the same).
 */
export function validateJournal(form, { overBudget = false, grantLeft = null, grantTotal = null, fundCode = 'fund' } = {}) {
  const amount = Number(form.amount);
  const voucherType = (form.tallyVoucherType || '').trim();
  const voucherNo = (form.tallyVoucherNo || '').trim();
  return {
    date: form.date ? null : 'Required',
    book: form.book ? null : 'Required',
    line: form.line ? null : 'Select an outflow line',
    amount: !(Number.isFinite(amount) && amount > 0)
      ? 'Enter an amount greater than zero'
      : form.fundId && grantLeft != null && amount > grantLeft
        ? grantLimitMessage(fundCode, Math.max(grantLeft, 0), grantTotal)
        : null,
    reasonId: overBudget && !form.reasonId ? 'Over budget — select why' : null,
    // Donor and fund are optional, but a donor picked needs its fund profile.
    fundId: form.fundId || !form.donorId ? null : 'Select the fund profile for this donor',
    payeeCategory: form.payeeCategory ? null : 'Required',
    payeeId: form.payeeId ? null : 'Select a payee',
    groupId: form.groupId ? null : 'Select a group',
    tallyVoucherNo: voucherType && !voucherNo ? 'Enter the voucher number too' : null,
  };
}

export const isValidJournal = (errors) => Object.values(errors).every((e) => !e);

export const missingFields = (errors) =>
  Object.keys(errors)
    .filter((k) => errors[k])
    .map((k) => FIELD_LABELS[k] || k);

/** Problem with a picked bill / receipt, or null. */
export function attachmentError(file) {
  if (!file) return null;
  const ext = `.${String(file.name).split('.').pop().toLowerCase()}`;
  if (!JOURNAL_ATTACHMENT_ACCEPT.split(',').includes(ext)) return 'Attach a PDF, JPG or PNG file';
  if (file.size > JOURNAL_ATTACHMENT_MAX_BYTES) return `File is larger than ${JOURNAL_ATTACHMENT_MAX_BYTES / 1024} KB`;
  return null;
}
