// Cue-Listen in rekordbox-Analyse-Dateien (ANLZ0000.DAT / .EXT) lesen und neu schreiben. Eigener Code nach der offenen
// Doku von Deep Symmetry (crate-digger, rekordbox_anlz.ksy). Kein DOM.
//
// Geändert werden nur die Abschnitte PCOB (DAT: Cues ohne Namen) und PCO2 (EXT: Cues mit Namen und Farbe). Alle anderen
// Abschnitte (Beatgrid, Waveforms, Pfad …) bleiben Byte für Byte gleich, ebenso jede Cue, die bleibt (ihre Bytes werden
// kopiert, nur die Reihenfolge-Felder der Memory-Liste werden neu gezählt). Neue Einträge übernehmen die unbekannten Bytes
// von einem vorhandenen Eintrag derselben Datei; gibt es keinen, gelten die Werte aus der Doku („scheint immer …“).
// Unsicher laut Doku und deshalb auf echter Hardware zu prüfen: order_first/order_last, color_code.

const u8 = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const dvOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Abschnitte einer ANLZ-Datei: [{tag, off, lh, lt}]. Wirft bei fremdem oder kaputtem Aufbau. */
export function anlzSections(buf) {
  const b = u8(buf), dv = dvOf(b);
  if (b.length < 28 || tag(b, 0) !== 'PMAI') throw new Error('keine ANLZ-Datei');
  if (dv.getUint32(8) !== b.length) throw new Error('ANLZ-Länge stimmt nicht');
  const out = []; let p = dv.getUint32(4), g = 0;
  while (p < b.length) {
    if (p + 12 > b.length || g++ > 1000) throw new Error('ANLZ-Abschnitt abgeschnitten');
    const lh = dv.getUint32(p + 4), lt = dv.getUint32(p + 8);
    if (lt < 12 || lh > lt || p + lt > b.length) throw new Error('ANLZ-Abschnitt kaputt');
    out.push({ tag: tag(b, p), off: p, lh, lt }); p += lt;
  }
  return out;
}

/** Ein Eintrag als Objekt. hot: 0 = Memory, 1–8 = A–H. Zeiten in ms (rekordbox-Zeit). */
function readEntry(b, q, ext) {
  const dv = dvOf(b), len = dv.getUint32(q + 8);
  if (!ext) {
    const ty = b[q + 0x1c], lt = dv.getUint32(q + 0x24);
    return { hot: dv.getUint32(q + 0x0c), status: dv.getUint32(q + 0x10), loop: ty === 2, start: dv.getUint32(q + 0x20), end: ty === 2 && lt !== 0xffffffff ? lt : null, name: '', len };
  }
  const ty = b[q + 0x10], lt = dv.getUint32(q + 0x18), e = { hot: dv.getUint32(q + 0x0c), loop: ty === 2, start: dv.getUint32(q + 0x14), end: ty === 2 && lt !== 0xffffffff ? lt : null, name: '', rgb: null, len };
  if (len > 0x2b) {
    const n = dv.getUint32(q + 0x28); let s = '';
    for (let i = 0; i + 1 < n && 0x2d + i < len; i += 2) { const c = dv.getUint16(q + 0x2c + i); if (!c) break; s += String.fromCharCode(c); }
    e.name = s; const c = q + 0x2c + n; if (0x2c + n + 4 <= len) e.rgb = [b[c + 1], b[c + 2], b[c + 3]];
  }
  return e;
}

/** Alle Cue-Listen: [{tag:'PCOB'|'PCO2', hot:bool, off, entries:[{…, raw}]}]. */
export function readCueLists(buf) {
  const b = u8(buf), dv = dvOf(b), lists = [];
  for (const s of anlzSections(b)) {
    if (s.tag !== 'PCOB' && s.tag !== 'PCO2') continue;
    const ext = s.tag === 'PCO2', n = dv.getUint16(s.off + (ext ? 16 : 18)), ent = [], mg = ext ? 'PCP2' : 'PCPT';
    let q = s.off + s.lh;
    for (let i = 0; i < n; i++) {
      if (q + 12 > s.off + s.lt || tag(b, q) !== mg) throw new Error(`${s.tag}: Eintrag ${i + 1} kaputt`);
      const len = dv.getUint32(q + 8); if (len < (ext ? 0x1c : 0x28) || q + len > s.off + s.lt) throw new Error(`${s.tag}: Eintrag ${i + 1} kaputt`);
      ent.push({ ...readEntry(b, q, ext), raw: b.slice(q, q + len) }); q += len;
    }
    lists.push({ tag: s.tag, hot: dv.getUint32(s.off + 12) === 1, off: s.off, entries: ent });
  }
  return lists;
}

const utf16 = (s) => { const o = new Uint8Array(s.length * 2 + 2); for (let i = 0; i < s.length; i++) { o[2 * i] = s.charCodeAt(i) >> 8; o[2 * i + 1] = s.charCodeAt(i) & 255; } return o; };

