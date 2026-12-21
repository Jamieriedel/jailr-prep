// Cues über Ankerpunkte und Abstände: ohne Regeln wie bisher, mit Regeln genau dort, wo die Regel sagt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysedTrack } from './helpers.mjs';
import { computeCues } from '../../src/core/cues/cues.js';
import { cueTimes, validate, cuesOn } from '../../src/core/cues/plan.js';
import { RECIPES, recipeOf, resolveCues, okRules, okAnchors, okRecipes, findAnchors, coupledBars, withCouple, styleRecipe, okStyle, okSkip, STYLE_DEFAULT } from '../../src/core/cues/anchors.js';
import { setSettings } from '../../src/core/settings.js';
import { DEFAULTS } from '../../src/core/constants.js';

const pos = (c) => ({ A: c.A, B: c.B, D: c.D, X: c.X, F: c.F, G: c.G, L: c.L });
const base = { A: 0, B: 16, H1: null, D: 16, H2: null, X: 32, F: 48, G: 56, L: 58 };
const anchors = [{ id: 'kick', b: 0 }, { id: 'drop1', b: 16 }, { id: 'break', b: 32 }, { id: 'outro', b: 56 }, { id: 'end', b: 64 }];
const res = (m) => resolveCues({ base, m, anchors, nb: 64, mixBars: 8 });

test('Anker: aus den Abschnitten des Testtracks', async () => {
  setSettings({ ...DEFAULTS });
  const c = computeCues(await analysedTrack({ bpm: 128 }));
  assert.deepEqual(Object.fromEntries(c.anchors.map((x) => [x.id, x.b])), { first: 0, kick: 0, drop1: 16, break: 32, drop2: 40, outro: 56, end: 64 });
  assert.ok(c.anchors.every((x) => !x.own));
});

test('Anker: eigene Verschiebungen gehen vor, ein fehlender Abschnitt fehlt auch als Anker', () => {
  const seg = [{ s: 0, t: 'intro' }, { s: 8, t: 'main' }, { s: 40, t: 'outro' }];
  const a = findAnchors({ nb: 48, seg, auto: { A: 0, G: 40 }, tail: 48, anc: { outro: 36, own: 20 } });
  const m = Object.fromEntries(a.map((x) => [x.id, x.b]));
  assert.equal(m.drop1, 8);
  assert.equal(m.break, undefined);
  assert.equal(m.drop2, undefined);
  assert.equal(m.outro, 36);
  assert.equal(m.own, 20);
  assert.equal(a.find((x) => x.id === 'outro').own, true);
});

test('Regeln: ohne Regeln exakt die Automatik', () => {
  const r = res({});
  assert.deepEqual(r.val, base);
  assert.ok(Object.values(r.src).every((s) => s === 'auto'));
  assert.deepEqual(r.errs, []);
});

test('Regeln: Anker plus Abstand in Beats, Ketten über andere Slots', () => {
  const r = res({ rule: { G: { a: 'outro', o: 0 }, F: { a: 'G', o: -64 }, B: { a: 'drop1', o: 32 } } });
  assert.equal(r.val.G, 56);
  assert.equal(r.val.F, 40);      // 64 Beats = 16 Takte vor H
  assert.equal(r.val.B, 24);      // 32 Beats = 8 Takte nach dem Drop
  assert.equal(r.src.F, 'rule');
  // H hängt an G (G + 32 Beats), G selbst bleibt automatisch: kein Kreis
  const r2 = res({ rule: { G: { a: 'F', o: 32 } } });
  assert.equal(r2.val.F, 48);
  assert.equal(r2.val.G, 56);
  assert.deepEqual(r2.errs, []);
});

test('Regeln: Partner folgt wie bei Handkorrekturen (G = H − Mix-Länge, D = F − 16 Takte)', () => {
  const r = res({ rule: { G: { a: 'outro', o: -16 }, X: { a: 'break', o: 16 } } });
  assert.equal(r.val.G, 52);
  assert.equal(r.val.F, 44);      // mixBars 8
  assert.equal(r.val.X, 36);
  assert.equal(r.val.D, 20);      // T1 = 16 Takte
});

test('Regeln: von Hand verschoben ist fest und schlägt die Regel', () => {
  const r = res({ G: 50, rule: { G: { a: 'outro', o: 0 }, F: { a: 'G', o: -32 } } });
  assert.equal(r.src.G, 'fix');
  assert.equal(r.val.G, 50);
  assert.equal(r.val.F, 42);      // folgt dem festen H
});

test('Regeln: passt sie nicht, gilt die Automatik und es gibt einen Hinweis', () => {
  const r = res({ rule: { B: { a: 'drop2', o: 0 }, G: { a: 'outro', o: 64 }, D: { a: 'X', o: 0 }, X: { a: 'D', o: 0 } } });
  assert.equal(r.val.B, 16);
  assert.equal(r.val.G, 56);      // 56 + 16 Takte läge hinter dem Track
  assert.deepEqual(r.errs.map((e) => [e.k, e.why]).sort(), [['B', 'anchor'], ['D', 'loop'], ['G', 'range']].sort());
  assert.ok(Number.isFinite(r.val.D) && Number.isFinite(r.val.X));
});

