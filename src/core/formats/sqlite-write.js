// Kleiner SQLite-Schreiber: Zeilen in eine vorhandene Datenbank einfügen, mit allen Indizes der Tabelle. Kein DOM.
// Eigene Implementierung nach der offiziellen Dateiformat-Beschreibung (sqlite.org/fileformat2.html, Public Domain).
// Dient dazu, Playlists in die OneLibrary (exportLibrary.db) zu schreiben (Stufe 3, „Set auf den Stick“ für CDJ-3000X).
//
// Grundsatz wie bei pdb-write.js: so wenig wie möglich anfassen. Neue Seiten kommen nur ans Ende der Datei, keine Freiliste,
// kein Umsortieren. Bestehende Seiten ändern sich nur, wenn eine neue Zeile auf ihnen landet (oder ein Zeiger darauf).
// Im Dateikopf ändern sich Seitenzahl, Änderungszähler und „version-valid-for“.
//
// Bewusst nicht abgedeckt (dann bricht `checkWritable` mit Grund ab, bevor etwas geschrieben wird):
// WAL, Auto-Vacuum (Pointer-Map-Seiten), Tabellen ohne rowid, Trigger auf der Tabelle, Indizes mit Ausdruck oder WHERE,
// andere Sortierregeln als BINARY/NOCASE/RTRIM, neue Zeilen, die Überlaufseiten bräuchten.

const dec = new TextDecoder(), enc = new TextEncoder();

/* ---------- Varint und Datensätze ---------- */
function getVarint(u, o) { // → [Wert (BigInt), Länge]
  let v = 0n;
  for (let i = 0; i < 8; i++) { const b = u[o + i]; v = (v << 7n) | BigInt(b & 0x7f); if (!(b & 0x80)) return [v, i + 1]; }
  return [(v << 8n) | BigInt(u[o + 8]), 9];
}
function putVarint(v) {
  v = BigInt.asUintN(64, BigInt(v));
  if (v > 0x00ffffffffffffffn) { const out = new Array(9); out[8] = Number(v & 0xffn); v >>= 8n; for (let i = 7; i >= 0; i--) { out[i] = Number(v & 0x7fn) | 0x80; v >>= 7n; } return out; }
  const out = []; do { out.unshift(Number(v & 0x7fn)); v >>= 7n; } while (v > 0n);
  for (let i = 0; i < out.length - 1; i++) out[i] |= 0x80;
  return out;
}
const num = (v) => (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v);

function serial(v) { // → [Seriell-Typ, Bytes]
  if (v == null) return [0, []];
  if (typeof v === 'boolean') v = v ? 1 : 0;
  if (typeof v === 'string') { const b = [...enc.encode(v)]; return [13 + 2 * b.length, b]; }
  if (v instanceof Uint8Array) return [12 + 2 * v.length, [...v]];
  if (typeof v === 'number' && !Number.isInteger(v)) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return [7, [...b]]; }
  const x = BigInt(v);
  if (x === 0n) return [8, []]; if (x === 1n) return [9, []];
  for (const [t, n] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 6], [6, 8]]) {
    const lim = 1n << BigInt(8 * n - 1);
    if (x >= -lim && x < lim) { let y = x < 0n ? x + (1n << BigInt(8 * n)) : x; const b = new Array(n); for (let i = n - 1; i >= 0; i--) { b[i] = Number(y & 0xffn); y >>= 8n; } return [t, b]; }
  }
  throw new Error('Zahl zu groß');
}
/** Datensatz (Record) aus Werten bauen. */
export function makeRecord(vals) {
  const ts = vals.map(serial), types = ts.flatMap(([t]) => putVarint(t));
  let hs = types.length + 1; if (putVarint(hs).length > 1) hs = types.length + putVarint(types.length + 2).length;
  return Uint8Array.from([...putVarint(hs), ...types, ...ts.flatMap(([, b]) => b)]);
}
/** Datensatz in Werte zerlegen. */
export function readRecord(p) {
  let [hs, l] = getVarint(p, 0); hs = Number(hs); let o = l, d = hs; const vals = [];
  while (o < hs) {
    const [st0, n] = getVarint(p, o); o += n; const st = Number(st0); let v = null;
    if (st >= 1 && st <= 6) { const len = [0, 1, 2, 3, 4, 6, 8][st]; let x = 0n; for (let i = 0; i < len; i++) x = (x << 8n) | BigInt(p[d + i]); if (p[d] & 0x80) x -= 1n << BigInt(len * 8); v = num(x); d += len; }
    else if (st === 7) { v = new DataView(p.buffer, p.byteOffset + d, 8).getFloat64(0); d += 8; }
    else if (st === 8) v = 0; else if (st === 9) v = 1;
    else if (st >= 12) { const len = (st - (st & 1 ? 13 : 12)) / 2; const b = p.subarray(d, d + len); v = st & 1 ? dec.decode(b) : b.slice(); d += len; }
    vals.push(v);
  }
  return vals;
}

