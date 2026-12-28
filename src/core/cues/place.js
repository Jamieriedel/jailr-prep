// Cues von Hand setzen: Reihenfolge der Pads, „nächster Cue nach 16 Takten“, Partner in der richtigen Reihenfolge halten. Kein DOM.
// Slots heißen intern anders als auf den Pads: C = H1, E = H2, F = X, G = F, H = G.
import { T1 } from '../constants.js';
import { SKIPPABLE, okSkip } from './anchors.js';

/** Pads von A bis H, interne Namen. */
export const PADS = ['A', 'B', 'H1', 'D', 'H2', 'X', 'F', 'G'];
/** Abstände für „nächster Cue“, in Takten. */
export const NEXT_BARS = [-32, -16, -8, 8, 16, 32, 64];
/** Entfernen lassen sich nur die freiwilligen Cues. A, G und H braucht jeder Track für Ladepunkt und Mix-Out. */
export const removable = k => SKIPPABLE.includes(k);

/**
 * Von wo nach wo geht der nächste Schritt? sel: gewähltes Pad, at: Positionen {Slot: Takt|null}, want: ausdrücklich gewähltes Ziel.
 * Ist das gewählte Pad gesetzt, geht es zum nächsten Buchstaben. Ist es leer, wird es selbst gesetzt, gemessen ab dem Cue davor.
 */
export function nextStep(sel, at, want) {
  const i = PADS.indexOf(sel);
  if (i < 0) return null;
  if (at[sel] != null) return { from: sel, to: want && want !== sel && PADS.includes(want) ? want : PADS[i + 1] || PADS[i - 1] };
  for (let j = i - 1; j >= 0; j--) if (at[PADS[j]] != null) return { from: PADS[j], to: sel };
  for (let j = i + 1; j < PADS.length; j++) if (at[PADS[j]] != null) return { from: PADS[j], to: sel };
  return null;
}

/**
 * D liegt vor F und G vor H, sonst sperrt die Prüfung den Export. Setzt du einen der beiden hinter (oder vor) den anderen, rückt der Partner nach.
 * c: Ergebnis von computeCues vor dem Setzen. Rückgabe: Felder für t.manual (leer, wenn nichts nachrücken muss).
 */
export function pushPartner(c, k, b, nb, mixBars) {
  if (k === 'D' && c.X != null && c.X <= b && b < nb) return { X: Math.min(nb, b + T1) };
  if (k === 'X' && c.D != null && c.D >= b && b > 0) return { D: Math.max(0, b - T1) };
  if (k === 'F' && c.G <= b && b < nb) return { G: Math.min(nb, b + mixBars) };
  if (k === 'G' && c.F >= b && b > 0) return { F: Math.max(0, b - mixBars) };
  return {};
}

/** Liste der pro Track entfernten Cues ohne bzw. mit k. null = leer (wird nicht gespeichert). */
export const offWithout = (off, k) => { const o = okSkip(off).filter(x => x !== k); return o.length ? o : null; };
export const offWith = (off, k) => okSkip([...okSkip(off), k]);
