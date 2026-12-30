/**
 * Payment Master: the chart of accounts (groups and ledgers) and its rules.
 * The server keeps the chart (paymentMasterApi.js; the same rules are checked
 * there). These pure functions over a Storage-like object ({ getItem, setItem })
 * work out imports on a copy, read a browser's old store for its one-time upload
 * (browserUpload.js), and back the localStorage stand-in used by tests.
 *
 * Each book (LC · Local, FC · FCRA) has its own chart: every stored group and
 * ledger carries `book`, and names only need to be unique inside one book. The
 * built-ins (book null) sit in both. Ids are unique across both books.
 *
 * The server's ids are its numbers, as text ("123"); the ids below (g-…, l-…) are
 * only this browser stand-in's. So the rules find the built-in groups they need
 * (Bank Accounts, Cash-in-Hand, …) by name: built-ins are locked, their names fixed.
 */

import { DEFAULT_GROUPS, DEFAULT_LEDGERS, DEFAULT_MOVES, DEFAULTS_VERSION } from './defaultAccounts.js';

export const STORAGE_KEY = 'zariya_payment_master_v1';

/** The books, each with its own chart of accounts. */
export const ACCOUNT_BOOKS = Object.freeze([
  { value: 'LC', label: 'LC · Local' },
  { value: 'FC', label: 'FC · FCRA' },
]);
const BOOK_CODES = ACCOUNT_BOOKS.map((b) => b.value);
export const isBook = (book) => BOOK_CODES.includes(book);

/** The FC copy of an account that existed before charts were split by book. */
const FC_SUFFIX = '-fc';

export const NATURE = Object.freeze({
  ASSETS: 'ASSETS',
  LIABILITIES: 'LIABILITIES',
  INCOME: 'INCOME',
  EXPENSES: 'EXPENSES',
});

export const NATURE_ORDER = [NATURE.ASSETS, NATURE.LIABILITIES, NATURE.INCOME, NATURE.EXPENSES];

export const NATURE_LABEL = Object.freeze({
  ASSETS: 'Assets',
  LIABILITIES: 'Liabilities',
  INCOME: 'Income',
  EXPENSES: 'Expenses',
});

/** The side a balance normally sits on, for each nature. */
export const DEFAULT_SIDE = Object.freeze({ ASSETS: 'Dr', EXPENSES: 'Dr', LIABILITIES: 'Cr', INCOME: 'Cr' });

/** Income and expense accounts start from zero every year. */
export const isRevenueNature = (nature) => nature === NATURE.INCOME || nature === NATURE.EXPENSES;

/** Extra ledger fields, chosen by the group a ledger sits under. */
export const EXTRA_KIND = Object.freeze({ BANK: 'bank', PARTY: 'party' });


const group = (id, name, parentId = null, nature = null, affectsGrossProfit = null) => ({
  id,
  name,
  parentId,
  nature,
  affectsGrossProfit,
  builtIn: true,
});

