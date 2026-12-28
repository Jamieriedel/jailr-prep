// Suche, Smart Playlists und Duplikate (src/core/library/query.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, matchQuery, findDuplicates, dupKey, cleanTags, COLORS, colorFromHex } from '../../src/core/library/query.js';

const T = (o) => ({ title: '', artist: '', album: '', genre: '', cam: '', keyName: '', bpm: 0, energy: 0, tags: [], note: '', color: -1, analyzed: true, dup: false, ...o });
const tr = [
  T({ id: 'a', title: 'Lagerhalle', artist: 'Jürgen', genre: 'Techno', cam: '8A', bpm: 128, energy: 4, tags: ['peak', 'hart'], color: 1 }),
  T({ id: 'b', title: 'Sonnenaufgang (Original Mix)', artist: 'Anna', genre: 'House', cam: '9A', bpm: 122, energy: 2, tags: ['warmup'], note: 'gut zum Einstieg' }),
  T({ id: 'c', title: 'Sonnenaufgang', artist: 'Anna', genre: 'House', cam: '9B', bpm: 0, energy: 0, analyzed: false }),
  T({ id: 'd', title: 'Sonnenaufgang (Kai Remix)', artist: 'Anna', cam: '10A', bpm: 124.6, energy: 3 }),
];
const ids = (q) => { const p = parseQuery(q); return tr.filter((t) => matchQuery(p, t)).map((t) => t.id).join(''); };

test('Leere Suche passt auf alles, Wörter in allen Feldern, ohne Akzente', () => {
  assert.equal(ids(''), 'abcd');
  assert.equal(ids('techno'), 'a');
  assert.equal(ids('jurgen'), 'a');
  assert.equal(ids('einstieg'), 'b');
  assert.equal(ids('sonnenaufgang -remix'), 'bc');
  assert.equal(ids('"kai remix"'), 'd');
});

test('Tags, Farbe, Key', () => {
  assert.equal(ids('#warmup'), 'b');
  assert.equal(ids('#Peak'), 'a');
  assert.equal(ids('-#peak'), 'bcd');
  assert.equal(ids('farbe:rot'), 'a');
  assert.equal(ids('key:9a,10A'), 'bd');
});

test('BPM und Energie mit Bereichen', () => {
  assert.equal(ids('bpm:123,5'), 'bd'); // ±1,5 BPM
  assert.equal(ids('bpm:124'), 'd');
  assert.equal(ids('bpm:120-125'), 'bd');
  assert.equal(ids('bpm:>125'), 'a');
  assert.equal(ids('bpm:<123'), 'b');
  assert.equal(ids('energie:3-5'), 'ad');
  assert.equal(ids('energie:>3'), 'a');
  assert.equal(ids('energie:>=3'), 'ad');
  assert.equal(ids('e:2'), 'b');
});

test('ist:…', () => {
  const p = parseQuery('ist:offen');
  assert.equal(tr.filter((t) => matchQuery(p, t)).map((t) => t.id).join(''), 'c');
  assert.equal(ids('ist:notiz'), 'b');
  assert.equal(ids('ist:tags'), 'ab');
  assert.equal(ids('ist:farbe'), 'a');
});

test('Unverständliches meldet einen Fehler statt still nichts zu finden', () => {
  assert.equal(parseQuery('bpm:schnell').errors.length, 1);
  assert.equal(parseQuery('farbe:türkis').errors.length, 1);
  assert.equal(parseQuery('key:H-Moll').errors.length, 1);
  assert.equal(parseQuery('techno bpm:128').errors.length, 0);
});

test('Duplikate: Original Mix zählt als gleich, Remix nicht', () => {
  assert.equal(dupKey('Sonnenaufgang (Original Mix)', 'Anna'), dupKey('sonnenaufgang', 'ANNA'));
  assert.notEqual(dupKey('Sonnenaufgang (Kai Remix)', 'Anna'), dupKey('Sonnenaufgang', 'Anna'));
  assert.equal(dupKey('Track feat. Bob', 'Anna'), dupKey('Track', 'Anna'));
  const d = findDuplicates(tr);
  assert.deepEqual([...d.keys()].sort(), ['b', 'c']);
  assert.deepEqual(d.get('b'), ['b', 'c']);
  const withDup = tr.map((t) => ({ ...t, dup: d.has(t.id) }));
  const p = parseQuery('ist:doppelt');
  assert.deepEqual(withDup.filter((t) => matchQuery(p, t)).map((t) => t.id), ['b', 'c']);
});

test('Tags säubern und Farben', () => {
  assert.deepEqual(cleanTags('#Peak, peak ,  Warm  up,,'), ['peak', 'warm up']);
  assert.equal(cleanTags(Array.from({ length: 30 }, (_, i) => 't' + i)).length, 20);
  assert.equal(COLORS.length, 8);
  assert.equal(colorFromHex('0xff0000'), 1);
  assert.equal(colorFromHex('0x123456'), -1);
});
