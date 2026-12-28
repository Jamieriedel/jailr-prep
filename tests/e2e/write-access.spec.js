// Schreibwege mit Ordnerzugriff (Chrome/Edge am Desktop), über die Test-Attrappe fake-fs.js:
// feste XML-Datei überschreiben, Serato-Cues in MP3s schreiben, Active Loops auf dem Stick setzen.
// Geprüft wird, was danach wirklich auf der „Platte“ liegt, inklusive der Sicherheitsnetze.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, manifest, openApp, expectNoErrors, loadCollection, connectMusic, selectPlaylist, analyze, golden, enableAndConfirmCues } from './helpers.js';
import { sandbox, installFakeFs } from './fake-fs.js';

// Meldungen bleiben im Verlauf der Statuszeile stehen: gezählt wird, wie oft eine passende Meldung schon kam.
// Diese Tests prüfen auch den Emergency Loop. Der ist seit 20.12.2026 standardmäßig aus, hier also einschalten.
const LOOP_ON = { writeLoop: true };
const toast = (page, re, n = 1) => expect(page.locator('#toasts .toast').filter({ hasText: re })).toHaveCount(n, { timeout: 60_000 });

async function pickStickOrMusic(page) {
  await page.locator('#btnSrc').click();
  await page.locator('#pillMusic').click();
}

test('Feste XML-Datei: einmal wählen, danach ohne Dialog überschreiben, Rücklesen', async ({ page }) => {
  const fake = await installFakeFs(page, sandbox());
  const errors = await openApp(page, { pickers: true });
  await loadCollection(page);
  await connectMusic(page);
  await selectPlaylist(page, 'Alle');
  await analyze(page);
  await enableAndConfirmCues(page);

  const exportXml = async () => {
    await page.locator('#viewSw [data-view="export"]').click();
    await page.locator('#expv [data-x="xml"]').click();
    await expect(page.locator('#xDiff')).toContainText('Tracks mit Cues');
    await page.locator('#xGo').click();
    await expect(page.locator('#modal')).toContainText('geprüft');
  };
  fake.pick('save', 'rekordbox/WAVR.xml');
  await exportXml();
  expect(fake.picks.map((p) => [p.kind, p.opt?.suggestedName])).toEqual([['save', 'WAVR.xml']]);
  const xml = fake.read('rekordbox/WAVR.xml').toString('utf8');
  golden('export-alle.xml', xml); // derselbe Inhalt wie beim Download
  await expect(page.locator('#modal')).toContainText('Einmal einrichten');
  await page.keyboard.press('Escape');

  // Zweites Mal: gemerkte Datei, kein Dialog. Was vorher drin stand, wird ersetzt.
  fs.writeFileSync(fake.file('rekordbox/WAVR.xml'), 'alt');
  await exportXml();
  expect(fake.picks.length, 'kein zweiter Dialog').toBe(1);
  expect(fake.read('rekordbox/WAVR.xml').toString('utf8')).toBe(xml);
  await expect(page.locator('#modal')).toContainText('In rekordbox');
  await expectNoErrors(page, errors);
});

