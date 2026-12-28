// Formate: rekordbox-Stick (export.pdb, ANLZ), AIFF, ID3-Cover. Testdaten entstehen im Speicher.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { parseAiff } from '../../src/core/formats/aiff.js';
import { readApic, ssz } from '../../src/core/formats/id3.js';
import { buildPdb, buildAnlzDat, buildAnlzExt } from '../fixtures/lib/pioneer.mjs';

const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

test('export.pdb: Tracks, Artists, Alben, Keys, Playlists, Einträge', () => {
  const pdb = buildPdb({
    tracks: [
      { id: 7, title: 'Eins', artist: 'Künstlerin', album: 'Platte', genre: 'Techno', key: '8A', bpm: 128.5, dur: 301, size: 12345678, sr: 44100, bitrate: 320, rating: 4, comment: 'Kommentar mit Ümlaut', path: '/Contents/K/Eins.mp3', anlz: '/PIONEER/USBANLZ/P001/0001/ANLZ0000.DAT' },
      { id: 9, title: 'Zwei', artist: 'B', album: '', genre: '', key: '', bpm: 124, dur: 200, size: 1, sr: 48000, bitrate: 1411, path: '/Contents/B/Zwei.wav', anlz: '' },
    ],
    playlists: [{ id: 1, parent: 0, name: 'Ordner', folder: true }, { id: 2, parent: 1, name: 'Liste', tracks: [9, 7] }],
  });
  const lib = RB.parse(ab(pdb));
  assert.equal(lib.tracks.length, 2);
  const t = lib.tracks.find((x) => x.id === 7);
  assert.deepEqual({ title: t.title, artist: t.artist, album: t.album, genre: t.genre, key: t.key, bpm: t.bpm, dur: t.dur, size: t.size, sr: t.sr, bitrate: t.bitrate, rating: t.rating, comment: t.comment, path: t.path, file: t.file, anlz: t.anlz },
    { title: 'Eins', artist: 'Künstlerin', album: 'Platte', genre: 'Techno', key: '8A', bpm: 128.5, dur: 301, size: 12345678, sr: 44100, bitrate: 320, rating: 4, comment: 'Kommentar mit Ümlaut', path: '/Contents/K/Eins.mp3', file: 'Eins.mp3', anlz: '/PIONEER/USBANLZ/P001/0001/ANLZ0000.DAT' });
  assert.deepEqual(lib.tree.map((n) => [n.id, n.parent, n.folder, n.name]), [[1, 0, true, 'Ordner'], [2, 1, false, 'Liste']]);
  assert.deepEqual(lib.entries.map((e) => [e.pl, e.idx, e.track]), [[2, 1, 9], [2, 2, 7]]);
});

test('export.pdb: unbekanntes Format wird abgelehnt', () => {
  const bad = Buffer.alloc(4096); bad.writeUInt32LE(100, 4); // Seitengröße unplausibel
  assert.throws(() => RB.parse(ab(bad)), /unbekanntes Format/);
});

test('ANLZ: Beatgrid, Hot Cues, Memory Cues, Loops, Vorschau; EXT bevorzugt', () => {
  const beats = Array.from({ length: 12 }, (_, i) => ({ n: (i % 4) + 1, bpm: i < 8 ? 128 : 130, t: 0.05 + i * 0.46875 }));
  const cues = [{ hot: 1, start: 1.5 }, { hot: 3, start: 10, end: 12 }, { hot: 0, start: 0.05 }];
  const dat = RB.anlz(ab(buildAnlzDat({ beats, cues, preview: Array.from({ length: 400 }, (_, i) => i % 32) })));
  assert.equal(dat.beats.length, 12);
  assert.deepEqual(dat.beats[8], { n: 1, bpm: 130, t: 3.8 });
  assert.deepEqual(dat.cob.map((c) => [c.num, c.type, c.start, c.end]), [[0, 0, 1.5, null], [2, 4, 10, 12], [-1, 0, 0.05, null]]);
  assert.equal(dat.pv.length, 100);
  const ext = RB.anlz(ab(buildAnlzExt({ cues })));
  assert.deepEqual(ext.co2.map((c) => [c.num, c.type, c.start, c.end]), [[0, 0, 1.5, null], [2, 4, 10, 12], [-1, 0, 0.05, null]]);
  assert.deepEqual(RB.anlz(new ArrayBuffer(10)), { beats: [], cob: [], co2: [], pv: [] });
});

function aiff({ le = false, frames = 4, ch = 2, sr = 44100 } = {}) {
  const data = Buffer.alloc(frames * ch * 2);
  for (let i = 0; i < frames * ch; i++) le ? data.writeInt16LE(i * 1000 - 3000, i * 2) : data.writeInt16BE(i * 1000 - 3000, i * 2);
  const comm = Buffer.alloc(le ? 26 : 18);
  comm.writeUInt16BE(ch, 0); comm.writeUInt32BE(frames, 2); comm.writeUInt16BE(16, 6);
  // 80-Bit-Extended für die Abtastrate
  const e = Math.floor(Math.log2(sr)); comm.writeUInt16BE(16383 + e, 8); comm.writeUInt32BE(Math.round((sr / 2 ** e) * 2 ** 31) >>> 0, 10);
  if (le) comm.write('sowt', 18);
  const chunk = (id, b) => { const h = Buffer.alloc(8); h.write(id, 0); h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b, b.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
  const ssnd = chunk('SSND', Buffer.concat([Buffer.alloc(8), data]));
  const body = Buffer.concat([Buffer.from(le ? 'AIFC' : 'AIFF'), chunk('COMM', comm), ssnd]);
  const h = Buffer.alloc(8); h.write('FORM', 0); h.writeUInt32BE(body.length, 4);
  return Buffer.concat([h, body]);
}
test('AIFF und AIFC (sowt) 16 Bit', () => {
  for (const le of [false, true]) {
    const a = parseAiff(ab(aiff({ le })));
    assert.equal(a.sr, 44100); assert.equal(a.frames, 4); assert.equal(a.ch.length, 2);
    assert.deepEqual([...a.ch[0]].map((x) => Math.round(x * 32768)), [-3000, -1000, 1000, 3000]);
    assert.deepEqual([...a.ch[1]].map((x) => Math.round(x * 32768)), [-2000, 0, 2000, 4000]);
  }
  assert.throws(() => parseAiff(ab(Buffer.from('RIFF0000WAVE'))), (e) => e.code === 'decode');
});

test('ID3v2.3: Cover (APIC) finden', async () => {
  const img = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const apicBody = Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0'), Buffer.from([3]), Buffer.from('\0'), img]);
  const fh = Buffer.alloc(10); fh.write('APIC', 0); fh.writeUInt32BE(apicBody.length, 4);
  const tit = Buffer.concat([Buffer.from('TIT2'), Buffer.from([0, 0, 0, 4, 0, 0]), Buffer.from([0]), Buffer.from('abc')]);
  const frames = Buffer.concat([tit, fh, apicBody]);
  const syncsafe = (n) => Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
  const tag = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0]), syncsafe(frames.length), frames]);
  assert.equal(ssz(tag, 6), frames.length);
  const blob = readApic(new Uint8Array(tag));
  assert.equal(blob.type, 'image/png');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), img);
  assert.equal(readApic(new Uint8Array([1, 2, 3])), null);
});