/** The standard primary groups and their sub-groups. */
export const BUILT_IN_GROUPS = Object.freeze([
  // Assets
  group('g-current-assets', 'Current Assets', null, NATURE.ASSETS),
  group('g-bank-accounts', 'Bank Accounts', 'g-current-assets'),
  group('g-cash-in-hand', 'Cash-in-Hand', 'g-current-assets'),
  group('g-deposits', 'Deposits (Asset)', 'g-current-assets'),
  group('g-loans-advances', 'Loans & Advances (Asset)', 'g-current-assets'),
  group('g-stock-in-hand', 'Stock-in-Hand', 'g-current-assets'),
  group('g-sundry-debtors', 'Sundry Debtors', 'g-current-assets'),
  group('g-fixed-assets', 'Fixed Assets', null, NATURE.ASSETS),
  group('g-investments', 'Investments', null, NATURE.ASSETS),
  group('g-misc-expenses', 'Misc. Expenses (Asset)', null, NATURE.ASSETS),
  // Liabilities
  group('g-branch-divisions', 'Branch / Divisions', null, NATURE.LIABILITIES),
  group('g-capital-account', 'Capital Account', null, NATURE.LIABILITIES),
  group('g-reserves-surplus', 'Reserves & Surplus', 'g-capital-account'),
  group('g-current-liabilities', 'Current Liabilities', null, NATURE.LIABILITIES),
  group('g-duties-taxes', 'Duties & Taxes', 'g-current-liabilities'),
  group('g-provisions', 'Provisions', 'g-current-liabilities'),
  group('g-sundry-creditors', 'Sundry Creditors', 'g-current-liabilities'),
  group('g-loans-liability', 'Loans (Liability)', null, NATURE.LIABILITIES),
  group('g-bank-od', 'Bank OD A/c', 'g-loans-liability'),
  group('g-secured-loans', 'Secured Loans', 'g-loans-liability'),
  group('g-unsecured-loans', 'Unsecured Loans', 'g-loans-liability'),
  group('g-suspense', 'Suspense A/c', null, NATURE.LIABILITIES),
  // Income
  group('g-direct-incomes', 'Direct Incomes', null, NATURE.INCOME, true),
  group('g-indirect-incomes', 'Indirect Incomes', null, NATURE.INCOME, false),
  group('g-sales-accounts', 'Sales Accounts', null, NATURE.INCOME, true),
  // Expenses
  group('g-direct-expenses', 'Direct Expenses', null, NATURE.EXPENSES, true),
  group('g-indirect-expenses', 'Indirect Expenses', null, NATURE.EXPENSES, false),
  group('g-purchase-accounts', 'Purchase Accounts', null, NATURE.EXPENSES, true),
]);

const ledger = (id, name, groupId, extra = {}) => ({
  id,
  name,
  groupId,
  openingBalance: 0,
  drCr: 'Dr',
  builtIn: true,
  ...extra,
});

/** Cash, and the Profit & Loss A/c, which sits at the top level under Liabilities. */
export const BUILT_IN_LEDGERS = Object.freeze([
  ledger('l-cash', 'Cash', 'g-cash-in-hand'),
  ledger('l-profit-loss', 'Profit & Loss A/c', null, { nature: NATURE.LIABILITIES, drCr: 'Cr' }),
]);

/** Built-in group names the rules look for. */
export const BUILT_IN = Object.freeze({
  CASH_IN_HAND: 'Cash-in-Hand',
  BANK_ACCOUNTS: 'Bank Accounts',
  BANK_OD: 'Bank OD A/c',
  SUNDRY_DEBTORS: 'Sundry Debtors',
  SUNDRY_CREDITORS: 'Sundry Creditors',
  CURRENT_LIABILITIES: 'Current Liabilities',
});

const EXTRA_BY_GROUP = Object.freeze({
  [BUILT_IN.BANK_ACCOUNTS]: EXTRA_KIND.BANK,
  [BUILT_IN.BANK_OD]: EXTRA_KIND.BANK,
  [BUILT_IN.SUNDRY_DEBTORS]: EXTRA_KIND.PARTY,
  [BUILT_IN.SUNDRY_CREDITORS]: EXTRA_KIND.PARTY,
});

/** True when g is the built-in group called name. */
export const isBuiltInGroup = (g, name) => Boolean(g?.builtIn) && g.name === name;

// ── Storage ─────────────────────────────────────────────────────────────────

const BUILT_IN_IDS = new Set([...BUILT_IN_GROUPS, ...BUILT_IN_LEDGERS].map((x) => x.id));

/** An account's id in a book: built-ins keep theirs, FC copies of pre-split accounts get "-fc". */
const idInBook = (id, book) => (id && book === 'FC' && !BUILT_IN_IDS.has(id) ? `${id}${FC_SUFFIX}` : id);

/**
 * A store from before charts were split by book has accounts without a book:
 * each becomes an LC account (same id) and an FC copy (id + "-fc").
 */