function newPcpt(c, tpl) {
  const e = new Uint8Array(0x38), dv = dvOf(e);
  if (tpl && tpl.length === 0x38) e.set(tpl); else { dv.setUint32(0x14, 0x10000); e[0x1e] = 0x03; e[0x1f] = 0xe8; }
  e.set([0x50, 0x43, 0x50, 0x54]); dv.setUint32(4, 0x1c); dv.setUint32(8, 0x38);
  dv.setUint32(0x0c, c.hot); dv.setUint32(0x10, c.status ?? 1); dv.setUint16(0x18, 0xffff); dv.setUint16(0x1a, 0xffff);
  e[0x1c] = c.loop ? 2 : 1; dv.setUint32(0x20, c.start); dv.setUint32(0x24, c.loop ? c.end : 0xffffffff);
  return e;
}
function newPcp2(c, tpl) {
  const nm = utf16(c.name || ''), len = 0x2c + nm.length + 4, e = new Uint8Array(len), dv = dvOf(e);
  if (tpl && tpl.length >= 0x28) { e.set(tpl.subarray(0x11, 0x14), 0x11); e.set(tpl.subarray(0x1d, 0x24), 0x1d); } else { e[0x12] = 0x03; e[0x13] = 0xe8; }
  e.set([0x50, 0x43, 0x50, 0x32]); dv.setUint32(4, 0x10); dv.setUint32(8, len);
  dv.setUint32(0x0c, c.hot); e[0x10] = c.loop ? 2 : 1; dv.setUint32(0x14, c.start); dv.setUint32(0x18, c.loop ? c.end : 0xffffffff);
  e[0x1c] = 0; if (c.loop && c.beats) { dv.setUint16(0x24, c.beats); dv.setUint16(0x26, 1); }
  dv.setUint32(0x28, nm.length); e.set(nm, 0x2c);
  if (c.rgb) { e[0x2c + nm.length] = 0; e.set(c.rgb, 0x2d + nm.length); }
  return e;
}

/**
 * Cue-Listen einer ANLZ-Datei ändern.
 * @param buf    ArrayBuffer/Uint8Array der Datei
 * @param edit   {remove(entry, list) → bool, add: [{hot, loop, start, end, name, rgb, beats, status}]}
 * @returns {buf: Uint8Array, removed: [entry], added: [cue], expect: [[cue]]} – added nur Cues mit passender Liste, expect = Inhalt jeder Liste danach (für checkCueEdit)
 */
export function editCues(buf, edit) {
  const b = u8(buf), secs = anlzSections(b), lists = readCueLists(b), dvB = dvOf(b);
  const tplOf = (t, hot) => { const l = lists.find((x) => x.tag === t && x.hot === hot && x.entries.length) || lists.find((x) => x.tag === t && x.entries.length); return l ? l.entries[0].raw : null; };
  const removed = [], added = [], parts = [], expect = []; let last = 0;
  for (const s of secs) {
    if (s.tag !== 'PCOB' && s.tag !== 'PCO2') continue;
    const L = lists.find((x) => x.off === s.off), ext = s.tag === 'PCO2';
    const keep = L.entries.filter((e) => { const r = edit.remove ? edit.remove(e, L) : false; if (r) removed.push({ ...e, tag: s.tag }); return !r; });
    const add = (edit.add || []).filter((c) => (c.hot > 0) === L.hot);
    if (keep.length === L.entries.length && !add.length) { expect.push(L.entries); continue; } // Liste unverändert: Bytes bleiben, wie sie sind
    let rows = [...keep.map((e) => ({ e, raw: e.raw })), ...add.map((c) => ({ e: { ...c }, raw: ext ? newPcp2(c, tplOf('PCO2', L.hot)) : newPcpt(c, tplOf('PCOB', L.hot)) }))];
    added.push(...add.map((c) => ({ ...c, tag: s.tag })));
    rows.sort((x, y) => (L.hot ? x.e.hot - y.e.hot : 0) || x.e.start - y.e.start);
    if (!ext && !L.hot) rows = rows.map(({ e, raw }, i) => { const r = raw.slice(); const d = dvOf(r); d.setUint16(0x18, i === 0 ? 0xffff : i - 1); d.setUint16(0x1a, i === rows.length - 1 ? 0xffff : i + 1); return { e, raw: r }; });
    expect.push(rows.map((r) => r.e));
    const head = b.slice(s.off, s.off + s.lh), hd = dvOf(head), body = rows.reduce((n, r) => n + r.raw.length, 0);
    hd.setUint32(8, s.lh + body); hd.setUint16(ext ? 16 : 18, rows.length);
    parts.push(b.subarray(last, s.off), head, ...rows.map((r) => r.raw)); last = s.off + s.lt;
  }
  parts.push(b.subarray(last));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  dvOf(out).setUint32(8, out.length);
  if (dvB.getUint32(4) !== dvOf(out).getUint32(4)) throw new Error('Kopf verändert');
  return { buf: out, removed, added, expect };
}

/** Prüft nach dem Schreiben: Nicht-Cue-Abschnitte gleich, Cue-Listen genau wie erwartet. Gibt Fehlertexte zurück (leer = gut). */
export function checkCueEdit(before, after, expectLists) {
  const e = [], sa = anlzSections(before).filter((s) => s.tag !== 'PCOB' && s.tag !== 'PCO2'), sb = anlzSections(after).filter((s) => s.tag !== 'PCOB' && s.tag !== 'PCO2');
  const A = u8(before), B = u8(after);
  if (sa.length !== sb.length) e.push('Abschnitte fehlen');
  else sa.forEach((s, i) => { const t = sb[i]; if (s.tag !== t.tag || s.lt !== t.lt || A.subarray(s.off, s.off + s.lt).some((v, j) => v !== B[t.off + j])) e.push(`${s.tag} verändert`); });
  const key = (x, ext) => `${x.hot}|${x.loop ? 1 : 0}|${x.start}|${x.loop ? x.end : ''}|${ext ? x.name || '' : ''}`, got = readCueLists(after);
  if (expectLists) {
    if (got.length !== expectLists.length) e.push('Cue-Listen fehlen');
    else got.forEach((l, i) => { const x = l.tag === 'PCO2', a = l.entries.map((c) => key(c, x)).sort().join(';'), b = expectLists[i].map((c) => key(c, x)).sort().join(';'); if (a !== b) e.push(`${l.tag} ${l.hot ? 'Hot Cues' : 'Memory'} anders als geplant`); });
  }
  return e;
}
