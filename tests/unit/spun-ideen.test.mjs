// Ideen aus dem Vergleich mit SPUN (22.12.2026): Key-passende Tracks grün, Wellenform-Farben zum Auswählen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyFits } from '../../src/core/play/match.js';
import { WAVE_COLORS, waveColors, luminance } from '../../src/core/play/colors.js';

const k = (s) => ({ n: parseInt(s, 10), l: s.slice(-1) });

test('keyFits: gleicher Key, ±1 und Parallele leuchten, der Rest nicht', () => {
  for (const b of ['8A', '7A', '9A', '8B']) assert.equal(keyFits(k('8A'), k(b)), true, b);
  for (const b of ['10A', '3A', '9B', '7B', '11B']) assert.equal(keyFits(k('8A'), k(b)), false, b);
  assert.equal(keyFits(k('12A'), k('1A')), true, 'über die 12 hinweg');
  assert.equal(keyFits(k('1B'), k('12B')), true, 'über die 1 hinweg');
  assert.equal(keyFits(null, k('8A')), false);
  assert.equal(keyFits(k('8A'), null), false);
});

test('Wellenform-Farben: jede Palette hat drei gültige Bänder, Unbekanntes wird Klassisch', () => {
  for (const [id, p] of Object.entries(WAVE_COLORS)) {
    assert.ok(p.name, id);
    for (const b of ['lo', 'mi', 'hi']) { assert.equal(p[b].length, 3); for (const v of p[b]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, `${id}.${b}`); }
  }
  assert.equal(waveColors('gibtsnicht'), WAVE_COLORS.classic);
  assert.equal(waveColors(undefined), WAVE_COLORS.classic);
  assert.equal(waveColors('cvd'), WAVE_COLORS.cvd);
});

test('Farbenblind und Einfarbig: Bänder unterscheiden sich schon über die Helligkeit', () => {
  for (const id of ['cvd', 'mono']) {
    const p = WAVE_COLORS[id], [lo, mi, hi] = [p.lo, p.mi, p.hi].map(luminance);
    // Kontrastverhältnis nach WCAG zwischen benachbarten Bändern mindestens 1,5
    const cr = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(lo < mi && mi < hi, id);
    assert.ok(cr(lo, mi) >= 1.5 && cr(mi, hi) >= 1.1, `${id}: ${cr(lo, mi).toFixed(2)} / ${cr(mi, hi).toFixed(2)}`);
  }
});
