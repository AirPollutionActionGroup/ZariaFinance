import { paymentMasterApi } from '../../payment-master/api/paymentMasterApi.js';
import { ValidationError } from '../../payment-master/lib/accountStore.js';
import { cancelVoucher, createVoucher, deleteVouchersOfType, findVoucher, loadVouchers, updateVoucher } from '../lib/voucherStore.js';
import { addSampleVouchers, removeSampleVouchers } from '../lib/sampleVouchers.js';

/**
 * Repository for Receipt, Payment and Journal vouchers. The server has no voucher
 * API yet, so vouchers live in this browser's localStorage: they are not shared
 * with other users or browsers and don't reach reports or Tally. When a backend
 * exists, only this file needs to change: keep the same method names and shapes.
 */
export const voucherApi = {
  /** → every voucher, newest date first. */
  list: async () => loadVouchers(window.localStorage),

  /** → one voucher, or an error when the id is unknown. */
  get: async (id) => {
    const v = findVoucher(window.localStorage, id);
    if (!v) throw new Error('This voucher was not found in this browser.');
    return v;
  },

  /** form (see validateVoucher) → the saved voucher with its number. Throws ValidationError. */
  create: async (type, form, { actor } = {}) => createVoucher(window.localStorage, type, form, await paymentMasterApi.get(), { actor }),

  update: async (id, form, { actor } = {}) => updateVoucher(window.localStorage, id, form, await paymentMasterApi.get(), { actor }),

  cancel: async (id, { reason, actor } = {}) => cancelVoucher(window.localStorage, id, { reason, actor }),

  /** Dummy vouchers for trying the screens → { added, skipped }. */
  addSamples: async () => addSampleVouchers(window.localStorage, await paymentMasterApi.get()),

  /**
   * Vouchers of one type read from a Tally Day Book (forms from the import planners), saved oldest
   * date first so their numbers follow their dates → { added: [voucher], failed: [{ form, message }] }.
   */
  importVouchers: async (type, forms, { actor } = {}) => {
    const master = await paymentMasterApi.get();
    const added = [];
    const failed = [];
    [...forms]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .forEach((form) => {
        try {
          added.push(createVoucher(window.localStorage, type, form, master, { actor }));
        } catch (err) {
          const message = err instanceof ValidationError ? Object.values(err.errors || {}).join(' ') || err.message : err.message;
          failed.push({ form, message });
        }
      });
    return { added, failed };
  },

  /**
   * Save new lines on several payments at once (connecting them to journals), one after another so each
   * sees what the ones before it paid → { saved: [voucher], failed: [{ id, number, message }] }.
   * changes: [{ id, form }].
   */
  updateMany: async (changes, { actor } = {}) => {
    const master = await paymentMasterApi.get();
    const saved = [];
    const failed = [];
    changes.forEach(({ id, form, number }) => {
      try {
        saved.push(updateVoucher(window.localStorage, id, form, master, { actor }));
      } catch (err) {
        const message = err instanceof ValidationError ? Object.values(err.errors || {}).join(' ') || err.message : err.message;
        failed.push({ id, number, message });
      }
    });
    return { saved, failed };
  },

  /** Journals read from a Tally Day Book → { added, failed } (see importVouchers). */
  importJournals: async (forms, { actor } = {}) => voucherApi.importVouchers('journal', forms, { actor }),

  /** Delete every voucher of one type → count deleted (journals that payments pay can't go). */
  removeAllOfType: async (type) => deleteVouchersOfType(window.localStorage, type),

  /** Remove every sample voucher → count removed. */
  removeSamples: async () => removeSampleVouchers(window.localStorage),
};