function splitIntoBooks(groups, ledgers) {
  const fcGroup = (g) => ({ ...g, id: idInBook(g.id, 'FC'), parentId: idInBook(g.parentId, 'FC'), book: 'FC' });
  const fcLedger = (l) => ({ ...l, id: idInBook(l.id, 'FC'), groupId: idInBook(l.groupId, 'FC'), book: 'FC' });
  return {
    groups: [...groups.map((g) => ({ ...g, book: 'LC' })), ...groups.map(fcGroup)],
    ledgers: [...ledgers.map((l) => ({ ...l, book: 'LC' })), ...ledgers.map(fcLedger)],
  };
}

function readUserData(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    const groups = Array.isArray(data.groups) ? data.groups : [];
    const ledgers = Array.isArray(data.ledgers) ? data.ledgers : [];
    const split = data.byBook ? { groups, ledgers } : splitIntoBooks(groups, ledgers);
    return { ...split, seededVersion: Number(data.seededVersion) || 0, byBook: true, wasSplit: !data.byBook && Boolean(groups.length || ledgers.length) };
  } catch {
    return { groups: [], ledgers: [], seededVersion: 0, byBook: true, wasSplit: false };
  }
}

function writeUserData(storage, { groups, ledgers, seededVersion }) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ groups, ledgers, seededVersion, byBook: true }));
  } catch (err) {
    throw new Error('This browser has no room left to save the chart of accounts.', { cause: err });
  }
}

/**
 * Save a store from before charts were split by book in the split form →
 * Map(old ledger id → its FC copy's id), empty when there was nothing to split.
 * Vouchers of the FC book move to the FC copies with this map.
 */
export function splitStoreByBook(storage) {
  const user = readUserData(storage);
  if (!user.wasSplit) return new Map();
  writeUserData(storage, user);
  return new Map(user.ledgers.filter((l) => l.book === 'LC').map((l) => [l.id, idInBook(l.id, 'FC')]));
}

/** Built-ins plus everything the user created, both books → { groups, ledgers }. A missing or corrupt store reads as built-ins only. */
export function loadMaster(storage) {
  const user = readUserData(storage);
  return {
    groups: [...BUILT_IN_GROUPS, ...user.groups.map((g) => ({ ...g, builtIn: false }))],
    ledgers: [...BUILT_IN_LEDGERS, ...user.ledgers.map((l) => ({ ...l, builtIn: false }))],
  };
}

/** One book's chart: the built-ins plus that book's groups and ledgers (other fields, like usedLedgerIds, kept). */
export function masterForBook(master, book) {
  const inBook = (x) => !x.book || x.book === book;
  return { ...master, book, groups: master.groups.filter(inBook), ledgers: master.ledgers.filter(inBook) };
}

/** The book an account belongs to; null for a built-in (in both). */
export function bookOf(master, id) {
  return (master.groups.find((g) => g.id === id) || master.ledgers.find((l) => l.id === id))?.book || null;
}

