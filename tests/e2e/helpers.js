// Gemeinsame Bausteine für die E2E-Tests.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect } from '@playwright/test';

export const FX = path.resolve('tests/fixtures/generated');
export const GOLDEN = path.resolve('tests/e2e/golden');
export const manifest = () => JSON.parse(fs.readFileSync(path.join(FX, 'manifest.json'), 'utf8'));

/**
 * App öffnen wie am Desktop, aber ohne Dateidialoge des Systems (außer mit pickers: true und fake-fs.js): Ohne showSaveFilePicker/showDirectoryPicker nimmt die App
 * die Wege über <input> und Download, die Playwright bedienen kann. Fehler auf der Seite werden gesammelt.
 */
export async function openApp(page, { pickers = false, settings = null } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  // pickers: true = die Dialoge kommen von der Test-Attrappe (fake-fs.js), nicht abschalten
  await page.addInitScript((keep) => {
    if (!keep) for (const k of ['showSaveFilePicker', 'showDirectoryPicker', 'showOpenFilePicker']) {
      try { Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch (e) {}
    }
    try { localStorage.setItem('jailr-tour', 'seen'); } catch (e) {}
  }, pickers);
  // settings: Starteinstellungen, nur beim ersten Laden (danach gilt, was die App gespeichert hat)
  if (settings) await page.addInitScript((s) => { try { if (!localStorage.getItem('jailr-prep-settings')) localStorage.setItem('jailr-prep-settings', JSON.stringify(s)); } catch (e) {} }, settings);
  await page.clock.setFixedTime(new Date('2026-12-06T12:00:00')); // Datum in Dateinamen und LIESMICH fest
  await page.goto('index.html?notour');
  await expect(page.locator('#btnSrc')).toBeVisible();
  return errors;
}

/** Keine Fehler auf der Seite, keine roten Fehler-Toasts der App. */
export async function expectNoErrors(page, errors) {
  const unexpected = await page.locator('.toast.err').allTextContents();
  expect(errors, 'Fehler in der Konsole').toEqual([]);
  expect(unexpected.filter((t) => /Unerwarteter Fehler/.test(t)), 'Unerwarteter Fehler').toEqual([]);
}

export async function loadCollection(page, file = path.join(FX, 'collection.xml')) {
  await page.setInputFiles('#inXml', file);
  await page.waitForFunction(() => window.APP && window.APP.source === 'xml' && window.APP.tracks.size > 0);
}

export async function connectMusic(page, dir = path.join(FX, 'music')) {
  await page.setInputFiles('#inDir', dir);
  await page.waitForFunction(() => window.APP.fileCount > 0);
}

export async function selectPlaylist(page, name) {
  const idx = await page.evaluate((n) => window.APP.playlists.findIndex((p) => p.name === n), name);
  expect(idx, `Playlist ${name}`).toBeGreaterThanOrEqual(0);
  await page.locator(`#side [data-pl="${idx}"]`).click();
  await page.waitForFunction((i) => window.APP.cur === i, idx);
}

/** Startet die Analyse über den Knopf und wartet, bis kein Track mehr läuft. */
export async function analyze(page) {
  await page.locator('#btnAnalyze').click();
  await page.waitForFunction(() => !window.APP.busy && ![...window.APP.tracks.values()].some((t) => t.status === 'busy'), null, { timeout: 170_000 });
}

/** Wartet auf einen Download, den `action` auslöst, und gibt Name und Inhalt zurück. */
export async function grabDownload(page, action, timeout = 120_000) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), action()]);
  const p = await dl.path();
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(p) };
}

/**
 * Golden File: beim ersten Lauf (oder mit JAILR_UPDATE_GOLDEN=1) wird die Datei geschrieben, sonst verglichen.
 * Gibt true zurück, wenn neu geschrieben wurde.
 */
export function golden(name, content) {
  const f = path.join(GOLDEN, name);
  if (!process.env.JAILR_UPDATE_GOLDEN && !fs.existsSync(f) && process.env.CI) throw new Error(`Golden File ${name} fehlt (in CI wird keine neu angelegt)`);
  if (process.env.JAILR_UPDATE_GOLDEN || !fs.existsSync(f)) {
    fs.mkdirSync(GOLDEN, { recursive: true });
    fs.writeFileSync(f, content);
    console.log('Golden File geschrieben:', name);
    return true;
  }
  const want = fs.readFileSync(f, Buffer.isBuffer(content) ? undefined : 'utf8');
  expect(content, `Golden File ${name} (neu erzeugen mit JAILR_UPDATE_GOLDEN=1, nur wenn die Änderung gewollt ist)`).toEqual(want);
  return false;
}

/** Minimaler ZIP-Leser (stored + deflate) für die Prüfung der Serato-Exporte. */
export function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('kein ZIP');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    const ds = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(ds, ds + csize);
    out.set(name, method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw));
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/** Schaltet für alle analysierten Tracks der Playlist die Cues ein und bestätigt sie: Zeile anklicken, Taste C. */
export async function enableAndConfirmCues(page) {
  const ids = await page.evaluate(() => window.APP.view.filter((id) => window.APP.tracks.get(id).analysis));
  for (const id of ids) {
    await page.locator(`#main tr.r[data-id="${id}"] .ti`).click(); // auf den Titel: in der Zeilenmitte kann die Cue-Anzeige liegen, die öffnet „Cues setzen“
    await page.keyboard.press('c');
  }
  // sofort prüfen, sonst fällt es erst viel später beim Export auf
  expect(await page.evaluate((x) => x.filter((id) => !window.APP.tracks.get(id).manual?.cue), ids), 'Cues an und bestätigt').toEqual([]);
  return ids;
}

/** Standardweg bis „analysiert, Cues an und bestätigt“ für eine Playlist. */
export async function prepared(page, playlist = 'Alle') {
  const errors = await openApp(page);
  await loadCollection(page);
  await connectMusic(page);
  await selectPlaylist(page, playlist);
  await analyze(page);
  await enableAndConfirmCues(page);
  return errors;
}

/** ZIP-Inhalt als vergleichbares JSON (Name → Base64). */
export const zipJson = (buf) => JSON.stringify(Object.fromEntries([...unzip(buf)].map(([k, v]) => [k, v.toString('base64')])), null, 1) + '\n';

/** Alles, was die App nach dem Laden eines Sticks weiß: jedes Feld jedes Tracks, Baum, Playlists, Verknüpfung mit der Collection. */
export async function stickSnapshot(page) {
  return page.evaluate(() => {
    const A = window.APP;
    return {
      vol: A.volName, libName: A.libName, source: A.source,
      tree: A.tree, playlists: A.playlists,
      tracks: [...A.tracks.values()].map((t) => ({
        id: t.id, title: t.title, artist: t.artist, album: t.album, genre: t.genre, bpm: t.bpm, keyRaw: t.keyRaw, keyName: t.keyName, dur: t.dur, size: t.size,
        rating: t.rating, comments: t.comments, loc: t.loc, path: t.path, usbRel: t.usbRel, fname: t.fname, kind: t.kind, kbps: t.kbps, srate: t.srate,
        tempos: t.tempos, marks: t.marks, pwav: t.pwav || null, art: t.artFile ? t.artFile.name : null, file: t.file ? t.file.name : null,
        outId: t.outId || null, libT: t.libT ? t.libT.id : null, stickPath: t.stickPath || null,
      })),
    };
  });
}