/* ---------- MP3/ID3 lesen (nur für die Prüfung) ---------- */
const ss = (b, o) => (b[o] & 0x7f) << 21 | (b[o + 1] & 0x7f) << 14 | (b[o + 2] & 0x7f) << 7 | (b[o + 3] & 0x7f);
function id3(buf) {
  if (buf.toString('latin1', 0, 3) !== 'ID3') return { audio: 0, frames: [] };
  const ver = buf[3], size = ss(buf, 6), frames = [];
  let p = 10;
  while (p + 10 <= 10 + size) {
    const id = buf.toString('latin1', p, p + 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fs_ = ver === 4 ? ss(buf, p + 4) : buf.readUInt32BE(p + 4);
    frames.push({ id, data: buf.subarray(p + 10, p + 10 + fs_) });
    p += 10 + fs_;
  }
  return { audio: 10 + size + (buf[5] & 0x10 ? 10 : 0), frames };
}
function markers2(buf) {
  const f = id3(buf).frames.find((x) => x.id === 'GEOB' && x.data.includes('Serato Markers2'));
  if (!f) return null;
  let p = 1;
  for (let n = 0; n < 3; n++) { while (f.data[p]) p++; p++; } // MIME, Dateiname, Beschreibung
  const d = f.data.subarray(p);
  expect([d[0], d[1]]).toEqual([1, 1]);
  const raw = Buffer.from(d.subarray(2, d.indexOf(0, 2)).toString('latin1').replace(/\s/g, ''), 'base64');
  const out = [];
  let i = 2;
  while (i < raw.length) {
    const j = raw.indexOf(0, i), name = raw.toString('latin1', i, j);
    if (!name) break;
    const len = raw.readUInt32BE(j + 1);
    out.push({ name, hex: raw.subarray(j + 5, j + 5 + len).toString('hex') });
    i = j + 5 + len;
  }
  return out;
}

test('Serato-Cues in MP3: als Kopie und in die Originaldatei, Ton bitgenau', async ({ page }) => {
  const m = manifest();
  test.skip(!m.mp3, 'MP3-Fixture fehlt (ffmpeg mit libmp3lame nicht installiert)');
  const mp3Name = path.basename(m.mp3.file), orig = fs.readFileSync(path.join(FX, m.mp3.file));
  const root = sandbox({ 'JAILRUSB/Music': path.join(FX, 'mp3') });
  fs.rmSync(path.join(root, 'JAILRUSB/Music/mp3.xml'));
  // Die Collection zeigt auf einen Stick (/Volumes/JAILRUSB), sonst lässt die App keine Cues schreiben
  const xml = fs.readFileSync(path.join(FX, m.mp3.xml), 'utf8').replace(/file:\/\/localhost\/Users\/dj\/Music\/JAILR%20Fixtures\/mp3\//g, 'file://localhost/Volumes/JAILRUSB/Music/');
  fs.writeFileSync(path.join(root, 'collection-usb.xml'), xml);
  const fake = await installFakeFs(page, root);
  const errors = await openApp(page, { pickers: true, settings: LOOP_ON });
  await loadCollection(page, path.join(root, 'collection-usb.xml'));
  // Warnung „Library liegt unter /Volumes“ – hier gewollt, also weiter
  await expect(page.locator('#modal')).toContainText('Das sieht nicht nach deiner Collection aus');
  await page.getByRole('button', { name: 'Trotzdem weiter' }).click();
  fake.pick('dir', 'JAILRUSB/Music'); // Musik über den Ordnerzugriff verbinden
  await pickStickOrMusic(page);
  await page.waitForFunction(() => window.APP.tracks.get('201')?.file);
  await selectPlaylist(page, 'MP3');
  await analyze(page);
  expect(await enableAndConfirmCues(page)).toEqual(['201']);

  let seratoRuns = 0;
  const serato = async (mode) => {
    await page.locator('#viewSw [data-view="export"]').click();
    await page.locator('#expv [data-x="serato"]').click();
    await page.locator(`#modal input[name="scue"][value="${mode}"]`).check();
    fake.pick('dir', 'JAILRUSB');
    await page.locator('#sGo').click();
    await toast(page, /Serato: 1 Dateien mit Cues/, ++seratoRuns);
  };

  // 1) Kopie: Original bleibt unverändert
  await serato('copy');
  const rel = 'JAILRUSB/Music/' + mp3Name, copyRel = 'JAILRUSB/_WAVR Serato/Music/' + mp3Name;
  expect(fake.read(rel).equals(orig), 'Original unverändert').toBe(true);
  const copy = fake.read(copyRel);
  expect(copy.subarray(id3(copy).audio).equals(orig.subarray(id3(orig).audio)), 'Ton bitgenau').toBe(true);
  const m2 = markers2(copy);
  expect(m2.map((e) => e.name)).toEqual(['COLOR', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE', 'CUE', 'LOOP']); // sechs Hot Cues und Emergency Loop
  const crate = fake.read('JAILRUSB/_Serato_/Subcrates/MP3.crate');
  expect(crate.includes(Buffer.from('_WAVR Serato/Music/' + mp3Name, 'utf16le').swap16())).toBe(true);
  expect(fake.read('JAILRUSB/_Serato_/WAVR-Log 2026-12-06.txt').toString()).toContain('1 Dateien mit Cues');
  golden('serato-cues-mp3.json', JSON.stringify({ markers2: m2, crate: crate.toString('base64') }, null, 1) + '\n');

  // 2) In die Originaldatei: dieselben Cues, Ton weiter bitgenau
  await serato('inplace');
  const inpl = fake.read(rel);
  expect(inpl.subarray(id3(inpl).audio).equals(orig.subarray(id3(orig).audio)), 'Ton bitgenau').toBe(true);
  expect(markers2(inpl)).toEqual(m2);
  // andere ID3-Frames (z. B. vom Encoder) bleiben erhalten
  expect(id3(inpl).frames.filter((f) => f.id !== 'GEOB').map((f) => f.id)).toEqual(id3(orig).frames.map((f) => f.id));
  await expectNoErrors(page, errors);
});

/* ---------- ANLZ: Status der Loops lesen ---------- */
function loops(buf) {
  const out = [];
  for (let p = buf.indexOf('PCPT'); p >= 0; p = buf.indexOf('PCPT', p + 4)) if (buf[p + 28] === 2) out.push({ start: buf.readUInt32BE(p + 32), status: buf.readUInt32BE(p + 16) });
  return out;
}

test('Active Loops: setzen mit Sicherung und Rücklesen, Abbruch bei geänderter Datei, wieder ausschalten', async ({ page }) => {
  const m = manifest();
  const fake = await installFakeFs(page, sandbox({ JAILRSTICK: path.join(FX, m.stickActive.dir) }));
  const errors = await openApp(page, { pickers: true, settings: LOOP_ON });
  const dat = (id) => `JAILRSTICK/PIONEER/USBANLZ/P0${id}/0000000${id}/ANLZ0000.DAT`;
  const before = { 1: fake.read(dat(1)), 2: fake.read(dat(2)), 3: fake.read(dat(3)) };
  expect(loops(before[1])).toEqual([{ start: 108800, status: 1 }]);

  // Stick über den Ordnerzugriff laden (wie in Chrome)
  fake.pick('dir', 'JAILRSTICK');
  await pickStickOrMusic(page);
  await page.waitForFunction(() => window.APP.source === 'usb' && window.APP.tracks.size === 3);

  const open = async (on) => {
    await page.locator('#viewSw [data-view="export"]').click();
    await page.locator('#expv [data-x="active"]').click();
    fake.pick('dir', 'JAILRSTICK');
    await page.locator(`#modal [data-act="${on ? 'actOn' : 'actOff'}"]`).click();
    await expect(page.locator('#modal')).toContainText(on ? 'Active Loops setzen' : 'Active Loops ausschalten');
    return (await page.locator('#modal .sum b').allTextContents()).map(Number); // ändern, schon, eigener, ohne
  };

  // Sicherheitsnetz: Datei ändert sich zwischen Vorschau und Schreiben → nichts schreiben
  expect(await open(true)).toEqual([1, 1, 0, 1]);
  const touched = Buffer.from(before[1]); touched[touched.length - 1] ^= 1;
  fs.writeFileSync(fake.file(dat(1)), touched);
  await page.locator('#modal [data-act="actGo"]').click();
  await toast(page, /0 Loops sind jetzt Active Loops, 1 Fehler: .*geändert/);
  expect(fake.read(dat(1)).equals(touched)).toBe(true);
  fs.writeFileSync(fake.file(dat(1)), before[1]);

  // Setzen: genau ein Byte-Feld ändert sich, Sicherung liegt auf dem Stick
  expect(await open(true)).toEqual([1, 1, 0, 1]);
  await page.locator('#modal [data-act="actGo"]').click();
  await toast(page, /1 Loops sind jetzt Active Loops/);
  const after = fake.read(dat(1));
  expect(loops(after)).toEqual([{ start: 108800, status: 4 }]);
  expect([...after].filter((v, i) => v !== before[1][i]).length, 'nur der Status ändert sich').toBe(1);
  expect(fake.read(dat(2)).equals(before[2]) && fake.read(dat(3)).equals(before[3]), 'andere Tracks unverändert').toBe(true);
  const backups = fs.readdirSync(fake.file('JAILRSTICK/WAVR/Active-Loop-Sicherung'));
  expect(backups.length).toBe(1);
  expect(fake.read(`JAILRSTICK/WAVR/Active-Loop-Sicherung/${backups[0]}/USBANLZ/P01/00000001/ANLZ0000.DAT`).equals(before[1])).toBe(true);

  // Ausschalten: beide Emergency Loops (1 und 3) werden wieder normale Loops
  expect(await open(false)).toEqual([2, 0, 0, 1]);
  await page.locator('#modal [data-act="actGo"]').click();
  await toast(page, /2 Loops sind wieder normale Loops/);
  expect(loops(fake.read(dat(1)))[0].status).toBe(0);
  expect(loops(fake.read(dat(3)))[0].status).toBe(0);
  await expectNoErrors(page, errors);
});

test('Cues direkt auf den Stick: Vorschau, Sicherung, Rücklesen, eigene Cues bleiben, Sicherung zurückspielen', async ({ page }) => {
  const m = manifest();
  const { readCueLists, checkCueEdit } = await import('../../src/core/formats/anlz-cues.js');
  const fake = await installFakeFs(page, sandbox({ JAILRSTICK: path.join(FX, m.stickActive.dir) }));
  const errors = await openApp(page, { pickers: true, settings: LOOP_ON });
  const f = (id, x = 'DAT') => `JAILRSTICK/PIONEER/USBANLZ/P0${id}/0000000${id}/ANLZ0000.${x}`;
  const before = {}; for (const id of [1, 2, 3]) for (const x of ['DAT', 'EXT']) before[f(id, x)] = fake.read(f(id, x));
  await loadCollection(page);
  await connectMusic(page);
  await selectPlaylist(page, 'Alle');
  await analyze(page);
  await enableAndConfirmCues(page);

  const open = async () => {
    await page.locator('#viewSw [data-view="export"]').click();
    await page.locator('#expv [data-x="stick"]').click();
    await expect(page.locator('#modal')).toContainText('Beta');
    fake.pick('dir', 'JAILRSTICK');
    await page.locator('#modal [data-act="stkPick"]').click();
    await expect(page.locator('#modal h2')).toHaveText('Cues auf den Stick schreiben');
    return (await page.locator('#modal .sum b').allTextContents()).map(Number); // bekommen, aktuell, übersprungen, unbekannt
  };
  const [n] = await open();
  expect(n, `Vorschau: ${await page.locator('#modal').textContent()}`).toBe(3); // sagt bei einem Fehler, warum Tracks übersprungen werden
  await page.locator('#modal [data-act="stkGo"]').click();
  await toast(page, /3 Tracks haben jetzt ihre Cues auf dem Stick\. Sicherung/);

  for (const id of [1, 2, 3]) {
    const ext = fake.read(f(id, 'EXT')), dat = fake.read(f(id, 'DAT')), old = readCueLists(before[f(id, 'EXT')]), now = readCueLists(ext);
    expect(checkCueEdit(before[f(id, 'EXT')], ext), 'EXT: nur die Cue-Listen ändern sich').toEqual([]);
    expect(checkCueEdit(before[f(id, 'DAT')], dat), 'DAT: Beatgrid und Waveform bleiben').toEqual([]);
    // jeder eigene Hot Cue steht noch da, an derselben Stelle
    for (const e of old[0].entries) expect(now[0].entries.some((x) => x.hot === e.hot && x.start === e.start), `Track ${id}: eigener Hot Cue ${e.hot}`).toBe(true);
    // genau ein Emergency Loop in der Memory-Liste
    expect(now[1].entries.filter((e) => e.loop && e.name.startsWith('Emergency Loop')).length).toBe(1);
    expect(now[0].entries.length).toBeGreaterThan(old[0].entries.length);
    // Player laden auf den ersten Memory Cue: der darf nicht der Emergency Loop am Ende sein (EXT und DAT)
    for (const L of [now[1], readCueLists(dat)[1]]) expect(L.entries.slice().sort((a, b) => a.start - b.start)[0].loop, `Track ${id}: erster Memory Cue`).toBe(false);
    expect(now[1].entries.filter((e) => !e.loop && e.name === 'Load Start').length, `Track ${id}: genau ein Ladepunkt`).toBeLessThanOrEqual(1);
  }
  // Track 3 hatte einen aktiven Emergency Loop: bleibt aktiv
  expect(readCueLists(fake.read(f(3)))[1].entries.find((e) => e.loop).status).toBe(4);
  const stamps = fs.readdirSync(fake.file('JAILRSTICK/WAVR/Stick-Sicherung'));
  expect(stamps.length).toBe(1);
  expect(fake.read(`JAILRSTICK/WAVR/Stick-Sicherung/${stamps[0]}/PIONEER/USBANLZ/P01/00000001/ANLZ0000.EXT`).equals(before[f(1, 'EXT')])).toBe(true);

  // Zweiter Durchlauf: alles schon aktuell, nichts wird geschrieben
  expect(await open()).toEqual([0, 3, 0, 0]);
  await page.locator('#modal [data-close]').first().click();

  // Sicherung zurückspielen: alle sechs Dateien wieder wie vorher.
  // Die Sicherung liegt dafür im alten Ordner von vor der Umbenennung (JAILR Prep) – den muss die App weiter finden.
  fs.mkdirSync(fake.file('JAILRSTICK/JAILR Prep'), { recursive: true });
  fs.renameSync(fake.file('JAILRSTICK/WAVR/Stick-Sicherung'), fake.file('JAILRSTICK/JAILR Prep/Stick-Sicherung'));
  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="stick"]').click();
  fake.pick('dir', 'JAILRSTICK');
  await page.locator('#modal [data-act="stkRestore"]').click();
  await expect(page.locator('#modal')).toContainText('6 Dateien');
  await page.locator('#modal [data-act="stkRestoreGo"]').click();
  await toast(page, /6 Dateien zurückgespielt/);
  for (const k of Object.keys(before)) expect(fake.read(k).equals(before[k]), k).toBe(true);
  await expectNoErrors(page, errors);
});

test('Cues auf den Stick: Datei ändert sich nach der Vorschau → dieser Track wird nicht angefasst', async ({ page }) => {
  const m = manifest();
  const fake = await installFakeFs(page, sandbox({ JAILRSTICK: path.join(FX, m.stickActive.dir) }));
  const errors = await openApp(page, { pickers: true, settings: LOOP_ON });
  const dat = 'JAILRSTICK/PIONEER/USBANLZ/P01/00000001/ANLZ0000.DAT', ext = dat.replace('.DAT', '.EXT');
  await loadCollection(page); await connectMusic(page); await selectPlaylist(page, 'Alle'); await analyze(page); await enableAndConfirmCues(page);
  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="stick"]').click();
  fake.pick('dir', 'JAILRSTICK');
  await page.locator('#modal [data-act="stkPick"]').click();
  await expect(page.locator('#modal h2')).toHaveText('Cues auf den Stick schreiben');
  const touched = Buffer.from(fake.read(dat)); touched[touched.length - 1] ^= 1; fs.writeFileSync(fake.file(dat), touched);
  const extBefore = fake.read(ext);
  await page.locator('#modal [data-act="stkGo"]').click();
  await toast(page, /2 Tracks haben jetzt ihre Cues auf dem Stick, 1 Fehler: .*geändert/);
  expect(fake.read(dat).equals(touched) && fake.read(ext).equals(extBefore), 'Track 1 unverändert').toBe(true);
  await expectNoErrors(page, errors);
});
