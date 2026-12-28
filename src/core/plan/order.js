// Mehrfach-Sortierung für ganze Sets: alle Tracks bleiben drin, nur die Reihenfolge ändert sich.
// Ebenen wirken von oben nach unten: Die erste teilt in Gruppen, die nächste ordnet innerhalb jeder Gruppe. Kein DOM, kein Zufall.

import { keyIx } from './score.js';

/** Was eine Ebene sein kann. steps: wählbare Schrittweiten, def: Standard. Key hat keine Richtung (läuft am Camelot-Rad entlang). */
export const LEVELS = {
  hard: { l: 'Intensität', d: 'Tempo und Energie zusammen', steps: [6, 8, 12, 16, 24], def: 12, unit: 'Stufen' },
  genre: { l: 'Genre', d: 'Blöcke nach Genre, von ruhig nach hart' },
  key: { l: 'Tonart', d: 'passende Keys hintereinander (Camelot)', noDir: true },
  bpm: { l: 'BPM', d: 'nach Tempo', steps: [0, 1, 2, 3, 5], def: 2, unit: 'BPM' },
  energy: { l: 'Energie', d: 'nach Energie 1–5' },
};
export const ORDER_PRESETS = {
  hart: { l: 'Immer härter', d: 'Tempo und Energie steigen über das ganze Set. Genre und Tonart bleiben in jeder Stufe zusammen.', p: [{ k: 'hard', d: 1, step: 12 }, { k: 'genre', d: 1 }, { k: 'key', d: 1 }] },
  genre: { l: 'Genre-Blöcke', d: 'Ein Genre nach dem anderen, von ruhig nach hart. In jedem Block steigen Tempo und Energie.', p: [{ k: 'genre', d: 1 }, { k: 'bpm', d: 1, step: 2 }, { k: 'energy', d: 1 }, { k: 'key', d: 1 }] },
  tempo: { l: 'Tempo hoch', d: 'Streng nach BPM. Bei gleichem Tempo zählen Tonart und Energie.', p: [{ k: 'bpm', d: 1, step: 1 }, { k: 'key', d: 1 }, { k: 'energy', d: 1 }] },
  key: { l: 'Harmonisch', d: 'Tonart zuerst, einmal am Camelot-Rad entlang. Das Tempo springt dabei mehr.', p: [{ k: 'key', d: 1 }, { k: 'bpm', d: 1, step: 1 }, { k: 'energy', d: 1 }] },
};

/** Ebenen aus Speicher oder Sicherung prüfen. Unbekanntes fliegt raus, jede Ebene höchstens einmal. */
export function okLevels(x) {
  if (!Array.isArray(x)) return null;
  const seen = new Set(), out = [];
  for (const v of x) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(LEVELS, v.k) || seen.has(v.k)) continue;
    seen.add(v.k);
    const L = LEVELS[v.k], o = { k: v.k, d: v.d === -1 && !L.noDir ? -1 : 1 };
    if (L.steps) o.step = L.steps.includes(v.step) ? v.step : L.def;
    out.push(o);
  }
  return out.length ? out : null;
}

/** Abstand auf dem Camelot-Rad: 0 gleich, 1 passt (±1 oder A↔B), 2 geht, ab 3 Clash. null, wenn ein Key fehlt. */
export function keyDist(a, b) {
  if (!a || !b) return null;
  const d = Math.abs(a.n - b.n) % 12;
  return Math.min(d, 12 - d) + (a.l === b.l ? 0 : 1);
}
const keyCost = (a, b) => { const d = keyDist(a, b); return d == null ? 1.5 : d <= 1 ? d * 0.5 : d === 2 ? 2 : 2.5 + d; };

