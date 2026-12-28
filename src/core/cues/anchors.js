// Cues über Ankerpunkte und Abstände. Kein DOM.
// Ein Anker ist eine Stelle im Track (Takt, Viertel = Beats), die die Analyse findet oder die du selbst setzt.
// Eine Regel sagt, wo ein Cue liegt: „H = Outro-Start“, „G = H minus 32 Beats“. Abstände sind immer in Beats.
// Gespeichert wird in t.manual: rule = {Slot: {a: Anker oder Slot, o: Beats}}, anc = {Anker: Takt}.
// Ohne Regeln kommt exakt das Gleiche heraus wie vorher (Automatik).
import { MK, T1 } from '../constants.js';

/** Die Anker, in der Reihenfolge, in der sie im Track meist liegen. */
export const ANCHORS = [
  { id: 'first', name: 'Erster Downbeat' },
  { id: 'kick', name: 'Groove-Start' },
  { id: 'drop1', name: 'Erster Drop' },
  { id: 'break', name: 'Breakdown' },
  { id: 'drop2', name: 'Zweiter Drop' },
  { id: 'outro', name: 'Outro-Start' },
  { id: 'end', name: 'Letzter Downbeat' },
  { id: 'own', name: 'Eigener Anker' },
];
export const ANCHOR_IDS = ANCHORS.map(x => x.id);
/** Abstände, die die Oberfläche anbietet (Beats). */
export const STEPS = [4, 8, 16, 32, 64];

/** Mix-Längen der Rezepte in Beats. „auto“ hat keine Regeln. */
const recipe = (name, hint, M) => ({ name, hint, M, rule: M == null ? {} : {
  A: { a: 'kick', o: 0 },
  B: { a: 'drop1', o: 0 },
  X: { a: 'break', o: 0 },        // F: Ende des ersten vollen Teils
  D: { a: 'X', o: -M },           // D: Mix-Länge davor
  G: { a: 'outro', o: 0 },        // H: Outro-Start
  F: { a: 'G', o: -M },           // G: Mix-Länge vor H
  H1: { a: 'drop1', o: 0 },       // C: Highlight-Loop auf dem ersten Drop
  H2: { a: 'drop2', o: 0 },       // E: Highlight-Loop auf dem zweiten Drop
} });
export const RECIPES = {
  auto: recipe('Automatik', 'Die Analyse entscheidet, wie bisher', null),
  lang: recipe('Lang', 'Mix über 32 Takte (128 Beats), z. B. Techno, Melodic', 128),
  standard: recipe('Standard', 'Mix über 16 Takte (64 Beats)', 64),
  kurz: recipe('Kurz', 'Mix über 8 Takte (32 Beats), z. B. House, Tech House', 32),
  open: recipe('Open Format', 'Schnelle Wechsel, 8 Beats', 8),
};

/** Eingebaute und eigene Rezepte (own: Liste aus den Einstellungen, [{id, name, rule}]). */
export function allRecipes(own) {
  const o = { ...RECIPES };
  for (const x of own || []) o[x.id] = { name: x.name, hint: 'Dein Rezept', rule: x.rule, own: true };
  return o;
}
/** Regeln, die für einen Track gelten: seine eigenen (auch {} = ausdrücklich Automatik), sonst das Standard-Rezept. */
export function effectiveRule(m, recipe, own) {
  if (m && m.rule) return { rule: m.rule, from: 'track' };
  const r = recipe && recipe !== 'auto' ? allRecipes(own)[recipe] : null;
  return r ? { rule: r.rule, from: 'default' } : { rule: null, from: 'auto' };
}
/** Welche Rezept-Regeln passen zu den gespeicherten? (für die Anzeige) */
export function recipeOf(rule, own) {
  const r = rule || {};
  for (const [id, x] of Object.entries(allRecipes(own))) {
    const ks = new Set([...Object.keys(x.rule), ...Object.keys(r)]);
    if ([...ks].every(k => x.rule[k] && r[k] && x.rule[k].a === r[k].a && x.rule[k].o === r[k].o)) return id;
  }
  return null;
}

