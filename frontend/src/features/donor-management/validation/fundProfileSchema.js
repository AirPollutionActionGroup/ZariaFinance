import { z } from 'zod';
import { criterionFormOf, emptyCriterion } from '../mappers/disbursementMapper.js';
import { UTILISATION_RULE_TYPES } from '../constants.js';

/** Rule types that take a single Limit % (requiresLimit in UTILISATION_RULE_TYPES). Budget Line has its own per-year limits. */
const needsSingleLimit = (ruleType) =>
  ruleType !== 'BUDGET_LINE' && Boolean(UTILISATION_RULE_TYPES.find((t) => t.value === ruleType)?.requiresLimit);

const optionalPercent = z
  .union([z.string(), z.number()])
  .optional()
  .refine(
    (v) => v === '' || v === undefined || v === null || (Number(v) >= 0 && Number(v) <= 100),
    { message: 'Must be between 0 and 100' },
  );

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

/** One release criterion — mirrors the required fields CriterionFields shows per type. */
const criterionSchema = z
  .object({
    id: z.union([z.string(), z.number()]).nullish(),
    criterionType: z.string().min(1, 'Criterion type is required'),
    criterionLabel: z.string().optional(),
    criterionForm: z.string().optional(),
    criterionNeedsReminder: z.boolean().optional(),
    releaseDate: z.string().optional(),
    milestoneName: z.string().optional(),
    verificationRoleId: z.union([z.string(), z.number()]).optional(),
    otherVerificationRole: z.string().optional(),
    targetDate: z.string().optional(),
    utilisationPercent: z.union([z.string(), z.number()]).optional(),
    triggerBasis: z.string().optional(),
    description: z.string().optional(),
    hasReminder: z.boolean().optional(),
    reminder: z
      .object({
        responsibleRoleId: z.union([z.string(), z.number()]).optional(),
        otherResponsibleRole: z.string().optional(),
        reminderLeadDays: z.union([z.string(), z.number()]).optional(),
        repeatReminder: z.string().optional(),
        escalateToDeputy: z.boolean().optional(),
      })
      .optional(),
  })
  .superRefine((c, ctx) => {
    // The type's form (Masters → Release criteria) decides the extra fields.
    switch (criterionFormOf(c)) {
      case 'DATE':
        if (isBlank(c.releaseDate)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Release date is required', path: ['releaseDate'] });
        }
        break;
      case 'MILESTONE':
        if (isBlank(c.milestoneName)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Milestone name is required', path: ['milestoneName'] });
        }
        if (isBlank(c.verificationRoleId) && isBlank(c.otherVerificationRole)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Verification role is required', path: ['verificationRoleId'] });
        }
        break;
      case 'THRESHOLD':
        if (isBlank(c.utilisationPercent)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Utilisation % is required', path: ['utilisationPercent'] });
        }
        if (isBlank(c.triggerBasis)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Trigger basis is required', path: ['triggerBasis'] });
        }
        break;
      case 'DESCRIPTION':
        if (isBlank(c.description)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Description is required', path: ['description'] });
        }
        break;
      default:
        break;
    }

    if (c.hasReminder) {
      if (!c.criterionNeedsReminder) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'A reminder cannot be set on this criterion type',
          path: ['hasReminder'],
        });
      }
      if (isBlank(c.reminder?.responsibleRoleId) && isBlank(c.reminder?.otherResponsibleRole)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Responsible role is required', path: ['reminder', 'responsibleRoleId'] });
      }
      if (isBlank(c.reminder?.reminderLeadDays)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Reminder lead time is required', path: ['reminder', 'reminderLeadDays'] });
      }
    }
  });

const trancheSchema = z.object({
  trancheName: z.string().optional(),
  amount: z
    .union([z.string(), z.number()])
    .refine((v) => v !== '' && v !== null && v !== undefined && Number(v) > 0, {
      message: 'Amount must be positive',
    }),
  expectedReleaseDate: z.string().min(1, 'Expected release date is required'),
  isFinal: z.boolean().optional(),
  criteria: z.array(criterionSchema).min(1, 'A tranche needs a release criterion'),
});

