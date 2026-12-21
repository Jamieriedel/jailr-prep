// Leistung bei großen Libraries (Stufe 2, Arbeitsplan P2): synthetische rekordbox-Collection mit 10.000 und 20.000 Tracks.
// Gemessen wird, was ein DJ im Alltag merkt: XML laden bis die Liste steht, Playlist wechseln, suchen, sortieren, alle markieren.
// Ergebnis und Befund zu den Analysedaten: docs/ROADMAP.md (Arbeitsplan P2). Grenzen = Leistungsziel aus docs/ROADMAP.md mit Puffer für langsame CI-Rechner.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

const KEYS = ['1A', '2A', '3A', '4A', '5A', '6A', '7A', '8A', '9A', '10A', '11A', '12A', '1B', '2B', '3B', '4B', '5B', '6B', '7B', '8B'];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** rekordbox-XML mit n Tracks, Cues, Grid und 40 Playlists. */
export function bigCollection(n) {
  const words = ['Night', 'Deep', 'Sun', 'Groove', 'Echo', 'Velvet', 'Storm', 'Tribe', 'Neon', 'Ritual', 'Dust', 'Orbit', 'Bassline', 'Mirror', 'Fever'];
  const w = (i, k) => words[(i * 7 + k * 3) % words.length];
  const t = [];
  for (let i = 1; i <= n; i++) {
    const bpm = (118 + (i % 14) + (i % 3) * 0.5).toFixed(2), dur = 300 + (i % 180), a = `Artist ${i % 1500} ${w(i, 1)}`;
    t.push(`<TRACK TrackID="${i}" Name="${esc(`${w(i, 2)} ${w(i, 3)} ${i}${i % 9 ? '' : ' (Extended Mix)'}`)}" Artist="${esc(a)}" Album="Album ${i % 700}" Genre="${['House', 'Techno', 'Disco'][i % 3]}" Kind="MP3 File" Size="${9_000_000 + i}" TotalTime="${dur}" DateAdded="2025-0${1 + (i % 9)}-1${i % 10}" BitRate="320" SampleRate="44100" AverageBpm="${bpm}" Rating="${(i % 6) * 51}" Tonality="${KEYS[i % KEYS.length]}" Location="file://localhost/Users/dj/Music/${encodeURIComponent(`${a} - Track ${i}.mp3`)}"><TEMPO Inizio="0.050" Bpm="${bpm}" Metro="4/4" Battito="1"/>${i % 2 ? `<POSITION_MARK Name="" Type="0" Start="${(0.05 + 32 * 60 / bpm).toFixed(3)}" Num="0" Red="40" Green="226" Blue="20"/><POSITION_MARK Name="" Type="0" Start="0.050" Num="-1"/>` : ''}</TRACK>`);
  }
  const pls = [];
  for (let p = 0; p < 40; p++) { const ids = []; for (let i = 1 + p; i <= n; i += 7 + (p % 5)) ids.push(i); pls.push(`<NODE Name="Liste ${p + 1}" Type="1" KeyType="0" Entries="${ids.length}">${ids.map((i) => `<TRACK Key="${i}"/>`).join('')}</NODE>`); }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="7.2.20" Company="AlphaTheta"/><COLLECTION Entries="${n}">${t.join('')}</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Type="0" Name="Sets" Count="40">${pls.join('')}</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>\n`;
}

const ms = (page, fn, arg) => page.evaluate(async ([src, a]) => { const f = new Function('return ' + src)(); const t0 = performance.now(); await f(a); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return Math.round(performance.now() - t0); }, [fn.toString(), arg]);

for (const n of [10_000, 20_000]) {
  test(`Große Library: ${n} Tracks`, async ({ page }) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavr-perf-')), f = path.join(dir, `collection-${n}.xml`);
    fs.writeFileSync(f, bigCollection(n));
    const errors = await openApp(page);
    const res = {};
    let t0 = Date.now();
    await page.setInputFiles('#inXml', f);
    await page.waitForFunction((k) => window.APP && window.APP.tracks.size === k && document.querySelectorAll('#main tbody tr[data-id]').length > 0, n, { timeout: 120_000 });
    res.laden = Date.now() - t0;
    res.liste = await ms(page, async () => { document.querySelector('#side [data-pl="1"]').click(); });
    res.alle = await ms(page, async () => { document.querySelector('#side [data-pl="0"]').click(); });
    res.suche = await ms(page, async () => { const q = document.querySelector('#q'); q.value = 'deep groove'; q.dispatchEvent(new Event('input')); });
    res.sucheFilter = await ms(page, async () => { const q = document.querySelector('#q'); q.value = 'bpm:124-126 key:8A,9A'; q.dispatchEvent(new Event('input')); });
    await ms(page, async () => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input')); });
    res.sortieren = await ms(page, async () => { const th = [...document.querySelectorAll('#main thead th[data-sort]')].find((x) => /bpm/i.test(x.dataset.sort)) || document.querySelector('#main thead th[data-sort]'); th.click(); });
    res.scrollen = await ms(page, async () => { const m = document.querySelector('#main'); for (let i = 0; i < 30; i++) { m.scrollTop += 2000; m.dispatchEvent(new Event('scroll')); await new Promise((r) => requestAnimationFrame(r)); } });
    res.markieren = await ms(page, async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true })); });
    const rows = await page.locator('#main tbody tr[data-id]').count();
    console.log(`LEISTUNG ${n}: ${JSON.stringify(res)} (Zeilen im DOM: ${rows})`);
    fs.writeFileSync(path.join(os.tmpdir(), `wavr-perf-${n}.json`), JSON.stringify(res));
    expect(rows, 'Liste ist virtuell').toBeLessThan(200);
    const f2 = n / 10_000; // Grenzen für 10.000, linear hochgerechnet
    expect(res.laden).toBeLessThan(15_000 * f2);
    expect(res.scrollen, 'scrollen (30 Bilder)').toBeLessThan(3000 * f2);
    for (const k of ['liste', 'alle', 'suche', 'sucheFilter', 'sortieren', 'markieren']) expect(res[k], k).toBeLessThan(1500 * f2);
    await expectNoErrors(page, errors);
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
