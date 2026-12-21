/**
 * Journal entries kept in the browser (there is no journal API on the server
 * yet). Pure functions over a Storage-like object ({ getItem, setItem }), so
 * they can be tested without a browser; journalEntryApi wraps them for the app.
 */

// v2: one amount per entry (v1 had debit / credit lines and is not read).
export const STORAGE_KEY = 'zariya_journal_entries_v2';

export const JOURNAL_STATUS = Object.freeze({ POSTED: 'POSTED', CANCELLED: 'CANCELLED' });

/** Every stored entry, newest first. A missing or corrupt store reads as empty. */
export function loadEntries(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveEntries(storage, entries) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    // Usually QuotaExceededError: attachments have filled the browser's storage.
    throw new Error('This browser has no room left for journal entries. Remove the attachment or use a smaller file, then try again.', { cause: err });
  }
}

/** Next code for the entry date's year: JE-2026-001, JE-2026-002, … */
export function nextCode(entries, date) {
  const year = String(date || '').slice(0, 4) || String(new Date().getFullYear());
  const prefix = `JE-${year}-`;
  const last = entries.filter((e) => e.id.startsWith(prefix)).reduce((max, e) => Math.max(max, Number(e.id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(last + 1).padStart(3, '0')}`;
}

/** Store a new entry (everything but id / status / timestamps) and return it. */
export function createEntry(storage, entry, { actor, now = new Date() } = {}) {
  const entries = loadEntries(storage);
  const saved = {
    ...entry,
    id: nextCode(entries, entry.date),
    status: JOURNAL_STATUS.POSTED,
    createdBy: actor || null,
    createdAt: now.toISOString(),
  };
  saveEntries(storage, [saved, ...entries]);
  return saved;
}

/** Store several entries in one write (an import) → the saved entries, in the order given. */
export function createEntries(storage, newEntries, { actor, now = new Date() } = {}) {
  const entries = loadEntries(storage);
  const saved = [];
  for (const entry of newEntries) {
    const one = {
      ...entry,
      id: nextCode([...saved, ...entries], entry.date),
      status: JOURNAL_STATUS.POSTED,
      createdBy: actor || null,
      createdAt: now.toISOString(),
    };
    saved.push(one);
  }
  saveEntries(storage, [...[...saved].reverse(), ...entries]);
  return saved;
}

export function findEntry(storage, code) {
  return loadEntries(storage).find((e) => e.id === code) || null;
}

/**
 * Replace a posted entry's details (the same fields as createEntry takes) and return it.
 * Its code, status and who recorded it stay; who edited it and when are kept too.
 */
export function updateEntry(storage, code, changes, { actor, now = new Date() } = {}) {
  const entries = loadEntries(storage);
  const original = entries.find((e) => e.id === code);
  if (!original) throw new Error(`Journal entry ${code} was not found`);
  if (original.status !== JOURNAL_STATUS.POSTED) throw new Error(`${code} is cancelled and can't be edited`);
  const updated = {
    ...original,
    ...changes,
    id: original.id,
    status: original.status,
    createdBy: original.createdBy,
    createdAt: original.createdAt,
    updatedBy: actor || null,
    updatedAt: now.toISOString(),
  };
  saveEntries(
    storage,
    entries.map((e) => (e.id === code ? updated : e)),
  );
  return updated;
}

/** Mark a posted entry cancelled (it stays on record) and return it. */
export function cancelEntry(storage, code, { reason, actor, now = new Date() } = {}) {
  const entries = loadEntries(storage);
  const original = entries.find((e) => e.id === code);
  if (!original) throw new Error(`Journal entry ${code} was not found`);
  if (original.status !== JOURNAL_STATUS.POSTED) throw new Error(`${code} is already cancelled`);
  const cancelled = {
    ...original,
    status: JOURNAL_STATUS.CANCELLED,
    cancelReason: (reason || '').trim() || null,
    cancelledBy: actor || null,
    cancelledAt: now.toISOString(),
  };
  saveEntries(
    storage,
    entries.map((e) => (e.id === code ? cancelled : e)),
  );
  return cancelled;
}
