import { describe, expect, it } from 'vitest';
import { canCombine, journalCodesOf, journalTotal, mappedJournalCodes, MAX_MAPPED_JOURNALS, splitIntoNotes } from './journalMapping.js';

const je = (over = {}) => ({
  id: 'JE-2026-001',
  outflowLineId: 'BUD-2026-001-BL01-Q1',
  book: 'LC',
  payeeCategory: 'VENDOR',
  payee: { id: 'v1', name: 'Apex' },
  donor: null,
  fundProfile: null,
  amount: 100,
  ...over,
});

describe('journalMapping', () => {
  it('reads JE codes from a reference, and nothing from other references', () => {
    expect(journalCodesOf('JE-2026-001')).toEqual(['JE-2026-001']);
    expect(journalCodesOf('JE-2026-001, JE-2026-014 ,JE-2027-002')).toEqual(['JE-2026-001', 'JE-2026-014', 'JE-2027-002']);
    expect(journalCodesOf('BILL-2291')).toEqual([]);
    expect(journalCodesOf('JE-2026-001, BILL-2291')).toEqual([]);
    expect(journalCodesOf(null)).toEqual([]);
  });

  it('collects the codes mapped across notes', () => {
    const notes = [{ reference: 'JE-2026-001, JE-2026-002' }, { reference: 'UTR-9' }, { reference: 'JE-2026-005' }];
    expect([...mappedJournalCodes(notes)]).toEqual(['JE-2026-001', 'JE-2026-002', 'JE-2026-005']);
  });

  it('combines entries only with the same line, book, payee, donor and fund', () => {
    expect(canCombine(je(), je({ id: 'JE-2026-002', amount: 50 }))).toBe(true);
    expect(canCombine(je(), je({ outflowLineId: 'BUD-2026-001-BL02-Q1' }))).toBe(false);
    expect(canCombine(je(), je({ book: 'FC' }))).toBe(false);
    expect(canCombine(je(), je({ payee: { id: 'v2' } }))).toBe(false);
    expect(canCombine(je(), je({ payeeCategory: 'EMPLOYEE' }))).toBe(false);
    expect(canCombine(je({ fundProfile: { id: 9 } }), je({ fundProfile: { id: '9' } }))).toBe(true);
    expect(canCombine(je({ fundProfile: { id: 9 } }), je())).toBe(false);
  });

  it('totals amounts without float error, and the codes cap fits the 255-character reference', () => {
    expect(journalTotal([je({ amount: 0.1 }), je({ amount: 0.2 })])).toBe(0.3);
    const longest = Array.from({ length: MAX_MAPPED_JOURNALS }, (_, i) => `JE-2026-${String(9990 + i)}`).join(', ');
    expect(longest.length).toBeLessThanOrEqual(255);
  });
});

describe('splitIntoNotes', () => {
  const e = (id, line, payee, amount, extra = {}) => ({
    id,
    book: 'LC',
    outflowLineId: line,
    payeeCategory: 'VENDOR',
    payee: { id: payee, name: payee },
    donor: null,
    fundProfile: null,
    amount,
    ...extra,
  });

  it('keeps entries that share line, payee, donor and fund on one note', () => {
    const notes = splitIntoNotes([e('JE-2026-001', 'L1', 'V1', 100), e('JE-2026-002', 'L1', 'V1', 50.5)]);
    expect(notes).toHaveLength(1);
    expect(notes[0].total).toBe(150.5);
    expect(notes[0].entries.map((x) => x.id)).toEqual(['JE-2026-001', 'JE-2026-002']);
  });

  it('makes one note per line / payee / fund group, in picking order', () => {
    const notes = splitIntoNotes([
      e('JE-2026-001', 'L1', 'V1', 100),
      e('JE-2026-002', 'L2', 'V1', 200),
      e('JE-2026-003', 'L1', 'V1', 10),
      e('JE-2026-004', 'L1', 'V2', 5),
      e('JE-2026-005', 'L1', 'V1', 1, { fundProfile: { id: 9 } }),
    ]);
    expect(notes.map((n) => n.entries.map((x) => x.id))).toEqual([
      ['JE-2026-001', 'JE-2026-003'],
      ['JE-2026-002'],
      ['JE-2026-004'],
      ['JE-2026-005'],
    ]);
    expect(notes.map((n) => n.total)).toEqual([110, 200, 5, 1]);
  });

  it('is empty for no entries', () => {
    expect(splitIntoNotes([])).toEqual([]);
  });
});