/* ---------- Vergleich wie SQLite (Index-Reihenfolge) ---------- */
const cls = (v) => (v == null ? 0 : typeof v === 'number' || typeof v === 'bigint' ? 1 : typeof v === 'string' ? 2 : 3);
function bytesCmp(a, b) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
function textCmp(a, b, coll) {
  if (coll === 'nocase') { a = a.replace(/[A-Z]/g, (c) => c.toLowerCase()); b = b.replace(/[A-Z]/g, (c) => c.toLowerCase()); }
  else if (coll === 'rtrim') { a = a.replace(/ +$/, ''); b = b.replace(/ +$/, ''); }
  return bytesCmp(enc.encode(a), enc.encode(b));
}
function valCmp(a, b, coll) {
  const ca = cls(a), cb = cls(b); if (ca !== cb) return ca - cb;
  if (ca === 0) return 0;
  if (ca === 1) { if (typeof a === 'bigint' || typeof b === 'bigint') { const x = BigInt(Math.trunc(Number(a))), y = BigInt(Math.trunc(Number(b))); if (typeof a === 'bigint' && typeof b === 'bigint') return a < b ? -1 : a > b ? 1 : 0; return x < y ? -1 : x > y ? 1 : 0; } return a < b ? -1 : a > b ? 1 : 0; }
  if (ca === 2) return textCmp(a, b, coll);
  return bytesCmp(a, b);
}
/** Index-Schlüssel vergleichen. cols: [{coll, desc}] für die Spalten vor der rowid. */
function keyCmp(a, b, cols) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i >= a.length) return -1; if (i >= b.length) return 1;
    const c = cols[i] || { coll: 'binary', desc: false }, r = valCmp(a[i], b[i], c.coll);
    if (r) return c.desc ? -r : r;
  }
  return 0;
}

