import { describe, expect, it } from 'vitest';
import { readXlsx } from './xlsxReader.js';

const enc = new TextEncoder();

async function deflateRaw(bytes) {
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  }).pipeThrough(new CompressionStream('deflate-raw'));
  const parts = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(...value);
  }
  return new Uint8Array(parts);
}

/** A minimal zip (CRC left 0 — the reader doesn't check it). `deflate` picks the compressed entries. */
async function zip(files, deflate) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const raw = enc.encode(text);
    const method = deflate.includes(name) ? 8 : 0;
    const data = method ? await deflateRaw(raw) : raw;
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((t, c) => t + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const all = [...locals, ...centrals, eocd];
  const out = new Uint8Array(all.reduce((t, p) => t + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const WORKBOOK = '<workbook><sheets><sheet name="Day Book" sheetId="1" r:id="rId3"/></sheets></workbook>';
const RELS =
  '<Relationships><Relationship Id="rId1" Target="styles.xml"/><Relationship Id="rId3" Target="worksheets/daybook.xml"/></Relationships>';
const SHARED = '<sst><si><t>Date</t></si><si><t>Particulars</t></si><si><r><t>Office </t></r><r><t>Rent &amp; Hire</t></r></si></sst>';
const SHEET = [
  '<worksheet><sheetData>',
  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Debit</t></is></c></row>',
  '<row r="2"/>',
  '<row r="3"><c r="A3"><v>46143</v></c><c r="B3" t="s"><v>2</v></c><c r="C3" s="1"/><c r="D3"><v>25000.5</v></c></row>',
  '</sheetData></worksheet>',
].join('');

describe('readXlsx', () => {
  it('reads the first sheet, shared and inline strings, and fills gaps', async () => {
    const bytes = await zip(
      { 'xl/workbook.xml': WORKBOOK, 'xl/_rels/workbook.xml.rels': RELS, 'xl/sharedStrings.xml': SHARED, 'xl/worksheets/daybook.xml': SHEET },
      ['xl/sharedStrings.xml', 'xl/worksheets/daybook.xml'],
    );
    expect(await readXlsx(bytes)).toEqual([['Date', 'Particulars', '', 'Debit'], [], ['46143', 'Office Rent & Hire', '', '25000.5']]);
  });

  it('rejects a file that is not a zip', async () => {
    await expect(readXlsx(enc.encode('Date,Particulars'))).rejects.toThrow();
  });
});
