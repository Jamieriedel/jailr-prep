// Set Master in Node: dieselbe Aufnahme wie im E2E-Test, dieselben Einstellungen wie die App.
// Die gerenderte WAV muss Byte für Byte der Golden File aus dem Browser entsprechen (tests/e2e/golden/setmaster.wav.json).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { SMCORE } from '../../src/core/master/setmaster.js';

const FX = path.resolve('tests/fixtures/generated');
let rec, wavFile;
before(() => {
  execFileSync('node', ['tests/fixtures/make-fixtures.mjs'], { stdio: 'ignore' }); // baut nur, wenn sich der Generator geändert hat
  rec = JSON.parse(fs.readFileSync(path.join(FX, 'manifest.json'), 'utf8')).recording;
  wavFile = new File([fs.readFileSync(path.join(FX, rec.wav))], path.basename(rec.wav));
});

/** Kleine WAV im Speicher (16 Bit PCM). */
function wav(ch, fs_, frames, f = () => 0) {
  const b = Buffer.alloc(44 + frames * ch * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + frames * ch * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22);
  b.writeUInt32LE(fs_, 24); b.writeUInt32LE(fs_ * ch * 2, 28); b.writeUInt16LE(ch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(frames * ch * 2, 40);
  for (let i = 0; i < frames * ch; i++) b.writeInt16LE(Math.round(f(i) * 32767), 44 + i * 2);
  return new File([b], 'x.wav');
}

test('Set Master: WAV-Prüfungen beim Öffnen', async () => {
  const C = SMCORE();
  await assert.rejects(C.open(new File([Buffer.from('kein wav, nur text')], 'a.wav')), /keine WAV-Datei/);
  await assert.rejects(C.open(wav(2, 22050, 22050 * 6)), /Abtastrate 22050/);
  await assert.rejects(C.open(wav(2, 44100, 44100 * 2)), /kürzer als 5 Sekunden/);
  const src = await C.open(wav(1, 48000, 48000 * 6, (i) => Math.sin(i / 10) * 0.5));
  assert.deepEqual([src.fs, src.ch, src.bits, src.frames], [48000, 1, 16, 288000]);
  const r = await src.read(0, 4);
  assert.deepEqual([...r.L], [...r.R]); // Mono wird auf beide Seiten gelegt
});

test('Set Master: Analyse findet genau die eine Lücke', async () => {
  const C = SMCORE(), src = await C.open(wavFile), an = await C.analyse(src);
  assert.equal(an.gaps.length, 1);
  assert.ok(Math.abs(an.gaps[0].t - rec.gapAt) < 0.3, `Lücke bei ${an.gaps[0].t}`);
  assert.ok(Math.abs(an.gaps[0].d - rec.gapLen) < 0.2, `Länge ${an.gaps[0].d}`);
  assert.equal(an.gaps[0].on, true);
  assert.ok(an.lufs > -20 && an.lufs < 0, `LUFS ${an.lufs}`);
  assert.ok(Math.abs(an.dur - rec.dur) < 0.01);
});

test('Set Master: Rendern in Node = Rendern im Browser (Golden File, Byte für Byte)', async () => {
  const C = SMCORE(), src = await C.open(wavFile), an = await C.analyse(src);
  // wie die App: Start kurz vor dem ersten Ton, Lücken an, Ausblenden, Pegel angleichen, -10 LUFS
  const o = { start: Math.max(0, Math.round((an.first - 0.005) * 1000) / 1000), fadeIn: false, sweep: false, fadeOut: true, level: true, target: -10, gaps: an.gaps.filter((g) => g.on).map((g) => g.t) };
  const parts = [];
  const r = await C.render(src, an, o, () => {}, async (b) => { parts.push(Buffer.from(b)); }, () => false);
  const out = Buffer.concat(parts);
  const want = JSON.parse(fs.readFileSync('tests/e2e/golden/setmaster.wav.json', 'utf8'));
  assert.equal(out.length, want.bytes);
  assert.equal(crypto.createHash('sha256').update(out).digest('hex'), want.sha256);
  assert.ok(r.tp <= -0.5, `True Peak ${r.tp}`); // Limiter hält die Spitzen unter 0 dBTP
  assert.ok(Math.abs(r.lufs - -10) < 1, `LUFS ${r.lufs}`);
  assert.equal(r.echo.length, 1);
});
