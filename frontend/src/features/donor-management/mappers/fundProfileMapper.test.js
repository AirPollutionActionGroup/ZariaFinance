import { describe, expect, it } from 'vitest';
import { toFundProfileFormValues, toFundProfileRequest } from './fundProfileMapper.js';

/** Utilisation rules only: the rest of the form left at its defaults. */
const formWith = (utilisationRules) => ({ utilisationRules });

describe('fundProfileMapper — utilisation rules', () => {
  it('sends a Budget line rule as each line with a % for every picked year', () => {
    const request = toFundProfileRequest(
      formWith([
        {
          ruleType: 'BUDGET_LINE',
          financialYearIds: ['2', '3'],
          limitPercentage: '9', // not used by a Budget line rule
          budgetLines: [
            { budgetCategoryId: '1', limits: { fy2: '50', fy3: '40', fy9: '5' } },
            { budgetCategoryId: '4', limits: { fy2: '10', fy3: '' } },
          ],
          description: '',
        },
      ]),
    );

    expect(request.utilisationRules).toEqual([
      {
        ruleType: 'BUDGET_LINE',
        otherRuleType: null,
        limitPercentage: null,
        description: null,
        financialYearIds: [2, 3],
        budgetLines: [
          {
            budgetCategoryId: 1,
            limits: [
              { financialYearId: 2, limitPercentage: 50 },
              { financialYearId: 3, limitPercentage: 40 },
            ],
          },
          {
            budgetCategoryId: 4,
            limits: [
              { financialYearId: 2, limitPercentage: 10 },
              { financialYearId: 3, limitPercentage: null },
            ],
          },
        ],
      },
    ]);
  });

  it('sends no limit for Free (no cap) and one limit for Admin / Overhead', () => {
    const request = toFundProfileRequest(
      formWith([
        { ruleType: 'FREE_NO_CAP', limitPercentage: '5', description: 'Spend freely' },
        { ruleType: 'ADMIN_OVERHEAD_COST', limitPercentage: '10', description: '' },
      ]),
    );

    expect(request.utilisationRules[0]).toMatchObject({ ruleType: 'FREE_NO_CAP', limitPercentage: null, budgetLines: [] });
    expect(request.utilisationRules[1]).toMatchObject({ ruleType: 'ADMIN_OVERHEAD_COST', limitPercentage: 10 });
  });

  it('loads a saved Budget line rule back into the form, a box per line per year', () => {
    const values = toFundProfileFormValues({
      utilisationRules: [
        {
          ruleType: 'BUDGET_LINE',
          financialYears: [
            { id: 2, code: 'FY 2025-26' },
            { id: 3, code: 'FY 2026-27' },
          ],
          budgetLines: [
            {
              budgetCategoryId: 1,
              budgetCategoryName: 'Personnel',
              limits: [
                { financialYearId: 2, financialYearCode: 'FY 2025-26', limitPercentage: 50 },
                { financialYearId: 3, financialYearCode: 'FY 2026-27', limitPercentage: 40 },
              ],
            },
          ],
        },
      ],
    });

    expect(values.utilisationRules[0]).toMatchObject({
      ruleType: 'BUDGET_LINE',
      financialYearIds: ['2', '3'],
      budgetLines: [{ budgetCategoryId: '1', budgetCategoryName: 'Personnel', limits: { fy2: 50, fy3: 40 } }],
    });
  });
});
