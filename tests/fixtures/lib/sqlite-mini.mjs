// Minimaler SQLite-Schreiber nur für Test-Fixtures: jede Tabelle ist eine einzige Blattseite, kein Index, kein Überlauf.
// Bewusst unabhängig vom Leser in src/core/formats/sqlite-read.js, damit der Test nicht sich selbst prüft.
// Seiten 4096 Byte mit 80 reservierten Bytes (wie SQLCipher 4), damit die Datei danach verschlüsselt werden kann.
// Format nach sqlite.org/fileformat2.html. Mit `sqlite3 datei "pragma integrity_check"` nachprüfbar.

const PS = 4096, RES = 80, U = PS - RES;
const enc = new TextEncoder();

function varint(v) {
  v = BigInt(v); if (v < 0n) throw new Error('negativer varint');
  if (v < 0x80n) return [Number(v)];
  const out = []; while (v > 0n) { out.unshift(Number(v & 0x7fn)); v >>= 7n; }
  for (let i = 0; i < out.length - 1; i++) out[i] |= 0x80;
  if (out.length > 8) throw new Error('varint zu groß');
  return out;
}
function value(v) { // → [Seriell-Typ, Bytes]
  if (v == null) return [0, []];
  if (typeof v === 'string') { const b = [...enc.encode(v)]; return [13 + 2 * b.length, b]; }
  if (v instanceof Uint8Array) return [12 + 2 * v.length, [...v]];
  if (!Number.isInteger(v)) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return [7, [...b]]; }
  if (v === 0) return [8, []]; if (v === 1) return [9, []];
  for (const [t, n] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 6], [6, 8]]) {
    const lim = 2 ** (8 * n - 1); if (v >= -lim && v < lim) { const b = []; let x = BigInt(v); if (x < 0n) x += 1n << BigInt(8 * n); for (let i = n - 1; i >= 0; i--) b.push(Number((x >> BigInt(8 * i)) & 0xffn)); return [t, b]; }
  }
  throw new Error('Zahl zu groß');
}
function record(vals) {
  const ts = vals.map(value), types = ts.flatMap(([t]) => varint(t));
  let hs = types.length + 1; if (varint(hs).length > 1) hs = types.length + 2;
  return [...varint(hs), ...types, ...ts.flatMap(([, b]) => b)];
}
function leaf(page, h, rows) { // rows: [rowid, record-bytes]
  let end = U; const ptrs = [];
  for (const [rid, rec] of rows) {
    const cell = [...varint(rec.length), ...varint(rid), ...rec];
    if (rec.length > U - 35) throw new Error('Zeile zu groß für diese Mini-Datenbank');
    end -= cell.length; ptrs.push(end); page.set(cell, end);
  }
  if (h + 8 + 2 * ptrs.length > end) throw new Error('Tabelle passt nicht auf eine Seite');
  const dv = new DataView(page.buffer, page.byteOffset);
  page[h] = 13; dv.setUint16(h + 1, 0); dv.setUint16(h + 3, ptrs.length); dv.setUint16(h + 5, end); page[h + 7] = 0;
  ptrs.forEach((p, i) => dv.setUint16(h + 8 + 2 * i, p));
}
const ipkOf = (sql) => { const m = sql.match(/\(\s*"?(\w+)"?\s+integer\s+primary\s+key/i); return m ? m[1] : null; };
const colsOf = (sql) => sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')')).split(',').map((c) => c.trim().split(/\s+/)[0].replace(/"/g, ''));

/**
 * @param {{name:string, sql:string, rows:object[]}[]} tables  sql = CREATE TABLE …, rows als Objekte (Spaltenname → Wert)
 * @param {{ivSeed?:number}} opt  ivSeed: reservierte Bytes jeder Seite mit festem Muster füllen (dienen beim Verschlüsseln als IV)
 * @returns {Uint8Array}
 */
export function buildSqlite(tables, { ivSeed = 0 } = {}) {
  const n = tables.length + 1, out = new Uint8Array(n * PS), dv = new DataView(out.buffer);
  out.set(enc.encode('SQLite format 3\0'), 0);
  dv.setUint16(16, PS); out[18] = 1; out[19] = 1; out[20] = RES; out[21] = 64; out[22] = 32; out[23] = 32;
  dv.setUint32(24, 1); dv.setUint32(28, n); dv.setUint32(40, 1); dv.setUint32(44, 4); dv.setUint32(56, 1); dv.setUint32(92, 1); dv.setUint32(96, 3045001);
  const master = tables.map((t, i) => [i + 1, record(['table', t.name, t.name, i + 2, t.sql])]);
  leaf(out.subarray(0, PS), 100, master);
  tables.forEach((t, i) => {
    const cols = colsOf(t.sql), ipk = ipkOf(t.sql);
    leaf(out.subarray((i + 1) * PS, (i + 2) * PS), 0, t.rows.map((r, j) => [ipk ? r[ipk] : j + 1, record(cols.map((c) => (c === ipk ? null : r[c] ?? null)))]));
  });
  if (ivSeed) for (let p = 0; p < n; p++) for (let i = 0; i < RES; i++) out[p * PS + U + i] = (ivSeed * 31 + p * 17 + i * 7) & 0xff;
  return out;
}
