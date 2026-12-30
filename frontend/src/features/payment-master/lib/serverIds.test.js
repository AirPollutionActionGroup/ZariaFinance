import { describe, expect, it } from 'vitest';
import { extraKindOf, isCashOrBankLedger, masterForBook, NATURE } from './accountStore.js';
import { planImport } from './tallyLedgerList.js';
import { isCashAccount, isPayableLedger } from '../../vouchers/lib/voucherStore.js';

// A chart shaped like the server's: ids are its numbers as text, so built-ins are found by name.
const groups = [
  { id: '1', name: 'Current Assets', parentId: null, nature: NATURE.ASSETS, builtIn: true },
  { id: '2', name: 'Bank Accounts', parentId: '1', nature: null, builtIn: true },
  { id: '3', name: 'Cash-in-Hand', parentId: '1', nature: null, builtIn: true },
  { id: '4', name: 'Current Liabilities', parentId: null, nature: NATURE.LIABILITIES, builtIn: true },
  { id: '5', name: 'Sundry Creditors', parentId: '4', nature: null, builtIn: true },
  { id: '6', name: 'Indirect Expenses', parentId: null, nature: NATURE.EXPENSES, builtIn: true },
  { id: '50', name: 'Zz Vendors', parentId: '5', nature: null, builtIn: false, book: 'LC' },
];
const ledgers = [
  { id: '100', name: 'Cash', groupId: '3', builtIn: true },
  { id: '101', name: 'Zz Bank', groupId: '2', builtIn: false, book: 'LC' },
  { id: '102', name: 'Office Rent', groupId: '6', builtIn: false, book: 'LC', openingBalance: 0 },
  { id: '103', name: 'Zz Payable', groupId: '4', builtIn: false, book: 'LC' },
];
const master = { groups, ledgers, usedLedgerIds: new Set() };

describe('a chart with server ids', () => {
  it('finds the bank, party, cash and payable groups by name', () => {
    expect(extraKindOf(groups, '2')).toBe('bank');
    expect(extraKindOf(groups, '50')).toBe('party');
    expect(extraKindOf(groups, '6')).toBeNull();
    expect(isCashOrBankLedger(groups, ledgers[1])).toBe(true);
    expect(isCashOrBankLedger(groups, ledgers[2])).toBe(false);
    expect(isCashAccount(master, '100')).toBe(true);
    expect(isCashAccount(master, '101')).toBe(false);
    expect(isPayableLedger(master, '103')).toBe(true);
    expect(isPayableLedger(master, '102')).toBe(false);
  });

  it('plans a Tally import onto the server built-ins and spots an unused starter ledger', () => {
    const parsed = {
      groups: [
        { name: 'Creditors', nature: NATURE.LIABILITIES, ledgers: ['Zz Supplier'] },
        { name: 'Office Rent', nature: NATURE.EXPENSES, ledgers: [] },
      ],
    };
    const plan = planImport(masterForBook(master, 'LC'), parsed);
    expect(plan.groups[0]).toMatchObject({ action: 'builtin', id: '5', target: 'Sundry Creditors' });
    expect(plan.groups[1]).toMatchObject({ action: 'replace', replaceLedgerId: '102' });
    expect(plan.ledgers[0]).toMatchObject({ name: 'Zz Supplier', groupKey: '5', action: 'create' });
  });
});
