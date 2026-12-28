// Bewertung von Übergängen im Set-Planer: Tonart, Tempo, Energie. Kein DOM.
// scorePair rechnet nur mit Zahlen (läuft beim Vorschlagen millionenfach), keyRel und bpmRel liefern dazu die Texte für die Anzeige.
import { clamp, r1 } from '../util.js';

/** Verhältnis zweier Keys: s 0–1, k Kurzname, clash wenn es sich beißt. */
export function keyRel(a, b, boost) {
  if (!a || !b) return { s: 0.6, t: 'Key fehlt', k: '?' };
  const d = ((b.n - a.n) % 12 + 12) % 12, same = a.l === b.l, t = `${a.n}${a.l} → ${b.n}${b.l}`;
  if (same && d === 0) return { s: 1, t, k: 'gleich' };
  if (same && d === 1) return { s: 0.96, t, k: '+1' };
  if (same && d === 11) return { s: 0.94, t, k: '−1' };
  if (!same && d === 0) return { s: 0.92, t, k: 'A↔B' };
  if (same && d === 2) return { s: boost ? 0.78 : 0.45, t, k: '+2 Boost', boost: 1 };
  if (same && d === 7) return { s: boost ? 0.72 : 0.3, t, k: '+7 Boost', boost: 1 };
  if (!same && (d === 1 || d === 11)) return { s: 0.55, t, k: 'diagonal' };
  if (same && d === 10) return { s: 0.42, t, k: '−2' };
  if (same && (d === 9 || d === 3)) return { s: 0.28, t, k: 'weit', clash: 1 };
  return { s: 0.12, t, k: 'Clash', clash: 1 };
}

/** Tempo-Unterschied, auf Wunsch über Half/Double Time. */
function tempo(a, b, half) {
  let d = b - a, f = 1;
  if (half) for (const x of [2, 0.5]) if (Math.abs(b * x - a) < Math.abs(d)) { d = b * x - a; f = x; }
  return [d, f];
}
const tempoS = (x, tol) => x <= tol ? 1 - 0.3 * Math.pow(x / tol, 1.5) : Math.max(0, 0.6 * Math.exp(-(x - tol) / tol * 1.2));
export function bpmRel(a, b, { tol, half }) {
  if (!a || !b) return { s: 0.5, d: 0, t: 'BPM fehlt' };
  const [d, f] = tempo(a, b, half), x = Math.abs(d);
  const r = x < 0.05 ? 'gleiches Tempo' : `${d > 0 ? '+' : '−'}${x < 9.95 ? r1(x).toString().replace('.', ',') : Math.round(x)} BPM`;
  return { s: tempoS(x, tol), d, f, t: r + (f === 2 ? ' (Half Time)' : f === 0.5 ? ' (Double Time)' : ''), jump: x > tol };
}

/** Key als Zahl 0–24 (0 = fehlt), damit der Vergleich ein Tabellenzugriff ist. */
export const keyIx = (k) => (k ? k.n + (k.l === 'B' ? 12 : 0) : 0);
const tabs = new Map();
function keyTab(boost) {
  let t = tabs.get(!!boost);
  if (!t) {
    const of = (i) => (i ? { n: ((i - 1) % 12) + 1, l: i > 12 ? 'B' : 'A' } : null);
    t = { s: new Float64Array(625), c: new Uint8Array(625) };
    for (let a = 0; a < 25; a++) for (let b = 0; b < 25; b++) { const r = keyRel(of(a), of(b), boost); t.s[a * 25 + b] = r.s; t.c[a * 25 + b] = r.clash ? 1 : 0; }
    tabs.set(!!boost, t);
  }
  return t;
}

/**
 * Schneller Bewerter für Übergänge.
 * @param {{tol:number,half:boolean,boost:boolean,prio:number}} o
 * @returns {(ka:number,kb:number,ba:number,bb:number,ea:number,eb:number,want:number|null,artist:boolean,rate:number)=>number}
 *   Score 0–100, plus 1000 bei Key-Clash, plus 2000 bei BPM-Sprung (gepackt, damit keine Objekte entstehen)
 */
export function scorer(o) {
  const T = keyTab(o.boost), pk = o.prio / 100, wk = 0.28 + 0.34 * (1 - pk), wb = 0.18 + 0.34 * pk, we = 1 - wk - wb;
  return (ka, kb, ba, bb, ea, eb, want, artist, rate) => {
    const i = ka * 25 + kb, clash = T.c[i];
    let ps = 0.5, jump = false;
    if (ba && bb) {
      let d = Math.abs(bb - ba);
      if (o.half) { const x = Math.abs(bb * 2 - ba), y = Math.abs(bb * 0.5 - ba); if (x < d) d = x; if (y < d) d = y; }
      ps = tempoS(d, o.tol); jump = d > o.tol;
    }
    const de = eb - ea, w = want == null ? de : want, es = clamp(1 - Math.abs(de - w) / 2.6), sm = clamp(1.15 - Math.abs(de) / 3.2);
    let s = wk * T.s[i] + wb * ps + we * (0.55 * es + 0.45 * sm);
    if (artist) s -= 0.05;
    if (clash) s -= 0.1;
    if (jump) s -= 0.08;
    if (rate > 0) s += 0.15; else if (rate < 0) s -= 0.35;
    return Math.round(100 * clamp(s)) + (clash ? 1000 : 0) + (jump ? 2000 : 0);
  };
}
/** Gepackten Wert in Kosten umrechnen: niedriger ist besser. */
export const pairCost = (v) => { const s = v % 1000, f = (v - s) / 1000; return Math.pow((100 - s) / 30, 2) + (f & 1 ? 1.6 : 0) + (f & 2 ? 1.2 : 0); };