/** Kürzester Weg durch die vorhandenen Keys, Anfang möglichst passend zu prev. Höchstens 25 Knoten (24 Keys und „ohne“). */
function keyPath(nodes, prev) {
  const cost = (p) => { let c = prev === undefined ? 0 : keyCost(prev, p[0]); for (let i = 1; i < p.length; i++) c += keyCost(p[i - 1], p[i]); return c; };
  const improve = (p) => {
    let best = cost(p), go = true;
    while (go) {
      go = false;
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { // Stück umdrehen
        const q = [...p.slice(0, i), ...p.slice(i, j + 1).reverse(), ...p.slice(j + 1)], c = cost(q);
        if (c < best - 1e-9) { p = q; best = c; go = true; }
      }
      for (let i = 0; i < p.length; i++) for (let j = 0; j < p.length; j++) { // einzelnen Key versetzen
        if (i === j) continue;
        const q = [...p], [x] = q.splice(i, 1); q.splice(j, 0, x);
        const c = cost(q);
        if (c < best - 1e-9) { p = q; best = c; go = true; }
      }
    }
    return [best, p];
  };
  let best = null;
  for (const s of nodes) {
    const rest = nodes.filter((x) => x !== s), p = [s];
    while (rest.length) { let bi = 0; for (let i = 1; i < rest.length; i++) if (keyCost(p[p.length - 1], rest[i]) < keyCost(p[p.length - 1], rest[bi])) bi = i; p.push(rest.splice(bi, 1)[0]); }
    const r = improve(p);
    if (!best || r[0] < best[0] - 1e-9) best = r;
  }
  return best[1];
}

