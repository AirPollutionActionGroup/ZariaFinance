import { describe, expect, it } from 'vitest';
import { DEFAULT_LEDGERS } from './defaultAccounts.js';
import {
  BUILT_IN_GROUPS,
  clearBook,
  BUILT_IN_LEDGERS,
  buildChart,
  deleteGroup,
  deleteLedger,
  extraKindOf,
  formatBalance,
  loadMaster,
  masterForBook,
  natureOfGroup,
  natureOfLedger,
  saveGroup,
  saveLedger,
  seedDefaults,
  splitStoreByBook,
  STORAGE_KEY,
  validateGroup,
  validateLedger,
} from './accountStore.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

const officeExpenses = { name: 'Office Expenses', parentId: 'g-indirect-expenses', book: 'LC' };

/** The LC chart. */
const lc = (storage) => masterForBook(loadMaster(storage), 'LC');

describe('loadMaster', () => {
  it('reads as built-ins only when nothing is stored or the store is corrupt', () => {
    for (const storage of [memoryStorage(), memoryStorage({ [STORAGE_KEY]: '{not json' })]) {
      const m = lc(storage);
      expect(m.groups).toHaveLength(BUILT_IN_GROUPS.length);
      expect(m.ledgers).toHaveLength(BUILT_IN_LEDGERS.length);
    }
  });

  it('has 28 built-in groups and Cash plus Profit & Loss A/c', () => {
    expect(BUILT_IN_GROUPS).toHaveLength(28);
    expect(BUILT_IN_LEDGERS.map((l) => l.name)).toEqual(['Cash', 'Profit & Loss A/c']);
  });
});

describe('groups', () => {
  it('a sub-group inherits its nature from the primary group', () => {
    const storage = memoryStorage();
    const saved = saveGroup(storage, officeExpenses);
    expect(saved.nature).toBeNull();
    expect(natureOfGroup(lc(storage).groups, saved.id)).toBe('EXPENSES');
  });

  it('a primary group must choose a nature, and an income / expense one must answer gross profit', () => {
    const m = loadMaster(memoryStorage());
    expect(validateGroup(m, { name: 'X', parentId: '' }).nature).toBeTruthy();
    expect(validateGroup(m, { name: 'X', parentId: '', nature: 'EXPENSES' }).affectsGrossProfit).toBeTruthy();
    expect(validateGroup(m, { name: 'X', parentId: '', nature: 'ASSETS' })).toEqual({});
    expect(validateGroup(m, { name: 'X', parentId: '', nature: 'INCOME', affectsGrossProfit: 'no' })).toEqual({});
  });

  it('names are unique across groups and ledgers, ignoring case and spaces', () => {
    const storage = memoryStorage();
    saveGroup(storage, officeExpenses);
    const m = lc(storage);
    expect(validateGroup(m, { name: ' office  expenses', parentId: 'g-indirect-expenses' }).name).toBeTruthy();
    expect(validateGroup(m, { name: 'cash', parentId: 'g-current-assets' }).name).toBeTruthy();
  });

  it('cannot move a group under itself or its own sub-group', () => {
    const storage = memoryStorage();
    const parent = saveGroup(storage, officeExpenses);
    const child = saveGroup(storage, { book: 'LC', name: 'Stationery', parentId: parent.id });
    const m = lc(storage);
    expect(validateGroup(m, { ...officeExpenses, parentId: child.id }, parent.id).parentId).toBeTruthy();
    expect(validateGroup(m, { ...officeExpenses, parentId: parent.id }, parent.id).parentId).toBeTruthy();
  });

  it('built-in groups are locked and a group in use cannot be deleted', () => {
    const storage = memoryStorage();
    expect(() => deleteGroup(storage, 'g-current-assets')).toThrow(/Built-in/);
    const g = saveGroup(storage, officeExpenses);
    saveLedger(storage, { book: 'LC', name: 'Office Rent', groupId: g.id });
    expect(() => deleteGroup(storage, g.id)).toThrow(/ledgers/);
    expect(validateGroup(lc(storage), { name: 'Assets 2', parentId: '' }, 'g-fixed-assets').form).toBeTruthy();
  });
});

