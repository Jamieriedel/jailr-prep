// Offline-App (Service Worker): registriert sich auf jeder HTTPS-Adresse (Testadresse, docs/TESTADRESSE.md), lokal nicht.
// HTTPS wird mit page.route nachgestellt: die Anfragen an https://wavr.test/ beantwortet der Test aus dist/.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const typ = (f) => f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : f.endsWith('.webmanifest') ? 'application/manifest+json' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream';
const regs = (page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope));

test.use({ serviceWorkers: 'allow' });

test('Service Worker: auf HTTPS registriert, auf localhost nicht', async ({ page, context }) => {
  await context.route('https://wavr.test/**', (r) => {
    const f = new URL(r.request().url()).pathname.slice(1) || 'index.html';
    const p = path.join('dist', f);
    if (!/^[\w.-]+$/.test(f) || !fs.existsSync(p)) return r.fulfill({ status: 404 });
    return r.fulfill({ body: fs.readFileSync(p), contentType: typ(f) });
  });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('https://wavr.test/');
  await expect.poll(() => regs(page)).toEqual(['https://wavr.test/']);
  expect(errors).toEqual([]);

  await page.goto('/index.html');
  await page.waitForTimeout(1000);
  expect(await regs(page)).toEqual([]);
});
