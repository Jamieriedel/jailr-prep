// Grundregeln: eine Datei, ein Skript, strenge CSP, keine Netzwerkzugriffe nach draußen.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, prepared } from './helpers.js';

test('Build: genau ein Skript, CSP mit Hash, connect-src none', async () => {
  const html = fs.readFileSync('dist/index.html', 'utf8');
  expect((html.match(/<script/g) || []).length).toBe(1);
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
  const cfg = JSON.parse(fs.readFileSync('src/config.json', 'utf8'));
  if (!cfg.api) expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("default-src 'none'");
  expect(html).not.toMatch(/<link[^>]+href="https?:/);
  expect(html).not.toContain('__FONT__');
  expect(html).not.toContain('__CONFIG__');
});

test('Start ohne Fehler, kein Request nach draußen', async ({ page }) => {
  const foreign = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); });
  const errors = await prepared(page, 'Warm-up');
  expect(foreign).toEqual([]);
  await expectNoErrors(page, errors);
});

test('CSP greift: fetch nach draußen wird blockiert', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(async () => { try { await fetch('https://example.com/'); return 'durchgelassen'; } catch (e) { return 'blockiert'; } });
  expect(r).toBe('blockiert');
});
