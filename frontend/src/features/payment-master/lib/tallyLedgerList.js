/**
 * Import a Tally "List of Ledgers" export (Display › List of Accounts, exported
 * to Excel) into one book's chart of accounts.
 *
 * The export is a single column: the four natures (Assets, Liabilities, Income,
 * Expenses) and the groups in bold, each group followed by its ledgers in
 * italic. It does not say which group sits under which, so parents are worked
 * out from how Tally lists them: depth first, and the sub-groups of one group
 * in alphabetical order. Tally's own groups keep their known place; the rest
 * are placed so every list of sub-groups stays alphabetical. Where two places
 * both fit, the import marks the group "check" so the user can change it.
 */

import {
  addAccounts,
  BUILT_IN,
  BUILT_IN_GROUPS,
  DEFAULT_SIDE,
  EXTRA_KIND,
  extraKindOf,
  isRevenueNature,
  loadMaster,
  masterForBook,
  NATURE,
  natureOfGroup,
  newId,
} from './accountStore.js';
import { DEFAULT_LEDGERS } from './defaultAccounts.js';

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

const NATURE_HEADERS = { assets: NATURE.ASSETS, liabilities: NATURE.LIABILITIES, income: NATURE.INCOME, expenses: NATURE.EXPENSES };

/** Names Tally companies often give their own groups instead of the standard ones → the standard group's name. */
const BUILT_IN_ALIASES = {
  creditors: BUILT_IN.SUNDRY_CREDITORS,
  debtors: BUILT_IN.SUNDRY_DEBTORS,
  corpus: 'Capital Account',
  'corpus fund': 'Capital Account',
  'direct expense': 'Direct Expenses',
  'indirect expense': 'Indirect Expenses',
  'direct income': 'Direct Incomes',
  'indirect income': 'Indirect Incomes',
  'bank account': BUILT_IN.BANK_ACCOUNTS,
  'cash in hand': BUILT_IN.CASH_IN_HAND,
};

/** The starter ledgers (defaultAccounts.js), by name: one still unused and empty may give its name to a group. */
const STARTER_LEDGERS = new Set(DEFAULT_LEDGERS.map((l) => norm(l.name)));

const ROOT = (nature) => `root:${nature}`;
const isRoot = (key) => String(key).startsWith('root:');

/** Alphabetical, the way Tally lists sub-groups: case ignored. */
const before = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }) < 0;

// ── Reading the sheet ───────────────────────────────────────────────────────

/**
 * One sheet of readXlsx → { kind: 'ledgers' | 'other', company, groups: [{ name, nature, ledgers: [name] }], ledgerCount }.
 * Only column A is read; the title rows and the "N Group(s) and N Ledger(s)" footer are left out.
 */
export function parseLedgerSheet(sheet) {
  const rows = sheet.rows.map((r) => r.cells.find((c) => c.col === 'A')).filter(Boolean);
  const start = rows.findIndex((c) => norm(c.text) === 'list of ledgers');
  if (start < 0) return { kind: 'other', name: sheet.name, company: rows[0]?.text || '', groups: [], ledgerCount: 0 };
  const groups = [];
  let nature = null;
  let current = null;
  let ledgerCount = 0;
  for (const cell of rows.slice(start + 1)) {
    const text = cell.text;
    if (/^\d+ group\(s\)$/i.test(text)) break;
    if (cell.bold && NATURE_HEADERS[norm(text)]) {
      nature = NATURE_HEADERS[norm(text)];
      current = null;
    } else if (cell.bold && nature) {
      current = { name: text, nature, ledgers: [] };
      groups.push(current);
    } else if (cell.italic && current) {
      current.ledgers.push(text);
      ledgerCount += 1;
    }
  }
  return { kind: 'ledgers', name: sheet.name, company: rows[0]?.text || '', groups, ledgerCount };
}

/** The book a sheet most likely belongs to: FC when its name or company says FCRA / FC. */
export function guessBook(parsed) {
  return /\bfc(ra)?\b/i.test(`${parsed.name} ${parsed.company}`) ? 'FC' : 'LC';
}

// ── Working out the parents ─────────────────────────────────────────────────

/**
 * entries: [{ key, ident, name, nature, ledgers, fixedParent }] in sheet order; fixedParent is a key
 * or root, or undefined for a group to place. hints: Map(ident → parent ident) from other sheets of
 * the same file, tried first. → [{ parent, check }] (parent: a key or 'root:NATURE').
 */