export function newId(prefix) {
  const rand = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

/**
 * Add many accounts in one write (an import), removing removeLedgerIds first.
 * The caller has checked them: groups and ledgers are stored as given.
 */
export function addAccounts(storage, { groups = [], ledgers = [], removeLedgerIds = new Set() }) {
  const user = readUserData(storage);
  writeUserData(storage, {
    ...user,
    groups: [...user.groups, ...groups],
    ledgers: [...user.ledgers.filter((l) => !removeLedgerIds.has(l.id)), ...ledgers],
  });
}

/**
 * Add the starter groups and ledgers (defaultAccounts.js) that this browser
 * hasn't had yet → how many groups and ledgers were added. Only batches newer
 * than the browser's seededVersion are offered, so a starter account the user
 * deleted stays deleted. One whose name is already taken, or whose group is gone,
 * is skipped. Also applies DEFAULT_MOVES → { groups, ledgers, moved }.
 */
export function seedDefaults(storage) {
  const user = readUserData(storage);
  if (user.seededVersion >= DEFAULTS_VERSION) return { groups: 0, ledgers: 0, moved: 0 };
  const isNew = (entry) => (entry.since || 1) > user.seededVersion;
  const groups = [];
  const ledgers = [];
  let ledgerList = user.ledgers;
  let moved = 0;
  // Each book gets its own copy of the starter accounts (FC ids end in "-fc").
  BOOK_CODES.forEach((book) => {
    const master = masterForBook(loadMaster(storage), book);
    const inBook = (id) => idInBook(id, book);
    const taken = new Set([...master.groups, ...master.ledgers].map((x) => norm(x.name)));
    const groupIds = new Set(master.groups.map((g) => g.id));
    const bookGroups = [];
    DEFAULT_GROUPS.filter(isNew).forEach((g) => {
      const id = inBook(g.id);
      const parentId = inBook(g.parentId);
      if (groupIds.has(id) || taken.has(norm(g.name)) || !groupIds.has(parentId)) return;
      bookGroups.push({ id, name: g.name, parentId, nature: null, affectsGrossProfit: null, book });
      groupIds.add(id);
      taken.add(norm(g.name));
    });
    const allGroups = [...master.groups, ...bookGroups];
    DEFAULT_LEDGERS.filter(isNew).forEach((l) => {
      const groupId = inBook(l.groupId);
      if (taken.has(norm(l.name)) || !groupIds.has(groupId)) return;
      const nature = natureOfGroup(allGroups, groupId);
      const id = inBook(`d-l-${norm(l.name).replace(/[^a-z0-9]+/g, '-')}`);
      ledgers.push({ id, name: l.name, groupId, openingBalance: 0, drCr: DEFAULT_SIDE[nature], bank: null, party: null, book });
      taken.add(norm(l.name));
    });
    groups.push(...bookGroups);
    // Starter ledgers an older batch put in the wrong group, while still where it put them.
    const moves = DEFAULT_MOVES.filter(isNew).map((m) => ({ ledgerId: inBook(m.ledgerId), from: inBook(m.from), to: inBook(m.to) }));
    ledgerList = ledgerList.map((l) => {
      const move = l.book === book && moves.find((m) => m.ledgerId === l.id && m.from === l.groupId && groupIds.has(m.to));
      if (!move) return l;
      moved += 1;
      const nature = natureOfGroup(allGroups, move.to);
      const balance = isRevenueNature(nature) ? 0 : Number(l.openingBalance) || 0;
      return { ...l, groupId: move.to, openingBalance: balance, drCr: balance ? l.drCr : DEFAULT_SIDE[nature] };
    });
  });
  writeUserData(storage, { groups: [...user.groups, ...groups], ledgers: [...ledgerList, ...ledgers], seededVersion: DEFAULTS_VERSION });
  return { groups: groups.length, ledgers: ledgers.length, moved };
}

// ── Lookups ─────────────────────────────────────────────────────────────────

const byId = (list, id) => list.find((x) => x.id === id) || null;

/** The group and its parents, from the group up to its primary group. */
export function lineage(groups, groupId) {
  const chain = [];
  const seen = new Set();
  let current = byId(groups, groupId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current);
    current = current.parentId ? byId(groups, current.parentId) : null;
  }
  return chain;
}

/** A group's nature, taken from its primary group. */
export function natureOfGroup(groups, groupId) {
  const chain = lineage(groups, groupId);
  return chain.length ? chain[chain.length - 1].nature : null;
}

export function natureOfLedger(groups, l) {
  return l.groupId ? natureOfGroup(groups, l.groupId) : l.nature || null;
}

/** Which extra fields a ledger under this group needs: bank, party or none. */
export function extraKindOf(groups, groupId) {
  for (const g of lineage(groups, groupId)) {
    if (g.builtIn && EXTRA_BY_GROUP[g.name]) return EXTRA_BY_GROUP[g.name];
  }
  return null;
}

