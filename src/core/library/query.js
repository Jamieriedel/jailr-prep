// Suche, Smart Playlists und Duplikate für die Library (Stufe 2). Kein DOM, läuft in Browser, Worker und Node.
//
// Eine Suche ist eine Zeile wie im Suchfeld: `techno #warmup bpm:122-126 energie:3-5 -remix`.
// Alle Teile müssen passen. Eine Smart Playlist ist nichts anderes als eine gespeicherte Suche.
//
//   wort            Titel, Artist, Album, Genre, Key, Tags oder Notiz enthalten das Wort
//   "zwei wörter"   genau diese Wortfolge
//   -wort           darf nicht vorkommen (geht vor jedem Teil, auch -#tag, -farbe:rot)
//   #tag            hat diesen Tag
//   bpm:128         126,5 … 129,5 (±1,5)       bpm:120-128   bpm:>125   bpm:<100
//   key:8A          Camelot-Key, mehrere mit Komma: key:8A,9A
//   energie:4       genau 4 Sterne               energie:3-5   energie:>3
//   farbe:rot       Track-Farbe (pink, rot, orange, gelb, grün, aqua, blau, lila)
//   ist:doppelt     Titel und Artist kommen mehrfach vor
//   ist:analysiert, ist:offen, ist:notiz, ist:tags, ist:farbe
//
// Der Track kommt als einfaches Objekt herein (die App baut es aus ihrem eigenen Track):
//   {title, artist, album, genre, cam, keyName, bpm, energy, tags:[], note, color, analyzed, dup}

/** Track-Farben wie in rekordbox (Reihenfolge und Werte des XML-Attributs `Colour`). */
export const COLORS = [
  { id: 'pink', name: 'Pink', hex: '0xFF007F', css: '#ff3d9a' },
  { id: 'rot', name: 'Rot', hex: '0xFF0000', css: '#ff4a4a' },
  { id: 'orange', name: 'Orange', hex: '0xFFA500', css: '#ff9f1a' },
  { id: 'gelb', name: 'Gelb', hex: '0xFFFF00', css: '#f2e14b' },
  { id: 'grün', name: 'Grün', hex: '0x00FF00', css: '#3fd46a' },
  { id: 'aqua', name: 'Aqua', hex: '0x25FDE9', css: '#2fe0d2' },
  { id: 'blau', name: 'Blau', hex: '0x0000FF', css: '#4d7bff' },
  { id: 'lila', name: 'Lila', hex: '0x660099', css: '#a35cff' },
];
const COLOR_ALIAS = { gruen: 'grün', green: 'grün', red: 'rot', yellow: 'gelb', blue: 'blau', purple: 'lila', violett: 'lila' };

/** Index der Farbe zum XML-Wert `Colour` (Groß/Klein egal), sonst -1. */
export const colorFromHex = (hex) => COLORS.findIndex((c) => c.hex.toLowerCase() === String(hex || '').toLowerCase());

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Tags säubern: kleingeschrieben, ohne #, ohne Leerzeichen am Rand, höchstens 20 Stück à 30 Zeichen, keine doppelten. */
export function cleanTags(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : String(list || '').split(/[,\n]/)) {
    const t = String(x).trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase().slice(0, 30);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}

const range = (v, opt = {}) => {
  const s = String(v).replace(',', '.');
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/))) return { lo: +m[1], hi: +m[2] };
  const step = opt.int ? 1 : 1e-9;
  if ((m = s.match(/^>(=?)(\d+(?:\.\d+)?)$/))) return { lo: +m[2] + (m[1] ? 0 : step), hi: Infinity };
  if ((m = s.match(/^<(=?)(\d+(?:\.\d+)?)$/))) return { lo: -Infinity, hi: +m[2] - (m[1] ? 0 : step) };
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return { lo: +m[1] - (opt.tol || 0), hi: +m[1] + (opt.tol || 0) };
  return null;
};

/**
 * Suchzeile zerlegen.
 * @returns {{parts:Array<{not:boolean,k:string,v:any}>, errors:string[]}}
 */
