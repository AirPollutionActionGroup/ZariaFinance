import { describe, expect, it } from 'vitest';
import { trancheStatus } from './trancheStatus.js';

describe('trancheStatus', () => {
  const past = '2020-01-01';

  it('a tranche past its date is overdue while the agreement runs', () => {
    expect(trancheStatus({ expected: 100, received: 0, expectedDate: past }).key).toBe('overdue');
  });

  it('once terminated, what has not come in is written off, not overdue', () => {
    expect(trancheStatus({ expected: 100, received: 0, expectedDate: past, terminated: true })).toEqual({
      key: 'writtenoff',
      label: 'Written off',
      tone: 'neutral',
    });
    expect(trancheStatus({ expected: 100, received: 40, expectedDate: past, terminated: true }).label).toBe('Rest written off');
    expect(trancheStatus({ expected: 100, received: 100, expectedDate: past, terminated: true }).key).toBe('received');
  });
});
