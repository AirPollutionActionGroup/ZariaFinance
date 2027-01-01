/**
 * Turns what the server read from an agreement (AgreementExtraction) into
 * changes to the funding form. Pure, no React.
 *
 * An empty field is filled. A field that already holds something else is never
 * overwritten: it is returned as a conflict for the user to decide.
 */
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { FC_CURRENCIES, formatForeign } from '../../donor-management/lib/foreignContribution.js';

const MODE_LABEL = { RESTRICTED: 'Restricted', UNRESTRICTED: 'Unrestricted' };
const REPORTING_LABEL = { QUARTERLY: 'Quarterly', HALF_YEARLY: 'Half-yearly', ANNUAL: 'Annual' };
/** The class and programme link follow the mode, as when it is changed by hand (FundProfileFields). */
const MODE_SETS = {
  RESTRICTED: { fundMode: 'RESTRICTED', fundClass: 'CLASS_A_RESTRICTED', programmeTied: true },
  UNRESTRICTED: { fundMode: 'UNRESTRICTED', fundClass: '', programmeTied: false },
};

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';
const valueAt = (values, path) => path.split('.').reduce((v, key) => v?.[key], values);
const source = (field) => ({ page: field.page, quote: field.quote, inferred: Boolean(field.inferred), warning: field.warning || null });

/** The donor to use: the only full-name match, or the only match at all. */
function pickDonor(matches) {
  const exact = matches.filter((m) => m.exact);
  if (exact.length === 1) return exact[0];
  return matches.length === 1 ? matches[0] : null;
}

/**
 * @param extraction AgreementExtraction from the server
 * @param context    { values, isEdit, modeTouched, donors, fileName }
 * @returns {{ filled: Item[], conflicts: Item[], unchanged: Item[], missing: string[], notes: string[] }}
 *   Item = { label, display, current, sets, page, quote, inferred, warning }
 */
export function planAutofill(extraction, { values, isEdit, modeTouched, donors, fileName }) {
  const plan = { filled: [], conflicts: [], unchanged: [], missing: [], notes: [...(extraction.notes || [])] };

  /** `path` decides whether the field is free; `sets` is everything to change with it. */
  const add = ({ label, path, value, display, show = (v) => v, sets, from, replaceable = false, blocked = null }) => {
    const current = valueAt(values, path);
    const item = { label, display, current: null, sets: sets || { [path]: value }, ...from };
    if (blocked) plan.conflicts.push({ ...item, current: blocked });
    else if (String(current ?? '') === String(value)) plan.unchanged.push(item);
    else if (isBlank(current) || replaceable) plan.filled.push(item);
    else plan.conflicts.push({ ...item, current: show(current) });
  };

  // Donor — fixed once the record is saved.
  const match = pickDonor(extraction.donors || []);
  const donorName = (id) => donors.find((d) => String(d.id) === String(id))?.donorName || 'another donor';
  if (!match || !donors.some((d) => String(d.id) === String(match.donorId))) {
    plan.missing.push('Donor');
  } else if (isEdit && String(values.donorId) !== String(match.donorId)) {
    plan.notes.push(`The document names ${match.donorName}, but this record belongs to ${donorName(values.donorId)}.`);
  } else {
    add({
      label: 'Donor',
      path: 'donorId',
      value: String(match.donorId),
      display: match.donorName,
      show: donorName,
      from: {
        page: match.page,
        quote: null,
        inferred: false,
        warning: match.exact ? null : 'Only part of the donor’s name was found.',
      },
    });
  }

  // Agreement dates and the file's name. With "Not signed yet" chosen, using one switches that over.
  const blocked = values.withAgreement ? null : 'Not signed yet';
  const agreementSets = (path, value) => (blocked ? { withAgreement: true, [path]: value } : { [path]: value });
  for (const [key, label] of [['agreementDate', 'Signed on'], ['startDate', 'Start date'], ['endDate', 'End date']]) {
    const field = extraction[key];
    const path = `agreement.${key}`;
    if (!field) plan.missing.push(label);
    else add({ label, path, value: field.value, display: formatDate(field.value), show: formatDate, sets: agreementSets(path, field.value), from: source(field), blocked });
  }
  add({
    label: 'Signed agreement',
    path: 'agreement.agreementDocumentPath',
    value: fileName,
    display: fileName,
    sets: agreementSets('agreement.agreementDocumentPath', fileName),
    from: { page: null, quote: null, inferred: false, warning: null },
    blocked,
  });

  addAmount(extraction, { values, donors, match, add, plan });

  if (extraction.purpose) {
    const { value } = extraction.purpose;
    add({ label: 'Purpose', path: 'purpose', value, display: value, from: source(extraction.purpose) });
  } else {
    plan.missing.push('Purpose');
  }

  if (extraction.fundMode) {
    const mode = extraction.fundMode.value;
    add({
      label: 'Fund mode',
      path: 'fundMode',
      value: mode,
      display: MODE_LABEL[mode],
      show: (v) => MODE_LABEL[v] || v,
      sets: MODE_SETS[mode],
      from: source(extraction.fundMode),
      replaceable: !isEdit && !modeTouched, // a new form starts as Restricted: that isn't the user's choice
    });
  } else {
    plan.missing.push('Fund mode');
  }

  if (extraction.reportingFrequency) {
    const { value } = extraction.reportingFrequency;
    add({
      label: 'Reporting frequency',
      path: 'reportingFrequency',
      value,
      display: REPORTING_LABEL[value] || value,
      show: (v) => REPORTING_LABEL[v] || v,
      from: source(extraction.reportingFrequency),
    });
  }
  return plan;
}

/** INR goes in the total; for an FC donor the foreign amount is entered and the INR total follows from the FX rate. */
function addAmount(extraction, { values, donors, match, add, plan }) {
  const { amount, currency } = extraction;
  if (!amount) {
    plan.missing.push('Total amount');
    return;
  }
  const donorId = values.donorId || match?.donorId;
  const donor = donors.find((d) => String(d.id) === String(donorId));
  const foreignBook = donor?.fundSourceDomicile === 'FOREIGN';
  const value = String(Number(amount.value));
  const inr = currency === 'INR';
  const display = inr ? formatInrExact(value) : formatForeign(currency, value);

  if (inr && !foreignBook) {
    add({ label: 'Total amount', path: 'totalAmount', value, display, show: formatInrExact, from: source(amount) });
  } else if (!inr && foreignBook && FC_CURRENCIES.includes(currency)) {
    add({
      label: 'Foreign amount',
      path: 'fcAmount',
      value,
      display,
      show: (v) => formatForeign(values.fcCurrency, v),
      sets: { fcCurrency: currency, fcAmount: value },
      from: source(amount),
    });
  } else {
    const why = donor ? `but ${donor.donorName} is in the ${foreignBook ? 'FC' : 'LC'} book` : 'so pick the donor first';
    plan.notes.push(`The amount in the document is ${display}, ${why}. Enter it by hand.`);
    plan.missing.push('Total amount');
  }
}