/* ---------- Schema lesen ---------- */
function splitTop(s) { const parts = []; let d = 0, cur = '', q = null; for (const ch of s) { if (q) { cur += ch; if (ch === q) q = null; continue; } if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; } if (ch === '[') q = ']'; if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { parts.push(cur); cur = ''; } else cur += ch; } parts.push(cur); return parts.map((x) => x.trim()).filter(Boolean); }
const unq = (n) => n.replace(/^["`[]|["`\]]$/g, '');
function literal(s) { // DEFAULT-Wert: Zahl, 'Text', NULL; alles andere → undefined (= nicht unterstützt)
  s = s.trim(); if (/^null$/i.test(s)) return null;
  if (/^[+-]?\d+$/.test(s)) return Number(s); if (/^[+-]?\d*\.\d+(e[+-]?\d+)?$/i.test(s)) return Number(s);
  const m = s.match(/^'((?:[^']|'')*)'$/); if (m) return m[1].replace(/''/g, "'");
  const p = s.match(/^\((.*)\)$/s); if (p) return literal(p[1]);
  return undefined;
}
/** Spalten einer Tabelle aus CREATE TABLE: Name, rowid-Alias, NOT NULL, DEFAULT. */
export function tableInfo(sql) {
  const a = sql.indexOf('('), b = sql.lastIndexOf(')');
  const tail = sql.slice(b + 1), cols = []; let ipk = -1, pk = null;
  for (const t of splitTop(sql.slice(a + 1, b))) {
    if (/^(constraint\s+\S+\s+)?primary\s+key\s*\(/i.test(t)) { pk = t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')).split(',').map((x) => unq(x.trim().split(/\s+/)[0]).toLowerCase()); continue; }
    if (/^(constraint|unique|check|foreign\s+key)\b/i.test(t)) continue;
    const m = t.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|\S+)\s*(.*)$/s), name = unq(m[1]), rest = m[2] || '';
    if (/^integer\b/i.test(rest) && /primary\s+key/i.test(rest) && !/\bdesc\b/i.test(rest)) ipk = cols.length;
    const dm = rest.match(/\bdefault\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+)/i);
    cols.push({ name, notNull: /\bnot\s+null\b/i.test(rest), def: dm ? literal(dm[1]) : null, hasDef: !!dm, generated: /\b(generated\s+always|as\s*\()/i.test(rest) });
  }
  if (ipk < 0 && pk && pk.length === 1) { const i = cols.findIndex((c) => c.name.toLowerCase() === pk[0]); if (i >= 0 && /^integer\b/i.test((sql.match(new RegExp(`${cols[i].name}\\W+(\\w+)`, 'i')) || [])[1] || '')) ipk = i; }
  return { cols, ipk, withoutRowid: /without\s+rowid/i.test(tail) };
}
/** Spalten eines Index aus CREATE INDEX. null, wenn er einen Ausdruck oder WHERE hat. */
function indexInfo(sql, tcols) {
  if (!sql) return null;
  const a = sql.indexOf('('), b = sql.lastIndexOf(')');
  if (/\bwhere\b/i.test(sql.slice(b + 1))) return null;
  const out = [];
  for (const p of splitTop(sql.slice(a + 1, b))) {
    const m = p.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|\w+)(?:\s+collate\s+(\w+))?(?:\s+(asc|desc))?$/i); if (!m) return null;
    const i = tcols.findIndex((c) => c.name.toLowerCase() === unq(m[1]).toLowerCase()); if (i < 0) return null;
    out.push({ col: i, coll: (m[2] || 'binary').toLowerCase(), desc: /desc/i.test(m[3] || '') });
  }
  return out;
}

/* ---------- Die Datenbank im Speicher ---------- */
/**
 * Öffnet eine SQLite-Datei zum Einfügen. Die übergebenen Bytes bleiben unverändert.
 * @param {Uint8Array|ArrayBuffer} buf
 * @param {{clearReserve?:boolean}} opt  clearReserve: reservierte Bytes geänderter Seiten nullen (SQLCipher vergibt dann neue IVs)
 */
export function openSqliteWriter(buf, { clearReserve = false } = {}) {
  const src = new Uint8Array(buf), sdv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dec.decode(src.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Keine SQLite-Datei');
  let ps = sdv.getUint16(16); if (ps === 1) ps = 65536;
  const reserve = src[20], U = ps - reserve, nOrig = src.length / ps;
  const pages = new Map(), touched = new Set(); let nPages = nOrig;
  const page = (n) => { if (n < 1 || n > nPages) throw new Error(`Seite ${n} fehlt`); if (!pages.has(n)) pages.set(n, src.slice((n - 1) * ps, n * ps)); return pages.get(n); };
  const touch = (n) => { touched.add(n); return page(n); };
  const newPage = () => { nPages++; pages.set(nPages, new Uint8Array(ps)); touched.add(nPages); return nPages; };
  const dv = (p) => new DataView(p.buffer, p.byteOffset, p.byteLength);
  const hdrOf = (n) => (n === 1 ? 100 : 0);

  // Lokale Nutzdatengrenzen (fileformat2: X, M, K)
  const maxLocal = (leafTable) => (leafTable ? U - 35 : Math.floor(((U - 12) * 64) / 255) - 23);
  const minLocal = Math.floor(((U - 12) * 32) / 255) - 23;
  const localSize = (P, leafTable) => { const X = maxLocal(leafTable); if (P <= X) return P; const K = minLocal + ((P - minLocal) % (U - 4)); return K <= X ? K : minLocal; };

  function fullPayload(p, o, P, leafTable) { // o = Beginn der Nutzdaten in der Seite p
    const local = localSize(P, leafTable); if (local === P) return p.subarray(o, o + P);
    const out = new Uint8Array(P); out.set(p.subarray(o, o + local)); let got = local, next = dv(p).getUint32(o + local), guard = 0;
    while (got < P) { if (!next || guard++ > nPages) throw new Error('Überlaufkette kaputt'); const q = page(next), take = Math.min(U - 4, P - got); out.set(q.subarray(4, 4 + take), got); got += take; next = dv(q).getUint32(0); }
    return out;
  }

  /** Seite zerlegen: Typ, Zellen (Bytes, unverändert), rechter Zeiger, und pro Zelle der Schlüssel. */
  function parse(n) {
    const p = page(n), d = dv(p), h = hdrOf(n), type = p[h], cnt = d.getUint16(h + 3), inner = type === 2 || type === 5, hl = inner ? 12 : 8;
    if (![2, 5, 10, 13].includes(type)) throw new Error(`Seite ${n}: unbekannter Seitentyp ${type}`);
    const cells = [];
    for (let i = 0; i < cnt; i++) {
      const c = d.getUint16(h + hl + 2 * i); let o = c, child = 0, key;
      if (inner) { child = d.getUint32(o); o += 4; }
      if (type === 5) { const [rid, l] = getVarint(p, o); key = num(rid); cells.push({ bytes: p.slice(c, o + l), child, key }); continue; }
      const [P0, l1] = getVarint(p, o), P = Number(P0); o += l1; let rid = null;
      if (type === 13) { const [r, l2] = getVarint(p, o); rid = num(r); o += l2; }
      const local = localSize(P, type === 13), size = o - c + local + (local < P ? 4 : 0);
      if (type === 13) cells.push({ bytes: p.slice(c, c + size), child, key: rid });
      else cells.push({ bytes: p.slice(c, c + size), child, key: readRecord(fullPayload(p, o, P, false)) });
    }
    return { n, type, cells, right: inner ? d.getUint32(h + 8) : 0 };
  }
  const fits = (n, type, cells) => hdrOf(n) + (type === 2 || type === 5 ? 12 : 8) + 2 * cells.length + cells.reduce((s, c) => s + c.bytes.length, 0) <= U;
  /** Seite neu und lückenlos schreiben. Kopf der Datei (Seite 1) und reservierte Bytes bleiben. */
  function layout(n, type, cells, right) {
    const p = touch(n), d = dv(p), h = hdrOf(n), inner = type === 2 || type === 5, hl = inner ? 12 : 8;
    if (!fits(n, type, cells)) throw new Error('Seite zu voll (intern)');
    p.fill(0, h, U); let end = U;
    cells.forEach((c, i) => { const b = c.bytes.slice(); if (inner) new DataView(b.buffer).setUint32(0, c.child); end -= b.length; p.set(b, end); d.setUint16(h + hl + 2 * i, end); });
    p[h] = type; d.setUint16(h + 1, 0); d.setUint16(h + 3, cells.length); d.setUint16(h + 5, end === 65536 ? 0 : end); p[h + 7] = 0;
    if (inner) d.setUint32(h + 8, right);
    if (clearReserve && reserve) p.fill(0, U, ps);
  }

  // Schema
  const master = [];
  (function walk(n) { const pg = parse(n); for (const c of pg.cells) { if (pg.type === 5) walk(c.child); else master.push(c); } if (pg.type === 5) walk(pg.right); })(1);
  const schema = master.map((c) => { const p = c.bytes, [P0, l1] = getVarint(p, 0), [, l2] = getVarint(p, l1); const v = readRecord(p.subarray(l1 + l2, l1 + l2 + Number(P0))); return { type: v[0], name: v[1], tbl: v[2], root: v[3], sql: v[4] || '' }; });
  const hdr = dv(page(1));

  /** Warum diese Tabelle nicht beschrieben werden kann (leer = geht). */
  function checkWritable(table) {
    const why = [], t = schema.find((s) => s.type === 'table' && s.name === table);
    if (!t) return [`Tabelle ${table} fehlt`];
    if (src[18] !== 1 || src[19] !== 1) why.push('Datenbank im WAL-Modus');
    if (hdr.getUint32(52)) why.push('Auto-Vacuum ist an');
    if (hdr.getUint32(56) > 1) why.push('Text ist nicht UTF-8');
    const info = tableInfo(t.sql);
    if (info.withoutRowid) why.push(`${table} ist eine Tabelle ohne rowid`);
    if (info.cols.some((c) => c.generated)) why.push(`${table} hat berechnete Spalten`);
    for (const s of schema) {
      if (s.tbl !== table) continue;
      if (s.type === 'trigger') why.push(`Trigger ${s.name} auf ${table}`);
      if (s.type === 'index' && s.sql && !indexInfo(s.sql, info.cols)) why.push(`Index ${s.name} wird nicht unterstützt`);
      if (s.type === 'index' && !s.sql && !autoIndexCols(t, s)) why.push(`Index ${s.name} wird nicht unterstützt`);
    }
    return why;
  }
  // Automatische Indizes (PRIMARY KEY/UNIQUE ohne rowid-Alias) haben kein SQL. Reihenfolge wie im CREATE TABLE.
  function autoIndexCols(t, s) {
    const info = tableInfo(t.sql), list = [];
    const a = t.sql.indexOf('('), b = t.sql.lastIndexOf(')');
    for (const part of splitTop(t.sql.slice(a + 1, b))) {
      const m = part.match(/^(?:constraint\s+\S+\s+)?(primary\s+key|unique)\s*\((.*)\)/is);
      if (m) { list.push(splitTop(m[2]).map((x) => { const mm = x.match(/^(\S+)(?:\s+collate\s+(\w+))?(?:\s+(asc|desc))?/i); return { col: info.cols.findIndex((c) => c.name.toLowerCase() === unq(mm[1]).toLowerCase()), coll: (mm[2] || 'binary').toLowerCase(), desc: /desc/i.test(mm[3] || '') }; })); continue; }
      const c = part.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|\S+)\s*(.*)$/s);
      if (c && /\b(primary\s+key|unique)\b/i.test(c[2]) && !(/^integer\b/i.test(c[2]) && /primary\s+key/i.test(c[2]))) {
        const cm = c[2].match(/\bcollate\s+(\w+)/i); list.push([{ col: info.cols.findIndex((x) => x.name === unq(c[1])), coll: (cm ? cm[1] : 'binary').toLowerCase(), desc: false }]);
      }
    }
    const k = Number((s.name.match(/_(\d+)$/) || [])[1]); const cols = list[k - 1];
    return cols && cols.every((c) => c.col >= 0) ? cols : null;
  }
  function indexesOf(table) {
    const t = schema.find((s) => s.type === 'table' && s.name === table), info = tableInfo(t.sql);
    return schema.filter((s) => s.type === 'index' && s.tbl === table && s.root).map((s) => ({ name: s.name, root: s.root, cols: s.sql ? indexInfo(s.sql, info.cols) : autoIndexCols(t, s), unique: !s.sql || /^create\s+unique/i.test(s.sql) }));
  }

  /* B-Baum einfügen. Weg von der Wurzel zum Blatt merken, Zelle einsortieren, volle Seiten teilen (neue Seite ans Ende). */
  function insertCell(root, cell, keyOf, cmp) {
    const path = []; let n = root;
    for (;;) {
      const pg = parse(n);
      if (pg.type === 13 || pg.type === 10) { path.push({ pg, at: -1 }); break; }
      let i = pg.cells.findIndex((c) => cmp(keyOf, c.key) <= (pg.type === 5 ? 0 : -1));
      if (i < 0) i = pg.cells.length;
      path.push({ pg, at: i }); n = i < pg.cells.length ? pg.cells[i].child : pg.right;
    }
    const leaf = path.pop().pg; let pos = leaf.cells.findIndex((c) => cmp(keyOf, c.key) < 0); if (pos < 0) pos = leaf.cells.length;
    let cur = { n: leaf.n, type: leaf.type, cells: [...leaf.cells.slice(0, pos), cell, ...leaf.cells.slice(pos)], right: leaf.right };
    for (;;) {
      if (fits(cur.n, cur.type, cur.cells)) { layout(cur.n, cur.type, cur.cells, cur.right); return; }
      // teilen: linke Hälfte auf neue Seite, rechte bleibt auf der alten Seitennummer (Zeiger im Elternteil stimmt weiter)
      const isRoot = cur.n === root, inner = cur.type === 2 || cur.type === 5, tableLeaf = cur.type === 13;
      let m = splitPoint(cur);
      let up, left, right;
      if (tableLeaf) { left = cur.cells.slice(0, m); right = cur.cells.slice(m); up = { key: left[left.length - 1].key, bytes: Uint8Array.from([0, 0, 0, 0, ...putVarint(left[left.length - 1].key)]) }; }
      else { left = cur.cells.slice(0, m); right = cur.cells.slice(m + 1); const mid = cur.cells[m]; up = { key: mid.key, bytes: inner ? mid.bytes : Uint8Array.from([0, 0, 0, 0, ...mid.bytes]) }; }
      const leftRight = inner ? cur.cells[m].child : 0;
      const L = newPage(); layout(L, cur.type, left, leftRight);
      up.child = L;
      if (isRoot) { // Wurzel behält ihre Nummer: rechte Hälfte auf eine zweite neue Seite, Wurzel wird Innenknoten
        const R = newPage(); layout(R, cur.type, right, cur.right);
        layout(cur.n, cur.type === 13 || cur.type === 5 ? 5 : 2, [up], R); return;
      }
      layout(cur.n, cur.type, right, cur.right);
      const par = path.pop();
      cur = { n: par.pg.n, type: par.pg.type, cells: [...par.pg.cells.slice(0, par.at), up, ...par.pg.cells.slice(par.at)], right: par.pg.right };
    }
  }
  function splitPoint(cur) { // nach Bytes mittig, beide Hälften müssen passen
    const sizes = cur.cells.map((c) => c.bytes.length + 2), total = sizes.reduce((a, b) => a + b, 0);
    let acc = 0, m = 0; while (m < sizes.length - 1 && acc + sizes[m] < total / 2) acc += sizes[m++];
    return Math.max(1, Math.min(m, cur.cells.length - (cur.type === 13 ? 1 : 2)));
  }

  /** Alle Zeilen einer Tabelle (rowid und Werte). */
  function scan(root, cb) { (function walk(n) { const pg = parse(n); for (const c of pg.cells) { if (pg.type === 5 || pg.type === 2) walk(c.child); if (pg.type === 13 || pg.type === 10 || pg.type === 2) cb(pg, c); } if (pg.type === 5 || pg.type === 2) walk(pg.right); })(root); }
  function tableRows(table) {
    const t = schema.find((s) => s.type === 'table' && s.name === table); if (!t) throw new Error(`Tabelle ${table} fehlt`);
    const out = [];
    scan(t.root, (pg, c) => { const p = c.bytes, [P0, l1] = getVarint(p, 0), [, l2] = getVarint(p, l1), P = Number(P0); const pay = localSize(P, true) === P ? p.subarray(l1 + l2, l1 + l2 + P) : fullPayloadFromCell(p, l1 + l2, P); out.push({ rowid: c.key, vals: readRecord(pay) }); });
    return out;
  }
  function fullPayloadFromCell(cellBytes, o, P) { const local = localSize(P, true), out = new Uint8Array(P); out.set(cellBytes.subarray(o, o + local)); let got = local, next = new DataView(cellBytes.buffer, cellBytes.byteOffset).getUint32(o + local), g = 0; while (got < P) { if (!next || g++ > nPages) throw new Error('Überlaufkette kaputt'); const q = page(next), take = Math.min(U - 4, P - got); out.set(q.subarray(4, 4 + take), got); got += take; next = dv(q).getUint32(0); } return out; }
  // Je Tabelle einmal einlesen: vorhandene rowids und Schlüssel der UNIQUE-Indizes (für schnelle Prüfung beim Einfügen)
  const states = new Map();
  const ukey = (key, cols) => JSON.stringify(key.map((v, i) => (typeof v === 'string' ? (cols[i].coll === 'nocase' ? v.replace(/[A-Z]/g, (c) => c.toLowerCase()) : cols[i].coll === 'rtrim' ? v.replace(/ +$/, '') : v) : v instanceof Uint8Array ? [...v] : typeof v === 'bigint' ? String(v) : v)));
  function stateOf(table, info) {
    if (states.has(table)) return states.get(table);
    const rows = tableRows(table), st = { max: rows.reduce((m, r) => Math.max(m, Number(r.rowid)), 0), rowids: new Set(rows.map((r) => Number(r.rowid))), uniq: new Map() };
    for (const ix of indexesOf(table)) if (ix.unique) st.uniq.set(ix.name, new Set(indexEntries(ix.root).map((e) => ukey(e.slice(0, ix.cols.length), ix.cols))));
    states.set(table, st); return st;
  }
  function indexEntries(root) { const out = []; scan(root, (pg, c) => out.push(c.key)); return out; }

  return {
    pageSize: ps, schema, checkWritable,
    columns: (table) => tableInfo(schema.find((s) => s.type === 'table' && s.name === table)?.sql || '').cols.map((c) => c.name),
    rows: (table) => { const t = schema.find((s) => s.type === 'table' && s.name === table), info = tableInfo(t.sql); return tableRows(table).map(({ rowid, vals }) => Object.fromEntries(info.cols.map((c, i) => [c.name, i === info.ipk && vals[i] == null ? rowid : vals[i] ?? (c.hasDef ? c.def : null)]))); },
    /**
     * Zeile einfügen (mit allen Indizes). Fehlende Spalten bekommen ihren DEFAULT oder NULL.
     * @returns {number} rowid
     */
    insert(table, obj) {
      const why = checkWritable(table); if (why.length) throw new Error('Kann nicht schreiben: ' + why.join(', '));
      const t = schema.find((s) => s.type === 'table' && s.name === table), info = tableInfo(t.sql);
      const known = new Set(info.cols.map((c) => c.name)); for (const k of Object.keys(obj)) if (!known.has(k)) throw new Error(`Spalte ${table}.${k} gibt es nicht`);
      const vals = info.cols.map((c) => (obj[c.name] !== undefined ? obj[c.name] : c.hasDef ? c.def : null));
      info.cols.forEach((c, i) => { if (c.hasDef && c.def === undefined && obj[c.name] === undefined) throw new Error(`Spalte ${table}.${c.name}: DEFAULT wird nicht unterstützt`); if (c.notNull && vals[i] == null && i !== info.ipk) throw new Error(`Spalte ${table}.${c.name} darf nicht leer sein`); });
      const st = stateOf(table, info);
      let rowid = info.ipk >= 0 && vals[info.ipk] != null ? vals[info.ipk] : null;
      if (rowid == null) rowid = st.max + 1;
      if (!Number.isSafeInteger(rowid)) throw new Error('rowid ungültig');
      if (st.rowids.has(rowid)) throw new Error(`${table}: rowid ${rowid} gibt es schon`);
      if (info.ipk >= 0) vals[info.ipk] = null; // rowid-Alias steht als NULL im Datensatz
      const rec = makeRecord(vals);
      if (rec.length > maxLocal(true)) throw new Error('Zeile zu groß (bräuchte Überlaufseiten)');
      const idx = indexesOf(table);
      for (const ix of idx) {
        const key = ix.cols.map((c) => (c.col === info.ipk ? rowid : vals[c.col]));
        const krec = makeRecord([...key, rowid]); if (krec.length > maxLocal(false)) throw new Error(`Index ${ix.name}: Schlüssel zu groß`);
        if (ix.unique && !key.some((v) => v == null) && st.uniq.get(ix.name).has(ukey(key, ix.cols))) throw new Error(`${table}: Eintrag verletzt ${ix.name} (gibt es schon)`);
      }
      st.rowids.add(rowid); st.max = Math.max(st.max, rowid);
      for (const ix of idx) if (ix.unique) st.uniq.get(ix.name).add(ukey(ix.cols.map((c) => (c.col === info.ipk ? rowid : vals[c.col])), ix.cols));
      insertCell(t.root, { bytes: Uint8Array.from([...putVarint(rec.length), ...putVarint(rowid), ...rec]), key: rowid }, rowid, (a, b) => (a < b ? -1 : a > b ? 1 : 0));
      for (const ix of idx) {
        const key = [...ix.cols.map((c) => (c.col === info.ipk ? rowid : vals[c.col])), rowid], krec = makeRecord(key), cols = [...ix.cols, { coll: 'binary', desc: false }];
        insertCell(ix.root, { bytes: Uint8Array.from([...putVarint(krec.length), ...krec]), key }, key, (a, b) => keyCmp(a, b, cols));
      }
      return rowid;
    },
    /**
     * Prüft jeden Index der Tabelle gegen ihre Zeilen (gleiche Einträge, richtige Reihenfolge). Liefert Fehlertexte.
     */
    checkIndexes(table) {
      const errs = [], t = schema.find((s) => s.type === 'table' && s.name === table), info = tableInfo(t.sql), rows = tableRows(table);
      for (let i = 1; i < rows.length; i++) if (!(rows[i].rowid > rows[i - 1].rowid)) errs.push(`${table}: rowid-Reihenfolge kaputt`);
      for (const ix of indexesOf(table)) {
        if (!ix.cols) { errs.push(`Index ${ix.name} unbekannt`); continue; }
        const cols = [...ix.cols, { coll: 'binary', desc: false }];
        const want = rows.map((r) => [...ix.cols.map((c) => (c.col === info.ipk ? r.rowid : r.vals[c.col] ?? (info.cols[c.col].hasDef ? info.cols[c.col].def : null))), r.rowid]).sort((a, b) => keyCmp(a, b, cols));
        const got = indexEntries(ix.root);
        if (got.length !== want.length) { errs.push(`Index ${ix.name}: ${got.length} statt ${want.length} Einträge`); continue; }
        for (let i = 0; i < got.length; i++) if (keyCmp(got[i], want[i], cols)) { errs.push(`Index ${ix.name}: Eintrag ${i + 1} passt nicht`); break; }
      }
      return errs;
    },
    /** Fertige Datei. Seitenzahl, Änderungszähler und version-valid-for werden gesetzt, sobald etwas geändert wurde. */
    finish() {
      const out = new Uint8Array(nPages * ps); out.set(src.subarray(0, Math.min(src.length, out.length)));
      for (const [n, p] of pages) if (touched.has(n)) out.set(p, (n - 1) * ps);
      if (touched.size) { const d = new DataView(out.buffer); const c = (d.getUint32(24) + 1) >>> 0; d.setUint32(24, c); d.setUint32(92, c); d.setUint32(28, nPages); }
      return out;
    },
    /** Welche Seiten geändert oder neu sind (1-basiert). */
    touched: () => [...touched].sort((a, b) => a - b),
  };
}
