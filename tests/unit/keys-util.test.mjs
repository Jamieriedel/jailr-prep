import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseKey, CAM2KEY } from '../../src/core/keys.js';
import { esc, clamp, fmtT, r1, pct, med, nfc, safeName } from '../../src/core/util.js';

test('parseKey: Camelot, Open Key, Notennamen, Schreibweisen', () => {
  const k = (s) => { const x = parseKey(s); return x ? x.n + x.l : null; };
  assert.equal(k('8A'), '8A');
  assert.equal(k(' 12b '), '12B');
  assert.equal(k('1m'), '8A');      // Open Key 1m = Am = 8A
  assert.equal(k('1d'), '8B');      // Open Key 1d = C = 8B
  assert.equal(k('Am'), '8A');
  assert.equal(k('A minor'), '8A');
  assert.equal(k('F#m'), '11A');
  assert.equal(k('Gbm'), '11A');
  assert.equal(k('F♯m'), '11A');
  assert.equal(k('Bb'), '6B');
  assert.equal(k('b♭'), '6B');
  assert.equal(k('C major'), '8B');
  assert.equal(k('13A'), null);
  assert.equal(k(''), null);
  assert.equal(k('xyz'), null);
  for (const [w, x] of Object.entries({ '08a': '8A', '01m': '8A', am: '8A', a: '11B', 'A min.': '8A', Amin: '8A', Cmaj: '8B', 'D♭ minor': '12A', 'Am / 8A': '8A', '8A - Am': '8A', '4B (Ab)': '4B',
    'A-Moll': '8A', Amoll: '8A', 'H-Moll': '10A', 'B-Dur': '6B', 'Es-Dur': '5B', 'Cis-Moll': '12A', 'Fis Dur': '2B', 'As-Moll': '1A', 'Des-Dur': '3B', 'E#m': '4A', 'B#': '8B', Fb: '12B', Cbm: '10A' })) assert.equal(k(w), x, w);
  for (const w of ['A foo', 'mixed', '0A', 'All', '13m', '-']) assert.equal(k(w), null, w);
  for (const [c, n] of Object.entries(CAM2KEY)) { assert.equal(k(n), c); assert.equal(k(c.toLowerCase()), c); }
  assert.equal(CAM2KEY['8A'], 'Am');
});

test('util', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(clamp(5), 1); assert.equal(clamp(-1), 0); assert.equal(clamp(5, 0, 10), 5);
  assert.equal(fmtT(0), '0:00'); assert.equal(fmtT(61.9), '1:01'); assert.equal(fmtT(NaN), '–'); assert.equal(fmtT(-3), '0:00');
  assert.equal(r1(1.26), 1.3);
  assert.equal(pct([5, 1, 3, NaN, 2, 4], 0.5), 3); assert.equal(pct([], 0.5), 0);
  assert.equal(med([3, 1, 2]), 2); assert.equal(med([4, 1, 2, 3]), 2.5); assert.equal(med([]), 0);
  assert.equal(nfc('Ä'), 'Ä');
  assert.equal(safeName('a/b:c*?.mp3'), 'a-b-c--.mp3'); assert.equal(safeName('..x'), 'x'); assert.equal(safeName(''), 'Playlist');
});
