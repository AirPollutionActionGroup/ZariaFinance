import { describe, expect, it } from 'vitest';
import { cancelEntry, createEntries, createEntry, findEntry, JOURNAL_STATUS, loadEntries, nextCode, STORAGE_KEY, updateEntry } from './journalStore.js';

function memoryStorage(initial = {}, { full = false } = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      if (full) throw new DOMException('quota', 'QuotaExceededError');
      data[k] = String(v);
    },
  };
}

const entry = (date = '2026-12-09') => ({ date, book: 'LC', outflowLineId: 'BL-01', amount: 500, remarks: 'Rent' });
const now = new Date('2026-12-09T10:00:00Z');

describe('journalStore', () => {
  it('reads a missing or corrupt store as empty', () => {
    expect(loadEntries(memoryStorage())).toEqual([]);
    expect(loadEntries(memoryStorage({ [STORAGE_KEY]: '{not json' }))).toEqual([]);
  });

  it('numbers entries per year of the entry date', () => {
    expect(nextCode([], '2026-04-01')).toBe('JE-2026-001');
    expect(nextCode([{ id: 'JE-2026-007' }, { id: 'JE-2025-020' }], '2026-04-01')).toBe('JE-2026-008');
    expect(nextCode([{ id: 'JE-2026-007' }], '2027-01-02')).toBe('JE-2027-001');
  });

  it('creates posted entries, newest first', () => {
    const storage = memoryStorage();
    const first = createEntry(storage, entry(), { actor: 'Asha', now });
    const second = createEntry(storage, entry(), { actor: 'Asha', now });
    expect(first).toMatchObject({ id: 'JE-2026-001', status: JOURNAL_STATUS.POSTED, createdBy: 'Asha' });
    expect(loadEntries(storage).map((e) => e.id)).toEqual([second.id, first.id]);
    expect(findEntry(storage, 'JE-2026-001').remarks).toBe('Rent');
  });

  it('saves an import in one write, codes in file order, newest first in the list', () => {
    const storage = memoryStorage();
    createEntry(storage, entry(), { now });
    const saved = createEntries(storage, [entry(), entry('2027-01-05'), entry()], { actor: 'Asha', now });
    expect(saved.map((e) => e.id)).toEqual(['JE-2026-002', 'JE-2027-001', 'JE-2026-003']);
    expect(loadEntries(storage).map((e) => e.id)).toEqual(['JE-2026-003', 'JE-2027-001', 'JE-2026-002', 'JE-2026-001']);
  });

  it('explains a full browser store in plain words', () => {
    expect(() => createEntry(memoryStorage({}, { full: true }), entry(), { now })).toThrow(/no room left/);
  });

  it('cancels a posted entry once, keeping it on record', () => {
    const storage = memoryStorage();
    createEntry(storage, entry(), { now });
    const cancelled = cancelEntry(storage, 'JE-2026-001', { reason: ' Duplicate ', actor: 'Asha', now });
    expect(cancelled).toMatchObject({ status: JOURNAL_STATUS.CANCELLED, cancelReason: 'Duplicate', cancelledBy: 'Asha' });
    expect(loadEntries(storage)).toHaveLength(1);
    expect(() => cancelEntry(storage, 'JE-2026-001', { now })).toThrow(/already cancelled/);
    expect(() => cancelEntry(storage, 'JE-1999-001', { now })).toThrow(/not found/);
  });
});

describe('updateEntry', () => {
  const entry = { date: '2026-12-01', book: 'LC', outflowLineId: 'L1', amount: 500, remarks: 'first' };

  it('replaces the details but keeps the code, status and who recorded it', () => {
    const storage = memoryStorage();
    const saved = createEntry(storage, entry, { actor: 'Asha', now: new Date('2026-12-01T10:00:00Z') });
    const updated = updateEntry(
      storage,
      saved.id,
      { ...entry, amount: 750, remarks: 'fixed', id: 'JE-HACK', status: 'CANCELLED' },
      {
        actor: 'Ravi',
        now: new Date('2026-12-02T09:00:00Z'),
      },
    );
    expect(updated).toMatchObject({
      id: saved.id,
      status: JOURNAL_STATUS.POSTED,
      amount: 750,
      remarks: 'fixed',
      createdBy: 'Asha',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedBy: 'Ravi',
      updatedAt: '2026-12-02T09:00:00.000Z',
    });
    expect(loadEntries(storage)).toHaveLength(1);
    expect(findEntry(storage, saved.id).amount).toBe(750);
  });

  it('refuses unknown and cancelled entries', () => {
    const storage = memoryStorage();
    const saved = createEntry(storage, entry);
    expect(() => updateEntry(storage, 'JE-2026-999', entry)).toThrow(/not found/);
    cancelEntry(storage, saved.id);
    expect(() => updateEntry(storage, saved.id, entry)).toThrow(/cancelled and can't be edited/);
  });
});
