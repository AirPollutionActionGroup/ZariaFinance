import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMaster } from '../lib/accountStore.js';
import { memoryStorage } from '../lib/memoryStorage.js';
import { paymentMasterApi } from './paymentMasterApi.js';

const { http } = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../../../lib/api/apiClient.js', () => ({ http }));
vi.mock('./browserUpload.js', () => ({ uploadBrowserData: async () => null }));

// The server's answer: built-ins plus one LC ledger used in a voucher and one that isn't.
const builtIns = loadMaster(memoryStorage());
const serverMaster = {
  groups: builtIns.groups,
  ledgers: [
    ...builtIns.ledgers,
    { id: 'l-used', name: 'Synthetic Used', groupId: 'g-indirect-expenses', openingBalance: '0.00', drCr: 'Dr', book: 'LC', builtIn: false },
    { id: 'l-spare', name: 'Synthetic Spare', groupId: 'g-indirect-expenses', openingBalance: 0, drCr: 'Dr', book: 'LC', builtIn: false },
  ],
  usedLedgerIds: ['l-used'],
};

describe('paymentMasterApi', () => {
  beforeEach(() => {
    http.get.mockReset().mockResolvedValue(serverMaster);
    http.post.mockReset().mockResolvedValue({});
  });

  it('reads the chart with numbers and a set of used ledgers', async () => {
    const master = await paymentMasterApi.get();
    expect(master.usedLedgerIds.has('l-used')).toBe(true);
    expect(master.ledgers.find((l) => l.id === 'l-used').openingBalance).toBe(0);
  });

  it('works a Tally import out on a copy and sends the new and removed accounts in one batch', async () => {
    const plan = {
      book: 'LC',
      groups: [{ key: 'k-grp', action: 'create', name: 'Synthetic Imported Group', parent: 'g-indirect-expenses' }],
      ledgers: [{ action: 'create', name: 'Synthetic Imported Ledger', groupKey: 'k-grp' }],
    };
    const result = await paymentMasterApi.importTally(plan, { replace: true });

    expect(result).toMatchObject({ groups: 1, ledgers: 1, cleared: { ledgers: 1, keptLedgers: 1 } });
    const [url, batch] = http.post.mock.calls[0];
    expect(url).toBe('/v1/tally-import/ledgers');
    expect(batch).toMatchObject({ book: 'LC', clear: true, removeLedgerIds: [] });
    expect(batch.groups).toEqual([expect.objectContaining({ name: 'Synthetic Imported Group', parentId: 'g-indirect-expenses', book: 'LC' })]);
    expect(batch.ledgers).toEqual([expect.objectContaining({ name: 'Synthetic Imported Ledger', groupId: batch.groups[0].id, book: 'LC' })]);
  });
});
