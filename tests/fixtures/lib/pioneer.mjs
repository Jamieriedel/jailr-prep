// Schreibt einen minimalen rekordbox-USB-Export (export.pdb + ANLZ0000.DAT/.EXT) für Tests.
// Aufbau nach der offenen Formatbeschreibung von Deep Symmetry (djl-analysis.deepsymmetry.org)
// und so, wie JAILR Prep ihn liest. Kein Code aus rekordbox, crate-digger oder anderen Projekten.
// Bewusst klein: eine Seite pro Tabelle, höchstens 16 Zeilen pro Tabelle.

const PAGE = 4096;

/** DeviceSQL-String: kurz ASCII, sonst lang als UTF-16LE. */
export function dsString(s) {
  s = String(s);
  if (/^[\x20-\x7e]*$/.test(s) && s.length <= 126) {
    const b = Buffer.alloc(1 + s.length); b[0] = ((s.length + 1) << 1) | 1; b.write(s, 1, 'latin1'); return b;
  }
  const body = Buffer.from(s, 'utf16le'), b = Buffer.alloc(4 + body.length);
  b[0] = 0x90; b.writeUInt16LE(body.length + 4, 1); b[3] = 0; body.copy(b, 4); return b;
}

/** Zeile aus festem Kopf plus Strings. strs: [{at: Offset der Zeigerstelle, size: 1|2, s: String}] */
function row(headLen, fill, strs = []) {
  const head = Buffer.alloc(headLen); fill(head);
  const parts = [head]; let off = headLen;
  for (const x of strs) {
    if (x.size === 1) head[x.at] = off; else head.writeUInt16LE(off, x.at);
    const b = dsString(x.s); parts.push(b); off += b.length;
  }
  const r = Buffer.concat(parts);
  return r.length % 4 ? Buffer.concat([r, Buffer.alloc(4 - (r.length % 4))]) : r;
}

function page(index, type, rows) {
  if (rows.length > 16) throw new Error('Fixture-PDB: höchstens 16 Zeilen pro Tabelle');
  const p = Buffer.alloc(PAGE);
  p.writeUInt32LE(index, 4); p.writeUInt32LE(type, 8); p.writeUInt32LE(0, 12); // next page: keine
  p[0x18] = rows.length; p[0x1b] = 0x34; p.writeUInt16LE(0, 0x22);
  let heap = 0x28, pres = 0;
  const base = PAGE; // Zeilengruppe 0 am Seitenende
  rows.forEach((r, i) => {
    if (heap + r.length > base - 0x24) throw new Error('Fixture-PDB: Seite voll');
    r.copy(p, heap); p.writeUInt16LE(heap - 0x28, base - 6 - 2 * i); heap += r.length; pres |= 1 << i;
  });
  p.writeUInt16LE(pres, base - 4);
  return p;
}

/**
 * @param {{tracks: Array<{id:number,title:string,artist:string,album?:string,genre?:string,key?:string,bpm:number,dur:number,size:number,sr:number,bitrate:number,rating?:number,comment?:string,path:string,anlz:string,artworkId?:number}>,
 *          playlists: Array<{id:number,parent:number,name:string,folder?:boolean,sort?:number,tracks?:number[]}>,
 *          artwork?: Array<{id:number,path:string}>}} lib
 */
