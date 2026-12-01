/**
 * A small .xlsx reader — enough for a Tally "Export → Excel" file: the first
 * worksheet's cells as text. An .xlsx is a zip of XML files; entries are
 * unzipped with the browser's own DecompressionStream, so no library is needed.
 * Old binary .xls files aren't read — save them as .xlsx or CSV in Excel.
 */

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

const textDecoder = new TextDecoder('utf-8');

async function inflateRaw(bytes) {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  }).pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Zip bytes → Map(name → { method, start, size }) from the central directory. */
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(at, true) !== SIG_CENTRAL) throw new Error('bad zip directory');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = textDecoder.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    if (view.getUint32(local, true) !== SIG_LOCAL) throw new Error('bad zip entry');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.set(name, { method, start, size });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(bytes, entries, name) {
  const e = entries.get(name);
  if (!e) return null;
  const data = bytes.subarray(e.start, e.start + e.size);
  if (e.method === 0) return textDecoder.decode(data);
  if (e.method === 8) return textDecoder.decode(await inflateRaw(data));
  throw new Error(`unsupported compression ${e.method}`);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decodeXml = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()];
  });

/** All <t> texts inside a fragment, joined (rich text has several runs). */
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join('');

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** "AB12" → 27 (0-based column). */
const columnIndex = (ref) => {
  const letters = ref.match(/^[A-Z]+/)?.[0] || 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Which file holds the first sheet: workbook.xml's first <sheet> → its relationship target. */
async function firstSheetPath(bytes, entries) {
  const workbook = await readEntry(bytes, entries, 'xl/workbook.xml');
  const rels = await readEntry(bytes, entries, 'xl/_rels/workbook.xml.rels');
  const sheetTag = workbook?.match(/<sheet\s[^>]*>/)?.[0];
  const rid = sheetTag && (attr(sheetTag, 'r:id') || attr(sheetTag, 'id'));
  if (rid && rels) {
    const relTag = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === rid);
    const target = relTag && attr(relTag, 'Target');
    if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  return 'xl/worksheets/sheet1.xml';
}

/**
 * .xlsx bytes → rows of cell text (the first worksheet). Numbers stay as
 * written in the file ("45383" for a date cell — the Tally reader turns Excel
 * date numbers into dates). Gaps between cells are filled with ''.
 * @param {ArrayBuffer|Uint8Array} buffer
 * @returns {Promise<string[][]>}
 */
export async function readXlsx(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const entries = zipEntries(bytes);
  const sharedXml = await readEntry(bytes, entries, 'xl/sharedStrings.xml');
  const shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : [];
  const sheet = await readEntry(bytes, entries, await firstSheetPath(bytes, entries));
  if (!sheet) throw new Error('no worksheet');

  const rows = [];
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = [];
    const body = rowMatch[1] || '';
    let next = 0;
    for (const c of body.matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = c[1] || '';
      const inner = c[2] || '';
      const ref = attr(tag, 'r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const type = attr(tag, 't');
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = texts(inner);
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (v != null) value = decodeXml(v);
      while (cells.length < col) cells.push('');
      cells[col] = value;
    }
    rows.push(cells);
  }
  return rows;
}
