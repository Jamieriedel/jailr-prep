// Serato-Formate und ZIP in Node: Crates, database V2, Cues als „Serato Markers2“ in MP3 (Ton bleibt bitgenau), ZIP mit CRC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysedTrack } from './helpers.mjs';
import { crc32, zip } from '../../src/core/formats/zip.js';
import { seratoLoc, crateBytes, dbBytes, writeSeratoMp3, readM2, m2Payload, isM2Frame, ss32 } from '../../src/core/formats/serato.js';
import { cat, enc16, asc } from '../../src/core/bytes.js';
import { setSettings } from '../../src/core/settings.js';
import { DEFAULTS } from '../../src/core/constants.js';
import { RECIPES } from '../../src/core/cues/anchors.js';

const u16be = (s) => Buffer.from(enc16(s));

test('ZIP: CRC-32 und Inhalt lesbar', async () => {
  assert.equal(crc32(asc('123456789')), 0xcbf43926); // Prüfwert aus der Norm
  const buf = Buffer.from(await zip([{ name: 'LIESMICH.txt', data: 'Hallo Jürgen' }, { name: '_Serato_/x.crate', data: new Uint8Array([1, 2, 3]) }]).arrayBuffer());
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50);
  assert.equal(buf.readUInt16LE(eocd + 10), 2);
  const n1 = buf.readUInt16LE(26), d1 = buf.subarray(30 + n1, 30 + n1 + buf.readUInt32LE(18));
  assert.equal(buf.toString('utf8', 30, 30 + n1), 'LIESMICH.txt');
  assert.equal(d1.toString('utf8'), 'Hallo Jürgen');
  assert.equal(buf.readUInt32LE(14), crc32(d1));
});

test('Serato: Laufwerk und Pfad aus dem Track-Pfad', () => {
  assert.deepEqual(seratoLoc('/Volumes/JAILRSTICK/Contents/a.mp3'), { vol: 'JAILRSTICK', rel: 'Contents/a.mp3' });
  assert.deepEqual(seratoLoc('E:/Musik/a.mp3'), { vol: 'E-Laufwerk', rel: 'Musik/a.mp3' });
  assert.deepEqual(seratoLoc('/Users/dj/Music/a.mp3'), { vol: 'Systemlaufwerk', rel: 'Users/dj/Music/a.mp3' });
});

test('Serato: Crate und database V2', () => {
  const c = Buffer.from(crateBytes(['Contents/Jürgen/a – b.mp3']));
  assert.equal(c.toString('latin1', 0, 4), 'vrsn');
  assert.ok(c.includes(u16be('1.0/Serato ScratchLive Crate')));
  assert.ok(c.includes(u16be('Contents/Jürgen/a – b.mp3')));
  const t = { fname: 'a.MP3', title: 'Titel', artist: 'Artist', bpm: 128, dur: 125, key: 'Am', cam: '8A', keyRaw: 'Am', p: '/Volumes/X/Contents/a.mp3' };
  const d = Buffer.from(dbBytes([t], (x) => x.p));
  assert.ok(d.includes(u16be('2.0/Serato Scratch LIVE Database')));
  for (const s of ['mp3', 'Contents/a.mp3', 'Titel', 'Artist', '128.00', '02:05.00']) assert.ok(d.includes(u16be(s)), s);
});