test('Rezepte: Standard am Testtrack, Export-Zeiten in rekordbox-Zeit', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  const auto = pos(computeCues(t));
  t.manual = { rule: RECIPES.standard.rule };
  const c = computeCues(t);
  assert.deepEqual(pos(c), { A: 0, B: 16, D: 16, X: 32, F: 40, G: 56, L: auto.L });
  assert.equal(c.src.F, 'rule');
  assert.equal(c.manual, true);
  assert.equal(cuesOn(t), true);
  assert.deepEqual(validate(t), []);
  const bar = 4 * 60 / 128;
  assert.ok(Math.abs(cueTimes(t).F - (0.05 + 40 * bar)) < 0.002);
  t.manual = { rule: RECIPES.lang.rule };
  const l = computeCues(t);
  assert.equal(l.F, 24);          // 32 Takte vor H
  assert.equal(l.D, 0);           // 32 Takte vor F = Trackanfang
  assert.equal(recipeOf(t.manual.rule), 'lang');
  t.manual = { rule: RECIPES.open.rule };
  assert.equal(computeCues(t).F, 54);
  assert.equal(recipeOf(null), 'auto');
});

test('Rezepte: zu lang für den Track wird gemeldet, Export bleibt gesperrt statt gekürzt', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { rule: { ...RECIPES.lang.rule, D: { a: 'X', o: -256 } } };
  const c = computeCues(t);
  assert.ok(c.info.some((x) => /Regel für D .*außerhalb/.test(x)), c.info.join(' | '));
  assert.equal(c.src.D, 'auto');
});

test('Anker verschieben zieht die Cues mit', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { rule: RECIPES.kurz.rule, anc: { outro: 52 } };
  const c = computeCues(t);
  assert.equal(c.G, 52);
  assert.equal(c.F, 44);
});

test('Gespeicherte Regeln und Anker werden geprüft', () => {
  assert.deepEqual(okRules({ G: { a: 'outro', o: -32 }, F: { a: 'F', o: 0 }, B: { a: 'nix', o: 0 }, D: { a: 'X', o: 1.5 }, Q: { a: 'outro', o: 0 } }), { G: { a: 'outro', o: -32 } });
  assert.equal(okRules([]), null);
  assert.deepEqual(okRules({}), {});                 // ausdrücklich Automatik
  assert.equal(okRules({ Q: 1 }), null);
  assert.deepEqual(okAnchors({ outro: 40, own: -1, foo: 3 }), { outro: 40 });
});

test('Highlights C und E: ohne Regel nicht gesetzt, mit Rezept auf den Drops, als Loop', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  let c = computeCues(t);
  assert.equal(c.H1, null);
  assert.equal(c.H2, null);
  assert.equal(cueTimes(t).H1, null);
  t.manual = { rule: RECIPES.standard.rule };
  c = computeCues(t);
  assert.equal(c.H1, 16);
  assert.equal(c.H2, 40);
  assert.equal(c.HB.H1, 16);
  const ct = cueTimes(t), beat = 60 / 128;
  assert.ok(Math.abs(ct.H1 - (0.05 + 64 * beat)) < 0.002);
  assert.ok(Math.abs(ct.H1e - ct.H1 - 16 * beat) < 0.002);
  assert.deepEqual(validate(t), []);
  t.manual = { rule: RECIPES.standard.rule, H2B: 8 };
  assert.ok(Math.abs(cueTimes(t).H2e - cueTimes(t).H2 - 8 * beat) < 0.002);
  // Loop über das Trackende hinaus wird gemeldet
  t.manual = { H1: 62 };
  assert.ok(validate(t).some((x) => /Highlight C endet nach dem Track/.test(x)), validate(t).join(', '));
});

test('Standard-Rezept: gilt für Tracks ohne eigene Regeln, {} am Track heißt ausdrücklich Automatik', async () => {
  const t = await analysedTrack({ bpm: 128 });
  try {
    setSettings({ ...DEFAULTS, recipe: 'kurz' });
    let c = computeCues(t);
    assert.equal(c.ruleFrom, 'default');
    assert.equal(c.F, 48);                  // H 56 − 8 Takte
    assert.equal(c.H1, 16);
    assert.equal(c.manual, false);          // nichts am Track geändert
    assert.equal(cuesOn(t), true);           // Cues sind nach der Analyse an (seit 21.12.2026)
    assert.equal(cuesOn({ ...t, manual: { cue: false } }), false); // pro Track abschaltbar
    t.manual = { rule: {} };
    c = computeCues(t);
    assert.equal(c.ruleFrom, 'track');
    assert.equal(c.H1, null);
    t.manual = { rule: RECIPES.lang.rule };
    assert.equal(computeCues(t).F, 24);     // eigenes Rezept des Tracks geht vor
  } finally { setSettings({ ...DEFAULTS }); t.manual = null; }
  assert.equal(computeCues(t).ruleFrom, 'auto');
});