export function inferParents(entries, hints = new Map()) {
  const keys = new Set(entries.map((e) => e.key));
  const identOf = new Map(entries.map((e) => [e.key, e.ident]));
  const ident = (key) => (isRoot(key) ? key : identOf.get(key) || key);
  let budget = 50000;

  // Where a group to place may go, most likely first.
  const candidates = (e, path) => {
    const prev = path[path.length - 1];
    if (isRoot(prev)) return [prev];
    const up = path.slice(0, -1).reverse(); // sibling of prev, then of each ancestor
    const prevEntry = entries.find((x) => x.key === prev);
    // A group of its own with no ledgers is most likely there to hold sub-groups.
    const holder = prevEntry && prevEntry.fixedParent === undefined && !prevEntry.ledgers.length;
    // A group of its own is rarely a primary group: the top level is the last resort.
    const list = holder ? [prev, ...up] : [...up, prev];
    const ordered = [...list.filter((k) => !isRoot(k)), ...list.filter(isRoot)];
    const hinted = hints.get(e.ident);
    return hinted ? [...ordered.filter((k) => ident(k) === hinted), ...ordered.filter((k) => ident(k) !== hinted)] : ordered;
  };

  const step = (e, parent, path, last) => {
    if (last.has(parent) && !before(last.get(parent), e.name)) return null;
    const at = path.indexOf(parent);
    const nextLast = new Map(last).set(parent, e.name);
    return { path: [...path.slice(0, at + 1), e.key], last: nextLast };
  };

  const solve = (i, path, last) => {
    if (i === entries.length) return [];
    if ((budget -= 1) < 0) return null;
    const e = entries[i];
    if (path[0] !== ROOT(e.nature)) path = [ROOT(e.nature)];
    if (e.fixedParent !== undefined) {
      let parent = e.fixedParent;
      if (!path.includes(parent)) {
        // Its parent is listed elsewhere: this order cannot be right. Not listed at all: start from the top.
        if (keys.has(parent)) return null;
        path = [ROOT(e.nature), parent];
      }
      const next = step(e, parent, path, last);
      const rest = next && solve(i + 1, next.path, next.last);
      return rest ? [parent, ...rest] : null;
    }
    for (const parent of candidates(e, path)) {
      const next = step(e, parent, path, last);
      const rest = next && solve(i + 1, next.path, next.last);
      if (rest) return [parent, ...rest];
    }
    return null;
  };

  let parents = solve(0, [], new Map());
  if (!parents) {
    // No order keeps every list alphabetical: take the most likely place each time.
    parents = [];
    let path = [];
    let last = new Map();
    entries.forEach((e) => {
      if (path[0] !== ROOT(e.nature)) path = [ROOT(e.nature)];
      const parent = e.fixedParent !== undefined ? e.fixedParent : candidates(e, path).find((p) => step(e, p, path, last)) || path[path.length - 1];
      if (!path.includes(parent)) path = [ROOT(e.nature), parent];
      const at = path.indexOf(parent);
      path = [...path.slice(0, at + 1), e.key];
      last = new Map(last).set(parent, e.name);
      parents.push(parent);
    });
  }

  // "check": the group came right after one with no ledgers, and could sit either under it or beside it
  // (unless another sheet of the file settled where it goes).
  return entries.map((e, i) => {
    const prev = entries[i - 1];
    const check =
      e.fixedParent === undefined &&
      hints.get(e.ident) !== ident(parents[i]) &&
      Boolean(prev) &&
      prev.nature === e.nature &&
      !prev.ledgers.length &&
      (parents[i] === prev.key || parents[i] === parents[i - 1]) &&
      before(prev.name, e.name);
    return { parent: parents[i], check };
  });
}

// ── The plan ────────────────────────────────────────────────────────────────

/**
 * What importing a parsed sheet into one book's chart would do.
 * master: masterForBook(…) with usedLedgerIds → {
 *   book, groups: [{ key, name, nature, action, id?, parent?, check, reason?, replaceLedgerId? }],
 *   ledgers: [{ name, groupKey, action: 'create' | 'skip', reason? }],
 * }
 * Group actions: 'builtin' / 'existing' (already in the chart, ledgers go there), 'create',
 * 'replace' (a starter ledger of the same name, unused, is removed for it) or 'conflict' (left out).
 */
