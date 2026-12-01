// Browser-Tests gegen den Build (dist/). Startet einen kleinen Server unter /JAILR-Prep/ (wie live), Chromium headless,
// und führt alle tests/*.test.mjs aus. Aufruf: node tests/run.mjs [Filter]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json', '.xml': 'application/xml' };

export function serve(dir = DIST) {
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!u.startsWith('/JAILR-Prep/')) { res.writeHead(404); return res.end(); }
    u = u.slice('/JAILR-Prep/'.length) || 'index.html';
    const f = path.join(srv.dir || dir, u);
    if (!f.startsWith(srv.dir || dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => { srv.url = `http://127.0.0.1:${srv.address().port}/JAILR-Prep/`; r(srv); }));
}

const C = { ok: s => `\x1b[32m${s}\x1b[0m`, bad: s => `\x1b[31m${s}\x1b[0m`, dim: s => `\x1b[2m${s}\x1b[0m` };
export const assert = (c, msg) => { if (!c) throw new Error(msg || 'assert'); };
export const eq = (a, b, msg) => { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error(`${msg || 'eq'}: ${A} !== ${B}`); };

async function main() {
  const filter = process.argv[2] || '';
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('dist/index.html fehlt – erst python3 src/build.py'); process.exit(2); }
  const srv = await serve();
  const launch = () => chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  let browser = await launch();
  const files = fs.readdirSync(path.join(ROOT, 'tests')).filter(f => f.endsWith('.test.mjs') && f.includes(filter)).sort();
  let pass = 0, fail = 0; const fails = [];
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(ROOT, 'tests', f)).href);
    console.log(C.dim(`\n${f}`));
    for (const t of mod.default) {
      if (process.argv[3] && !t.name.includes(process.argv[3])) continue;
      if (!browser.isConnected()) { console.log(C.bad('    Browser abgestürzt – neu gestartet')); browser = await launch(); }
      const ctx = await browser.newContext(t.ctx || { viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('console', m => { if (m.type() === 'error' && !/Content Security Policy|favicon|net::ERR/.test(m.text())) errors.push(m.text()); });
      const t0 = Date.now();
      try {
        await t.fn({ page, ctx, url: srv.url, srv, browser, errors, ROOT });
        if (errors.length && !t.allowErrors) throw new Error('Fehler in der Seite: ' + errors.join(' | '));
        pass++; console.log(`  ${C.ok('✓')} ${t.name} ${C.dim((Date.now() - t0) + ' ms')}`);
      } catch (e) {
        fail++; fails.push(`${f} › ${t.name}: ${e.message}`); console.log(`  ${C.bad('✗')} ${t.name}\n    ${e.message.split('\n').join('\n    ')}`);
      } finally { await ctx.close().catch(() => {}); }
    }
  }
  await browser.close(); srv.close();
  console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
  if (fail) { console.log(fails.map(x => C.bad('  ' + x)).join('\n')); process.exit(1); }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
