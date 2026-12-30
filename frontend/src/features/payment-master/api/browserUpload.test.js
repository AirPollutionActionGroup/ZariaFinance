import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../lib/memoryStorage.js';
import { STORAGE_KEY as MASTER_KEY } from '../lib/accountStore.js';
import { DEFAULTS_VERSION } from '../lib/defaultAccounts.js';
import { STORAGE_KEY as VOUCHERS_KEY } from '../../vouchers/lib/voucherStore.js';
import { uploadBrowserData } from './browserUpload.js';

// A plain fake (not vi.fn), so a rejected request is only seen by the code under test.
const server = vi.hoisted(() => ({ calls: [], reply: async () => ({}) }));
vi.mock('../../../lib/api/apiClient.js', () => ({
  http: {
    post: (...args) => {
      server.calls.push(args);
      return server.reply(...args);
    },
  },
}));

const master = {
  seededVersion: DEFAULTS_VERSION,
  byBook: true,
  groups: [],
  ledgers: [{ id: 'l-old-rent', name: 'Synthetic Rent', groupId: 'g-indirect-expenses', openingBalance: 0, drCr: 'Dr', book: 'LC' }],
};
const voucher = { id: 'v-1', type: 'payment', number: 'PV/2026-27/0001', date: '2026-05-10', accountId: 'l-cash', mode: 'Cash', lines: [{ ledgerId: 'l-old-rent', side: 'Dr', amount: 100 }], status: 'POSTED' };

describe('uploadBrowserData', () => {
  beforeEach(() => {
    server.calls = [];
    server.reply = async () => ({});
  });

  it('does nothing when this browser has no data of its own', async () => {
    expect(await uploadBrowserData(memoryStorage())).toBeNull();
    expect(server.calls).toHaveLength(0);
  });

  it('sends the chart, points vouchers at the serverâ€™s accounts, then moves the browser copy aside', async () => {
    server.reply = async (url) => (String(url).includes('payment-master') ? { groups: 0, ledgers: 0, skipped: 0, idMap: { 'l-old-rent': 'l-server-rent' } } : { added: 1, skipped: 0, failed: [] });
    const storage = memoryStorage({ [MASTER_KEY]: JSON.stringify(master), [VOUCHERS_KEY]: JSON.stringify([voucher]) });

    await uploadBrowserData(storage);

    const [accountsUrl, accounts] = server.calls[0];
    expect(accountsUrl).toBe('/v1/payment-master/upload');
    expect(accounts.ledgers.map((l) => l.id)).toContain('l-old-rent');
    // Built-ins go too, so the server can map this browser's built-in ids to its own.
    expect(accounts.groups.some((g) => g.builtIn && g.name === 'Bank Accounts')).toBe(true);
    expect(accounts.ledgers.some((l) => l.builtIn && l.name === 'Cash')).toBe(true);
    const [vouchersUrl, body] = server.calls[1];
    expect(vouchersUrl).toBe('/v1/vouchers/upload');
    expect(body.vouchers[0].lines[0].ledgerId).toBe('l-server-rent');
    expect(storage.getItem(MASTER_KEY)).toBeNull();
    expect(storage.getItem(VOUCHERS_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(VOUCHERS_KEY + '_uploaded'))[0].id).toBe('v-1');
  });

  it('keeps the browser copy when the server canâ€™t be reached, so it is tried again', async () => {
    server.reply = async () => {
      throw new Error('offline');
    };
    const storage = memoryStorage({ [VOUCHERS_KEY]: JSON.stringify([voucher]) });
    let error = null;
    try {
      await uploadBrowserData(storage);
    } catch (err) {
      error = err;
    }
    expect(error?.message).toBe('offline');
    expect(storage.getItem(VOUCHERS_KEY)).not.toBeNull();
  });
});
