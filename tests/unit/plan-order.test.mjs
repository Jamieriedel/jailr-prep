// Mehrfach-Sortierung und Set-Vorschlag im Kern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { orderTracks, orderStats, okLevels, keyDist, ORDER_PRESETS } from '../../src/core/plan/order.js';
import { pickSet } from '../../src/core/plan/build.js';
import { parseKey } from '../../src/core/keys.js';

const at = (s, k) => (s.match(new RegExp(`\\s${k}="([^"]*)"`)) || [])[1] || '';
/** 80 echte Tracks (anonymisiert): die Liste mit 90, davon die ersten 80. Energie aus den Sternen, wie in der App ohne Analyse. */
function real(name, max = 1e9) {
  const xml = fs.readFileSync('tests/fixtures/real/collection-anon.xml', 'utf8'), T = new Map();
  for (const [s] of xml.matchAll(/<TRACK\b[^>]*Location=[^>]*>/g)) T.set(at(s, 'TrackID'), { id: at(s, 'TrackID'), title: at(s, 'Name'), artist: at(s, 'Artist'), genre: at(s, 'Genre'), bpm: +at(s, 'AverageBpm') || null, key: parseKey(at(s, 'Tonality')), energy: +at(s, 'Rating') / 51 || null, len: Math.max(60, +at(s, 'TotalTime') - 40) });
  const pl = xml.match(new RegExp(`<NODE Name="${name}" Type="1"[^>]*>([\\s\\S]*?)</NODE>`))[1];
  return [...new Set([...pl.matchAll(/Key="(\d+)"/g)].map((m) => m[1]))].map((id) => T.get(id)).slice(0, max);
}
const T = (id, genre, key, bpm, energy) => ({ id, genre, key: parseKey(key), bpm, energy, title: id });
const by = (items) => { const m = new Map(items.map((t) => [t.id, t])); return (ids) => ids.map((i) => m.get(i)); };

test('Alle bleiben drin: jede Vorlage gibt 80 echte Tracks vollständig und wiederholbar zurück', () => {
  const l = real('Liste 1080', 80), want = l.map((t) => t.id).sort();
  assert.equal(l.length, 80);
  for (const [k, p] of Object.entries(ORDER_PRESETS)) {
    const a = orderTracks(l, p.p);
    assert.deepEqual([...a].sort(), want, k);
    assert.deepEqual(orderTracks([...l].reverse(), p.p), a, `${k}: Ausgangsreihenfolge ist egal`);
  }
});

test('Immer härter: Tempo steigt über das ganze Set und springt nie weit zurück', () => {
  const l = real('Liste 1083'), s = orderStats(by(l)(orderTracks(l, ORDER_PRESETS.hart.p))), before = orderStats(l);
  assert.deepEqual(s.bpm.map(Math.round), [148, 170]);
  assert.ok(s.bpmBack < 3, `höchstens 3 BPM zurück, ist ${s.bpmBack}`);
  assert.ok(s.keyOk / s.keyAll > 0.6 && s.keyOk > 2 * before.keyOk, 'Tonarten passen deutlich öfter als vorher');
});

test('Rangfolge: Genre → Tonart → BPM → Energie, wörtlich', () => {
  const l = [T('a', 'Hard', '8A', 160, 5), T('b', 'Soft', '9A', 131, 2), T('c', 'Soft', '8A', 130, 1), T('d', 'Soft', '8A', 128, 3), T('e', 'Hard', '9A', 158, 4), T('f', 'Soft', '8A', 130, 3)];
  assert.deepEqual(orderTracks(l, [{ k: 'genre', d: 1 }, { k: 'key', d: 1 }, { k: 'bpm', d: 1, step: 0 }, { k: 'energy', d: 1 }]), ['d', 'c', 'f', 'b', 'e', 'a'], 'Soft vor Hard, 8A dann 9A, und Hard geht bei 9A weiter');
});

test('Richtung, Schrittweite, fehlende Werte', () => {
  const l = [T('a', 'x', '1A', 120, 3), T('b', 'x', '1A', 124, 1), T('c', 'x', '1A', 0, null), T('d', 'x', '1A', 121, 1)];
  assert.deepEqual(orderTracks(l, [{ k: 'bpm', d: 1, step: 0 }]), ['a', 'd', 'b', 'c'], 'ohne BPM ans Ende');
  assert.deepEqual(orderTracks(l, [{ k: 'bpm', d: -1, step: 0 }]), ['b', 'd', 'a', 'c']);
  assert.deepEqual(orderTracks(l, [{ k: 'bpm', d: 1, step: 2 }, { k: 'energy', d: 1 }]), ['d', 'a', 'b', 'c'], '120 und 121 sind eine Stufe, darin zählt die Energie');
});