export function parseQuery(q) {
  const parts = [], errors = [];
  const re = /(-?)(?:"([^"]*)"|(\S+))/g;
  let m;
  while ((m = re.exec(String(q || '')))) {
    const not = m[1] === '-', raw = m[2] != null ? m[2] : m[3];
    if (m[2] != null) { if (raw.trim()) parts.push({ not, k: 'text', v: fold(raw.trim()) }); continue; }
    if (!raw) continue;
    if (raw.startsWith('#') && raw.length > 1) { parts.push({ not, k: 'tag', v: cleanTags([raw])[0] }); continue; }
    const kv = raw.match(/^([a-zäöü]+):(.+)$/i);
    if (kv) {
      const key = fold(kv[1]), val = kv[2];
      if (key === 'bpm') { const r = range(val, { tol: 1.5 }); if (r) { parts.push({ not, k: 'bpm', v: r }); continue; } errors.push(`bpm:${val} verstehe ich nicht`); continue; }
      if (key === 'energie' || key === 'energy' || key === 'e') { const r = range(val, { int: true }); if (r) { parts.push({ not, k: 'energy', v: r }); continue; } errors.push(`energie:${val} verstehe ich nicht`); continue; }
      if (key === 'key' || key === 'tonart') { const ks = val.split(',').map((x) => x.trim().toUpperCase()).filter((x) => /^(1[0-2]|[1-9])[AB]$/.test(x)); if (ks.length) { parts.push({ not, k: 'key', v: ks }); continue; } errors.push(`key:${val}: Camelot wie 8A erwartet`); continue; }
      if (key === 'farbe' || key === 'color' || key === 'colour') {
        const c = fold(val), id = COLOR_ALIAS[c] || c, i = COLORS.findIndex((x) => fold(x.id) === fold(id));
        if (i >= 0) { parts.push({ not, k: 'color', v: i }); continue; }
        errors.push(`farbe:${val}: ${COLORS.map((x) => x.id).join(', ')}`); continue;
      }
      if (key === 'ist' || key === 'is') {
        const w = fold(val), map = { doppelt: 'dup', duplikat: 'dup', analysiert: 'analyzed', offen: 'open', notiz: 'note', tags: 'tags', farbe: 'color' };
        if (map[w]) { parts.push({ not, k: 'is', v: map[w] }); continue; }
        errors.push(`ist:${val}: doppelt, analysiert, offen, notiz, tags oder farbe`); continue;
      }
    }
    parts.push({ not, k: 'text', v: fold(raw) });
  }
  return { parts, errors };
}

function hit(p, t) {
  switch (p.k) {
    case 'text': return fold([t.title, t.artist, t.album, t.genre, t.cam, t.keyName, (t.tags || []).join(' '), t.note].join(' ')).includes(p.v);
    case 'tag': return (t.tags || []).includes(p.v);
    case 'bpm': return Number.isFinite(t.bpm) && t.bpm > 0 && t.bpm >= p.v.lo && t.bpm <= p.v.hi;
    case 'energy': return Number.isFinite(t.energy) && t.energy > 0 && t.energy >= p.v.lo && t.energy <= p.v.hi;
    case 'key': return !!t.cam && p.v.includes(String(t.cam).toUpperCase());
    case 'color': return t.color === p.v;
    case 'is':
      if (p.v === 'dup') return !!t.dup;
      if (p.v === 'analyzed') return !!t.analyzed;
      if (p.v === 'open') return !t.analyzed;
      if (p.v === 'note') return !!(t.note && t.note.trim());
      if (p.v === 'tags') return !!(t.tags && t.tags.length);
      if (p.v === 'color') return Number.isInteger(t.color) && t.color >= 0;
      return false;
    default: return true;
  }
}

/** Passt der Track auf die (schon zerlegte) Suche? Leere Suche passt immer. */
export const matchQuery = (parsed, t) => parsed.parts.every((p) => hit(p, t) !== p.not);

/** Titel für den Duplikat-Vergleich: ohne „(Original Mix)“, „feat.“, Satzzeichen, Groß/Klein und Akzente. */
export function dupKey(title, artist) {
  const clean = (s) => fold(s)
    .replace(/\((original|extended|radio)( mix| edit)?\)/g, ' ')
    .replace(/\b(original mix|extended mix|radio edit)\b/g, ' ')
    .replace(/\s(feat\.?|ft\.?|featuring)\s.*$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const a = clean(artist).split(' ').sort().join(' '), ti = clean(title);
  return ti ? a + '|' + ti : '';
}

/**
 * Doppelte Tracks finden: gleicher Titel und Artist nach `dupKey`. Remixe und Edits mit anderem Namen bleiben getrennt.
 * @param {Iterable<{id:string,title:string,artist:string}>} tracks
 * @returns {Map<string,string[]>} Track-ID → alle IDs der Gruppe (nur Gruppen mit mindestens zwei Tracks)
 */
export function findDuplicates(tracks) {
  const g = new Map();
  for (const t of tracks) { const k = dupKey(t.title, t.artist); if (!k) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(t.id); }
  const out = new Map();
  for (const ids of g.values()) if (ids.length > 1) for (const id of ids) out.set(id, ids);
  return out;
}
