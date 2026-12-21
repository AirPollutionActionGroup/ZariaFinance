/**
 * Mapping debit notes to journal entries (frontend only). A note keeps the
 * codes of the entries it is mapped to in its `reference`, e.g.
 * "JE-2026-001, JE-2026-004"; the server field holds 255 characters.
 */

/** At most this many entries on one note, so the codes always fit the reference field. */
export const MAX_MAPPED_JOURNALS = 15;

const JE_CODE = /^JE-\d{4}-\d+$/;

/** "JE-2026-001, JE-2026-004" → ['JE-2026-001', 'JE-2026-004']; [] when the reference isn't a list of JE codes. */
export function journalCodesOf(reference) {
  const parts = String(reference || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length && parts.every((p) => JE_CODE.test(p)) ? parts : [];
}

/** Every journal entry code already mapped to one of these notes. */
export function mappedJournalCodes(notes) {
  return new Set((notes || []).flatMap((n) => journalCodesOf(n.reference)));
}

const idOf = (ref) => (ref?.id == null ? null : String(ref.id));

/**
 * Whether two entries can go on one debit note: a note has one outflow line,
 * book, payee, donor and fund profile, so these must all match.
 */
export function canCombine(a, b) {
  return (
    a.outflowLineId === b.outflowLineId &&
    a.book === b.book &&
    (a.payeeCategory || null) === (b.payeeCategory || null) &&
    idOf(a.payee) === idOf(b.payee) &&
    idOf(a.donor) === idOf(b.donor) &&
    idOf(a.fundProfile) === idOf(b.fundProfile)
  );
}

/** Total of the entries' amounts, in paise so float error can't creep in. */
export function journalTotal(entries) {
  return (entries || []).reduce((sum, e) => sum + Math.round((Number(e.amount) || 0) * 100), 0) / 100;
}

/**
 * Entries in one book can be picked together even when they differ in outflow line,
 * payee, donor or fund. Each group of entries that can share a note (canCombine) becomes
 * its own debit note: [{ key, entries, first, total }], in the order the entries were picked.
 */
export function splitIntoNotes(entries) {
  const groups = [];
  (entries || []).forEach((e) => {
    const group = groups.find((g) => canCombine(g.first, e));
    if (group) group.entries.push(e);
    else groups.push({ key: e.id, first: e, entries: [e] });
  });
  return groups.map((g) => ({ ...g, total: journalTotal(g.entries) }));
}
