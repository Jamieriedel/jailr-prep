// JAILR-Datenmodell v1 (ADR-003). Kein DOM, läuft in Browser, Worker und Node.
// Alles ist reines JSON (keine Maps, keine Klassen), damit es so in IndexedDB, in eine Sicherungsdatei oder später in SQLite passt.
// rekordbox, Stick und Serato sind Adapter auf dieses Modell, sie kommen in eigene Module.

/** Aktuelle Schema-Version. Bei jeder Änderung am Aufbau: hochzählen, Migration in MIGRATIONS eintragen, Test dazu. */
export const SCHEMA = 1;

/**
 * Woher ein Wert kommt. Entscheidet, was ein Export überschreiben darf:
 * - 'rekordbox': aus der Collection-XML oder vom Stick gelesen, gehört dem DJ
 * - 'jailr': von JAILR berechnet (Analyse, automatische Cues)
 * - 'user': in JAILR von Hand gesetzt
 * @typedef {'rekordbox'|'jailr'|'user'} Origin
 */
export const ORIGINS = ['rekordbox', 'jailr', 'user'];

/**
 * Eine Datei des Tracks an einem Ort. Ein Track kann mehrere haben (Computer, Stick, iPad).
 * @typedef {Object} TrackFile
 * @property {'collection'|'stick'|'device'} place  wo die Datei liegt
 * @property {string} location  Adresse wie in der Quelle (rekordbox: file://localhost/…, Stick: /Contents/…)
 * @property {string} path      lesbarer Pfad (dekodiert, NFC)
 * @property {number} size      Bytes, 0 = unbekannt
 * @property {string} kind      z. B. 'MP3 File', leer = unbekannt
 * @property {number} bitrate   kbit/s
 * @property {number} sampleRate Hz
 */

/**
 * Ein Tempo-Abschnitt des Beatgrids. Zeiten in Sekunden rekordbox-Zeit.
 * @typedef {Object} GridPoint
 * @property {number} t     Start des Abschnitts (erster Beat)
 * @property {number} bpm
 * @property {number} beat  Zählzeit im Takt (1–4) bei t
 * @property {string} metro Taktart wie in der Quelle, z. B. '4/4'
 * @property {Object<string,string>} extra  unbekannte Attribute der Quelle, unverändert
 */

/**
 * Hot Cue, Memory Cue oder Loop. Zeiten in Sekunden rekordbox-Zeit.
 * @typedef {Object} Cue
 * @property {'hot'|'memory'} kind
 * @property {number|null} slot  Hot Cue: 0–7 (A–H), Memory: null
 * @property {number} start
 * @property {number|null} end   gesetzt = Loop
 * @property {string} name
 * @property {[number,number,number]|null} color  RGB, null = Standardfarbe
 * @property {boolean} active    nur Loops vom Stick: Active Loop (in der XML gibt es das nicht)
 * @property {Origin} origin
 * @property {Object<string,string>} extra  unbekannte Attribute der Quelle, unverändert (z. B. rekordbox-Type 1–3 für Fade-In, Fade-Out, Load)
 */

/**
 * @typedef {Object} Track
 * @property {string} id   stabile JAILR-ID, unabhängig von Pfad und Quelle
 * @property {{rekordbox?:string, stick?:number}} refs  IDs in den Quellen (TrackID der Collection, ID in der export.pdb)
 * @property {string} title
 * @property {string} artist
 * @property {string} album
 * @property {string} genre
 * @property {string} comments
 * @property {string} key       Tonart wie in der Quelle (z. B. 'Am', '8A')
 * @property {number} bpm       Durchschnitt laut Quelle
 * @property {number} duration  Sekunden
 * @property {number} rating    Sterne 0–5
 * @property {Origin} ratingOrigin
 * @property {TrackFile[]} files
 * @property {GridPoint[]} grid
 * @property {Origin} gridOrigin
 * @property {Cue[]} cues
 * @property {Object|null} analysis  Ergebnis der JAILR-Analyse ({version, …}), null = nicht analysiert
 * @property {Object<string,string>} extra  unbekannte Attribute der Quelle, unverändert
 */

/**
 * Knoten im Playlist-Baum. Ordner haben children, Playlists haben trackIds (JAILR-IDs, Reihenfolge zählt, Doppelte erlaubt).
 * @typedef {Object} PlaylistNode
 * @property {string} id
 * @property {'folder'|'playlist'} type
 * @property {string} name
 * @property {PlaylistNode[]} [children]
 * @property {string[]} [trackIds]
 * @property {Object<string,string>} extra
 */

/**
 * Ein Set aus dem Set-Planer: Reihenfolge plus Notizen zu den Übergängen.
 * @typedef {Object} DJSet
 * @property {string} id
 * @property {string} name
 * @property {{trackId:string, note:string}[]} entries
 */