export function planImport(master, parsed, { hints = new Map() } = {}) {
  const sheetNames = new Set(parsed.groups.map((g) => norm(g.name)));
  const builtIns = master.groups.filter((g) => g.builtIn);
  const builtInByName = new Map(builtIns.map((g) => [norm(g.name), g]));
  const userGroups = new Map(master.groups.filter((g) => !g.builtIn).map((g) => [norm(g.name), g]));
  const ledgerByName = new Map(master.ledgers.map((l) => [norm(l.name), l]));
  const used = master.usedLedgerIds || new Set();

  // A renamed standard group counts as the standard one, unless the sheet also lists the standard one.
  const builtInFor = (n) => {
    if (builtInByName.has(n)) return builtInByName.get(n);
    const alias = BUILT_IN_ALIASES[n] ? builtInByName.get(norm(BUILT_IN_ALIASES[n])) : null;
    return alias && !sheetNames.has(norm(alias.name)) ? alias : null;
  };

  const groups = parsed.groups.map((g, i) => {
    const n = norm(g.name);
    const base = { key: `new:${i}`, name: g.name, nature: g.nature, ledgers: g.ledgers, check: false };
    const builtIn = builtInFor(n);
    if (builtIn) return { ...base, key: builtIn.id, id: builtIn.id, action: 'builtin', target: builtIn.name, fixedParent: builtIn.parentId || ROOT(natureOf(builtIns, builtIn)) };
    const existing = userGroups.get(n);
    if (existing) return { ...base, key: existing.id, id: existing.id, action: 'existing', fixedParent: existing.parentId || ROOT(g.nature) };
    const clash = ledgerByName.get(n);
    if (clash) {
      const starter = !clash.builtIn && STARTER_LEDGERS.has(n) && !used.has(clash.id) && !Number(clash.openingBalance);
      return starter
        ? { ...base, action: 'replace', replaceLedgerId: clash.id }
        : { ...base, action: 'conflict', reason: `A ledger “${clash.name}” already has this name${used.has(clash.id) ? ' and is used in vouchers' : ''}. Rename it, then import again.` };
    }
    return { ...base, action: 'create' };
  });

  const placed = inferParents(
    groups.map((g) => ({ key: g.key, ident: identOf(g), name: g.name, nature: g.nature, ledgers: g.ledgers, fixedParent: g.fixedParent })),
    hints,
  );
  groups.forEach((g, i) => {
    if (g.action === 'create' || g.action === 'replace' || g.action === 'conflict') {
      g.parent = placed[i].parent;
      g.check = placed[i].check;
    }
    delete g.fixedParent;
  });

  // A group that cannot be added passes its place on to its sub-groups.
  const byKey = new Map(groups.map((g) => [g.key, g]));
  groups.forEach((g) => {
    while (g.parent && byKey.get(g.parent)?.action === 'conflict') g.parent = byKey.get(g.parent).parent;
  });

  const replaced = new Set(groups.map((g) => g.replaceLedgerId).filter(Boolean));
  const groupNames = new Set([...master.groups.map((g) => norm(g.name)), ...groups.filter((g) => g.action !== 'conflict').map((g) => norm(g.name))]);
  const seen = new Set();
  const ledgers = groups.flatMap((g) =>
    g.ledgers.map((name) => {
      const n = norm(name);
      const row = { name, groupKey: g.key, groupName: g.name };
      let reason = null;
      if (g.action === 'conflict') reason = `Its group “${g.name}” is not added.`;
      else if (seen.has(n)) reason = 'Listed twice in the file.';
      else if (ledgerByName.has(n) && !replaced.has(ledgerByName.get(n).id)) reason = 'Already in this book.';
      else if (groupNames.has(n)) reason = 'A group has this name.';
      seen.add(n);
      return reason ? { ...row, action: 'skip', reason } : { ...row, action: 'create' };
    }),
  );
  groups.forEach((g) => delete g.ledgers);
  return { book: master.book, groups, ledgers };
}

/** A group the same across sheets: a standard group by its standard name (renamed or not), any other by its name. */
const identOf = (g) => (g.action === 'builtin' ? `builtin:${norm(g.target)}` : `name:${norm(g.name)}`);

/**
 * Where the other sheets of a file put their groups, when they leave no doubt →
 * Map(ident → parent ident), for planImport's hints. parsedSheets: parseLedgerSheet results.
 */
export function placementHints(parsedSheets, exceptName = null) {
  const hints = new Map();
  const bare = { groups: BUILT_IN_GROUPS.map((g) => ({ ...g })), ledgers: [], book: null };
  parsedSheets
    .filter((p) => p.kind === 'ledgers' && p.name !== exceptName)
    .forEach((p) => {
      const plan = planImport(bare, p);
      const byKey = new Map(plan.groups.map((g) => [g.key, g]));
      plan.groups
        .filter((g) => g.parent && !g.check && !hints.has(identOf(g)))
        .forEach((g) => {
          const parent = byKey.get(g.parent);
          hints.set(identOf(g), isRoot(g.parent) ? g.parent : parent ? identOf(parent) : g.parent);
        });
    });
  return hints;
}

function natureOf(builtIns, builtIn) {
  let g = builtIn;
  while (g?.parentId) g = builtIns.find((x) => x.id === g.parentId);
  return g?.nature;
}