/** True when groupId is the built-in group called name, or sits somewhere under it. */
export function isUnderBuiltIn(groups, groupId, name) {
  return lineage(groups, groupId).some((g) => isBuiltInGroup(g, name));
}

const CASH_BANK_GROUPS = new Set([BUILT_IN.CASH_IN_HAND, BUILT_IN.BANK_ACCOUNTS, BUILT_IN.BANK_OD]);

/** True for a ledger under Cash-in-Hand, Bank Accounts or Bank OD A/c (or a group below them). */
export function isCashOrBankLedger(groups, ledger) {
  return Boolean(ledger?.groupId) && lineage(groups, ledger.groupId).some((g) => g.builtIn && CASH_BANK_GROUPS.has(g.name));
}

/** Ids of the group and every group under it. */
export function subtreeIds(groups, groupId) {
  const ids = new Set([groupId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const g of groups) {
      if (g.parentId && ids.has(g.parentId) && !ids.has(g.id)) {
        ids.add(g.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** Groups in tree order with their depth and nature, for "Under" pickers. */
export function groupOptions(groups, { exclude = null } = {}) {
  const excluded = exclude ? subtreeIds(groups, exclude) : new Set();
  const out = [];
  const walk = (parentId, depth, nature) => {
    groups
      .filter((g) => (g.parentId || null) === parentId && !excluded.has(g.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((g) => {
        out.push({ id: g.id, name: g.name, depth, nature });
        walk(g.id, depth + 1, nature);
      });
  };
  NATURE_ORDER.forEach((nature) => {
    groups
      .filter((g) => !g.parentId && g.nature === nature && !excluded.has(g.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((g) => {
        out.push({ id: g.id, name: g.name, depth: 0, nature });
        walk(g.id, 1, nature);
      });
  });
  return out;
}

// ── Validation ──────────────────────────────────────────────────────────────

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Rule 3: names are unique across all groups and ledgers, ignoring case and extra spaces. */
function uniquenessErrors(master, { name }, selfId) {
  const errors = {};
  const taken = new Map();
  [...master.groups, ...master.ledgers].forEach((x) => {
    if (x.id !== selfId && x.name) taken.set(norm(x.name), x.name);
  });
  if (name && taken.has(norm(name))) errors.name = `"${taken.get(norm(name))}" is already used by another group or ledger.`;
  return errors;
}

/**
 * form: { name, parentId ('' = Primary), nature, affectsGrossProfit ('yes' | 'no' | '') }
 * → { field: message }, empty when the group can be saved.
 */
export function validateGroup(master, form, selfId = null) {
  const errors = {};
  const self = selfId ? byId(master.groups, selfId) : null;
  if (self?.builtIn) errors.form = 'Built-in groups are locked.';
  if (!String(form.name || '').trim()) errors.name = 'Enter a group name.';
  Object.assign(errors, uniquenessErrors(master, form, selfId));

  const parentId = form.parentId || null;
  if (parentId) {
    if (!byId(master.groups, parentId)) errors.parentId = 'Choose a group from the list.';
    else if (selfId && subtreeIds(master.groups, selfId).has(parentId)) errors.parentId = 'A group cannot sit under itself or one of its own sub-groups.';
  } else {
    // Rules 1 and 2: a primary group chooses its nature, and income / expense ones say whether they affect gross profit.
    if (!NATURE_ORDER.includes(form.nature)) errors.nature = 'Choose the nature of the group.';
    else if (isRevenueNature(form.nature) && !['yes', 'no'].includes(form.affectsGrossProfit)) {
      errors.affectsGrossProfit = 'Say whether this group affects gross profit.';
    }
  }

  // Moving a group into income / expenses would leave opening balances on ledgers that can't have one.
  if (selfId && !errors.parentId && !errors.nature) {
    const nextNature = parentId ? natureOfGroup(master.groups, parentId) : form.nature;
    if (isRevenueNature(nextNature)) {
      const ids = subtreeIds(master.groups, selfId);
      const withBalance = master.ledgers.find((l) => ids.has(l.groupId) && Number(l.openingBalance) !== 0);
      if (withBalance) errors.parentId = `"${withBalance.name}" under this group has an opening balance; income and expense ledgers can't have one.`;
    }
  }
  return errors;
}

/**
 * form: { name, groupId, openingBalance, drCr, bank, party }
 * → { field: message }, empty when the ledger can be saved. Nested fields use "bank.ifsc" style keys.
 */
export function validateLedger(master, form, selfId = null) {
  const errors = {};
  const self = selfId ? byId(master.ledgers, selfId) : null;
  if (self?.builtIn) errors.form = 'Built-in ledgers are locked.';
  if (!String(form.name || '').trim()) errors.name = 'Enter a ledger name.';
  Object.assign(errors, uniquenessErrors(master, form, selfId));

  if (!form.groupId) errors.groupId = 'Choose the group this ledger sits under.';
  else if (!byId(master.groups, form.groupId)) errors.groupId = 'Choose a group from the list.';

  const nature = form.groupId ? natureOfGroup(master.groups, form.groupId) : null;
  const raw = String(form.openingBalance ?? '').replace(/,/g, '').trim();
  const amount = raw === '' ? 0 : Number(raw);
  if (!Number.isFinite(amount) || amount < 0) errors.openingBalance = 'Enter an amount of zero or more.';
  else if (isRevenueNature(nature) && amount !== 0) errors.openingBalance = 'Income and expense ledgers have no opening balance.';
  if (amount !== 0 && !['Dr', 'Cr'].includes(form.drCr)) errors.drCr = 'Choose Dr or Cr.';

  const kind = form.groupId ? extraKindOf(master.groups, form.groupId) : null;
  const up = (s) => String(s || '').trim().toUpperCase();
  if (kind === EXTRA_KIND.BANK) {
    if (form.bank?.ifsc && !IFSC_RE.test(up(form.bank.ifsc))) errors['bank.ifsc'] = 'IFSC is 11 characters, like HDFC0001234.';
    if (form.bank?.accountNumber && !/^[0-9]{6,18}$/.test(String(form.bank.accountNumber).trim())) {
      errors['bank.accountNumber'] = 'Account number is 6 to 18 digits.';
    }
  }
  if (kind === EXTRA_KIND.PARTY) {
    if (form.party?.gstin && !GSTIN_RE.test(up(form.party.gstin))) errors['party.gstin'] = 'GSTIN is 15 characters, like 27ABCDE1234F1Z5.';
    if (form.party?.pan && !PAN_RE.test(up(form.party.pan))) errors['party.pan'] = 'PAN is 10 characters, like ABCDE1234F.';
  }
  return errors;
}

export class ValidationError extends Error {
  constructor(errors) {
    super(errors.form || Object.values(errors)[0] || 'Check the form.');
    this.errors = errors;
  }
}

// ── Writes ──────────────────────────────────────────────────────────────────

function toStoredGroup(form) {
  const parentId = form.parentId || null;
  return {
    name: String(form.name).trim().replace(/\s+/g, ' '),
    parentId,
    nature: parentId ? null : form.nature,
    affectsGrossProfit: !parentId && isRevenueNature(form.nature) ? form.affectsGrossProfit === 'yes' : null,
  };
}

function toStoredLedger(master, form) {
  const nature = natureOfGroup(master.groups, form.groupId);
  const kind = extraKindOf(master.groups, form.groupId);
  const amount = isRevenueNature(nature) ? 0 : Number(String(form.openingBalance ?? '').replace(/,/g, '').trim() || 0);
  const up = (s) => String(s || '').trim().toUpperCase();
  return {
    name: String(form.name).trim().replace(/\s+/g, ' '),
    groupId: form.groupId,
    openingBalance: amount,
    drCr: amount === 0 ? DEFAULT_SIDE[nature] : form.drCr,
    bank:
      kind === EXTRA_KIND.BANK
        ? { holder: String(form.bank?.holder || '').trim(), accountNumber: String(form.bank?.accountNumber || '').trim(), ifsc: up(form.bank?.ifsc), branch: String(form.bank?.branch || '').trim() }
        : null,
    party: kind === EXTRA_KIND.PARTY ? { gstin: up(form.party?.gstin), pan: up(form.party?.pan), billByBill: Boolean(form.party?.billByBill) } : null,
  };
}

/**
 * The chart a save is checked against: the book of the account being edited,
 * or form.book for a new one. Throws ValidationError when there is no book.
 */
function bookMaster(storage, form, selfId) {
  const master = loadMaster(storage);
  // A built-in has no book; checking it against either chart reports it as locked.
  const book = selfId ? bookOf(master, selfId) || 'LC' : form.book;
  if (!isBook(book)) throw new ValidationError({ form: 'Choose the book (LC or FC).' });
  return masterForBook(master, book);
}

/** Create (no selfId; form.book says which chart) or update a user group → the saved group. Throws ValidationError. */
export function saveGroup(storage, form, selfId = null) {
  const master = bookMaster(storage, form, selfId);
  const errors = validateGroup(master, form, selfId);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  const user = readUserData(storage);
  const stored = toStoredGroup(form);
  let saved;
  if (selfId) {
    user.groups = user.groups.map((g) => (g.id === selfId ? (saved = { ...g, ...stored }) : g));
    if (!saved) throw new ValidationError({ form: 'This group no longer exists.' });
  } else {
    saved = { id: newId('g'), ...stored, book: master.book };
    user.groups = [...user.groups, saved];
  }
  writeUserData(storage, user);
  return { ...saved, builtIn: false };
}

/** Create (no selfId; form.book says which chart) or update a user ledger → the saved ledger. Throws ValidationError. */
export function saveLedger(storage, form, selfId = null) {
  const master = bookMaster(storage, form, selfId);
  const errors = validateLedger(master, form, selfId);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  const user = readUserData(storage);
  const stored = toStoredLedger(master, form);
  let saved;
  if (selfId) {
    user.ledgers = user.ledgers.map((l) => (l.id === selfId ? (saved = { ...l, ...stored }) : l));
    if (!saved) throw new ValidationError({ form: 'This ledger no longer exists.' });
  } else {
    saved = { id: newId('l'), ...stored, book: master.book };
    user.ledgers = [...user.ledgers, saved];
  }
  writeUserData(storage, user);
  return { ...saved, builtIn: false };
}

/** Why a group can't be deleted, or null when it can (rule 6). */
export function groupDeleteBlocker(master, groupId) {
  const g = byId(master.groups, groupId);
  if (!g) return 'This group no longer exists.';
  if (g.builtIn) return 'Built-in groups can’t be deleted.';
  if (master.groups.some((x) => x.parentId === groupId)) return 'Move or delete its sub-groups first.';
  if (master.ledgers.some((l) => l.groupId === groupId)) return 'Move or delete its ledgers first.';
  return null;
}

/** Why a ledger can't be deleted, or null when it can (rule 6). */
export function ledgerDeleteBlocker(master, ledgerId) {
  const l = byId(master.ledgers, ledgerId);
  if (!l) return 'This ledger no longer exists.';
  if (l.builtIn) return 'Built-in ledgers can’t be deleted.';
  if (master.usedLedgerIds?.has(ledgerId)) return 'It is used in vouchers; cancel or change those first.';
  return null;
}

/**
 * Remove every group and ledger the user has in one book (the built-ins stay).
 * A ledger used in vouchers is kept, with the groups above it.
 * → { groups, ledgers, keptLedgers } (how many were removed / kept).
 */
export function clearBook(storage, book, usedLedgerIds = new Set()) {
  if (!isBook(book)) throw new ValidationError({ form: 'Choose the book (LC or FC).' });
  const user = readUserData(storage);
  const { groups, ledgers } = afterClear(user, loadMaster(storage).groups, book, usedLedgerIds);
  writeUserData(storage, { ...user, groups, ledgers });
  return { groups: user.groups.length - groups.length, ledgers: user.ledgers.length - ledgers.length, keptLedgers: ledgers.filter((l) => l.book === book).length };
}

/** The user's groups and ledgers left once `book` is cleared: other books whole, plus used ledgers and the groups above them. */
function afterClear({ groups, ledgers }, allGroups, book, usedLedgerIds) {
  const keptLedgers = ledgers.filter((l) => l.book === book && usedLedgerIds.has(l.id));
  const keptGroups = new Set(keptLedgers.flatMap((l) => lineage(allGroups, l.groupId).map((g) => g.id)));
  return {
    groups: groups.filter((g) => g.book !== book || keptGroups.has(g.id)),
    ledgers: ledgers.filter((l) => l.book !== book || usedLedgerIds.has(l.id)),
  };
}

/** A master (both books, with usedLedgerIds) as it would be once `book` is cleared — for planning an import that replaces the chart. */
export function masterAfterClear(master, book) {
  const user = { groups: master.groups.filter((g) => !g.builtIn), ledgers: master.ledgers.filter((l) => !l.builtIn) };
  const left = afterClear(user, master.groups, book, master.usedLedgerIds || new Set());
  return { ...master, groups: [...master.groups.filter((g) => g.builtIn), ...left.groups], ledgers: [...master.ledgers.filter((l) => l.builtIn), ...left.ledgers] };
}

export function deleteGroup(storage, groupId) {
  const blocker = groupDeleteBlocker(loadMaster(storage), groupId);
  if (blocker) throw new ValidationError({ form: blocker });
  const user = readUserData(storage);
  writeUserData(storage, { ...user, groups: user.groups.filter((g) => g.id !== groupId) });
}

export function deleteLedger(storage, ledgerId) {
  const blocker = ledgerDeleteBlocker(loadMaster(storage), ledgerId);
  if (blocker) throw new ValidationError({ form: blocker });
  const user = readUserData(storage);
  writeUserData(storage, { ...user, ledgers: user.ledgers.filter((l) => l.id !== ledgerId) });
}

// ── Chart ───────────────────────────────────────────────────────────────────

/**
 * The chart of accounts by nature → [{ nature, count, rows: [{ kind, id, name, depth, builtIn, openingBalance, drCr }] }].
 * At each level sub-groups come first, then ledgers, each by name.
 */
export function buildChart(master) {
  const byName = (a, b) => a.name.localeCompare(b.name);
  return NATURE_ORDER.map((nature) => {
    const rows = [];
    const addLedgers = (list, depth) =>
      [...list].sort(byName).forEach((l) => rows.push({ kind: 'ledger', depth, ...l }));
    const walk = (g, depth) => {
      rows.push({ kind: 'group', depth, ...g });
      master.groups.filter((x) => x.parentId === g.id).sort(byName).forEach((child) => walk(child, depth + 1));
      addLedgers(master.ledgers.filter((l) => l.groupId === g.id), depth + 1);
    };
    master.groups.filter((g) => !g.parentId && g.nature === nature).sort(byName).forEach((g) => walk(g, 0));
    addLedgers(master.ledgers.filter((l) => !l.groupId && l.nature === nature), 0);
    return { nature, count: rows.length, rows };
  });
}

/** 250000, 'Dr' → '₹2,50,000 Dr' (Indian digit grouping). */
export function formatBalance(amount, drCr) {
  const n = Number(amount) || 0;
  const hasPaise = Math.round(n * 100) % 100 !== 0;
  const text = n.toLocaleString('en-IN', { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits: 2 });
  return `₹${text} ${drCr}`;
}
