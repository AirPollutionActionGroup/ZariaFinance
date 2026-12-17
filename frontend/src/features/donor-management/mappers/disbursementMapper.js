/**
 * Shared vocabulary for the fund profile's embedded disbursement plan
 * (Disbursement Schedule section of the Fund Profile form): schedule cadence,
 * release criterion types, and reminder options, plus the criterion-shape
 * helpers used by CriterionFields.jsx / TrancheCard.jsx.
 */

export const SCHEDULE_TYPES = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half-Yearly' },
  { value: 'YEARLY', label: 'Yearly' },
  { value: 'DATED', label: 'Dated' },
];

/**
 * Release criterion types are a master (Masters → Release criteria). A type's
 * "form" decides which extra fields a criterion asks for. The built-in types
 * keep their form, so a row loaded without one still checks the right fields.
 */
const BUILT_IN_FORMS = Object.freeze({
  ON_SIGNING: 'NONE',
  FIXED_DATE: 'DATE',
  MILESTONE_BASED: 'MILESTONE',
  UTILISATION_THRESHOLD: 'THRESHOLD',
  OTHER: 'DESCRIPTION',
});

/** The form of a criterion row: its own (set from the master), else a built-in type's. */
export function criterionFormOf(c) {
  return c?.criterionForm || BUILT_IN_FORMS[c?.criterionType] || 'NONE';
}

export const TRIGGER_BASES = [
  { value: 'PREVIOUS_TRANCHE', label: 'Previous Tranche' },
  { value: 'CUMULATIVE', label: 'Cumulative' },
];

export const REPEAT_REMINDERS = [
  { value: 'ONCE', label: 'Once' },
  { value: 'EVERY_3_DAYS', label: 'Every 3 days' },
  { value: 'WEEKLY', label: 'Weekly until actioned' },
];

/** A blank criterion row for the + Add Criteria action. */
export function emptyCriterion() {
  return {
    id: null,
    criterionType: '',
    // From the type's master row, set when a type is picked or a saved one is loaded.
    criterionLabel: '',
    criterionForm: '',
    criterionNeedsReminder: false,
    releaseDate: '',
    milestoneName: '',
    verificationRoleId: '',
    targetDate: '',
    utilisationPercent: '',
    triggerBasis: 'PREVIOUS_TRANCHE',
    description: '',
    met: false,
    hasReminder: false,
    reminder: {
      responsibleRoleId: '',
      reminderLeadDays: '',
      repeatReminder: 'ONCE',
      escalateToDeputy: true,
    },
  };
}
