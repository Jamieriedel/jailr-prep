// Die Farben für Canvas/SVG (src/ui/theme.js) müssen zu den CSS-Tokens in src/app.html passen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { T, a } from '../../src/ui/theme.js';
import { CUE } from '../../src/core/constants.js';

const root = fs.readFileSync('src/app.html', 'utf8').match(/:root\{([\s\S]*?)\n\}/)[1];
const tok = Object.fromEntries([...root.matchAll(/--([\w-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

test('theme.js und :root in app.html haben dieselben Grundfarben', () => {
  for (const [k, v] of Object.entries(T)) assert.equal(tok[k]?.toUpperCase(), v.toUpperCase(), `--${k}`);
});

test('Cue-Farben im CSS entsprechen constants.js', () => {
  const css = { A: 'cA', B: 'cB', H1: 'cH1', D: 'cD', H2: 'cH2', X: 'cX', F: 'cF', G: 'cG', L: 'cL' };
  for (const [k, v] of Object.entries(css)) assert.equal(tok[v].toUpperCase(), CUE[k].col.toUpperCase(), `--${v} = Cue ${k}`);
});

test('Skalen für Schrift und Abstand sind da', () => {
  for (const k of ['fs-xs', 'fs-s', 'fs-m', 'fs-l', 'fs-xl', 'fs-2xl', 's1', 's2', 's3', 's4', 's5', 's6', 'touch']) assert.ok(tok[k], `--${k}`);
  assert.equal(parseInt(tok.touch), 44);
});

test('a() macht aus Hex eine rgba-Farbe', () => {
  assert.equal(a('#0B0C0E', 0.5), 'rgba(11,12,14,0.5)');
});