export const fundProfileSchema = z
  .object({
    fundMode: z.enum(['RESTRICTED', 'UNRESTRICTED'], { message: 'Fund mode is required' }),
    fundClass: z.enum(['CLASS_A_RESTRICTED', 'CLASS_B_UNRESTRICTED', 'CLASS_C_UNRESTRICTED'], {
      message: 'Fund class is required',
    }),
    purpose: z.string().max(2000).optional(),
    programmeTied: z.boolean().optional(),
    programmeId: z.union([z.string(), z.number()]).optional(),
    reportingFrequency: z.enum(['', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL']).optional(),
    movementAllowed: z.boolean().optional(),
    explanationRequired: z.boolean().optional(),
    onboardingComplete: z.boolean().optional(),
    selectedCities: z.array(z.string()).optional(),
    selectedGeographies: z.array(z.union([z.string(), z.number()])).optional(),
    utilisationRules: z
      .array(
        z
          .object({
            ruleType: z.string().min(1, 'Rule type is required'),
            otherRuleType: z.string().optional(),
            financialYearIds: z.array(z.string()).optional(),
            budgetLines: z
              .array(z.object({
                budgetCategoryId: z.string().optional(),
                budgetCategoryName: z.string().optional(),
                limits: z.record(z.string(), optionalPercent).optional(),
              }))
              .optional(),
            limitPercentage: optionalPercent,
            description: z.string().optional(),
          })
          .superRefine((rule, ctx) => {
            if (needsSingleLimit(rule.ruleType) && isBlank(rule.limitPercentage)) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Limit % is required', path: ['limitPercentage'] });
            }
            if (rule.ruleType === 'OTHER_CUSTOM' && isBlank(rule.otherRuleType)) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Custom rule type is required', path: ['otherRuleType'] });
            }
            if (rule.ruleType === 'BUDGET_LINE' && !(rule.financialYearIds || []).length) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Pick at least one financial year', path: ['financialYearIds'] });
            }
            if (rule.ruleType === 'BUDGET_LINE') {
              const lines = rule.budgetLines || [];
              if (!lines.length) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Add at least one budget line', path: ['budgetLines'] });
              }
              lines.forEach((l, i) => {
                if (isBlank(l.budgetCategoryId)) {
                  ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Pick the budget line', path: ['budgetLines', i, 'budgetCategoryId'] });
                }
                // A Limit % for every picked year (keys as in UtilisationRuleRow's yearLimitKey).
                (rule.financialYearIds || []).forEach((fyId) => {
                  const key = `fy${fyId}`;
                  if (isBlank(l.limits?.[key])) {
                    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Limit % is required', path: ['budgetLines', i, 'limits', key] });
                  }
                });
              });
              // Every line in every picked year shares the one commitment: together they
              // must not add up to more than 100% (a lump sum is not counted once per year).
              const keys = (rule.financialYearIds || []).map((fyId) => `fy${fyId}`);
              const total = lines.reduce((sum, l) => sum + keys.reduce((s, k) => s + (Number(l.limits?.[k]) || 0), 0), 0);
              if (total > 100) {
                const shown = Number(total.toFixed(2));
                lines.forEach((l, i) => {
                  keys.forEach((key) => {
                    if (!isBlank(l.limits?.[key])) {
                      ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message: `Total ${shown}% across all years — max 100%`,
                        path: ['budgetLines', i, 'limits', key],
                      });
                    }
                  });
                });
              }
            }
          }),
      )
      .optional(),
    // Disbursement Schedule — optional as a whole (the card may be left
    // closed/unfilled); once totalAmount or a tranche is entered, the rest of
    // the section's shape rules kick in, mirroring the backend FundProfileValidator.
    disbursementType: z.enum(['LUMP_SUM', 'TRANCHES']).optional(),
    totalAmount: z.union([z.string(), z.number()]).optional(),
    frequency: z.enum(['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'DATED']).optional(),
    receivingDate: z.string().optional(),
    // Lump sum release criteria — validated in superRefine only when the
    // disbursement type is LUMP_SUM, so hidden rows never block Tranches.
    lumpSumCriteria: z.array(z.any()).optional(),
    tranches: z.array(trancheSchema).optional(),
  })
  .superRefine((data, ctx) => {
    // Fund class must match Fund mode: Restricted → A; Unrestricted → B or C.
    if (data.fundMode === 'RESTRICTED' && data.fundClass && data.fundClass !== 'CLASS_A_RESTRICTED') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A Restricted fund must be Class A', path: ['fundClass'] });
    }
    if (data.fundMode === 'UNRESTRICTED' && data.fundClass === 'CLASS_A_RESTRICTED') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'An Unrestricted fund must be Class B or Class C', path: ['fundClass'] });
    }

    if (data.programmeTied && isBlank(data.programmeId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Programme is required when Programme-tied is enabled',
        path: ['programmeId'],
      });
    }

    if (data.movementAllowed && !data.programmeTied && isBlank(data.purpose)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Purpose is required when Movement allowed is enabled and Programme-tied is off',
        path: ['purpose'],
      });
    }

    // Total amount committed and (for a lump sum) its expected release date are
    // always mandatory — not just once the section has otherwise been touched.
    if (isBlank(data.totalAmount)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Total amount committed is required', path: ['totalAmount'] });
    }

    if (data.disbursementType === 'LUMP_SUM') {
      if (isBlank(data.receivingDate)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Expected release date is required', path: ['receivingDate'] });
      }
      // A lump sum needs at least one release criterion, each complete.
      const lumpCriteria = data.lumpSumCriteria || [];
      if (lumpCriteria.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Add at least one release criterion for the lump sum',
          path: ['lumpSumCriteria'],
        });
      }
      lumpCriteria.forEach((c, i) => {
        const result = criterionSchema.safeParse(c);
        if (!result.success) {
          for (const issue of result.error.issues) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue.message, path: ['lumpSumCriteria', i, ...issue.path] });
          }
        }
      });
    } else if (data.disbursementType === 'TRANCHES') {
      const disbursementActive = !isBlank(data.totalAmount) || (data.tranches || []).length > 0;
      if (disbursementActive && isBlank(data.frequency)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Schedule type is required for tranches', path: ['frequency'] });
      }
      addOverCommitmentIssues(ctx, data.tranches, 'amount', data.totalAmount, 'totalAmount', formatRupees);
    }
  });

const formatRupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Tranches can't promise more than was committed: no single tranche above the
 * committed amount, and all tranches together not above it either. Shared
 * with the Funding form, which runs it again on the foreign-currency amounts.
 *
 * @param field       the tranche field holding the amount ('amount' / 'fcAmount')
 * @param totalPath   where the "add up to more" error is shown
 */
export function addOverCommitmentIssues(ctx, tranches, field, committed, totalPath, format) {
  const total = Number(committed);
  if (!(total > 0)) return;
  const list = tranches || [];
  list.forEach((t, i) => {
    if (Number(t?.[field]) > total + 0.005) {
      ctx.addIssue({
        code: 'custom',
        message: `Tranche ${i + 1} can't be more than the committed ${format(total)}`,
        path: ['tranches', i, field],
      });
    }
  });
  const sum = list.reduce((acc, t) => acc + (Number(t?.[field]) || 0), 0);
  if (sum > total + 0.005) {
    ctx.addIssue({
      code: 'custom',
      message: `Tranches add up to ${format(sum)} — more than the committed ${format(total)} (over by ${format(sum - total)})`,
      path: [totalPath],
    });
  }
}

export const fundProfileFormDefaults = {
  // Consistent from the start: Restricted money is Class A and programme-tied.
  fundMode: 'RESTRICTED',
  fundClass: 'CLASS_A_RESTRICTED',
  purpose: '',
  programmeTied: true,
  programmeId: '',
  reportingFrequency: '',
  movementAllowed: false,
  explanationRequired: false,
  onboardingComplete: false,
  selectedGeographies: [],
  selectedCities: [],
  utilisationRules: [],
  disbursementType: 'LUMP_SUM',
  totalAmount: '',
  frequency: 'QUARTERLY',
  receivingDate: '',
  lumpSumCriteria: [emptyCriterion()],
  tranches: [],
};
