import { describe, expect, it } from 'vitest';
import { agreementActions, codeSortValue, countByStage, matchesSearch } from './fundingRecords.js';
import { fromFundingListItem } from '../mappers/fundingMapper.js';

const item = (extra = {}) =>
  fromFundingListItem({
    profileId: 1,
    profileCode: 'FP-2026-001',
    donorId: 10,
    donorName: 'Clean Air Trust',
    title: 'Monitoring network',
    fundClass: 'CLASS_A_RESTRICTED',
    committed: 500,
    hasSchedule: true,
    stage: 'TERMS',
    ...extra,
  });

describe('countByStage', () => {
  it('counts records per stage, every stage present', () => {
    const records = [item(), item({ profileId: 2, stage: 'COMPLETED' })];
    expect(countByStage(records)).toMatchObject({ terms: 1, completed: 1, approved: 0, pending: 0, onhold: 0 });
  });
});

describe('matchesSearch', () => {
  it('matches codes, donor and title case-insensitively', () => {
    const record = item();
    expect(matchesSearch(record, 'clean air')).toBe(true);
    expect(matchesSearch(record, 'fp-2026-001')).toBe(true);
    expect(matchesSearch(record, 'monitoring')).toBe(true);
    expect(matchesSearch(record, 'nothing')).toBe(false);
    expect(matchesSearch(record, '  ')).toBe(true);
  });
});

describe('codeSortValue', () => {
  it('orders by the funding code', () => {
    expect(codeSortValue(item({ profileCode: 'FPLC-2627-014' }))).toBe(26 * 1_000_000 + 14);
    // Foreign and local share one counter, so they sort together by number.
    expect(codeSortValue(item({ profileCode: 'FPFC-2627-015' }))).toBe(26 * 1_000_000 + 15);
    expect(codeSortValue(item({ profileCode: 'FPLC-2728-001' })))
      .toBeGreaterThan(codeSortValue(item({ profileCode: 'FPFC-2627-999' })));
    expect(codeSortValue(item({ profileCode: 'FP-2026-014' }))).toBe(null);
    expect(codeSortValue(item({ profileCode: null }))).toBe(null);
  });
});

describe('agreementActions — the status steps open to an agreement', () => {
  it.each([
    // [isApproved, isActive, expected]
    [2, true, ['approve']],
    [2, false, ['reinstate']],
    [1, true, ['hold', 'complete', 'close']],
    [1, false, ['reinstate']],
    [3, true, ['resume']],
    [3, false, ['reinstate']],
    [4, true, []],
    [undefined, true, []],
  ])('isApproved=%s isActive=%s → %j', (isApproved, isActive, expected) => {
    expect(agreementActions(isApproved, isActive)).toEqual(expected);
  });
});