describe('seedDefaults', () => {
  it('adds the starter accounts once, as editable accounts with the right nature', () => {
    const storage = memoryStorage();
    // Each book gets its own copy.
    expect(seedDefaults(storage)).toEqual({ groups: 2 * 9, ledgers: 2 * 116, moved: 0 });
    const m = lc(storage);
    const salary = m.ledgers.find((l) => l.name === 'Salary Payable');
    expect(salary).toMatchObject({ builtIn: false, drCr: 'Cr' });
    expect(natureOfGroup(m.groups, salary.groupId)).toBe('LIABILITIES');
    expect(m.ledgers.find((l) => l.name === 'Salary Advance').drCr).toBe('Dr');
    expect(seedDefaults(storage)).toEqual({ groups: 0, ledgers: 0, moved: 0 });
  });

  it('skips names already taken and keeps a deleted starter account deleted', () => {
    const storage = memoryStorage();
    saveLedger(storage, { book: 'LC', name: 'salary payable', groupId: 'g-provisions' });
    seedDefaults(storage);
    expect(lc(storage).ledgers.filter((l) => l.name.toLowerCase() === 'salary payable')).toHaveLength(1);
    const rent = lc(storage).ledgers.find((l) => l.name === 'Office Rent');
    deleteLedger(storage, rent.id);
    seedDefaults(storage);
    expect(lc(storage).ledgers.some((l) => l.name === 'Office Rent')).toBe(false);
  });

  it('gives a browser on an older batch only the newer entries, not ones it deleted', () => {
    const storage = memoryStorage();
    // A browser seeded with batch 1 that has since deleted "Office Rent".
    storage.setItem(STORAGE_KEY, JSON.stringify({ groups: [], ledgers: [], seededVersion: 1 }));
    // Only the new vendor group and the built-in Provisions are there for batch 2's ledgers to sit in.
    // Ledgers in built-in groups come too: batch 4's bank, deposit and cash accounts, and batch 7's Corpus Fund.
    expect(seedDefaults(storage)).toEqual({ groups: 2 * 1, ledgers: 2 * (5 + 2 + 5 + 1), moved: 0 });
    const names = lc(storage).ledgers.map((l) => l.name);
    expect(names).toContain('Consultant Fees Payable');
    expect(names).not.toContain('Office Rent');
    expect(names).not.toContain('Travel Reimbursement'); // its group (batch 1) was not there
  });

  it('puts every starter ledger in a group of the right nature', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const m = lc(storage);
    const INCOME = [
      'Grant Income', 'Donations', 'Bank Interest', 'Foreign Contribution Grants (FCRA)', 'Domestic Institutional Grants', 'Government Grants',
      'CSR Contributions', 'Corporate Donations', 'Individual Donations', 'Online & Crowdfunding Donations', 'Anonymous Donations',
      'In-kind Donations', 'Fundraising Event Income', 'Sponsorships',
    ];
    const LIABILITIES = ['Corpus Fund'];
    const ASSETS = ['FCRA Designated Account', 'FCRA Utilisation Account', 'Local Bank Account', 'Fixed Deposits', 'Petty Cash'];
    const expected = (name) =>
      / Payable$/.test(name) || LIABILITIES.includes(name) ? 'LIABILITIES' : / Advance$/.test(name) || ASSETS.includes(name) ? 'ASSETS' : INCOME.includes(name) ? 'INCOME' : 'EXPENSES';
    const wrong = DEFAULT_LEDGERS.map((d) => m.ledgers.find((l) => l.name === d.name))
      .filter((l) => natureOfLedger(m.groups, l) !== expected(l.name))
      .map((l) => `${l.name} → ${natureOfLedger(m.groups, l)}`);
    expect(wrong).toEqual([]);
    expect(m.ledgers.filter((l) => l.groupId === 'd-g-employee-payables').map((l) => l.name).sort()).toEqual(
      ['Bonus Payable', 'Reimbursement Payable', 'Salary Payable', 'Stipend Payable'],
    );
  });

  it('moves the misplaced batch-2 ledgers in a browser seeded before the fix, unless the user moved them', () => {
    const storage = memoryStorage();
    const batch2 = (id, name, groupId) => ({ id, name, groupId, openingBalance: 0, drCr: 'Cr', bank: null, party: null });
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        seededVersion: 2,
        groups: [
          { id: 'd-g-employee-payables', name: 'Employee Payables', parentId: 'g-current-liabilities' },
          { id: 'd-g-staff-costs', name: 'Staff Costs', parentId: 'g-indirect-expenses' },
          { id: 'd-g-vendor-payables', name: 'Vendor & Consultant Payables', parentId: 'g-sundry-creditors' },
        ],
        ledgers: [
          batch2('d-l-travel-reimbursement', 'Travel Reimbursement', 'd-g-employee-payables'),
          batch2('d-l-gratuity-payable', 'Gratuity Payable', 'd-g-employee-payables'),
          batch2('d-l-medical-reimbursement', 'Medical Reimbursement', 'g-provisions'), // the user moved this one
        ],
      }),
    );
    // A store from before the split by book: its accounts are in both books, and move in both.
    expect(seedDefaults(storage)).toMatchObject({ moved: 2 * 2 });
    const byName = Object.fromEntries(lc(storage).ledgers.map((l) => [l.name, l]));
    expect(byName['Travel Reimbursement']).toMatchObject({ groupId: 'd-g-staff-costs', drCr: 'Dr' });
    expect(byName['Gratuity Payable'].groupId).toBe('g-provisions');
    expect(byName['Medical Reimbursement'].groupId).toBe('g-provisions');
  });

  it('starter bank accounts get the bank fields', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const m = lc(storage);
    const fcra = m.ledgers.find((l) => l.name === 'FCRA Utilisation Account');
    expect(extraKindOf(m.groups, fcra.groupId)).toBe('bank');
    expect(fcra.drCr).toBe('Dr');
  });

  it('starter ledgers under Sundry Creditors get the party fields', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const m = lc(storage);
    const consultant = m.ledgers.find((l) => l.name === 'Consultant Fees Payable');
    expect(extraKindOf(m.groups, consultant.groupId)).toBe('party');
    expect(consultant.drCr).toBe('Cr');
  });

  it('keeps the seeded marker when accounts are saved later', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    saveGroup(storage, officeExpenses);
    expect(seedDefaults(storage)).toEqual({ groups: 0, ledgers: 0, moved: 0 });
  });
});