export function buildPdb(lib) {
  const ids = (list) => { const m = new Map(); for (const v of list) if (v && !m.has(v)) m.set(v, m.size + 1); return m; };
  const artists = ids(lib.tracks.map((t) => t.artist)), albums = ids(lib.tracks.map((t) => t.album)), genres = ids(lib.tracks.map((t) => t.genre)), keys = ids(lib.tracks.map((t) => t.key));
  const tables = [];
  tables.push([0, lib.tracks.map((t) => {
    const strs = Array.from({ length: 21 }, (_, i) => ({ at: 0x5e + 2 * i, size: 2, s: '' }));
    strs[14].s = t.anlz; strs[16].s = t.comment || ''; strs[17].s = t.title; strs[19].s = t.path.split('/').pop(); strs[20].s = t.path;
    return row(0x88, (h) => {
      h.writeUInt16LE(0x24, 0); h.writeUInt32LE(t.sr, 0x08); h.writeUInt32LE(t.size, 0x10); h.writeUInt32LE(t.artworkId || 0, 0x1c);
      h.writeUInt32LE(keys.get(t.key) || 0, 0x20); h.writeUInt32LE(t.bitrate, 0x30); h.writeUInt32LE(Math.round(t.bpm * 100), 0x38);
      h.writeUInt32LE(genres.get(t.genre) || 0, 0x3c); h.writeUInt32LE(albums.get(t.album) || 0, 0x40); h.writeUInt32LE(artists.get(t.artist) || 0, 0x44);
      h.writeUInt32LE(t.id, 0x48); h.writeUInt16LE(Math.round(t.dur), 0x54); h[0x59] = t.rating || 0;
    }, strs);
  })]);
  tables.push([1, [...genres].map(([name, id]) => Buffer.concat([row(4, (h) => h.writeUInt32LE(id, 0)), dsString(name)]))]);
  tables.push([2, [...artists].map(([name, id]) => row(10, (h) => { h.writeUInt16LE(0x60, 0); h.writeUInt32LE(id, 4); h[8] = 3; }, [{ at: 9, size: 1, s: name }]))]);
  tables.push([3, [...albums].map(([name, id]) => row(0x16, (h) => { h.writeUInt16LE(0x80, 0); h.writeUInt32LE(id, 12); }, [{ at: 0x15, size: 1, s: name }]))]);
  tables.push([5, [...keys].map(([name, id]) => Buffer.concat([row(8, (h) => { h.writeUInt32LE(id, 0); h.writeUInt32LE(id, 4); }), dsString(name)]))]);
  tables.push([7, lib.playlists.map((p, i) => Buffer.concat([row(20, (h) => { h.writeUInt32LE(p.parent, 0); h.writeUInt32LE(p.sort ?? i, 8); h.writeUInt32LE(p.id, 12); h.writeUInt32LE(p.folder ? 1 : 0, 16); }), dsString(p.name)]))]);
  const entries = []; for (const p of lib.playlists) (p.tracks || []).forEach((tid, i) => entries.push({ idx: i + 1, tid, pl: p.id }));
  tables.push([8, entries.map((e) => row(12, (h) => { h.writeUInt32LE(e.idx, 0); h.writeUInt32LE(e.tid, 4); h.writeUInt32LE(e.pl, 8); }))]);
  tables.push([13, (lib.artwork || []).map((a) => Buffer.concat([row(4, (h) => h.writeUInt32LE(a.id, 0)), dsString(a.path)]))]);
  // Kopf: Seite 0
  const head = Buffer.alloc(PAGE);
  head.writeUInt32LE(0, 0); head.writeUInt32LE(PAGE, 4); head.writeUInt32LE(tables.length, 8); head.writeUInt32LE(tables.length + 1, 12); head.writeUInt32LE(1, 20);
  const pages = [head];
  tables.forEach(([type, rows], i) => {
    const pi = i + 1, o = 0x1c + i * 16;
    head.writeUInt32LE(type, o); head.writeUInt32LE(tables.length + 1, o + 4); head.writeUInt32LE(pi, o + 8); head.writeUInt32LE(pi, o + 12);
    pages.push(page(pi, type, rows));
  });
  return Buffer.concat(pages);
}

// ---------- ANLZ (Big Endian) ----------
function section(tag, headLen, headFill, body) {
  const h = Buffer.alloc(headLen); h.write(tag, 0, 'latin1'); h.writeUInt32BE(headLen, 4); h.writeUInt32BE(headLen + body.length, 8); headFill(h);
  return Buffer.concat([h, body]);
}
function anlzFile(sections) {
  const body = Buffer.concat(sections), h = Buffer.alloc(0x1c);
  h.write('PMAI', 0, 'latin1'); h.writeUInt32BE(0x1c, 4); h.writeUInt32BE(0x1c + body.length, 8);
  return Buffer.concat([h, body]);
}

