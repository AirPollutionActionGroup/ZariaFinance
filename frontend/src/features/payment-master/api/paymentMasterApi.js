import { http } from '../../../lib/api/apiClient.js';
import { clearBook as clearInMemory, loadMaster, STORAGE_KEY } from '../lib/accountStore.js';
import { DEFAULTS_VERSION } from '../lib/defaultAccounts.js';
import { applyImport } from '../lib/tallyLedgerList.js';
import { memoryStorage } from '../lib/memoryStorage.js';
import { uploadBrowserData } from './browserUpload.js';
import { withFieldErrors } from './toValidationError.js';

const BASE = '/v1/payment-master';

/** The server's chart → { groups, ledgers, usedLedgerIds: Set }. */
function toMaster(data) {
  return {
    groups: data.groups,
    ledgers: data.ledgers.map((l) => ({ ...l, openingBalance: Number(l.openingBalance) || 0 })),
    usedLedgerIds: new Set(data.usedLedgerIds),
  };
}

/**
 * Repository for the Payment Master (chart of accounts, one per book), kept on the
 * server (PaymentMasterController). Errors with field messages come back as the
 * ValidationError the forms show.
 */
export const paymentMasterApi = {
  /** → { groups, ledgers, usedLedgerIds }, both books, built-ins and starter accounts included. Each account has its book. */
  get: async () => {
    await uploadBrowserData();
    return toMaster(await http.get(BASE));
  },

  /** form (with book) → the saved group. Throws ValidationError with field errors. */
  createGroup: (form) => withFieldErrors(() => http.post(`${BASE}/groups`, form)),
  updateGroup: (id, form) => withFieldErrors(() => http.put(`${BASE}/groups/${encodeURIComponent(id)}`, form)),
  deleteGroup: (id) => withFieldErrors(() => http.delete(`${BASE}/groups/${encodeURIComponent(id)}`)),

  /** form (with book) → the saved ledger. Throws ValidationError with field errors. */
  createLedger: (form) => withFieldErrors(() => http.post(`${BASE}/ledgers`, form)),
  updateLedger: (id, form) => withFieldErrors(() => http.put(`${BASE}/ledgers/${encodeURIComponent(id)}`, form)),
  /** Several new ledgers at once (forms with book) → { created: [ledger], failed: [{ form, message }] }. */
  createLedgers: (forms) => withFieldErrors(() => http.post(`${BASE}/ledgers/bulk`, forms)),
  deleteLedger: (id) => withFieldErrors(() => http.delete(`${BASE}/ledgers/${encodeURIComponent(id)}`)),

  /** Remove every user group and ledger of one book (ledgers used in vouchers stay) → { groups, ledgers, keptLedgers }. */
  clearBook: (book) => withFieldErrors(() => http.post(`${BASE}/books/${encodeURIComponent(book)}/clear`)),

  /**
   * A Tally import plan (tallyLedgerList.planImport) → { groups, ledgers, replaced, skipped, cleared }.
   * With replace, the plan's book is cleared first (plan it against masterAfterClear). The import is
   * worked out on a copy of the chart here, then the server saves the new accounts in one go.
   */
  importTally: async (plan, { replace = false } = {}) => {
    const master = await paymentMasterApi.get();
    const user = { groups: master.groups.filter((g) => !g.builtIn), ledgers: master.ledgers.filter((l) => !l.builtIn) };
    const copy = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ ...user, seededVersion: DEFAULTS_VERSION, byBook: true }) });
    const cleared = replace ? clearInMemory(copy, plan.book, master.usedLedgerIds) : null;
    const before = loadMaster(copy);
    const result = applyImport(copy, plan, master.usedLedgerIds);
    const after = loadMaster(copy);
    const had = (list) => new Set(list.map((x) => x.id));
    const [groupsBefore, ledgersBefore, ledgersAfter] = [had(before.groups), had(before.ledgers), had(after.ledgers)];
    await withFieldErrors(() =>
      http.post(`/v1/tally-import/ledgers`, {
        book: plan.book,
        clear: replace,
        removeLedgerIds: before.ledgers.filter((l) => !l.builtIn && !ledgersAfter.has(l.id)).map((l) => l.id),
        groups: after.groups.filter((g) => !groupsBefore.has(g.id)),
        ledgers: after.ledgers.filter((l) => !ledgersBefore.has(l.id)),
      }),
    );
    return { ...result, cleared };
  },
};
