import { describe, expect, it } from 'vitest';
import { loadMaster, masterForBook, saveLedger, seedDefaults } from './accountStore.js';
import { applyImport, guessBook, inferParents, parseLedgerSheet, placementHints, planImport, planParentOptions } from './tallyLedgerList.js';
import { cleanText, readXlsx } from './xlsxReader.js';

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
}

const B = (text) => ({ cells: [{ col: 'A', text, bold: true, italic: false }] });
const I = (text) => ({ cells: [{ col: 'A', text, bold: false, italic: true }] });
const P = (text) => ({ cells: [{ col: 'A', text, bold: false, italic: false }] });

/** A Tally "List of Ledgers" sheet, as readXlsx gives it (made-up names). */
function sheet(name, company, body) {
  return {
    name,
    rows: [B(company), B('List of Ledgers'), P('1-Apr-26 to 10-Dec-26'), ...body, B('12 Group(s)'), { cells: [{ col: 'B', text: 'and', bold: false, italic: false }] }],
  };
}

const LOCAL = sheet('Local', 'Demo Trust - LC', [
  B('Assets'),
  B('Current Assets'),
  B('Bank Accounts'),
  I('Demo Bank - 123456789012'),
  B('Cash-in-Hand'),
  B('Liabilities'),
  B('Current Liabilities'),
  B('Creditors'), // Tally's Sundry Creditors, renamed
  B('Advance Vendors'),
  I('Vendor One'),
  B('Other Creditors'),
  I('Vendor Two'),
  B('Duties & Taxes'),
  B('TDS'),
  I('TDS on Contract'),
  B('Grantees'),
  I('Partner One'),
  B('Provisions'),
  B('Salary Payable'),
  I('Staff One'),
  I('Staff Two'),
  B('Expenses'),
  B('Direct Expense'), // Direct Expenses, renamed
  B('Employee benefits expense'),
  B('Personnel Cost'),
  I('Salary'),
  B('Other Direct Expense'),
  I('Field Visits'),
  B('Tour & travelling expenses'),
  I('Air Fare'),
  B('Indirect Expenses'),
  I('Office Rent'),
]);

const parsedLocal = parseLedgerSheet(LOCAL);

describe('parseLedgerSheet', () => {
  it('reads groups (bold) and their ledgers (italic) under each nature, leaving out the title and footer', () => {
    expect(parsedLocal.kind).toBe('ledgers');
    expect(parsedLocal.ledgerCount).toBe(11);
    expect(parsedLocal.groups.map((g) => g.name)).toContain('Personnel Cost');
    expect(parsedLocal.groups.find((g) => g.name === 'Salary Payable')).toEqual({ name: 'Salary Payable', nature: 'LIABILITIES', ledgers: ['Staff One', 'Staff Two'] });
    expect(parsedLocal.groups.some((g) => /Group\(s\)|List of/.test(g.name))).toBe(false);
  });

  it('marks other sheets (cost centres) and guesses the book from the sheet or company name', () => {
    expect(parseLedgerSheet({ name: 'Cost', rows: [B('Demo'), B('List of Cost Centres'), I('Donor A')] }).kind).toBe('other');
    expect(guessBook(parsedLocal)).toBe('LC');
    expect(guessBook(parseLedgerSheet(sheet('FCRA', 'Demo (FCRA) 2026-27', [])))).toBe('FC');
  });
});

