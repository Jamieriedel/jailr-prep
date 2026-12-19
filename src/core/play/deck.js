// Deck-Logik für den Deck-Modus (WAVR Play, Stufe 4 vorgezogen). Kein DOM, kein Audio: nur Rechnen.
// Zeiten sind Sekunden in rekordbox-Zeit (wie cueTimes). Das Beatgrid kommt aus der Analyse: a.db = Zeiten der Takt-Anfänge.
import { barI, beatT } from '../cues/cues.js';

/** Beat-Position (Viertel seit dem ersten Downbeat, mit Bruchteil) zur Zeit t. Umkehrung von beatT. */
export function beatPos(a, t) {
  const d = a.db, n = d.length;
  if (n < 2) return 0;
  let b;
  if (t < d[0]) { const bar = d[1] - d[0]; b = (t - d[0]) / bar; }
  else if (t >= d[n - 1]) { const bar = d[n - 1] - d[n - 2]; b = n - 1 + (t - d[n - 1]) / bar; }
  else {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] <= t) lo = m; else hi = m; }
    b = lo + (t - d[lo]) / (d[lo + 1] - d[lo]);
  }
  return b * 4;
}
/** Zeit zur Beat-Position q (auch außerhalb des Tracks, dann mit dem Tempo am Rand). */
export function beatTime(a, q) {
  const d = a.db;
  if (q < 0 && d.length > 1) return d[0] + (q / 4) * (d[1] - d[0]);
  return beatT(a, q);
}
/** Auf den nächsten Beat runden (Quantize). */
export const snapBeat = (a, t) => beatTime(a, Math.round(beatPos(a, t)));
/** BPM an der Stelle t, aus dem Takt, in dem t liegt. */
export function bpmAt(a, t) {
  const b = Math.max(0, Math.floor(beatPos(a, t) / 4));
  const dur = barI(a, b + 1) - barI(a, b);
  return dur > 0 ? 240 / dur : 0;
}
/** n Beats springen (Beat Jump), bleibt auf derselben Phase im Beat. */
export const jumpBeats = (a, t, n) => beatTime(a, beatPos(a, t) + n);
/** Loop über n Beats ab dem Beat, in dem t liegt. */
export function loopBeats(a, t, n) {
  const q = Math.floor(beatPos(a, t) + 1e-6);
  return [beatTime(a, q), beatTime(a, q + n)];
}
/** Tempo-Faktor, damit eigenBpm·rate = zielBpm, begrenzt auf ±range (0.08 = ±8 %). Halbes/doppeltes Tempo wird erkannt. */
export function syncRate(target, own, range = 0.08) {
  if (!(target > 0) || !(own > 0)) return 1;
  let r = target / own;
  if (r > 1.5) r /= 2; else if (r < 0.75) r *= 2;
  return Math.min(1 + range, Math.max(1 - range, r));
}
/**
 * Phase angleichen: neue Zeit für das Folge-Deck, damit sein Beat-Bruchteil dem des Master-Decks entspricht.
 * Verschiebt höchstens einen halben Beat nach vorn oder hinten.
 */
export function alignPhase(aM, tM, aS, tS) {
  const qM = beatPos(aM, tM), qS = beatPos(aS, tS);
  let d = (qM - Math.floor(qM)) - (qS - Math.floor(qS));
  if (d > 0.5) d -= 1; else if (d < -0.5) d += 1;
  return beatTime(aS, qS + d);
}
/** Tempo in Prozent für die Anzeige, eine Nachkommastelle. */
export const tempoPct = (rate) => Math.round((rate - 1) * 1000) / 10;

/**
 * Uhr eines Decks: Position aus Audio-Zeit, auch wenn sich das Tempo unterwegs ändert.
 * now = Audio-Uhr (Sekunden). Reine Rechnung, die App setzt die Audio-Quelle passend dazu.
 */
export function deckClock() {
  return {
    at: 0, t0: 0, rate: 1, on: false,
    pos(now) { return this.on ? this.at + (now - this.t0) * this.rate : this.at; },
    start(now) { if (!this.on) { this.t0 = now; this.on = true; } },
    stop(now) { if (this.on) { this.at = this.pos(now); this.on = false; } },
    seek(now, p) { this.at = p; this.t0 = now; },
    setRate(now, r) { this.at = this.pos(now); this.t0 = now; this.rate = r; },
  };
}

/**
 * Waveform in drei Bändern für die Deck-Ansicht: pro Zeitfenster (pps pro Sekunde) der Spitzenwert von Bass, Mitten, Höhen (0–255).
 * Einfache Filter erster Ordnung (Bass < 200 Hz, Höhen > 2,5 kHz), reicht für das Bild.
 */
export function waveBands(x, sr, pps = 150) {
  const hop = Math.max(1, Math.round(sr / pps)), n = Math.ceil(x.length / hop);
  const lo = new Uint8Array(n), mi = new Uint8Array(n), hi = new Uint8Array(n);
  const aL = 1 - Math.exp(-2 * Math.PI * 200 / sr), aH = 1 - Math.exp(-2 * Math.PI * 2500 / sr);
  let l = 0, h = 0, pl = 0, pm = 0, ph = 0;
  const flush = (i) => { lo[i] = Math.min(255, pl * 255) | 0; mi[i] = Math.min(255, pm * 255) | 0; hi[i] = Math.min(255, ph * 255) | 0; pl = pm = ph = 0; };
  for (let i = 0, k = 0; i < x.length; i++) {
    const s = x[i];
    l += aL * (s - l); h += aH * (s - h);
    const vL = Math.abs(l), vH = Math.abs(s - h), vM = Math.abs(h - l);
    if (vL > pl) pl = vL; if (vM > pm) pm = vM; if (vH > ph) ph = vH;
    if (++k === hop) { flush((i / hop) | 0); k = 0; }
  }
  if (x.length % hop) flush(n - 1);
  return { pps: sr / hop, lo, mi, hi };
}

/**
 * Gehörte Position: was gerade aus der Box kommt, wenn der Ausgang lag Sekunden hinterherhängt (z. B. Bluetooth).
 * p = Position im Audio-Thread (Sekunden), speed = Abspielgeschwindigkeit, loop = [Start, Ende] oder null.
 * Steht p in einem Loop, wird hinter dem Loop-Anfang ans Ende umgebrochen. Nur für die Anzeige, nie für Seek oder Sync.
 */
export function heardPos(p, lag, speed = 1, loop = null) {
  if (!(lag > 0)) return p;
  let x = p - lag * speed;
  if (loop && loop[1] > loop[0] && p >= loop[0] && p <= loop[1] && x < loop[0]) x = loop[1] - ((loop[0] - x) % (loop[1] - loop[0]));
  return Math.max(0, x);
}