/**
 * ANLZ0000.DAT: Beatgrid (PQTZ), Cues (PCOB hot + memory), Vorschau-Waveform (PWAV).
 * @param {{beats: Array<{n:number,bpm:number,t:number}>, cues?: Array<{hot:number,start:number,end?:number,status?:number}>, preview?: number[]}} a  hot: 1–8, 0 = Memory Cue;
 *        status: 1 = normal (Standard), 4 = Active Loop
 */
export function buildAnlzDat(a) {
  const qb = Buffer.alloc(a.beats.length * 8);
  a.beats.forEach((b, i) => { qb.writeUInt16BE(b.n, i * 8); qb.writeUInt16BE(Math.round(b.bpm * 100), i * 8 + 2); qb.writeUInt32BE(Math.round(b.t * 1000), i * 8 + 4); });
  const pqtz = section('PQTZ', 24, (h) => { h.writeUInt32BE(0x80000, 16); h.writeUInt32BE(a.beats.length, 20); }, qb);
  const pcpt = (c) => {
    const e = Buffer.alloc(0x38); e.write('PCPT', 0, 'latin1'); e.writeUInt32BE(0x1c, 4); e.writeUInt32BE(0x38, 8);
    e.writeUInt32BE(c.hot || 0, 12); e.writeUInt32BE(c.status ?? 1, 16); e[28] = c.end != null ? 2 : 1; e.writeUInt32BE(Math.round(c.start * 1000), 32);
    e.writeUInt32BE(c.end != null ? Math.round(c.end * 1000) : 0xffffffff, 36); return e;
  };
  const cues = a.cues || [];
  const pcob = (hot) => { const list = cues.filter((c) => (hot ? c.hot > 0 : !c.hot)); return section('PCOB', 24, (h) => { h.writeUInt32BE(hot ? 1 : 0, 12); h.writeUInt16BE(list.length, 18); h.writeUInt32BE(0xffffffff, 20); }, Buffer.concat(list.map(pcpt))); };
  const pv = Buffer.from((a.preview || Array.from({ length: 400 }, (_, i) => 10 + (i % 7))).map((v) => v & 0x1f));
  const pwav = section('PWAV', 20, (h) => { h.writeUInt32BE(pv.length, 12); h.writeUInt32BE(0x10000, 16); }, pv);
  return anlzFile([pqtz, pcob(true), pcob(false), pwav]);
}

/** ANLZ0000.EXT: erweiterte Cues (PCO2), optional mit Namen (Kommentar, UTF-16BE mit Null am Ende). */
export function buildAnlzExt(a) {
  const cues = a.cues || [];
  const pcp2 = (c) => {
    const nm = c.name ? Buffer.concat([Buffer.from(c.name, 'utf16le').swap16(), Buffer.alloc(2)]) : Buffer.alloc(0);
    const len = c.name ? 0x2c + nm.length + 4 : 0x30;
    const e = Buffer.alloc(len); e.write('PCP2', 0, 'latin1'); e.writeUInt32BE(0x10, 4); e.writeUInt32BE(len, 8);
    e.writeUInt32BE(c.hot || 0, 12); e[16] = c.end != null ? 2 : 1; e.writeUInt32BE(Math.round(c.start * 1000), 20);
    e.writeUInt32BE(c.end != null ? Math.round(c.end * 1000) : 0xffffffff, 24);
    if (c.name) { e.writeUInt32BE(nm.length, 40); nm.copy(e, 44); }
    return e;
  };
  const pco2 = (hot) => { const list = cues.filter((c) => (hot ? c.hot > 0 : !c.hot)); return section('PCO2', 20, (h) => { h.writeUInt32BE(hot ? 1 : 0, 12); h.writeUInt16BE(list.length, 16); }, Buffer.concat(list.map(pcp2))); };
  return anlzFile([pco2(true), pco2(false)]);
}
