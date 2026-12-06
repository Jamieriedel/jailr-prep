// Adapter rekordbox-XML ↔ JAILR-Datenmodell. Kein DOM.
// Lesen: alles, was das Modell kennt, in die Felder, alles andere unverändert in extra.
// Schreiben: daraus wieder eine rekordbox-XML. Prüfstein ist Jamies echte Collection: lesen → schreiben → lesen ergibt dasselbe (tests/unit/rekordbox-xml.test.mjs).
import { parseXml, writeXml, attr, kids, el } from '../formats/xml.js';
import { nfc } from '../util.js';
import * as M from '../model/index.js';

/** rekordbox-Location → lesbarer Pfad (wie bisher in der App). */
export function locToPath(loc) {
  let s = loc || '';
  s = s.replace(/^file:\/\/localhost/i, '').replace(/^file:\/\//i, '');
  try { s = decodeURIComponent(s); } catch (e) { /* kaputte Kodierung: so lassen */ }
  if (/^\/[A-Za-z]:\//.test(s)) s = s.slice(1);
  return nfc(s);
}

// Zahlen schreibt rekordbox mit festen Nachkommastellen. Steht in der Datei etwas anderes, bleibt der Originaltext in extra.
const F = { int: (v) => String(Math.round(v)), bpm: (v) => v.toFixed(2), time: (v) => v.toFixed(3) };
const TRACK_NUM = { Size: ['file', 'size', F.int], TotalTime: ['track', 'duration', F.int], AverageBpm: ['track', 'bpm', F.bpm], BitRate: ['file', 'bitrate', F.int], SampleRate: ['file', 'sampleRate', F.int] };
const TRACK_STR = { Name: 'title', Artist: 'artist', Album: 'album', Genre: 'genre', Comments: 'comments', Tonality: 'key' };
const TRACK_ORDER = ['TrackID', 'Name', 'Artist', 'Composer', 'Album', 'Grouping', 'Genre', 'Kind', 'Size', 'TotalTime', 'DiscNumber', 'TrackNumber', 'Year', 'AverageBpm', 'DateAdded', 'BitRate', 'SampleRate', 'Comments', 'PlayCount', 'Rating', 'Location', 'Remixer', 'Tonality', 'Label', 'Mix'];
const TRACK_KNOWN = new Set(['TrackID', 'Location', 'Kind', 'Rating', ...Object.keys(TRACK_NUM), ...Object.keys(TRACK_STR)]);

/** Zahl lesen; passt das Format nicht zu dem, was der Schreiber erzeugt, Original in extra merken. */
function readNum(raw, fmt, extra, key) {
  if (raw == null) return 0;
  const v = Number(raw);
  if (!Number.isFinite(v) || fmt(v) !== raw) extra[key] = raw;
  return Number.isFinite(v) ? v : 0;
}
/** Zahl schreiben: unveränderter Wert mit gemerktem Originaltext → Originaltext, sonst formatiert. */
function writeNum(v, fmt, extra, key) {
  if (key in extra) { const o = Number(extra[key]); if (o === v || (!Number.isFinite(o) && v === 0)) return extra[key]; }
  return fmt(v);
}

const defaultId = (trackId) => 'rb:' + trackId;

/**
 * Liest eine rekordbox-XML.
 * @param {string} text
 * @param {{name?:string, idOf?:(trackId:string)=>string}} [opt]  idOf: JAILR-ID zur TrackID (Standard 'rb:'+TrackID)
 * @returns {{lib: import('../model/index.js').Library, issues: string[]}} issues: was beim Lesen auffiel (z. B. Playlist-Einträge ohne Track)
 */
export function readRekordboxXml(text, { name = '', idOf = defaultId } = {}) {
  const root = parseXml(text), issues = [];
  if (root.name !== 'DJ_PLAYLISTS') throw new Error('Das ist keine gültige rekordbox-XML-Datei.');
  const product = kids(root, 'PRODUCT')[0];
  const lib = M.library({ source: { kind: 'rekordbox-xml', name, product: product ? attr(product, 'Version') || '' : '' } });
  const col = kids(root, 'COLLECTION')[0];
  lib.extra.xml = {
    root: Object.fromEntries(root.attrs),
    product: product ? product.attrs : null,
    collection: col ? Object.fromEntries(col.attrs.filter(([k]) => k !== 'Entries')) : null,
    other: root.children.filter((c) => !c.name || !['PRODUCT', 'COLLECTION', 'PLAYLISTS'].includes(c.name)),
  };
  const byTid = new Map(), byLoc = new Map();
  for (const t of col ? kids(col, 'TRACK') : []) {
    const tid = attr(t, 'TrackID');
    if (!tid) { issues.push('Track ohne TrackID übersprungen'); continue; }
    const tr = readTrack(t, idOf(tid));
    if (lib.tracks[tr.id]) { issues.push(`TrackID ${tid} doppelt, nur der erste zählt`); continue; }
    M.addTrack(lib, tr);
    lib.tracks[tr.id].extra = tr.extra; // addTrack kopiert, extra bleibt dasselbe Objekt wie gelesen
    byTid.set(tid, tr.id);
    const loc = attr(t, 'Location');
    if (loc != null && !byLoc.has(loc)) byLoc.set(loc, tr.id);
  }
  const pl = kids(root, 'PLAYLISTS')[0], top = pl && kids(pl, 'NODE')[0];
  if (top) {
    let n = 0;
    const node = (x, path) => {
      const type = attr(x, 'Type'), nm = attr(x, 'Name') || '';
      const extra = Object.fromEntries(x.attrs.filter(([k]) => !['Type', 'Name', 'Count', 'Entries', 'KeyType'].includes(k)));
      if (type === '0') {
        const f = M.folder({ id: 'n' + n++, name: nm, extra });
        for (const c of kids(x, 'NODE')) f.children.push(node(c, path + '/' + nm));
        return f;
      }
      const kt = attr(x, 'KeyType') || '0', ids = [];
      if (kt !== '0') extra.KeyType = kt;
      if (type !== '1') extra.Type = type;
      for (const e of kids(x, 'TRACK')) {
        const k = attr(e, 'Key'), id = kt === '1' ? byLoc.get(k) : byTid.get(k);
        if (id) ids.push(id); else issues.push(`Playlist ${path}/${nm}: Eintrag ${k} ohne Track in der Collection`);
      }
      return M.playlist({ id: 'n' + n++, name: nm, trackIds: ids, extra });
    };
    const r = node(top, '');
    if (r.type === 'folder') lib.playlists = r;
    else issues.push('Wurzel der Playlists ist kein Ordner');
  }
  return { lib, issues };
}

function readTrack(t, id) {
  const extra = {}, a = Object.fromEntries(t.attrs), file = { place: 'collection', location: a.Location ?? '', path: locToPath(a.Location), kind: a.Kind ?? '' };
  const tr = { id, refs: { rekordbox: a.TrackID }, extra };
  for (const [k, v] of t.attrs) if (!TRACK_KNOWN.has(k)) extra[k] = v;
  for (const [k, f] of Object.entries(TRACK_STR)) tr[f] = a[k] ?? '';
  for (const [k, [where, f, fmt]] of Object.entries(TRACK_NUM)) (where === 'file' ? file : tr)[f] = readNum(a[k], fmt, extra, k);
  const rb = readNum(a.Rating, F.int, extra, 'Rating');
  tr.rating = M.starsFromRb(rb);
  if (M.starsToRb(tr.rating) !== rb) extra.Rating = a.Rating;
  if (a.Location == null) extra['@noLocation'] = '1';
  tr.files = [file];
  tr.grid = kids(t, 'TEMPO').map((x) => {
    const e = {}, g = Object.fromEntries(x.attrs);
    for (const [k, v] of x.attrs) if (!['Inizio', 'Bpm', 'Metro', 'Battito'].includes(k)) e[k] = v;
    return M.gridPoint({ t: readNum(g.Inizio, F.time, e, 'Inizio'), bpm: readNum(g.Bpm, F.bpm, e, 'Bpm'), beat: readNum(g.Battito ?? '1', F.int, e, 'Battito'), metro: g.Metro ?? '4/4', extra: e });
  });
  tr.cues = kids(t, 'POSITION_MARK').map((x) => {
    const e = {}, m = Object.fromEntries(x.attrs), num = +m.Num;
    for (const [k, v] of x.attrs) if (!['Name', 'Type', 'Start', 'End', 'Num', 'Red', 'Green', 'Blue'].includes(k)) e[k] = v;
    const start = readNum(m.Start, F.time, e, 'Start'), end = m.End != null ? readNum(m.End, F.time, e, 'End') : null;
    const type = m.Type ?? '0';
    if (type !== (end != null ? '4' : '0')) e.Type = type; // Fade-In/-Out/Load oder ungewöhnlich: Originaltyp merken
    if (m.Num !== String(num) || num < -1 || num > 7) e.Num = m.Num ?? '';
    const color = m.Red != null || m.Green != null || m.Blue != null ? [+m.Red || 0, +m.Green || 0, +m.Blue || 0] : null;
    return M.cue({ kind: num >= 0 && num <= 7 ? 'hot' : 'memory', slot: num >= 0 && num <= 7 ? num : null, start, end, name: m.Name ?? '', color, origin: 'rekordbox', extra: e });
  });
  const other = t.children.filter((c) => !c.name || (c.name !== 'TEMPO' && c.name !== 'POSITION_MARK'));
  if (other.length) extra['@children'] = other;
  return tr;
}

/** Erzeugt das TRACK-Element der Collection für einen Track des Modells. */
export function trackElement(tr) {
  const e = tr.extra || {}, f = (tr.files || []).find((x) => x.place === 'collection') || tr.files?.[0] || {};
  const a = new Map();
  a.set('TrackID', tr.refs?.rekordbox ?? '');
  for (const [k, fld] of Object.entries(TRACK_STR)) a.set(k, tr[fld] ?? '');
  a.set('Kind', f.kind ?? '');
  for (const [k, [where, fld, fmt]] of Object.entries(TRACK_NUM)) a.set(k, writeNum((where === 'file' ? f : tr)[fld] || 0, fmt, e, k));
  a.set('Rating', 'Rating' in e && M.starsFromRb(+e.Rating) === tr.rating ? e.Rating : String(M.starsToRb(tr.rating)));
  if (!e['@noLocation']) a.set('Location', f.location ?? '');
  for (const [k, v] of Object.entries(e)) if (!k.startsWith('@') && !TRACK_KNOWN.has(k)) a.set(k, v);
  const order = [...TRACK_ORDER.filter((k) => a.has(k)), ...[...a.keys()].filter((k) => !TRACK_ORDER.includes(k))];
  const children = [];
  for (const g of tr.grid || []) {
    const ge = g.extra || {};
    children.push(el('TEMPO', [['Inizio', writeNum(g.t, F.time, ge, 'Inizio')], ['Bpm', writeNum(g.bpm, F.bpm, ge, 'Bpm')], ['Metro', g.metro || '4/4'], ['Battito', writeNum(g.beat, F.int, ge, 'Battito')], ...Object.entries(ge).filter(([k]) => !['Inizio', 'Bpm', 'Battito'].includes(k))]));
  }
  for (const c of tr.cues || []) {
    const ce = c.extra || {};
    const at = [['Name', c.name || ''], ['Type', ce.Type ?? (c.end != null ? '4' : '0')], ['Start', writeNum(c.start, F.time, ce, 'Start')]];
    if (c.end != null) at.push(['End', writeNum(c.end, F.time, ce, 'End')]);
    at.push(['Num', ce.Num ?? String(c.kind === 'hot' ? c.slot : -1)]);
    if (c.color) at.push(['Red', c.color[0]], ['Green', c.color[1]], ['Blue', c.color[2]]);
    for (const [k, v] of Object.entries(ce)) if (!['Type', 'Num', 'Start', 'End'].includes(k)) at.push([k, v]);
    children.push(el('POSITION_MARK', at));
  }
  if (e['@children']) children.push(...e['@children']);
  return el('TRACK', order.map((k) => [k, a.get(k)]), children);
}

/** Schreibt die Library als rekordbox-XML (ganze Collection plus Playlist-Baum). Vorher check(), bei Fehlern wird nicht geschrieben. */
export function writeRekordboxXml(lib) {
  const bad = M.check(lib);
  if (bad.length) throw new Error('Library hat Fehler, XML wird nicht geschrieben: ' + bad.slice(0, 3).map((b) => `${b.where}: ${b.msg}`).join('; '));
  const x = lib.extra?.xml || {};
  const root = el('DJ_PLAYLISTS', Object.entries(x.root || { Version: '1.0.0' }));
  root.children.push(el('PRODUCT', x.product || [['Name', 'rekordbox'], ['Version', lib.source.product || ''], ['Company', 'AlphaTheta']]));
  const col = el('COLLECTION', [['Entries', lib.order.length], ...Object.entries(x.collection || {})]);
  col.children = lib.order.map((id) => trackElement(lib.tracks[id]));
  root.children.push(col);
  const ref = new Map(lib.order.map((id) => [id, lib.tracks[id]]));
  const node = (n) => {
    if (n.type === 'folder') return el('NODE', [['Type', '0'], ['Name', n.name], ['Count', n.children.length], ...Object.entries(n.extra || {})], n.children.map(node));
    const ex = { ...(n.extra || {}) }, kt = ex.KeyType ?? '0', type = ex.Type ?? '1';
    delete ex.KeyType; delete ex.Type;
    return el('NODE', [['Name', n.name], ['Type', type], ['KeyType', kt], ['Entries', n.trackIds.length], ...Object.entries(ex)],
      n.trackIds.map((id) => { const t = ref.get(id), f = t.files?.find((y) => y.place === 'collection') || t.files?.[0]; return el('TRACK', [['Key', kt === '1' ? f?.location ?? '' : t.refs?.rekordbox ?? '']]); }));
  };
  root.children.push(el('PLAYLISTS', [], [node(lib.playlists)]));
  root.children.push(...(x.other || []));
  return writeXml(root);
}