test('Half Time zählt nur auf Wunsch als gleiches Tempo', () => {
  const l = [T('a', '', '1A', 170, 3), T('b', '', '1A', 86, 3), T('c', '', '1A', 174, 3)];
  assert.deepEqual(orderTracks(l, [{ k: 'bpm', d: 1, step: 0 }]), ['b', 'a', 'c']);
  assert.deepEqual(orderTracks(l, [{ k: 'bpm', d: 1, step: 0 }], { half: true }), ['a', 'b', 'c']);
});

test('Fixierte Plätze bleiben stehen, auch erster und letzter', () => {
  const l = real('Liste 1080', 80), ids = l.map((t) => t.id), locked = new Map([[0, ids[40]], [17, ids[3]], [79, ids[8]]]), o = orderTracks(l, ORDER_PRESETS.genre.p, { locked });
  for (const [p, id] of locked) assert.equal(o[p], id);
  assert.equal(new Set(o).size, 80);
  assert.equal(orderTracks(l.slice(0, 5), ORDER_PRESETS.hart.p, { locked: new Map([[70, ids[2]]]) }).length, 5, 'Platz hinter dem Ende geht nicht verloren');
});

test('okLevels: nur Bekanntes, jede Ebene einmal', () => {
  assert.equal(okLevels('x'), null); assert.equal(okLevels([]), null); assert.equal(okLevels([{ k: '__proto__' }, { k: 'constructor' }, null]), null);
  assert.deepEqual(okLevels([{ k: 'bpm', d: 7, step: 99 }, { k: 'bpm', d: -1 }, { k: 'key', d: -1, x: 1 }]), [{ k: 'bpm', d: 1, step: 2 }, { k: 'key', d: 1 }]);
  for (const p of Object.values(ORDER_PRESETS)) assert.deepEqual(okLevels(p.p), p.p);
});

test('keyDist läuft um das Rad', () => {
  const d = (a, b) => keyDist(parseKey(a), parseKey(b));
  assert.deepEqual([d('12A', '1A'), d('8A', '8B'), d('8A', '8A'), d('1A', '7A'), d('8A', null)], [1, 1, 0, 6, null]);
});

test('Randfälle: leer, ein Track, alles gleich', () => {
  assert.deepEqual(orderTracks([], ORDER_PRESETS.hart.p), []);
  assert.deepEqual(orderTracks([T('a', '', '', 0, null)], ORDER_PRESETS.hart.p), ['a']);
  assert.equal(orderTracks([T('a', '', '', 0, null), T('b', '', '', 0, null)], ORDER_PRESETS.hart.p).length, 2);
  assert.deepEqual(orderStats([]).bpm, null);
});

const cfg = (x) => ({ total: 3600, curve: (p) => 1.5 + 3 * p, opt: { tol: 4, half: false, boost: true, prio: 50 }, ...x });
const items = (l) => l.map((t) => ({ ...t, e: t.energy || 3 }));
test('pickSet: trifft die Dauer, hält Plätze, keine Doppelten', () => {
  const l = items(real('Liste 1086')), len = new Map(l.map((t) => [t.id, t.len])), locks = new Map([[2, l[100].id]]);
  const r = pickSet(l, cfg({ locks, intro: l[5].id, outro: l[9].id })), tot = r.reduce((x, id) => x + len.get(id), 0);
  assert.ok(Math.abs(tot - 3600) < 240, `Dauer ${tot}`);
  assert.equal(new Set(r).size, r.length);
  assert.deepEqual([r[0], r[2], r.at(-1)], [l[5].id, l[100].id, l[9].id]);
  assert.equal(pickSet(l.slice(0, 40), cfg({ all: true, budget: 100 })).length, 40);
  assert.deepEqual(pickSet([], cfg()), []);
});

test('pickSet: 480 Minuten aus 10.000 Tracks bleiben bedienbar', () => {
  const r = real('Liste 1086'), l = items(Array.from({ length: 10_000 }, (_, i) => ({ ...r[i % r.length], id: String(i), bpm: 120 + (i % 40), artist: 'A' + (i % 900) })));
  const t0 = performance.now(), ids = pickSet(l, cfg({ total: 480 * 60 })), ms = performance.now() - t0;
  assert.ok(ids.length > 60);
  assert.ok(ms < 45_000, `${Math.round(ms)} ms`); // nur gegen Einfrieren, großzügig für langsame CI-Rechner
});