/**
 * @typedef {Object} Library
 * @property {number} schema
 * @property {{kind:'rekordbox-xml'|'rekordbox-stick'|'jailr', name:string, product:string}} source
 * @property {Object<string,Track>} tracks  nach JAILR-ID
 * @property {string[]} order   Reihenfolge der Collection
 * @property {PlaylistNode} playlists  Wurzel (Ordner)
 * @property {DJSet[]} sets
 * @property {Object<string,any>} extra  unbekannte Teile der Quelle (z. B. Attribute der Wurzel)
 */

const str = (v) => (v == null ? '' : String(v));
const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);

/** Neue, leere Library. */
export function library(o = {}) {
  return {
    schema: SCHEMA,
    source: { kind: 'jailr', name: '', product: '', ...(o.source || {}) },
    tracks: {},
    order: [],
    playlists: folder({ id: 'root', name: 'ROOT' }),
    sets: [],
    extra: {},
    ...without(o, ['source']),
  };
}

/** Track mit allen Feldern, fehlende mit Standardwerten. */
export function track(o = {}) {
  if (!o.id) throw new Error('Track ohne id');
  return {
    id: str(o.id),
    refs: { ...(o.refs || {}) },
    title: str(o.title), artist: str(o.artist), album: str(o.album), genre: str(o.genre), comments: str(o.comments),
    key: str(o.key),
    bpm: num(o.bpm), duration: num(o.duration),
    rating: Math.max(0, Math.min(5, Math.round(num(o.rating)))),
    ratingOrigin: o.ratingOrigin || 'rekordbox',
    files: (o.files || []).map(file),
    grid: (o.grid || []).map(gridPoint),
    gridOrigin: o.gridOrigin || 'rekordbox',
    cues: (o.cues || []).map(cue),
    analysis: o.analysis ?? null,
    extra: { ...(o.extra || {}) },
  };
}

export function file(o = {}) {
  return { place: o.place || 'collection', location: str(o.location), path: str(o.path), size: num(o.size), kind: str(o.kind), bitrate: num(o.bitrate), sampleRate: num(o.sampleRate) };
}

export function gridPoint(o = {}) { return { t: num(o.t), bpm: num(o.bpm), beat: num(o.beat, 1), metro: str(o.metro || '4/4'), extra: { ...(o.extra || {}) } }; }

export function cue(o = {}) {
  const kind = o.kind || (o.slot == null ? 'memory' : 'hot');
  return {
    kind, slot: kind === 'hot' ? num(o.slot) : null,
    start: num(o.start), end: o.end == null ? null : num(o.end),
    name: str(o.name), color: Array.isArray(o.color) ? [num(o.color[0]), num(o.color[1]), num(o.color[2])] : null,
    active: !!o.active, origin: o.origin || 'rekordbox', extra: { ...(o.extra || {}) },
  };
}

export function folder(o = {}) { return { id: str(o.id), type: 'folder', name: str(o.name), children: o.children || [], extra: { ...(o.extra || {}) } }; }
export function playlist(o = {}) { return { id: str(o.id), type: 'playlist', name: str(o.name), trackIds: [...(o.trackIds || [])], extra: { ...(o.extra || {}) } }; }

/** Track in die Library legen (ersetzt einen mit gleicher ID, Reihenfolge bleibt). */
export function addTrack(lib, t) {
  const tr = track(t);
  if (!lib.tracks[tr.id]) lib.order.push(tr.id);
  lib.tracks[tr.id] = tr;
  return tr;
}

/** Alle Playlists des Baums mit Ordnerpfad, in Baum-Reihenfolge. */
export function* walkPlaylists(node, path = []) {
  for (const ch of node.children || []) {
    if (ch.type === 'folder') yield* walkPlaylists(ch, [...path, ch.name]);
    else yield { node: ch, path };
  }
}

/** Hot-Cue-Buchstabe (A–H) zum Slot 0–7. */
export const slotLetter = (slot) => 'ABCDEFGH'[slot] || '';

/** Sterne 0–5 ↔ rekordbox-Wert 0/51/102/153/204/255. */
export const starsFromRb = (v) => Math.max(0, Math.min(5, Math.round(num(v) / 51)));
export const starsToRb = (s) => Math.max(0, Math.min(5, Math.round(num(s)))) * 51;

/**
 * Prüft eine Library auf Fehler, die beim Export Schaden anrichten würden.
 * Rückgabe: Liste von {where, msg}, leer = in Ordnung. Wirft nicht.
 */
