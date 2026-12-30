import { http } from '../../../lib/api/apiClient.js';
import { ApiError } from '../../../lib/api/ApiError.js';
import { paymentMasterApi } from '../../payment-master/api/paymentMasterApi.js';
import { uploadBrowserData } from '../../payment-master/api/browserUpload.js';
import { withFieldErrors } from '../../payment-master/api/toValidationError.js';
import { memoryStorage } from '../../payment-master/lib/memoryStorage.js';
import { loadVouchers, STORAGE_KEY } from '../lib/voucherStore.js';
import { addSampleVouchers } from '../lib/sampleVouchers.js';

const BASE = '/v1/vouchers';

/**
 * Repository for Receipt, Payment, Contra and Journal vouchers, kept on the server
 * (VoucherController). Errors with field messages come back as the ValidationError
 * the forms show.
 */
export const voucherApi = {
  /** → every voucher, newest date first. */
  list: async () => {
    await uploadBrowserData();
    return http.get(BASE);
  },

  /** → one voucher, or an error when the id is unknown. */
  get: async (id) => {
    await uploadBrowserData();
    try {
      return await http.get(`${BASE}/${encodeURIComponent(id)}`);
    } catch (err) {
      if (err instanceof ApiError && err.isNotFound) throw new Error('This voucher was not found.', { cause: err });
      throw err;
    }
  },

  /** form (see validateVoucher) → the saved voucher with its number. Throws ValidationError. */
  create: (type, form, { actor } = {}) => withFieldErrors(() => http.post(BASE, { type, form, actor })),

  update: (id, form, { actor } = {}) => withFieldErrors(() => http.put(`${BASE}/${encodeURIComponent(id)}`, { form, actor })),

  cancel: (id, { reason, actor } = {}) => withFieldErrors(() => http.post(`${BASE}/${encodeURIComponent(id)}/cancel`, { reason, actor })),

  /** Dummy vouchers for trying the screens → { added, skipped }. Worked out here on a copy, then saved together. */
  addSamples: async () => {
    const [master, vouchers] = await Promise.all([paymentMasterApi.get(), voucherApi.list()]);
    const copy = memoryStorage({ [STORAGE_KEY]: JSON.stringify(vouchers) });
    const { skipped } = addSampleVouchers(copy, master);
    const had = new Set(vouchers.map((v) => v.id));
    const samples = loadVouchers(copy).filter((v) => !had.has(v.id));
    const result = await withFieldErrors(() => http.post(`${BASE}/upload`, { vouchers: samples, sample: true }));
    return { added: result.added, skipped: skipped + result.failed.length };
  },

  /**
   * Vouchers of one type read from a Tally Day Book (forms from the import planners), saved oldest
   * date first so their numbers follow their dates → { added: [voucher], failed: [{ form, message }] }.
   */
  importVouchers: async (type, forms, { actor } = {}) => {
    const result = await withFieldErrors(() => http.post(`/v1/tally-import/vouchers`, { type, forms, actor }));
    return { added: result.added, failed: result.failed.map(({ index, message }) => ({ form: forms[index], message })) };
  },

  /**
   * Save new lines on several payments at once (connecting them to journals), one after another so each
   * sees what the ones before it paid → { saved: [voucher], failed: [{ id, number, message }] }.
   * changes: [{ id, number, form }].
   */
  updateMany: (changes, { actor } = {}) => withFieldErrors(() => http.post(`${BASE}/update-many`, { changes, actor })),

  /** Journals read from a Tally Day Book → { added, failed } (see importVouchers). */
  importJournals: (forms, { actor } = {}) => voucherApi.importVouchers('journal', forms, { actor }),

  /** Delete every voucher of one type → count deleted (journals that payments pay can't go). */
  removeAllOfType: async (type) => (await withFieldErrors(() => http.delete(`${BASE}/by-type/${encodeURIComponent(type)}`))).count,

  /** Remove every sample voucher → count removed. */
  removeSamples: async () => (await withFieldErrors(() => http.delete(`${BASE}/samples`))).count,
};
