/**
 * A small .xlsx reader: enough of a workbook to read a Tally "List of Ledgers"
 * export — each sheet's cell text and whether the cell's font is bold or
 * italic (Tally marks groups in bold and ledgers in italic). Uses the browser's
 * DecompressionStream, so no library is needed.
 */

const ZIP_END = 0x06054b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_LOCAL = 0x04034b50;

export class XlsxError extends Error {}

/** Zip entries → Map(name → () => Promise<Uint8Array>). */
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === ZIP_END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new XlsxError('This is not an Excel (.xlsx) file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  const entries = new Map();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(at, true) !== ZIP_CENTRAL) throw new XlsxError('This Excel file is damaged.');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = names.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    entries.set(name, async () => {
      if (view.getUint32(local, true) !== ZIP_LOCAL) throw new XlsxError('This Excel file is damaged.');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method !== 8) throw new XlsxError('This Excel file uses a compression this page cannot read.');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readXml(entries, name) {
  const read = entries.get(name.replace(/^\//, ''));
  if (!read) return null;
  const text = new TextDecoder().decode(await read());
  return new DOMParser().parseFromString(text, 'application/xml');
}

const all = (node, tag) => (node ? Array.from(node.getElementsByTagNameNS('*', tag)) : []);
const first = (node, tag) => all(node, tag)[0] || null;

/** "_x000D_" escapes Excel puts in text → the character; then trimmed. */
export function cleanText(s) {
  return String(s ?? '')
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** A <b/> or <i/> font flag: present and not val="0" / "false". */
const flag = (font, tag) => {
  const el = first(font, tag);
  return Boolean(el) && !['0', 'false'].includes(el.getAttribute('val'));
};

const columnOf = (ref) => String(ref || '').replace(/[0-9]/g, '');

/**
 * An .xlsx file's bytes → [{ name, rows: [{ cells: [{ col, text, bold, italic }] }] }],
 * one entry per sheet, rows in order, empty cells left out.
 */
export async function readXlsx(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const entries = zipEntries(bytes);
  const workbook = await readXml(entries, 'xl/workbook.xml');
  if (!workbook) throw new XlsxError('This is not an Excel (.xlsx) file.');
  const rels = await readXml(entries, 'xl/_rels/workbook.xml.rels');
  const targets = new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));

  const strings = all(await readXml(entries, 'xl/sharedStrings.xml'), 'si').map((si) => all(si, 't').map((t) => t.textContent).join(''));
  const styles = await readXml(entries, 'xl/styles.xml');
  const fonts = all(first(styles, 'fonts'), 'font').map((f) => ({ bold: flag(f, 'b'), italic: flag(f, 'i') }));
  const formats = all(first(styles, 'cellXfs'), 'xf').map((xf) => fonts[Number(xf.getAttribute('fontId')) || 0] || { bold: false, italic: false });

  const sheets = [];
  for (const sheet of all(workbook, 'sheet')) {
    const relId = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sheet.getAttribute('r:id');
    const target = targets.get(relId);
    if (!target) continue;
    const path = target.startsWith('/') ? target : `xl/${target}`;
    const doc = await readXml(entries, path);
    if (!doc) continue;
    const rows = all(doc, 'row').map((row) => ({
      cells: all(row, 'c')
        .map((c) => {
          const type = c.getAttribute('t');
          const v = first(c, 'v')?.textContent ?? '';
          const raw = type === 's' ? strings[Number(v)] : type === 'inlineStr' ? all(c, 't').map((t) => t.textContent).join('') : v;
          const font = formats[Number(c.getAttribute('s')) || 0] || { bold: false, italic: false };
          return { col: columnOf(c.getAttribute('r')), text: cleanText(raw), bold: font.bold, italic: font.italic };
        })
        .filter((c) => c.text),
    }));
    sheets.push({ name: sheet.getAttribute('name') || `Sheet ${sheets.length + 1}`, rows: rows.filter((r) => r.cells.length) });
  }
  return sheets;
}
