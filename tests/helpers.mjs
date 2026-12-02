import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jailr-'));
export function genXml(name, args = []) {
  const out = path.join(TMP, name);
  if (!fs.existsSync(out)) execFileSync('python3', [path.join(path.dirname(new URL(import.meta.url).pathname), 'gen_xml.py'), out, ...args]);
  return out;
}
// open the app without the first-run tutorial
export async function open(page, url, q = '') {
  await page.goto(url + '?notour' + q);
  await page.waitForFunction(() => typeof state === 'object' && document.querySelector('#main').innerHTML.length > 0);
}
export async function loadXml(page, file) {
  await page.setInputFiles('#inXml', file);
  await page.waitForFunction(() => state.source === 'xml' && state.tracks.size > 0 && state.ready, null, { timeout: 60000 });
}
// synthetic audio with known grid (tests/gen_audio.py), cached per name
export function genAudio(name, args = []) {
  const out = path.join(TMP, name), truth = out + '.json';
  if (!fs.existsSync(out)) execFileSync('python3', [path.join(path.dirname(new URL(import.meta.url).pathname), 'gen_audio.py'), out, '--truth', truth, ...args]);
  return { file: out, truth: JSON.parse(fs.readFileSync(truth, 'utf8')) };
}
export function ffmpeg(src, name, args = []) {
  const out = path.join(TMP, name);
  if (!fs.existsSync(out)) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, ...args, out]);
  return out;
}
const xa = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// a collection XML for real files: [{file, bpm, offset, dur, loc?, kind?, marks?}]
export function audioLib(name, items, { product = '7.1.3' } = {}) {
  const out = path.join(TMP, name);
  const tr = items.map((it, i) => {
    const fn = path.basename(it.file), loc = it.loc || 'file://localhost/Users/dj/Music/' + encodeURIComponent(fn);
    const tempo = it.bpm ? `<TEMPO Inizio="${it.offset.toFixed(3)}" Bpm="${it.bpm.toFixed(2)}" Metro="4/4" Battito="1"/>` : '';
    const marks = (it.marks || []).map(m => `<POSITION_MARK Name="${xa(m.name || '')}" Type="${m.type || 0}" Start="${m.start.toFixed(3)}" Num="${m.num}"${m.end != null ? ` End="${m.end.toFixed(3)}"` : ''}/>`).join('');
    return `<TRACK TrackID="${i + 1}" Name="${xa(it.title || fn)}" Artist="${xa(it.artist || 'Test')}" Genre="Test" Kind="${it.kind || 'WAV File'}" Size="${fs.statSync(it.file).size}" TotalTime="${Math.round(it.dur)}" AverageBpm="${(it.bpm || 0).toFixed(2)}" BitRate="1411" SampleRate="44100" Comments="${xa(it.comments || '')}" Rating="0" Location="${xa(loc)}" Tonality="${it.key || 'Am'}">${tempo}${marks}</TRACK>`;
  }).join('\n');
  fs.writeFileSync(out, `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="${product}" Company="AlphaTheta"/><COLLECTION Entries="${items.length}">\n${tr}\n</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Name="Test" Type="1" KeyType="0" Entries="${items.length}">${items.map((_, i) => `<TRACK Key="${i + 1}"/>`).join('')}</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>\n`);
  return out;
}
export async function addAudio(page, files) {
  await page.setInputFiles('#inFiles', files);
  await page.waitForFunction(n => [...state.tracks.values()].filter(t => t.file).length >= n, files.length, { timeout: 30000 });
}
export async function analyzeAll(page) {
  await page.evaluate(() => analyzeIds([...state.tracks.keys()], true));
  await page.waitForFunction(() => !state.busy, null, { timeout: 180000 });
  return page.evaluate(() => [...state.tracks.values()].map(t => ({ title: t.title, status: t.status, err: t.error })));
}