describe('ledgers', () => {
  it('income and expense ledgers have no opening balance; Dr/Cr defaults from the nature', () => {
    const storage = memoryStorage();
    const m = lc(storage);
    expect(validateLedger(m, { name: 'Rent', groupId: 'g-indirect-expenses', openingBalance: '100', drCr: 'Dr' }).openingBalance).toBeTruthy();
    const rent = saveLedger(storage, { book: 'LC', name: 'Rent', groupId: 'g-indirect-expenses', openingBalance: '' });
    expect(rent).toMatchObject({ openingBalance: 0, drCr: 'Dr' });
    const grant = saveLedger(storage, { book: 'LC', name: 'Grant income', groupId: 'g-direct-incomes' });
    expect(grant.drCr).toBe('Cr');
  });

  it('keeps an opening balance on an asset or liability ledger', () => {
    const storage = memoryStorage();
    const bank = saveLedger(storage, { book: 'LC', name: 'HDFC Bank', groupId: 'g-bank-accounts', openingBalance: '2,50,000', drCr: 'Dr', bank: { ifsc: 'hdfc0001234' } });
    expect(bank).toMatchObject({ openingBalance: 250000, drCr: 'Dr' });
    expect(bank.bank.ifsc).toBe('HDFC0001234');
    expect(formatBalance(bank.openingBalance, bank.drCr)).toBe('₹2,50,000 Dr');
  });

  it('shows extra fields by group, including for groups nested under them', () => {
    const storage = memoryStorage();
    const local = saveGroup(storage, { book: 'LC', name: 'Local Creditors', parentId: 'g-sundry-creditors' });
    const groups = lc(storage).groups;
    expect(extraKindOf(groups, 'g-bank-accounts')).toBe('bank');
    expect(extraKindOf(groups, local.id)).toBe('party');
    expect(extraKindOf(groups, 'g-duties-taxes')).toBeNull();
    expect(extraKindOf(groups, 'g-indirect-expenses')).toBeNull();
  });

  it('checks GSTIN, PAN and IFSC formats only when filled', () => {
    const m = loadMaster(memoryStorage());
    const party = { name: 'Sharma Traders', groupId: 'g-sundry-creditors' };
    expect(validateLedger(m, party)).toEqual({});
    const bad = validateLedger(m, { ...party, party: { gstin: '27ABC', pan: '123' } });
    expect(bad['party.gstin']).toBeTruthy();
    expect(bad['party.pan']).toBeTruthy();
    expect(validateLedger(m, { ...party, party: { gstin: '27ABCDE1234F1Z5', pan: 'abcde1234f' } })).toEqual({});
  });

  it('built-in ledgers cannot be deleted; user ledgers can', () => {
    const storage = memoryStorage();
    expect(() => deleteLedger(storage, 'l-cash')).toThrow(/Built-in/);
    const l = saveLedger(storage, { book: 'LC', name: 'Rent', groupId: 'g-indirect-expenses' });
    deleteLedger(storage, l.id);
    expect(lc(storage).ledgers.some((x) => x.id === l.id)).toBe(false);
  });
});

describe('buildChart', () => {
  it('groups rows by nature, sub-groups before ledgers, and counts groups and ledgers', () => {
    const storage = memoryStorage();
    const g = saveGroup(storage, officeExpenses);
    saveLedger(storage, { book: 'LC', name: 'Office Rent', groupId: g.id });
    const chart = buildChart(lc(storage));
    const counts = Object.fromEntries(chart.map((c) => [c.nature, c.count]));
    expect(counts).toEqual({ ASSETS: 11, LIABILITIES: 13, INCOME: 3, EXPENSES: 5 });
    const expenses = chart.find((c) => c.nature === 'EXPENSES').rows.map((r) => `${r.depth}:${r.name}`);
    expect(expenses).toEqual(['0:Direct Expenses', '0:Indirect Expenses', '1:Office Expenses', '2:Office Rent', '0:Purchase Accounts']);
    const liabilities = chart.find((c) => c.nature === 'LIABILITIES').rows;
    expect(liabilities[liabilities.length - 1]).toMatchObject({ kind: 'ledger', name: 'Profit & Loss A/c', depth: 0 });
  });
});