/* ---------- Mini-MP3: ID3v2.3 mit Titel-Frame, danach „Audio“ ---------- */
const frame = (id, body) => cat([asc(id), new Uint8Array([0, 0, 0, body.length]), new Uint8Array([0, 0]), body]);
const audio = new Uint8Array(4000).map((_, i) => (i < 2 ? [0xff, 0xfb][i] : (i * 37) & 0xff));
function mp3(withTag = true) {
  if (!withTag) return audio.slice().buffer;
  const f = frame('TIT2', cat([new Uint8Array([0]), asc('Mein Titel')]));
  return cat([asc('ID3'), new Uint8Array([3, 0, 0, 0, 0, 0, f.length]), f, audio]).buffer;
}
function parse(u) {
  const size = ss32(u, 6), frames = [];
  let p = 10;
  while (p + 10 <= 10 + size) {
    const id = String.fromCharCode(...u.subarray(p, p + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fs = new DataView(u.buffer, u.byteOffset + p + 4, 4).getUint32(0);
    frames.push({ id, body: p + 10, len: fs });
    p += 10 + fs;
  }
  return { audio: u.subarray(10 + size), frames };
}
const markers = (u) => { const f = parse(u).frames.find((x) => x.id === 'GEOB' && isM2Frame(u, x.body, x.len)); return f ? readM2(m2Payload(u, f.body, f.len)) : null; };

test('Serato-Cues in MP3: Ton bitgenau, Tag erhalten, Cues lesbar, zweimal schreiben = gleich', async () => {
  setSettings({ ...DEFAULTS, writeLoop: true });
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { ok: true }; t.marks = [];
  for (const withTag of [true, false]) {
    const r = writeSeratoMp3(mp3(withTag), t);
    assert.equal(r.count, 7); // sechs Hot Cues und der Emergency Loop
    assert.equal(r.wrote, 7);
    const p = parse(r.bytes);
    assert.deepEqual([...p.audio], [...audio], 'Ton bitgenau');
    assert.deepEqual(p.frames.map((f) => f.id), withTag ? ['TIT2', 'GEOB'] : ['GEOB']);
    const m = markers(r.bytes);
    assert.deepEqual(m.map((e) => e.name), ['COLOR', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE', 'LOOP']);
    const cueA = m[1].data;
    assert.equal(new DataView(cueA.buffer, cueA.byteOffset + 2, 4).getUint32(0), 50); // A bei 0,05 s
    // nochmal über die fertige Datei: keine doppelten Cues, gleiche Bytes
    const again = writeSeratoMp3(r.bytes.slice().buffer, t);
    assert.deepEqual(markers(again.bytes).map((e) => e.name), m.map((e) => e.name));
    assert.deepEqual([...again.bytes], [...r.bytes]);
  }
});

test('Serato-Cues: mit abgeschalteten Cues nur die vorhandenen rekordbox-Hot-Cues, keine MP3 = Fehler', async () => {
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { cue: false }; t.marks = [{ num: 2, type: 0, start: 12.5, name: 'Vocal' }];
  const r = writeSeratoMp3(mp3(), t);
  assert.equal(r.wrote, 0);
  assert.deepEqual(markers(r.bytes).map((e) => e.name), ['COLOR', 'CUE']);
  assert.throws(() => writeSeratoMp3(new Uint8Array([1, 2, 3, 4]).buffer, t), /Keine gültige MP3/);
});

test('Serato-Cues: Highlight-Loops C und E kommen als gespeicherte Loops dazu, zweimal schreiben = gleich', async () => {
  setSettings({ ...DEFAULTS, writeLoop: true });
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { ok: true, rule: RECIPES.standard.rule, H2B: 8 }; t.marks = [];
  const r = writeSeratoMp3(mp3(false), t);
  assert.equal(r.wrote, 9);
  const m = markers(r.bytes), loops = m.filter((e) => e.name === 'LOOP').map((e) => new TextDecoder().decode(e.data.subarray(20)).replace(/\0+$/, ''));
  assert.deepEqual(loops, ['Emergency Loop 16 Beats', 'Highlight 1 16 Beats', 'Highlight 2 8 Beats']);
  const again = writeSeratoMp3(r.bytes.slice().buffer, t);
  assert.deepEqual([...again.bytes], [...r.bytes]);
  setSettings({ ...DEFAULTS });
});

test('Serato-Cues: Emergency Loop standardmäßig aus, alter eigener Loop fliegt raus, fremder Loop bleibt', async () => {
  setSettings({ ...DEFAULTS, writeLoop: true });
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { ok: true }; t.marks = [];
  const alt = writeSeratoMp3(mp3(false), t); // Stand vorher: mit Emergency Loop
  assert.deepEqual(markers(alt.bytes).filter((e) => e.name === 'LOOP').length, 1);
  setSettings({ ...DEFAULTS });
  const r = writeSeratoMp3(alt.bytes.slice().buffer, t);
  assert.equal(r.count, 6); // nur die sechs Hot Cues
  assert.deepEqual(markers(r.bytes).map((e) => e.name), ['COLOR', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE']);
  const neu = writeSeratoMp3(mp3(false), t);
  assert.equal(neu.wrote, 6);
  assert.ok(!markers(neu.bytes).some((e) => e.name === 'LOOP'));
});