/** Anker aus Analyse und Struktur. seg: Abschnitte, auto: automatische Cues, tail: letzter Takt mit Kick, anc: deine Verschiebungen. */
export function findAnchors({ nb, seg, auto, tail, anc }) {
  const o = {};
  o.first = 0;
  o.kick = auto.A;
  const d1 = seg.find(x => x.t === 'main' && x.s >= auto.A);
  if (d1) o.drop1 = d1.s;
  const br = d1 && seg.find(x => x.s > d1.s && (x.t === 'break' || x.t === 'build'));
  if (br) o.break = br.s;
  const d2 = br && seg.find(x => x.s > br.s && x.t === 'main');
  if (d2) o.drop2 = d2.s;
  o.outro = auto.G;
  if (tail != null) o.end = Math.min(nb, tail);
  const own = {};
  for (const id of ANCHOR_IDS) if (anc && Number.isFinite(anc[id])) { o[id] = Math.max(0, Math.min(nb, anc[id])); own[id] = true; }
  return ANCHORS.filter(x => o[x.id] != null).map(x => ({ id: x.id, name: x.name, b: o[x.id], own: !!own[x.id] }));
}

/**
 * Cue-Positionen aus automatischen Werten, Regeln und festen (von Hand gesetzten) Positionen.
 * base: {A,B,D,X,F,G,L} automatisch (D/X dürfen null sein), m: manual (schon auf die Grid-Phase verschoben),
 * anchors: Ergebnis von findAnchors, nb: Takte, mixBars: Mix-Out-Länge der Automatik in Takten.
 * Rückgabe: Positionen, Herkunft pro Slot ('fix' | 'rule' | 'auto') und Hinweise zu Regeln, die nicht passen.
 */
export function resolveCues({ base, m, anchors, nb, mixBars }) {
  m = m || {};
  const rule = m.rule || {}, at = Object.fromEntries(anchors.map(x => [x.id, x.b]));
  const val = {}, src = {}, errs = [], busy = new Set();
  const fixed = k => m[k] != null;
  // Hängt der Partner p an einer Regel, die greift? Nicht, wenn seine Regel auf mich zeigt (sonst Kreis).
  const follows = (p, me) => fixed(p) || (!!rule[p] && rule[p].a !== me && !busy.has(p) && (get(p), src[p] === 'rule'));
  const get = k => {
    if (k in val) return val[k];
    if (busy.has(k)) { errs.push({ k, why: 'loop' }); return base[k]; }
    busy.add(k);
    let v, s = 'auto';
    if (fixed(k)) { v = m[k]; s = 'fix'; }
    else if (rule[k]) {
      const r = rule[k], ref = MK.includes(r.a) ? get(r.a) : at[r.a];
      const x = ref == null ? null : ref + r.o / 4, max = k === 'L' ? nb - 1 : nb;
      if (ref == null) errs.push({ k, why: 'anchor', a: r.a });
      else if (!(x >= 0 && x <= max)) errs.push({ k, why: 'range', a: r.a, x });
      else { v = x; s = 'rule'; }
    }
    if (s === 'auto') {
      if (k === 'F') v = follows('G', 'F') ? Math.max(get('A'), get('G') - mixBars) : base.F;
      else if (k === 'D') v = follows('X', 'D') ? Math.max(0, get('X') - T1) : base.X != null ? base.X - T1 : null;
      else if (k === 'X') v = follows('D', 'X') ? get('D') + T1 : base.X;
      else v = base[k];
    }
    busy.delete(k); val[k] = v; src[k] = s; return v;
  };
  for (const k of MK) get(k);
  return { val, src, errs };
}

/** Text zu einem Regel-Fehler. lbl: Anzeigename des Slots, an: Anzeigename des Ankers. */
export function ruleErrText(e, lbl, an) {
  if (e.why === 'anchor') return `Regel für ${lbl(e.k)}: ${an(e.a)} gibt es in diesem Track nicht – Automatik genommen`;
  if (e.why === 'range') return `Regel für ${lbl(e.k)} landet außerhalb des Tracks – Automatik genommen`;
  return `Regeln für ${lbl(e.k)} hängen im Kreis – Automatik genommen`;
}

/** Prüft gespeicherte Regeln und Anker (Sicherung, Abgleich). Gibt bereinigte Kopien oder null zurück. */
export function okRules(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
  const r = {};
  for (const k of MK) {
    const x = rule[k];
    if (x && typeof x === 'object' && (ANCHOR_IDS.includes(x.a) || (MK.includes(x.a) && x.a !== k)) && Number.isInteger(x.o) && Math.abs(x.o) <= 1024) r[k] = { a: x.a, o: x.o };
  }
  return Object.keys(r).length || !Object.keys(rule).length ? r : null; // {} heißt: dieser Track ausdrücklich Automatik
}
/** Eigene Rezepte aus Einstellungen, Sicherung oder Abgleich prüfen. Höchstens 20, Name bis 40 Zeichen. */
export function okRecipes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list) {
    const rule = x && okRules(x.rule), name = x && typeof x.name === 'string' ? x.name.trim().slice(0, 40) : '';
    if (rule && Object.keys(rule).length && name && typeof x.id === 'string' && /^u[\w-]{1,30}$/.test(x.id) && !out.some((y) => y.id === x.id)) out.push({ id: x.id, name, rule });
    if (out.length >= 20) break;
  }
  return out;
}
export function okAnchors(anc) {
  if (!anc || typeof anc !== 'object' || Array.isArray(anc)) return null;
  const r = {};
  for (const id of ANCHOR_IDS) if (Number.isFinite(anc[id]) && anc[id] >= 0 && anc[id] < 1e5) r[id] = anc[id];
  return Object.keys(r).length ? r : null;
}

