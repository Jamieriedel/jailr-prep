// Kleiner SQLite-Leser (nur lesen, nur Tabellen): Kopf, sqlite_master, Tabellen-B-Bäume, Datensätze, Überlaufseiten. Kein DOM.
// Eigene Implementierung nach der offiziellen Dateiformat-Beschreibung (sqlite.org/fileformat2.html, Public Domain).
// Dient zum Lesen der OneLibrary (exportLibrary.db) und als unabhängige Gegenprobe beim Rücklesen.

const dec = new TextDecoder();

function varint(u, o) { // → [Wert, Länge]
  let v = 0n;
  for (let i = 0; i < 8; i++) { const b = u[o + i]; v = (v << 7n) | BigInt(b & 0x7f); if (!(b & 0x80)) return [v, i + 1]; }
  return [(v << 8n) | BigInt(u[o + 8]), 9];
}
const num = (v) => (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v);

function columnsOf(sql) { // Spaltennamen aus CREATE TABLE, und welche INTEGER PRIMARY KEY (= rowid) ist
  const a = sql.indexOf('('), b = sql.lastIndexOf(')'); if (a < 0 || b < a) return { cols: [], ipk: -1 };
  const parts = []; let d = 0, cur = '';
  for (const ch of sql.slice(a + 1, b)) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  const cols = []; let ipk = -1;
  for (const p of parts) {
    const t = p.trim(); if (!t || /^(constraint|primary\s+key|unique|check|foreign\s+key)\b/i.test(t)) continue;
    const m = t.match(/^("([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))\s*(.*)$/s); const name = m[2] || m[3] || m[4] || m[5], rest = m[6] || '';
    if (/^integer\b/i.test(rest) && /primary\s+key/i.test(rest) && !/desc/i.test(rest)) ipk = cols.length;
    cols.push(name);
  }
  return { cols, ipk };
}

/**
 * Öffnet eine SQLite-Datei im Speicher.
 * @param {ArrayBuffer|Uint8Array} buf
 * @returns {{tables: string[], columns(name:string): string[], rows(name:string): object[], pageSize:number, reserve:number}}
 */
export function openSqlite(buf) {
  const u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (dec.decode(u.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Keine SQLite-Datei');
  let ps = dv.getUint16(16); if (ps === 1) ps = 65536;
  const reserve = u[20], U = ps - reserve, enc = dv.getUint32(56);
  if (enc > 1) throw new Error('Nur UTF-8-Datenbanken werden gelesen');
  const nPages = u.length / ps;
  const page = (n) => { if (n < 1 || n > nPages) throw new Error(`Seite ${n} fehlt`); return (n - 1) * ps; };

  function payload(o, P) { // o = Beginn der Nutzdaten in der Zelle, P = Länge
    const X = U - 35; if (P <= X) return u.subarray(o, o + P);
    const M = Math.floor(((U - 12) * 32) / 255) - 23, K = M + ((P - M) % (U - 4)), local = K <= X ? K : M;
    const out = new Uint8Array(P); out.set(u.subarray(o, o + local)); let got = local, next = dv.getUint32(o + local), guard = 0;
    while (got < P) { if (!next || guard++ > nPages) throw new Error('Überlaufkette kaputt'); const po = page(next), take = Math.min(U - 4, P - got); out.set(u.subarray(po + 4, po + 4 + take), got); got += take; next = dv.getUint32(po); }
    return out;
  }
  function record(p) {
    let [hs, l] = varint(p, 0); hs = Number(hs); let o = l, d = hs; const vals = [];
    while (o < hs) {
      const [st0, n] = varint(p, o); o += n; const st = Number(st0); let v = null;
      if (st >= 1 && st <= 6) { const len = [0, 1, 2, 3, 4, 6, 8][st]; let x = 0n; for (let i = 0; i < len; i++) x = (x << 8n) | BigInt(p[d + i]); if (p[d] & 0x80) x -= 1n << BigInt(len * 8); v = num(x); d += len; }
      else if (st === 7) { v = new DataView(p.buffer, p.byteOffset + d, 8).getFloat64(0); d += 8; }
      else if (st === 8) v = 0; else if (st === 9) v = 1;
      else if (st >= 12) { const len = (st - (st & 1 ? 13 : 12)) / 2; const b = p.subarray(d, d + len); v = st & 1 ? dec.decode(b) : b.slice(); d += len; }
      vals.push(v);
    }
    return vals;
  }
  function walk(root, cb) { // alle Zeilen eines Tabellen-B-Baums in rowid-Reihenfolge
    const seen = new Set(), stack = [root];
    const visit = (n) => {
      if (seen.has(n)) throw new Error('Schleife im B-Baum'); seen.add(n);
      const po = page(n), h = n === 1 ? po + 100 : po, type = u[h], cells = dv.getUint16(h + 3), hdr = type === 5 ? 12 : 8;
      for (let i = 0; i < cells; i++) {
        const c = po + dv.getUint16(h + hdr + 2 * i);
        if (type === 13) { const [P, a] = varint(u, c), [rid, b] = varint(u, c + a); cb(num(rid), record(payload(c + a + b, Number(P)))); }
        else if (type === 5) visit(dv.getUint32(c));
        else throw new Error(`Seite ${n}: kein Tabellen-B-Baum (${type})`);
      }
      if (type === 5) visit(dv.getUint32(h + 8));
    };
    visit(stack[0]);
  }
  const master = []; walk(1, (rid, v) => master.push({ type: v[0], name: v[1], tbl: v[2], root: v[3], sql: v[4] }));
  const T = new Map(); for (const m of master) if (m.type === 'table' && m.root) T.set(m.name, { root: m.root, ...columnsOf(m.sql || '') });
  const tab = (name) => { const t = T.get(name); if (!t) throw new Error(`Tabelle ${name} fehlt`); return t; };
  return {
    pageSize: ps, reserve, tables: [...T.keys()],
    columns: (name) => tab(name).cols.slice(),
    rows(name) {
      const t = tab(name), out = [];
      walk(t.root, (rid, v) => { const o = {}; t.cols.forEach((c, i) => { o[c] = i === t.ipk && v[i] == null ? rid : v[i] ?? null; }); out.push(o); });
      return out;
    },
  };
}