test('Eigene Rezepte: als Standard nutzbar, gespeicherte werden geprüft', async () => {
  const t = await analysedTrack({ bpm: 128 });
  const mine = { id: 'u1', name: 'Mein Techno', rule: { G: { a: 'outro', o: 0 }, F: { a: 'G', o: -96 } } };
  try {
    setSettings({ ...DEFAULTS, recipe: 'u1', recipes: [mine] });
    const c = computeCues(t);
    assert.equal(c.F, 32);                  // 96 Beats = 24 Takte vor H
    assert.equal(recipeOf(c.rule, [mine]), 'u1');
  } finally { setSettings({ ...DEFAULTS }); }
  assert.deepEqual(okRecipes([mine, { id: 'u1', name: 'doppelt', rule: mine.rule }, { id: 'x', name: 'falsche id', rule: mine.rule }, { id: 'u2', name: '  ', rule: mine.rule }, { id: 'u3', name: 'leer', rule: {} }, null]), [mine]);
  assert.deepEqual(okRecipes('kaputt'), []);
});

test('Paare koppeln: A liegt n Takte vor B, B setzen zieht A mit', () => {
  const rule = withCouple({}, 'A', 8);
  assert.deepEqual(rule, { A: { a: 'B', o: -32 } });
  assert.equal(coupledBars(rule, 'A'), 8);
  let r = res({ rule });
  assert.equal(r.val.A, 8);            // B automatisch bei 16
  assert.equal(r.src.A, 'rule');
  r = res({ rule, B: 40 });            // du setzt B von Hand
  assert.equal(r.val.B, 40);
  assert.equal(r.val.A, 32);
  r = res({ rule, B: 4 });             // zu nah am Anfang: Automatik statt negativ
  assert.equal(r.src.A, 'auto');
  assert.ok(r.errs.some((e) => e.k === 'A' && e.why === 'range'));
  assert.deepEqual(okRules(rule), rule); // übersteht Sicherung und Abgleich
});

test('Paare koppeln: G liegt n Takte vor H, Rückverweis fällt weg, Aus entfernt nur die Kopplung', () => {
  const rule = withCouple({ G: { a: 'F', o: 32 }, B: { a: 'drop1', o: 0 } }, 'F', 16);
  assert.deepEqual(rule, { F: { a: 'G', o: -64 }, B: { a: 'drop1', o: 0 } });
  const r = res({ rule, G: 60 });
  assert.equal(r.val.F, 44);
  assert.deepEqual(withCouple(rule, 'F', 0), { B: { a: 'drop1', o: 0 } });
  assert.deepEqual(withCouple({ F: { a: 'outro', o: -8 } }, 'F', 0), { F: { a: 'outro', o: -8 } }); // fremde Regel bleibt
  assert.equal(coupledBars({ F: { a: 'outro', o: -64 } }, 'F'), 0);
});

test('Mein Cue-Stil: Standard ändert nichts, Fragen werden zu Regeln und übersprungenen Cues', async () => {
  assert.deepEqual(styleRecipe(STYLE_DEFAULT), { rule: {}, skip: [] });
  assert.deepEqual(styleRecipe(null), { rule: {}, skip: [] });
  const y = { a: '32', b: 'drop1', g: '16', tr: false, hl: true };
  const { rule, skip } = styleRecipe(y);
  assert.deepEqual(rule, { A: { a: 'B', o: -128 }, B: { a: 'drop1', o: 0 }, F: { a: 'G', o: -64 }, H1: { a: 'drop1', o: 0 }, H2: { a: 'drop2', o: 0 } });
  assert.deepEqual(skip, ['D', 'X']);
  assert.deepEqual(okRules(rule), rule);
  assert.deepEqual(styleRecipe({ a: 'kick', b: 'off' }), { rule: { A: { a: 'kick', o: 0 } }, skip: ['B'] });
  assert.deepEqual(okStyle({ a: 'quatsch', b: 'off', tr: 'ja' }), { ...STYLE_DEFAULT, b: 'off' });
  assert.deepEqual(okSkip(['D', 'A', 'X', 'zz']), ['D', 'X']); // A, G, H lassen sich nicht abschalten
});

test('Mein Cue-Stil: übersprungene Cues fehlen, der Rest bleibt wie die Automatik', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  const before = computeCues(t);
  assert.ok(before.D != null && before.B != null);
  try {
    setSettings({ ...DEFAULTS, skip: ['B', 'D', 'X'] });
    const c = computeCues(t);
    assert.equal(c.B, null); assert.equal(c.D, null); assert.equal(c.X, null);
    for (const k of ['A', 'F', 'G', 'L']) assert.equal(c[k], before[k], k);
    assert.deepEqual(validate({ ...t, manual: { ok: true } }), []);
    const ct = cueTimes(t);
    assert.equal(ct.B, null); assert.equal(ct.D, null);
  } finally { setSettings({ ...DEFAULTS }); }
});
