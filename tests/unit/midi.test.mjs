// Controller über MIDI: Nachrichten lesen, Mapping prüfen, übersetzen, anlernen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidi, msgKey, keyText, ACTIONS, PRESETS, okMapping, makeDecoder, guessControl, learn, confirm } from '../../src/core/control/midi.js';

const P = (...b) => parseMidi(b);

test('MIDI-Bytes lesen: Note an/aus, CC, Rest ignorieren', () => {
  assert.deepEqual(P(0x90, 0x0b, 127), { t: 'n', ch: 0, n: 11, v: 127, on: true });
  assert.equal(P(0x91, 0x0b, 0).on, false); // Note-On mit 0 = loslassen
  assert.deepEqual(P(0x81, 0x0b, 64), { t: 'n', ch: 1, n: 11, v: 0, on: false });
  assert.deepEqual(P(0xb6, 0x1f, 5), { t: 'c', ch: 6, n: 31, v: 5, on: true });
  assert.equal(P(0xf8, 0, 0), null);
  assert.equal(P(0xe0, 0, 64), null);
  assert.equal(parseMidi([0x90]), null);
  assert.equal(keyText(msgKey(P(0x90, 0x0b, 1))), 'Note 0B · Kanal 1');
  assert.equal(keyText('c:6:31'), 'CC 1F · Kanal 7');
});

test('FLX4-Vorlage: jede Aktion genau einmal, jede Nachricht eindeutig, alles ungeprüft', () => {
  const m = PRESETS.flx4.make();
  assert.equal(m.ctl.length, ACTIONS.length);
  assert.equal(new Set(m.ctl.map((c) => c.a)).size, ACTIONS.length);
  assert.equal(new Set(m.ctl.map((c) => c.m)).size, m.ctl.length);
  assert.ok(m.ctl.every((c) => c.ok === false));
  assert.deepEqual(okMapping(m), m); // übersteht Speichern und Laden
});

test('Mapping prüfen: Unbekanntes fliegt raus', () => {
  assert.equal(okMapping(null), null);
  assert.equal(okMapping({ v: 2, ctl: [] }), null);
  const r = okMapping({ v: 1, name: 'X', base: 'quatsch', ctl: [
    { a: 'd1.play', m: 'n:0:11', k: 'btn', ok: true },
    { a: 'd1.rakete', m: 'n:0:12', k: 'btn' },
    { a: 'd1.cue', m: 'n:16:12', k: 'btn' },
    { a: 'd1.cue', m: 'n:0:128', k: 'btn' },
    { a: 'd1.cue', m: 'n:0:12', k: 'weird' },
    { a: 'xf', m: 'c:6:31', k: 'abs14', ok: 'ja' },
  ] });
  assert.deepEqual(r, { v: 1, name: 'X', base: 'empty', ctl: [{ a: 'd1.play', m: 'n:0:11', k: 'btn', ok: true }, { a: 'xf', m: 'c:6:31', k: 'abs14', ok: false }] });
});

test('Übersetzen: Tasten, 14-Bit-Fader, Drehgeber', () => {
  const dec = makeDecoder(PRESETS.flx4.make());
  assert.deepEqual(dec.feed(P(0x90, 0x0b, 127)).map((e) => [e.a, e.v]), [['d1.play', true]]);
  assert.deepEqual(dec.feed(P(0x90, 0x0b, 0)).map((e) => [e.a, e.v]), [['d1.play', false]]);
  assert.deepEqual(dec.feed(P(0x97, 0x02, 127)).map((e) => e.a), ['d1.hc3']);
  assert.deepEqual(dec.feed(P(0x99, 0x07, 127)).map((e) => e.a), ['d2.hc8']);
  // Crossfader: MSB 64, dann LSB 0 → genau die Mitte in 14 Bit
  assert.equal(dec.feed(P(0xb6, 0x1f, 64))[0].v, 64 / 127);
  assert.equal(dec.feed(P(0xb6, 0x3f, 0))[0].v, (64 * 128) / 16383);
  assert.equal(dec.feed(P(0xb6, 0x3f, 0))[0].a, 'xf');
  // Browser 1/127, Jog um 64
  assert.equal(dec.feed(P(0xb6, 0x40, 1))[0].v, 1);
  assert.equal(dec.feed(P(0xb6, 0x40, 127))[0].v, -1);
  assert.equal(dec.feed(P(0xb1, 0x21, 62))[0].v, -2);
  assert.deepEqual(dec.feed(P(0x95, 0x7f, 127)), []); // unbekannt
  assert.deepEqual(makeDecoder(null).feed(P(0x90, 0x0b, 127)), []);
});

test('Anlernen: Art aus den Nachrichten erraten', () => {
  const cc = (ch, n, ...vs) => vs.map((v) => P(0xb0 | ch, n, v));
  assert.deepEqual(guessControl([P(0x90, 0x0b, 127), P(0x90, 0x0b, 0)], 'btn'), { m: 'n:0:11', k: 'btn' });
  assert.deepEqual(guessControl(cc(0, 0x10, 127), 'btn'), { m: 'c:0:16', k: 'btn' }); // Taste als CC
  assert.deepEqual(guessControl([...cc(0, 0x13, 10, 11), ...cc(0, 0x33, 5, 90)], 'abs14'), { m: 'c:0:19', k: 'abs14' });
  assert.deepEqual(guessControl(cc(0, 0x13, 10, 20, 30), 'abs14'), { m: 'c:0:19', k: 'abs' });
  // Jog: Berührung (Note) stört nicht, Werte um 64
  assert.deepEqual(guessControl([P(0x90, 0x36, 127), ...cc(0, 0x21, 65, 66, 65)], 'rel64'), { m: 'c:0:33', k: 'rel64' });
  assert.deepEqual(guessControl(cc(6, 0x40, 1, 1, 127), 'rel'), { m: 'c:6:64', k: 'rel' });
  assert.equal(guessControl([P(0x90, 0x36, 127)], 'rel64'), null);
  assert.equal(guessControl([], 'btn'), null);
});

test('Anlernen ersetzt die alte Belegung, Bestätigen markiert geprüft', () => {
  let m = PRESETS.flx4.make();
  m = learn(m, 'd1.cue', { m: 'n:0:11', k: 'btn' }); // nimmt Play die Nachricht weg
  assert.deepEqual(m.ctl.filter((c) => c.m === 'n:0:11').map((c) => [c.a, c.ok]), [['d1.cue', true]]);
  assert.equal(m.ctl.filter((c) => c.a === 'd1.cue').length, 1);
  assert.equal(m.ctl.some((c) => c.a === 'd1.play'), false);
  assert.equal(learn(m, 'quatsch', { m: 'n:0:1', k: 'btn' }), m);
  const m2 = confirm(m, 'd1.sync', 'n:0:88');
  assert.equal(m2.ctl.find((c) => c.a === 'd1.sync').ok, true);
  assert.equal(confirm(m2, 'd1.sync', 'n:0:88'), m2); // nichts Neues → gleiches Objekt
});
