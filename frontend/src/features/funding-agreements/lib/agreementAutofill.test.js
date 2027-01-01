import { describe, expect, it } from 'vitest';
import { planAutofill } from './agreementAutofill.js';
import { fundingFormDefaults } from '../validation/fundingSchema.js';

const field = (value, extra = {}) => ({ value, quote: `… ${value} …`, page: 1, inferred: false, warning: null, ...extra });
const donors = [
  { id: 1, donorName: 'Sample Works Ltd', fundSourceDomicile: 'DOMESTIC' },
  { id: 2, donorName: 'Overseas Fund', fundSourceDomicile: 'FOREIGN' },
];
const extraction = {
  pageCount: 2,
  donors: [{ donorId: 1, donorName: 'Sample Works Ltd', donorCode: 'D1', page: 1, exact: true }],
  agreementDate: field('2026-07-01'),
  startDate: field('2026-07-01'),
  endDate: field('2027-03-31'),
  amount: field(4800000.0, { warning: 'The document says "up to" this amount.' }),
  currency: 'INR',
  purpose: field('Clean Streets'),
  fundMode: field('UNRESTRICTED'),
  reportingFrequency: null,
  notes: [],
};

const plan = (changes = {}, context = {}) =>
  planAutofill(
    { ...extraction, ...changes },
    { values: { ...fundingFormDefaults, ...context.values }, isEdit: false, modeTouched: false, donors, fileName: 'mou.pdf', ...context.options },
  );
const setsOf = (items) => Object.assign({}, ...items.map((i) => i.sets));
const labels = (items) => items.map((i) => i.label);

describe('planAutofill', () => {
  it('fills an empty form, with the class and programme link following the fund mode', () => {
    const result = plan();
    expect(setsOf(result.filled)).toEqual({
      donorId: '1',
      'agreement.agreementDate': '2026-07-01',
      'agreement.startDate': '2026-07-01',
      'agreement.endDate': '2027-03-31',
      'agreement.agreementDocumentPath': 'mou.pdf',
      totalAmount: '4800000',
      purpose: 'Clean Streets',
      fundMode: 'UNRESTRICTED',
      fundClass: '',
      programmeTied: false,
    });
    expect(result.conflicts).toEqual([]);
    expect(result.filled.find((i) => i.label === 'Total amount').warning).toContain('up to');
  });

  it('never overwrites what is already there', () => {
    const result = plan({}, {
      values: { donorId: '2', purpose: 'Typed by hand', agreement: { ...fundingFormDefaults.agreement, endDate: '2027-03-31' } },
      options: { modeTouched: true },
    });
    expect(labels(result.conflicts)).toEqual(['Donor', 'Purpose', 'Fund mode']);
    expect(result.conflicts[0].current).toBe('Overseas Fund');
    expect(labels(result.unchanged)).toEqual(['End date']);
  });

  it('asks before recording an agreement marked as not signed yet', () => {
    const result = plan({}, { values: { withAgreement: false } });
    const end = result.conflicts.find((i) => i.label === 'End date');
    expect(end.current).toBe('Not signed yet');
    expect(end.sets).toEqual({ withAgreement: true, 'agreement.endDate': '2027-03-31' });
  });

  it('puts foreign money in the foreign amount, only for an FC donor', () => {
    const usd = { amount: field(120000), currency: 'USD' };
    expect(setsOf(plan(usd, { values: { donorId: '2' } }).filled)).toMatchObject({ fcCurrency: 'USD', fcAmount: '120000' });

    const local = plan(usd);
    expect(local.missing).toContain('Total amount');
    expect(local.notes[0]).toContain('LC book');

    const inrForForeign = plan({}, { values: { donorId: '2' } });
    expect(setsOf(inrForForeign.filled)).not.toHaveProperty('totalAmount');
    expect(inrForForeign.notes[0]).toContain('FC book');
  });

  it('leaves the donor alone when editing or when it is unclear', () => {
    const edit = plan({}, { values: { donorId: '2' }, options: { isEdit: true } });
    expect(labels([...edit.filled, ...edit.conflicts])).not.toContain('Donor');
    expect(edit.notes[0]).toContain('belongs to Overseas Fund');

    const two = [1, 2].map((id) => ({ donorId: id, donorName: 'x', page: 1, exact: true }));
    expect(plan({ donors: two }).missing).toContain('Donor');
  });

  it('lists what was not found', () => {
    const empty = { donors: [], agreementDate: null, startDate: null, endDate: null, amount: null, currency: null, purpose: null, fundMode: null };
    expect(plan(empty).missing).toEqual(['Donor', 'Signed on', 'Start date', 'End date', 'Total amount', 'Purpose', 'Fund mode']);
  });
});