const byNum = (f, d) => (a, b) => { const x = f(a), y = f(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : d * (x - y); };
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const genreOf = (t) => String(t.genre || '').trim().toLowerCase();

/** Wert auf 0–1 zwischen kleinstem und größtem im Feld. null, wenn er fehlt oder alle gleich sind. */
function scale(items, f) {
  const v = items.map(f).filter((x) => x != null), lo = Math.min(...v), hi = Math.max(...v);
  return (t) => { const x = f(t); return x == null || !(hi > lo) ? null : (x - lo) / (hi - lo); };
}

/**
 * Alle Tracks sortieren.
 * @param {{id:string,genre?:string,key?:{n:number,l:string}|null,bpm?:number|null,energy?:number|null,title?:string}[]} items
 * @param {{k:string,d:number,step?:number}[]} levels
 * @param {{half?:boolean,locked?:Map<number,string>}} [opt] half: Half/Double Time als gleiches Tempo zählen · locked: Platz → Track-ID, bleibt stehen
 * @returns {string[]} IDs in neuer Reihenfolge, jede genau einmal
 */
export function orderTracks(items, levels, opt = {}) {
  const lv = okLevels(levels) || ORDER_PRESETS.hart.p, all = [...new Map(items.map((t) => [t.id, t])).values()];
  const tempi = all.map((t) => t.bpm).filter(Boolean).sort((a, b) => a - b), mid = tempi[tempi.length >> 1] || 0;
  const bpm = (t) => { if (!t.bpm) return null; let b = t.bpm; if (opt.half && mid) { while (b < mid / 1.42) b *= 2; while (b > mid * 1.42) b /= 2; } return b; };
  const en = (t) => t.energy ?? null, sb = scale(all, bpm), se = scale(all, en);
  // Tempo zählt doppelt: Ein Sprung zurück im Tempo fällt mehr auf als ein halber Punkt Energie. Fehlt ein Wert, zählt nur der andere.
  const hard = (t) => { const b = sb(t), e = se(t); return b == null ? e ?? 0.5 : e == null ? b : (2 * b + e) / 3; };
  const up = lv.find((x) => !LEVELS[x.k].noDir)?.d ?? 1; // Feinsortierung innerhalb der letzten Gruppe läuft mit
  const lockIds = new Set(opt.locked ? opt.locked.values() : []);

  const groupsOf = (list, L, prev) => {
    if (L.k === 'genre' || L.k === 'key') {
      const m = new Map(), kf = L.k === 'genre' ? genreOf : (t) => (t.key ? t.key.n + t.key.l : '');
      for (const t of list) { const k = kf(t); m.has(k) ? m.get(k).push(t) : m.set(k, [t]); }
      const gs = [...m.values()];
      if (gs.length < 2) return gs;
      if (L.k === 'key') { gs.sort((a, b) => keyIx(a[0].key) - keyIx(b[0].key)); const nodes = gs.map((g) => g[0].key || null), path = keyPath(nodes, prev ? prev.key || null : undefined); return path.map((k) => gs[nodes.indexOf(k)]); }
      const pg = prev && L !== lv[0] ? genreOf(prev) : null; // innerhalb einer Stufe läuft das Genre von eben weiter
      return gs.map((g) => [g, mean(g.map(hard)), genreOf(g[0])]).sort((a, b) => (b[2] === pg) - (a[2] === pg) || L.d * (a[1] - b[1]) || (a[2] < b[2] ? -1 : 1)).map((x) => x[0]);
    }
    const f = L.k === 'bpm' ? bpm : L.k === 'energy' ? (t) => (en(t) == null ? null : Math.round(en(t))) : hard;
    const s = [...list].sort((a, b) => byNum(f, L.d)(a, b)), out = [];
    // Intensität: gleich breite Stufen zwischen leicht und hart (nicht gleich viele Tracks), damit das Tempo in einer Stufe nicht weit zurückspringt
    const step = L.k === 'bpm' ? L.step : L.k === 'hard' ? 1 / L.step : 0, eps = L.k === 'hard' ? 1e-6 : 0.05;
    let start = null;
    for (const t of s) { // eine Stufe beginnt beim ersten Track und ist höchstens „step“ breit
      const x = f(t), same = out.length && (x == null ? start == null : start != null && (step ? Math.abs(x - start) < step : Math.abs(x - start) < eps));
      if (same) out[out.length - 1].push(t); else { out.push([t]); start = x; }
    }
    return out;
  };
  const fine = (a, b) => byNum(bpm, up)(a, b) || byNum(en, up)(a, b) || String(a.title || '').localeCompare(String(b.title || ''), 'de') || (a.id < b.id ? -1 : 1);
  const walk = (list, i, prev) => {
    if (i >= lv.length || list.length < 2) return [...list].sort(fine);
    const out = [];
    for (const g of groupsOf(list, lv[i], prev)) out.push(...walk(g, i + 1, out.length ? out[out.length - 1] : prev));
    return out;
  };
  const free = walk(all.filter((t) => !lockIds.has(t.id)), 0, undefined).map((t) => t.id);
  if (!lockIds.size) return free;
  const have = new Set(all.map((t) => t.id)), out = [], n = all.length, lk = [...opt.locked].filter(([, id]) => have.has(id)).sort((a, b) => a[0] - b[0]);
  const at = new Map(), late = [];
  for (const [p, id] of lk) p < n && !at.has(p) ? at.set(p, id) : late.push(id);
  for (let i = 0, f = 0; out.length < n; i++) { if (at.has(i)) out.push(at.get(i)); else if (f < free.length) out.push(free[f++]); else if (late.length) out.push(late.shift()); else if (i > n + lk.length) break; }
  return out;
}

/** Ehrliche Kennzahlen einer Reihenfolge: Wie weit steigt sie wirklich, wie oft passt die Tonart, was fehlt? */
export function orderStats(items) {
  const r = { n: items.length, bpm: null, bpmBack: 0, energy: null, energyBack: 0, keyOk: 0, keyAll: 0, genres: 0, noGenre: 0, noKey: 0, noBpm: 0, noEnergy: 0 };
  let top = null, eTop = null;
  items.forEach((t, i) => {
    if (!genreOf(t)) r.noGenre++; if (!t.key) r.noKey++;
    if (t.bpm) { r.bpm = r.bpm ? [r.bpm[0], t.bpm] : [t.bpm, t.bpm]; if (top != null) r.bpmBack = Math.max(r.bpmBack, top - t.bpm); top = Math.max(top ?? 0, t.bpm); } else r.noBpm++;
    if (t.energy != null) { r.energy = r.energy ? [r.energy[0], t.energy] : [t.energy, t.energy]; if (eTop != null) r.energyBack = Math.max(r.energyBack, eTop - t.energy); eTop = Math.max(eTop ?? 0, t.energy); } else r.noEnergy++;
    if (i) { const d = keyDist(items[i - 1].key, t.key); if (d != null) { r.keyAll++; if (d <= 1) r.keyOk++; } if (genreOf(items[i - 1]) !== genreOf(t)) r.genres++; }
  });
  return r;
}