describe('planImport', () => {
  const plan = () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const master = { ...masterForBook(loadMaster(storage), 'LC'), usedLedgerIds: new Set() };
    return { storage, master, plan: planImport(master, parsedLocal) };
  };
  const under = (p, master, name) => {
    const g = p.groups.find((x) => x.name === name);
    return master.groups.find((x) => x.id === g.parent)?.name || p.groups.find((x) => x.key === g.parent)?.name || g.parent;
  };

  it('reads renamed standard groups as the standard ones', () => {
    const { plan: p } = plan();
    expect(p.groups.find((g) => g.name === 'Creditors')).toMatchObject({ action: 'builtin', id: 'g-sundry-creditors' });
    expect(p.groups.find((g) => g.name === 'Direct Expense')).toMatchObject({ action: 'builtin', id: 'g-direct-expenses' });
  });

  it('works out parents from Tally’s order: sub-groups alphabetical, standard groups in their place', () => {
    const { plan: p, master } = plan();
    expect(under(p, master, 'Advance Vendors')).toBe('Sundry Creditors');
    expect(under(p, master, 'Other Creditors')).toBe('Sundry Creditors');
    expect(under(p, master, 'TDS')).toBe('Duties & Taxes');
    expect(under(p, master, 'Grantees')).toBe('Current Liabilities');
    expect(under(p, master, 'Salary Payable')).toBe('Current Liabilities');
    expect(under(p, master, 'Employee benefits expense')).toBe('Direct Expenses');
    expect(under(p, master, 'Personnel Cost')).toBe('Employee benefits expense');
    expect(under(p, master, 'Other Direct Expense')).toBe('Direct Expenses');
    expect(under(p, master, 'Tour & travelling expenses')).toBe('Direct Expenses');
  });

  it('marks groups that could sit in two places for the user to check', () => {
    const { plan: p } = plan();
    const check = p.groups.filter((g) => g.check).map((g) => g.name);
    expect(check).toEqual(expect.arrayContaining(['TDS', 'Personnel Cost', 'Salary Payable']));
    expect(check).not.toContain('Other Creditors');
  });

  it('a starter ledger of the same name, unused, gives way to the group; ledgers already there are skipped', () => {
    const { plan: p } = plan();
    expect(p.groups.find((g) => g.name === 'Salary Payable')).toMatchObject({ action: 'replace', replaceLedgerId: 'd-l-salary-payable' });
    expect(p.ledgers.find((l) => l.name === 'Office Rent')).toMatchObject({ action: 'skip', reason: 'Already in this book.' });
  });

  it('a ledger of the same name used in vouchers blocks the group, and its ledgers are left out', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const master = { ...masterForBook(loadMaster(storage), 'LC'), usedLedgerIds: new Set(['d-l-salary-payable']) };
    const p = planImport(master, parsedLocal);
    expect(p.groups.find((g) => g.name === 'Salary Payable')).toMatchObject({ action: 'conflict' });
    expect(p.ledgers.filter((l) => l.groupName === 'Salary Payable').every((l) => l.action === 'skip')).toBe(true);
  });

  it('takes a place another sheet of the file settled', () => {
    // A sheet where "Restricted Fund" has no ledgers: Salary Payable could go under it or beside it.
    const body = [B('Liabilities'), B('Current Liabilities'), B('Restricted Fund'), B('Salary Payable'), I('Staff One')];
    const other = [B('Liabilities'), B('Current Liabilities'), B('Restricted Fund'), I('Grant X'), B('Salary Payable'), I('Staff One')];
    const a = parseLedgerSheet(sheet('Local', 'Demo LC', body));
    const b = parseLedgerSheet(sheet('FCRA', 'Demo FCRA', other));
    const bare = { ...masterForBook(loadMaster(memoryStorage()), 'LC'), usedLedgerIds: new Set() };
    const alone = planImport(bare, a);
    expect(alone.groups.find((g) => g.name === 'Salary Payable').parent).toBe('new:1');
    const hinted = planImport(bare, a, { hints: placementHints([a, b], 'Local') });
    expect(hinted.groups.find((g) => g.name === 'Salary Payable')).toMatchObject({ parent: 'g-current-liabilities', check: false });
  });

  it('offers any group but the planned group itself and those below it as a parent', () => {
    const { plan: p, master } = plan();
    const employee = p.groups.find((g) => g.name === 'Employee benefits expense');
    const values = planParentOptions(master, p, employee.key).map((o) => o.value);
    expect(values).not.toContain(employee.key);
    expect(values).not.toContain(p.groups.find((g) => g.name === 'Personnel Cost').key);
    expect(values).toContain('g-indirect-expenses');
  });
});

describe('inferParents', () => {
  it('falls back to the likeliest place when no order keeps every list alphabetical', () => {
    const e = (key, name, extra = {}) => ({ key, ident: key, name, nature: 'EXPENSES', ledgers: ['x'], ...extra });
    const out = inferParents([
      e('a', 'Zeta', { fixedParent: 'root:EXPENSES' }),
      e('b', 'Alpha', { fixedParent: 'root:EXPENSES' }), // out of order: Tally would not list it here
      e('c', 'Beta'),
    ]);
    expect(out.map((o) => o.parent)).toEqual(['root:EXPENSES', 'root:EXPENSES', 'b']);
  });
});