/** Where a planned group may go: the chart's groups plus the plan's new ones, not itself or below it. */
export function planParentOptions(master, plan, key) {
  const below = new Set([key]);
  let grew = true;
  while (grew) {
    grew = false;
    plan.groups.forEach((g) => {
      if (g.parent && below.has(g.parent) && !below.has(g.key)) {
        below.add(g.key);
        grew = true;
      }
    });
  }
  const own = plan.groups.find((g) => g.key === key);
  const fromChart = master.groups.map((g) => ({ value: g.id, label: g.name }));
  const fromPlan = plan.groups.filter((g) => (g.action === 'create' || g.action === 'replace') && !below.has(g.key)).map((g) => ({ value: g.key, label: `${g.name} (new)` }));
  return [{ value: ROOT(own?.nature), label: 'Primary' }, ...fromChart, ...fromPlan].filter((o) => !below.has(o.value));
}

/** Bank ledgers named like "HDFC Bank - 57500000407726" → the account number in the name, or ''. */
export function accountNumberIn(name) {
  const runs = String(name).match(/\d{6,18}/g);
  return runs ? runs[runs.length - 1] : '';
}

/** The extra fields an imported ledger starts with, by its group. */
export function importedExtras(groups, groupId, name) {
  const kind = extraKindOf(groups, groupId);
  return {
    bank: kind === EXTRA_KIND.BANK ? { holder: '', accountNumber: accountNumberIn(name), ifsc: '', branch: '' } : null,
    party: kind === EXTRA_KIND.PARTY ? { gstin: '', pan: '', billByBill: false } : null,
  };
}

/**
 * Carry out a plan (planImport, perhaps with parents changed by the user) on the
 * stored chart of its book → { groups, ledgers, replaced, skipped: [name] }.
 * Names are checked again against the chart as it is now; parents come before
 * their sub-groups whatever order the plan lists them in.
 */
export function applyImport(storage, plan, usedLedgerIds = new Set()) {
  const master = masterForBook(loadMaster(storage), plan.book);
  const taken = new Set([...master.groups, ...master.ledgers].map((x) => norm(x.name)));
  const groupIds = new Set(master.groups.map((g) => g.id));
  const skipped = [];

  // Starter ledgers that give their name to a group.
  const remove = new Set();
  plan.groups
    .filter((g) => g.action === 'replace')
    .forEach((g) => {
      const l = master.ledgers.find((x) => x.id === g.replaceLedgerId);
      if (l && !l.builtIn && !usedLedgerIds.has(l.id)) {
        remove.add(l.id);
        taken.delete(norm(l.name));
      }
    });

  const idOf = new Map(plan.groups.filter((g) => g.action === 'builtin' || g.action === 'existing').map((g) => [g.key, g.id]));
  const pending = plan.groups.filter((g) => g.action === 'create' || (g.action === 'replace' && remove.has(g.replaceLedgerId)));
  const groups = [];
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    for (let i = 0; i < pending.length; i += 1) {
      const g = pending[i];
      const parentId = isRoot(g.parent) ? null : idOf.get(g.parent) ?? (groupIds.has(g.parent) ? g.parent : undefined);
      if (parentId === undefined) continue; // its parent is not added yet
      pending.splice(i, 1);
      i -= 1;
      progress = true;
      if (taken.has(norm(g.name))) {
        skipped.push(g.name);
        continue;
      }
      const id = newId('g');
      const direct = /\bdirect\b/i.test(g.name);
      groups.push({ id, name: g.name, parentId, nature: parentId ? null : g.nature, affectsGrossProfit: !parentId && isRevenueNature(g.nature) ? direct : null, book: plan.book });
      idOf.set(g.key, id);
      groupIds.add(id);
      taken.add(norm(g.name));
    }
  }
  skipped.push(...pending.map((g) => g.name));

  const allGroups = [...master.groups, ...groups];
  const ledgers = [];
  plan.ledgers
    .filter((l) => l.action === 'create')
    .forEach((l) => {
      const groupId = idOf.get(l.groupKey);
      if (!groupId || taken.has(norm(l.name))) {
        skipped.push(l.name);
        return;
      }
      const nature = natureOfGroup(allGroups, groupId);
      ledgers.push({ id: newId('l'), name: l.name, groupId, openingBalance: 0, drCr: DEFAULT_SIDE[nature], ...importedExtras(allGroups, groupId, l.name), book: plan.book });
      taken.add(norm(l.name));
    });

  addAccounts(storage, { groups, ledgers, removeLedgerIds: remove });
  return { groups: groups.length, ledgers: ledgers.length, replaced: remove.size, skipped };
}

export { ROOT as rootKey, isRoot as isRootKey };
