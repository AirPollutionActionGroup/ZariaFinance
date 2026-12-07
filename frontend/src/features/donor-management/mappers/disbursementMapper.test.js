import { describe, expect, it } from 'vitest';
import { criterionFormOf, emptyCriterion } from './disbursementMapper.js';

describe('disbursementMapper', () => {
  describe('criterionFormOf', () => {
    it('uses the form stored on the row (from Masters → Release criteria)', () => {
      expect(criterionFormOf({ criterionType: 'BOARD_RESOLUTION', criterionForm: 'DATE' })).toBe('DATE');
      expect(criterionFormOf({ criterionType: 'FIXED_DATE', criterionForm: 'DATE' })).toBe('DATE');
    });

    it('knows the built-in types when a row has no form yet', () => {
      expect(criterionFormOf({ criterionType: 'FIXED_DATE' })).toBe('DATE');
      expect(criterionFormOf({ criterionType: 'MILESTONE_BASED' })).toBe('MILESTONE');
      expect(criterionFormOf({ criterionType: 'UTILISATION_THRESHOLD' })).toBe('THRESHOLD');
      expect(criterionFormOf({ criterionType: 'OTHER' })).toBe('DESCRIPTION');
      expect(criterionFormOf({ criterionType: 'ON_SIGNING' })).toBe('NONE');
    });

    it('asks for nothing extra for any other type without a form', () => {
      expect(criterionFormOf({ criterionType: 'DONOR_APPROVAL' })).toBe('NONE');
      expect(criterionFormOf(null)).toBe('NONE');
    });
  });

  it('starts a new criterion with no type, form or reminder', () => {
    const c = emptyCriterion();
    expect(c.criterionType).toBe('');
    expect(c.criterionForm).toBe('');
    expect(c.criterionNeedsReminder).toBe(false);
    expect(c.hasReminder).toBe(false);
  });
});