describe('applyImport', () => {
  it('adds the groups (parents first) and ledgers to the book, replacing the unused starter ledger', () => {
    const storage = memoryStorage();
    seedDefaults(storage);
    const master = { ...masterForBook(loadMaster(storage), 'LC'), usedLedgerIds: new Set() };
    const plan = planImport(master, parsedLocal);
    // The user moves TDS under Current Liabilities; the plan lists it before its new parent would matter.
    plan.groups = plan.groups.map((g) => (g.name === 'TDS' ? { ...g, parent: 'g-current-liabilities' } : g));
    const result = applyImport(storage, plan);
    expect(result).toMatchObject({ replaced: 1, skipped: [] });

    const lc = masterForBook(loadMaster(storage), 'LC');
    const group = (name) => lc.groups.find((g) => g.name === name);
    const ledger = (name) => lc.ledgers.find((l) => l.name === name);
    expect(group('TDS')).toMatchObject({ parentId: 'g-current-liabilities', book: 'LC' });
    expect(group('Personnel Cost').parentId).toBe(group('Employee benefits expense').id);
    expect(ledger('Staff One')).toMatchObject({ groupId: group('Salary Payable').id, drCr: 'Cr', book: 'LC' });
    expect(ledger('Salary Payable')).toBeUndefined(); // the starter ledger gave way
    expect(ledger('Demo Bank - 123456789012').bank).toMatchObject({ accountNumber: '123456789012' });
    expect(ledger('Vendor One').party).toEqual({ gstin: '', pan: '', billByBill: false });
    // The FC chart is untouched.
    const fc = masterForBook(loadMaster(storage), 'FC');
    expect(fc.ledgers.some((l) => l.name === 'Staff One')).toBe(false);
    expect(fc.ledgers.some((l) => l.name === 'Salary Payable')).toBe(true);
  });

  it('skips names taken since the plan was made', () => {
    const storage = memoryStorage();
    const master = { ...masterForBook(loadMaster(storage), 'LC'), usedLedgerIds: new Set() };
    const plan = planImport(master, parsedLocal);
    saveLedger(storage, { book: 'LC', name: 'Air Fare', groupId: 'g-indirect-expenses' });
    expect(applyImport(storage, plan).skipped).toEqual(['Air Fare']);
  });
});

// ── xlsxReader ──────────────────────────────────────────────────────────────

/** A zip of uncompressed ("stored") files. */
function storedZip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  Object.entries(files).forEach(([name, text]) => {
    const nameBytes = enc.encode(name);
    const data = enc.encode(text);
    const local = [...u32(0x04034b50), ...u16(10), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0)];
    parts.push(Uint8Array.from(local), nameBytes, data);
    central.push(
      Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(10), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]),
      nameBytes,
    );
    offset += local.length + nameBytes.length + data.length;
  });
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(Object.keys(files).length), ...u16(Object.keys(files).length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  all.forEach((p) => {
    out.set(p, at);
    at += p.length;
  });
  return out;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

describe('readXlsx', () => {
  it('reads each sheet’s text with bold / italic from the cell’s font', async () => {
    const bytes = storedZip({
      'xl/workbook.xml': `<workbook ${NS}><sheets><sheet name="Local" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml': `<sst ${NS}><si><t>Assets</t></si><si><t>Other Income_x000D_\n</t></si><si><r><t>Bank </t></r><r><t>One</t></r></si></sst>`,
      'xl/styles.xml': `<styleSheet ${NS}><fonts><font/><font><b/></font><font><i/></font></fonts><cellXfs><xf fontId="0"/><xf fontId="1"/><xf fontId="2"/></cellXfs></styleSheet>`,
      'xl/worksheets/sheet1.xml': `<worksheet ${NS}><sheetData><row r="1"><c r="A1" s="1" t="s"><v>0</v></c></row><row r="2"><c r="A2" s="1" t="s"><v>1</v></c></row><row r="3"><c r="A3" s="2" t="s"><v>2</v></c><c r="C3"><v>42</v></c></row><row r="4"><c r="A4"/></row></sheetData></worksheet>`,
    });
    const sheets = await readXlsx(bytes);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe('Local');
    expect(sheets[0].rows.map((r) => r.cells.map((c) => [c.col, c.text, c.bold, c.italic]))).toEqual([
      [['A', 'Assets', true, false]],
      [['A', 'Other Income', true, false]],
      [
        ['A', 'Bank One', false, true],
        ['C', '42', false, false],
      ],
    ]);
  });

  it('says plainly when the file is not an Excel workbook', async () => {
    await expect(readXlsx(new TextEncoder().encode('name,amount\nA,1'))).rejects.toThrow(/not an Excel/);
    expect(cleanText(' a_x000D_\n  b ')).toBe('a b');
  });
});
