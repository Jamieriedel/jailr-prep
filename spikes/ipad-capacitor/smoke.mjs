// Rauchtest am Desktop: die Spike-Seite in Chromium, das native Plugin durch eine Attrappe über den Mini-Stick ersetzt.
// Prüft nur den JavaScript-Teil. Der Swift-Teil lässt sich nur in Xcode prüfen.  Aufruf: node spikes/ipad-capacitor/smoke.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const here = path.dirname(new URL(import.meta.url).pathname);
const STICK = path.resolve(here, '../../tests/fixtures/generated/stick/JAILRSTICK');
const srv = http.createServer((q, r) => { const f = path.join(here, 'www', q.url === '/' ? 'index.html' : q.url.slice(1)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(f).pipe(r); }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch(), page = await browser.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.exposeBinding('__fa', (_s, op, a) => {
  const p = path.join(STICK, (a && a.path) || '');
  if (op === 'readFile') { const b = fs.readFileSync(p), o = a.offset || 0, n = a.length == null || a.length < 0 ? b.length : a.length; const c = b.subarray(o, o + n); return { data: c.toString('base64'), length: c.length }; }
  if (op === 'pickFolder' || op === 'restore') return { name: 'JAILRSTICK' };
  throw new Error('unbekannt ' + op);
});
await page.addInitScript(() => { window.__FA = new Proxy({}, { get: (_t, op) => (a) => window.__fa(op, a) }); });
await page.goto(url);
for (const a of ['pick', 'stick', 'big', 'play', 'big10k', 'restore']) { await page.click(`[data-a="${a}"]`); await page.waitForTimeout(a === 'big10k' ? 4000 : 1500); }
const log = await page.textContent('#log');
console.log(log);
await browser.close(); srv.close();
if (errs.length || /FEHLER/.test(log) || !/Stick gelesen: .* 3 Tracks/.test(log) || !/10\.000 Tracks: .* Prüfung 0 Fehler/.test(log)) { console.error('Rauchtest fehlgeschlagen', errs); process.exit(1); }
console.log('Rauchtest ok');
