import { clearBook, deleteGroup, deleteLedger, ledgerDeleteBlocker, loadMaster, saveGroup, saveLedger, seedDefaults, splitStoreByBook, ValidationError } from '../lib/accountStore.js';
import { applyImport } from '../lib/tallyLedgerList.js';
import { loadVouchers, moveLedgerIds, usedLedgerIds } from '../../vouchers/lib/voucherStore.js';

/** Built-ins, starter and user accounts of both books, plus which ledgers vouchers use (those can't be deleted). */
function readMaster() {
  return { ...loadMaster(window.localStorage), usedLedgerIds: usedLedgerIds(loadVouchers(window.localStorage)) };
}

/**
 * Repository for the Payment Master (chart of accounts, one per book). The
 * server has no API for it yet, so user-created groups and ledgers live in this
 * browser's localStorage: they are not shared with other users or browsers.
 * When a backend exists, only this file needs to change: keep the same method
 * names and return shapes.
 */
export const paymentMasterApi = {
  /** → { groups, ledgers, usedLedgerIds }, both books, built-ins and starter accounts included. Each account has its book. */
  get: async () => {
    // A chart from before the split by book becomes one per book; FC vouchers move to the FC copies.
    const fcIds = splitStoreByBook(window.localStorage);
    if (fcIds.size) moveLedgerIds(window.localStorage, fcIds, (v) => v.book === 'FC');
    seedDefaults(window.localStorage);
    return readMaster();
  },

  /** form (with book) → the saved group. Throws ValidationError with field errors. */
  createGroup: async (form) => saveGroup(window.localStorage, form),
  updateGroup: async (id, form) => saveGroup(window.localStorage, form, id),
  deleteGroup: async (id) => deleteGroup(window.localStorage, id),

  /** form (with book) → the saved ledger. Throws ValidationError with field errors. */
  createLedger: async (form) => saveLedger(window.localStorage, form),
  updateLedger: async (id, form) => saveLedger(window.localStorage, form, id),
  /** Several new ledgers at once (forms with book) → { created: [ledger], failed: [{ form, message }] }. */
  createLedgers: async (forms) => {
    const created = [];
    const failed = [];
    forms.forEach((form) => {
      try {
        created.push(saveLedger(window.localStorage, form));
      } catch (err) {
        failed.push({ form, message: err.message });
      }
    });
    return { created, failed };
  },
  deleteLedger: async (id) => {
    const blocker = ledgerDeleteBlocker(readMaster(), id);
    if (blocker) throw new ValidationError({ form: blocker });
    return deleteLedger(window.localStorage, id);
  },

  /** Remove every user group and ledger of one book (ledgers used in vouchers stay) → { groups, ledgers, keptLedgers }. */
  clearBook: async (book) => clearBook(window.localStorage, book, readMaster().usedLedgerIds),

  /**
   * A Tally import plan (tallyLedgerList.planImport) → { groups, ledgers, replaced, skipped, cleared }.
   * With replace, the plan's book is cleared first (plan it against masterAfterClear).
   */
  importTally: async (plan, { replace = false } = {}) => {
    const used = readMaster().usedLedgerIds;
    const cleared = replace ? clearBook(window.localStorage, plan.book, used) : null;
    return { ...applyImport(window.localStorage, plan, used), cleared };
  },
};
