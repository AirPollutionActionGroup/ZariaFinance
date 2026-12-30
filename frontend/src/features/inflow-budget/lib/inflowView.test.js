import { describe, expect, it } from 'vitest';
import { trancheParts } from './inflowView.js';

describe('trancheParts', () => {
  it('splits the line into final flag, subject and the number from the code', () => {
    expect(trancheParts({ line: 'Final tranche — Clean Air Programme', trancheCode: 'FPLC-2627-001-T2' })).toEqual({ final: true, subject: 'Clean Air Programme', number: 2 });
    expect(trancheParts({ line: 'Grant tranche — Asha Trust', trancheCode: 'FPLC-2627-002-T1' })).toEqual({ final: false, subject: 'Asha Trust', number: 1 });
  });
  it('keeps an unknown line whole and has no number without a code', () => {
    expect(trancheParts({ line: 'Something else' })).toEqual({ final: false, subject: 'Something else', number: null });
  });
});