/* ----- Cue-Paare koppeln (20.12.2026) -----
 * „A liegt 32 Takte vor B“: der erste Cue eines Paars hängt mit festem Abstand am zweiten. Du suchst nur noch die Stelle
 * des zweiten (B bzw. H), der erste wandert mit. Technisch ist das eine normale Regel {a: Partner, o: −Takte·4}.
 * Schlüssel = Cue, der folgt (intern), Wert = Cue, der führt. G/H heißen intern F/G.
 */
export const COUPLE = { A: 'B', F: 'G' };
export const COUPLE_BARS = [8, 16, 32];
/** Gekoppelte Takte für den folgenden Cue f, sonst 0. */
export function coupledBars(rule, f) {
  const r = rule && rule[f], lead = COUPLE[f];
  return r && r.a === lead && r.o < 0 && r.o % 4 === 0 ? -r.o / 4 : 0;
}
/** Neue Regeln mit (bars > 0) oder ohne (bars = 0) Kopplung. Eine Regel des führenden Cues, die zurück zeigt, fällt weg (sonst Kreis). */
export function withCouple(rule, f, bars) {
  const r = { ...(rule || {}) }, lead = COUPLE[f];
  if (!lead) return r;
  if (bars > 0) { r[f] = { a: lead, o: -Math.round(bars) * 4 }; if (r[lead] && r[lead].a === f) delete r[lead]; }
  else if (coupledBars(r, f)) delete r[f];
  return r;
}

/* ----- Mein Cue-Stil (20.12.2026) -----
 * Ein paar Fragen in den Einstellungen statt vieler Regeln pro Track. Daraus wird ein eigenes Rezept („ustil“)
 * und die Liste der Cues, die du gar nicht willst (skip). Der Standard-Stil ändert nichts an der Automatik.
 */
export const STYLE_ID = 'ustil';
export const STYLE_DEFAULT = { a: 'auto', b: 'auto', g: 'auto', tr: true, hl: false };
export const SKIPPABLE = ['B', 'D', 'X', 'H1', 'H2'];
const STYLE_OPT = { a: ['auto', 'kick', 'first', ...COUPLE_BARS.map(String)], b: ['auto', 'drop1', 'off'], g: ['auto', ...COUPLE_BARS.map(String)] };
/** Gespeicherten Stil prüfen, Unbekanntes wird zum Standard. */
export function okStyle(s) {
  const o = { ...STYLE_DEFAULT };
  if (!s || typeof s !== 'object' || Array.isArray(s)) return o;
  for (const k of ['a', 'b', 'g']) if (STYLE_OPT[k].includes(s[k])) o[k] = s[k];
  for (const k of ['tr', 'hl']) if (typeof s[k] === 'boolean') o[k] = s[k];
  return o;
}
/** Stil → {rule, skip}. rule ist leer, wenn alles auf Automatik steht. */
export function styleRecipe(s) {
  s = okStyle(s);
  const rule = {}, skip = [];
  if (s.a === 'kick' || s.a === 'first') rule.A = { a: s.a, o: 0 };
  else if (s.a !== 'auto') Object.assign(rule, withCouple({}, 'A', +s.a));
  if (s.b === 'drop1') rule.B = { a: 'drop1', o: 0 };
  if (s.b === 'off') skip.push('B');
  if (s.g !== 'auto') Object.assign(rule, withCouple({}, 'F', +s.g));
  if (!s.tr) skip.push('D', 'X');
  if (s.hl) { rule.H1 = { a: 'drop1', o: 0 }; rule.H2 = { a: 'drop2', o: 0 }; }
  return { rule, skip };
}
/** Gespeicherte Liste übersprungener Cues prüfen. */
export const okSkip = (x) => Array.isArray(x) ? SKIPPABLE.filter((k) => x.includes(k)) : [];