export function check(lib) {
  const out = [], bad = (where, msg) => out.push({ where, msg });
  if (!lib || typeof lib !== 'object') return [{ where: 'library', msg: 'keine Library' }];
  if (lib.schema !== SCHEMA) bad('library', `Schema ${lib.schema}, erwartet ${SCHEMA}`);
  const ids = Object.keys(lib.tracks || {});
  if (ids.length !== (lib.order || []).length || !(lib.order || []).every((id) => lib.tracks[id])) bad('library', 'order passt nicht zu tracks');
  if (new Set(lib.order).size !== (lib.order || []).length) bad('library', 'order enthält doppelte IDs');
  for (const id of ids) {
    const t = lib.tracks[id], w = `Track ${id}`;
    if (t.id !== id) bad(w, 'id stimmt nicht mit dem Schlüssel überein');
    if (!(t.duration >= 0)) bad(w, 'Länge ungültig');
    if (!(t.rating >= 0 && t.rating <= 5 && Number.isInteger(t.rating))) bad(w, 'Rating ungültig');
    if (!ORIGINS.includes(t.ratingOrigin) || !ORIGINS.includes(t.gridOrigin)) bad(w, 'Herkunft ungültig');
    for (const g of t.grid || []) if (!(g.bpm > 0) || !(g.t >= 0) || !(g.beat >= 1 && g.beat <= 4)) bad(w, `Grid-Punkt ungültig bei ${g.t}`);
    for (let i = 1; i < (t.grid || []).length; i++) if (t.grid[i].t <= t.grid[i - 1].t) bad(w, 'Grid nicht aufsteigend');
    const slots = new Set();
    for (const c of t.cues || []) {
      const cw = `${w}, Cue ${c.kind === 'hot' ? slotLetter(c.slot) : 'Memory'} bei ${c.start}`;
      if (!(c.start >= 0)) bad(cw, 'Start ungültig');
      if (t.duration > 0 && c.start > t.duration) bad(cw, 'Start hinter dem Ende');
      if (c.end != null && !(c.end > c.start)) bad(cw, 'Loop-Ende nicht nach dem Start');
      if (c.kind === 'hot') {
        if (!(Number.isInteger(c.slot) && c.slot >= 0 && c.slot <= 7)) bad(cw, 'Slot außerhalb A–H');
        else if (slots.has(c.slot)) bad(cw, 'Slot doppelt belegt');
        slots.add(c.slot);
      } else if (c.slot != null) bad(cw, 'Memory Cue mit Slot');
      if (c.active && c.end == null) bad(cw, 'Active Loop ohne Ende');
      if (!ORIGINS.includes(c.origin)) bad(cw, 'Herkunft ungültig');
    }
  }
  const nodeIds = new Set();
  const walk = (n, p) => {
    if (nodeIds.has(n.id)) bad(p, 'Knoten-ID doppelt'); nodeIds.add(n.id);
    if (n.type === 'folder') (n.children || []).forEach((c) => walk(c, p + '/' + c.name));
    else if (n.type === 'playlist') { for (const id of n.trackIds || []) if (!lib.tracks?.[id]) bad(p, `unbekannter Track ${id}`); }
    else bad(p, 'Knoten weder Ordner noch Playlist');
  };
  if (lib.playlists?.type !== 'folder') bad('playlists', 'Wurzel ist kein Ordner'); else walk(lib.playlists, '');
  for (const s of lib.sets || []) for (const e of s.entries || []) if (!lib.tracks?.[e.trackId]) bad(`Set ${s.name}`, `unbekannter Track ${e.trackId}`);
  return out;
}

/**
 * Migrationen: MIGRATIONS[n] macht aus Schema n das Schema n+1. Heute gibt es nur v1, die Liste ist leer.
 * Jede neue Migration bekommt einen Unit-Test mit einer gespeicherten Library der alten Version.
 */
export const MIGRATIONS = {};

/** Bringt eine gespeicherte Library auf den aktuellen Stand. Neuere Versionen als die App werden abgelehnt, nichts wird geraten.
 *  to und migrations nur für Tests. */
export function migrate(lib, to = SCHEMA, migrations = MIGRATIONS) {
  const v = lib && lib.schema;
  if (!Number.isInteger(v) || v < 1) throw new Error('Keine JAILR-Library (Schema-Version fehlt)');
  if (v > to) throw new Error(`Library ist von einer neueren JAILR-Version (Schema ${v}, diese App kennt ${to}). Bitte JAILR aktualisieren.`);
  let cur = lib;
  for (let n = v; n < to; n++) {
    if (!migrations[n]) throw new Error(`Migration von Schema ${n} fehlt`);
    cur = { ...migrations[n](structuredClone(cur)), schema: n + 1 };
  }
  return cur;
}

function without(o, keys) { const r = { ...o }; for (const k of keys) delete r[k]; return r; }
