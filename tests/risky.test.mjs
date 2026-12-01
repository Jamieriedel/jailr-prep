// A2: riskante Schreibwege. Standardmäßig aus, Warnung, Sicherung vor dem Schreiben, Rücklesen, Wiederherstellen per Klick.
// Der „Stick“ ist hier das private Dateisystem des Browsers (OPFS): gleiche Schnittstelle wie ein gewählter Ordner.
import fs from 'node:fs';
import { assert, eq } from './run.mjs';
import { open, audioLib, genAudio, ffmpeg } from './helpers.mjs';
// CI: Chromium on the GitHub runner crashes when an OPFS handle is stored in IndexedDB (real folder handles are fine and used since 4.0).
// The list of backups therefore stays in memory during these tests; backup, read-back and restore themselves run unchanged.
const memIdb = page => page.evaluate(() => { const g = IDB.get.bind(IDB), p = IDB.put.bind(IDB), mem = new Map();
  IDB.get = (st, k) => st === 'handles' && k === 'backups' ? Promise.resolve(mem.get(k) || null) : g(st, k);
  IDB.put = (st, k, v) => st === 'handles' && k === 'backups' ? (mem.set(k, v), Promise.resolve()) : p(st, k, v); });
const stick = (page, files) => page.evaluate(async files => { // fresh "stick" folder in OPFS with the given files {path: base64}
  const o = await navigator.storage.getDirectory(); try { await o.removeEntry('STICK', { recursive: true }); } catch (e) {}
  const root = await o.getDirectoryHandle('STICK', { create: true });
  for (const [p, b64] of Object.entries(files)) { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); await writeFileAt(root, p, bin); }
  window.__root = root; return true;
}, files);
const read = (page, p) => page.evaluate(async p => { try { const f = await readFileAt(window.__root, p), u = new Uint8Array(await f.arrayBuffer()); let x = ''; for (let i = 0; i < u.length; i += 8192) x += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(x); } catch (e) { return null; } }, p);
function anlz() { // minimal ANLZ0000.DAT: PMAI header, PCOB (memory, type 0) with one PCPT loop entry
  const b = Buffer.alloc(28 + 24 + 56); b.write('PMAI', 0); b.writeUInt32BE(28, 4); b.writeUInt32BE(b.length, 8);
  let p = 28; b.write('PCOB', p); b.writeUInt32BE(24, p + 4); b.writeUInt32BE(24 + 56, p + 8); b.writeUInt32BE(0, p + 12); b.writeUInt16BE(1, p + 18);
  p += 24; b.write('PCPT', p); b.writeUInt32BE(28, p + 4); b.writeUInt32BE(56, p + 8); b.writeUInt32BE(0, p + 12); b.writeUInt32BE(0, p + 16); b.writeUInt8(2, p + 28); b.writeUInt32BE(180000, p + 32); b.writeUInt32BE(187500, p + 36);
  return b;
}
export default [
  { name: 'Standard: riskante Wege aus, mit Warnung', fn: async ({ page, url }) => {
    await open(page, url);
    eq(await page.evaluate(() => S.risky), false, 'Standard aus');
    await page.evaluate(() => openModal('activeintro'));
    assert(await page.$eval('[data-act=actOn]', b => b.disabled), 'Active Loops gesperrt');
    assert(/Riskanter Schreibweg/.test(await page.textContent('#modal')), 'Warnung sichtbar');
    await page.check('[data-risky]');
    eq(await page.evaluate(() => S.risky), true, 'freigeschaltet');
    await page.evaluate(() => openModal('settings'));
    assert(await page.$eval('#sRisky', b => b.checked), 'Einstellung zeigt an');
    await page.click('label.switch:has(#sRisky)'); eq(await page.evaluate(() => S.risky), false, 'wieder aus');
  } },
  { name: 'Sicherung → Schreiben → Rücklesen → Wiederherstellen (auch neu angelegte Dateien)', fn: async ({ page, url }) => {
    await open(page, url);
    await memIdb(page); await stick(page, { 'Contents/a.mp3': Buffer.from('ORIGINAL-A').toString('base64') });
    await page.evaluate(async () => { const ss = SAFE.begin(window.__root, 'Test', 'x'); await SAFE.write(ss, 'Contents/a.mp3', new TextEncoder().encode('NEU-A')); await SAFE.write(ss, '_Serato_/Subcrates/n.crate', new TextEncoder().encode('CRATE')); await SAFE.finish(ss); window.__ss = ss; });
    eq(Buffer.from(await read(page, 'Contents/a.mp3'), 'base64').toString(), 'NEU-A', 'geschrieben');
    const dir = await page.evaluate(() => window.__ss.dir);
    eq(Buffer.from(await read(page, dir + 'files/Contents/a.mp3'), 'base64').toString(), 'ORIGINAL-A', 'Sicherung');
    const man = JSON.parse(Buffer.from(await read(page, dir + 'manifest.json'), 'base64').toString());
    eq(man.files.map(f => [f.rel, f.existed]), [['Contents/a.mp3', true], ['_Serato_/Subcrates/n.crate', false]], 'Manifest');
    page.on('dialog', d => d.accept());
    await page.evaluate(() => openModal('settings'));
    await page.waitForSelector('[data-restore="0"]');
    await page.click('[data-restore="0"]');
    await page.waitForFunction(() => !document.querySelector('#progress').classList.contains('on'));
    await page.waitForTimeout(300);
    eq(Buffer.from(await read(page, 'Contents/a.mp3'), 'base64').toString(), 'ORIGINAL-A', 'wiederhergestellt');
    eq(await read(page, '_Serato_/Subcrates/n.crate'), null, 'neue Datei entfernt');
  } },
  { name: 'Active Loop auf dem Stick: aus → an, gesichert, wiederherstellbar', fn: async ({ page, url }) => {
    await open(page, url);
    const rel = 'USBANLZ/P001/00000001/ANLZ0000.DAT', dat = anlz();
    await memIdb(page); await stick(page, { ['PIONEER/' + rel]: dat.toString('base64') });
    const r = await page.evaluate(async rel => {
      const pio = await window.__root.getDirectoryHandle('PIONEER'), fh = await ACT.file(pio, rel), buf = await (await fh.getFile()).arrayBuffer(), l = ACT.scan(buf)[0];
      const R = { jobs: [{ t: { title: 'T' }, fh, rel, buf, o: l.o }] };
      const off = await ACT.write(window.__root, R, true, 'PIONEER/'); // risky off → nothing happens
      S.risky = true; const w = await ACT.write(window.__root, R, true, 'PIONEER/');
      return { off: off.ok, ok: w.ok, err: w.err, status: ACT.scan(await (await fh.getFile()).arrayBuffer())[0].status, n: w.ss.files.length };
    }, rel);
    eq(r, { off: 0, ok: 1, err: [], status: 4, n: 1 }, 'Active gesetzt');
    await page.evaluate(() => restoreBackup(0));
    eq(Buffer.from(await read(page, 'PIONEER/' + rel), 'base64').equals(dat), true, 'Original zurück');
  } },
  { name: 'Serato-Cues in die Original-MP3: nur freigeschaltet, gesichert, Ton bitgleich, Wiederherstellen', fn: async ({ page, url }) => {
    const a = genAudio('ser.wav', ['--bpm', '126', '--layout', 'short', '--seed', '4']), mp3 = ffmpeg(a.file, 'ser.mp3', ['-c:a', 'libmp3lame', '-b:a', '128k', '-t', '30']);
    const orig = fs.readFileSync(mp3);
    const lib = audioLib('ser.xml', [{ file: mp3, bpm: 126, offset: 0.25, dur: 30, title: 'Ser', kind: 'MP3 File', loc: 'file://localhost/Volumes/STICK/Contents/ser.mp3', marks: [{ num: 0, start: 0.25, name: 'Mein A' }] }]);
    await open(page, url);
    await page.setInputFiles('#inXml', lib); await page.waitForFunction(() => state.tracks.size === 1);
    await memIdb(page); await stick(page, { 'Contents/ser.mp3': orig.toString('base64') });
    await page.evaluate(() => { window.showDirectoryPicker = async () => window.__root; openModal('serato'); });
    assert(await page.$eval('input[name=scue][value=inplace]', b => b.disabled), 'ohne Freigabe gesperrt');
    await page.check('[data-risky]');
    await page.check('input[name=scue][value=inplace]');
    await page.click('[data-act=doSerato]');
    await page.waitForSelector('#modal [data-restore="0"]', { timeout: 20000 });
    const now = Buffer.from(await read(page, 'Contents/ser.mp3'), 'base64');
    assert(now.includes(Buffer.from('Serato Markers2')), 'Serato-Tag geschrieben');
    const tail = n => n.subarray(n.length - 200000);
    assert(tail(now).equals(tail(orig)), 'Ton unverändert');
    const crate = await page.evaluate(async () => { const d = await (await window.__root.getDirectoryHandle('_Serato_')).getDirectoryHandle('Subcrates'); for await (const [n] of d.entries()) return n; });
    assert(/\.crate$/.test(crate), 'Crate geschrieben');
    page.on('dialog', d => d.accept());
    await page.click('#modal [data-restore="0"]');
    await page.waitForFunction(() => !document.querySelector('#progress').classList.contains('on'));
    await page.waitForTimeout(300);
    assert(Buffer.from(await read(page, 'Contents/ser.mp3'), 'base64').equals(orig), 'MP3 wieder original');
    eq(await read(page, '_Serato_/Subcrates/' + crate), null, 'Crate wieder entfernt');
  } },
];
