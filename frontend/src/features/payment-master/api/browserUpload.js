import { http } from '../../../lib/api/apiClient.js';
import { loadMaster, seedDefaults, splitStoreByBook, STORAGE_KEY as MASTER_KEY } from '../lib/accountStore.js';
import { loadVouchers, moveLedgerIds, STORAGE_KEY as VOUCHERS_KEY } from '../../vouchers/lib/voucherStore.js';

/** Where a browser's own data is kept once it is on the server (a copy, never read again by the app). */
const UPLOADED_SUFFIX = '_uploaded';

let pending = null;

/**
 * Before the server kept them, the chart of accounts and vouchers lived in each browser.
 * Send this browser's ones to the server once: its groups and ledgers first (built-ins and
 * accounts whose name the server already has are matched to those), then its vouchers,
 * pointed at the server's accounts: the server gives back its id for every browser id.
 * Voucher numbers are kept where they are free. Afterwards the
 * browser's copy is moved aside, so this runs once. A failed attempt is tried again next time.
 */
export function uploadBrowserData(storage = typeof window === 'undefined' ? null : window.localStorage) {
  if (!storage || (!storage.getItem(MASTER_KEY) && !storage.getItem(VOUCHERS_KEY))) return Promise.resolve(null);
  if (!pending) {
    pending = upload(storage).finally(() => {
      pending = null;
    });
  }
  return pending;
}

async function upload(storage) {
  const result = { accounts: null, vouchers: null };
  if (storage.getItem(MASTER_KEY)) {
    // Bring an older store into today's shape first (charts split by book, starter accounts).
    const fcIds = splitStoreByBook(storage);
    if (fcIds.size) moveLedgerIds(storage, fcIds, (v) => v.book === 'FC');
    seedDefaults(storage);
    const master = loadMaster(storage);
    // Built-ins too, so the server can map this browser's built-in ids to its own.
    result.accounts = await http.post('/v1/payment-master/upload', { groups: master.groups, ledgers: master.ledgers });
    const idMap = new Map(Object.entries(result.accounts.idMap || {}));
    if (idMap.size) moveLedgerIds(storage, idMap);
  }
  const vouchers = loadVouchers(storage);
  if (vouchers.length) result.vouchers = await http.post('/v1/vouchers/upload', { vouchers, sample: false });
  if (result.vouchers?.failed?.length) console.warn('Some vouchers from this browser were not uploaded:', result.vouchers.failed);
  [MASTER_KEY, VOUCHERS_KEY].forEach((key) => {
    const raw = storage.getItem(key);
    if (raw == null) return;
    storage.setItem(key + UPLOADED_SUFFIX, raw);
    storage.removeItem(key);
  });
  return result;
}
