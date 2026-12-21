import { cancelEntry, createEntries, createEntry, findEntry, loadEntries, updateEntry } from '../lib/journalStore.js';

/**
 * Repository for journal entries. The server has no journal API yet, so
 * entries (and their bill / receipt) live in this browser's localStorage: they
 * are not shared with other users or browsers and do not change Spent, fund
 * balances, reports or Tally. When a backend exists, only this file needs to
 * change: keep the same method names and return shapes.
 */
export const journalEntryApi = {
  /** → stored entries, newest first. */
  list: async () => loadEntries(window.localStorage),

  /** → one stored entry, or an error when the code is unknown. */
  getByCode: async (code) => {
    const entry = findEntry(window.localStorage, code);
    if (!entry) throw new Error(`Journal entry ${code} was not found in this browser.`);
    return entry;
  },

  /** body: toStoredEntry(form) → the saved entry with its JE code. */
  create: async (entry, { actor } = {}) => createEntry(window.localStorage, entry, { actor }),

  /** body: stored entries (an import) → the saved entries with their JE codes, in the same order. */
  createMany: async (entries, { actor } = {}) => createEntries(window.localStorage, entries, { actor }),

  /** body: toStoredEntry(form) → the entry with the same code, details replaced. */
  update: async (code, entry, { actor } = {}) => updateEntry(window.localStorage, code, entry, { actor }),

  /** Marks the entry cancelled → the updated entry. */
  cancel: async (code, { reason, actor } = {}) => cancelEntry(window.localStorage, code, { reason, actor }),
};