describe('books', () => {
  it('each book has its own chart: names are unique within a book, not across books', () => {
    const storage = memoryStorage();
    const lcGroup = saveGroup(storage, officeExpenses);
    const fcGroup = saveGroup(storage, { ...officeExpenses, book: 'FC' });
    expect(lcGroup.book).toBe('LC');
    expect(fcGroup.book).toBe('FC');
    expect(() => saveGroup(storage, { ...officeExpenses, name: 'office expenses' })).toThrow(/already used/);
    const fc = masterForBook(loadMaster(storage), 'FC');
    expect(fc.groups.filter((g) => !g.builtIn).map((g) => g.id)).toEqual([fcGroup.id]);
    // The built-ins are in both books.
    expect(fc.groups.filter((g) => g.builtIn)).toHaveLength(BUILT_IN_GROUPS.length);
    expect(fc.ledgers.map((l) => l.name)).toEqual(['Cash', 'Profit & Loss A/c']);
  });

  it('a new account needs a book, and a ledger can only sit under a group of its own book', () => {
    const storage = memoryStorage();
    expect(() => saveGroup(storage, { ...officeExpenses, book: undefined })).toThrow(/book/);
    const lcGroup = saveGroup(storage, officeExpenses);
    expect(() => saveLedger(storage, { book: 'FC', name: 'Rent', groupId: lcGroup.id })).toThrow(/Choose a group/);
    expect(saveLedger(storage, { book: 'LC', name: 'Rent', groupId: lcGroup.id }).book).toBe('LC');
  });

  it('starter accounts are seeded into both books; FC copies have ids ending in -fc', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const all = loadMaster(storage);
    const salary = all.ledgers.filter((l) => l.name === 'Salary Payable');
    expect(salary.map((l) => [l.id, l.book, l.groupId])).toEqual([
      ['d-l-salary-payable', 'LC', 'd-g-employee-payables'],
      ['d-l-salary-payable-fc', 'FC', 'd-g-employee-payables-fc'],
    ]);
  });

  it('splits a store from before books into an LC chart (same ids) and an FC copy, once', () => {
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        seededVersion: 99,
        groups: [{ id: 'g-1', name: 'Programme', parentId: 'g-direct-expenses' }],
        ledgers: [
          { id: 'l-1', name: 'Training', groupId: 'g-1', openingBalance: 0, drCr: 'Dr' },
          { id: 'l-2', name: 'HDFC', groupId: 'g-bank-accounts', openingBalance: 500, drCr: 'Dr' },
        ],
      }),
    });
    const moved = splitStoreByBook(storage);
    expect([...moved]).toEqual([
      ['l-1', 'l-1-fc'],
      ['l-2', 'l-2-fc'],
    ]);
    const fc = masterForBook(loadMaster(storage), 'FC');
    expect(fc.ledgers.find((l) => l.name === 'Training')).toMatchObject({ id: 'l-1-fc', groupId: 'g-1-fc', book: 'FC' });
    expect(fc.ledgers.find((l) => l.name === 'HDFC')).toMatchObject({ id: 'l-2-fc', groupId: 'g-bank-accounts', openingBalance: 500 });
    expect(lc(storage).ledgers.find((l) => l.name === 'Training')).toMatchObject({ id: 'l-1', book: 'LC' });
    expect(splitStoreByBook(storage).size).toBe(0);
  });

  it('clears one book: its groups and ledgers go, built-ins and the other book stay, and used ledgers are kept', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const used = lc(storage).ledgers.find((l) => l.name === 'Salary Payable');
    expect(clearBook(storage, 'LC', new Set([used.id]))).toMatchObject({ keptLedgers: 1 });
    const left = lc(storage);
    expect(left.ledgers.filter((l) => !l.builtIn).map((l) => l.name)).toEqual(['Salary Payable']);
    // Its group (and the groups above it) stay so the ledger still has a home.
    expect(left.groups.filter((g) => !g.builtIn).map((g) => g.name)).toEqual(['Employee Payables']);
    expect(left.groups.filter((g) => g.builtIn)).toHaveLength(BUILT_IN_GROUPS.length);
    expect(masterForBook(loadMaster(storage), 'FC').ledgers.length).toBe(2 + 116);
    // The starter accounts don't come back.
    expect(seedDefaults(storage)).toEqual({ groups: 0, ledgers: 0, moved: 0 });
  });
});
