// Zeichnet pwa/icon-192.png und pwa/icon-512.png aus src/logo.svg. Nur nötig, wenn sich das Logo ändert: node src/icons.mjs
// Danach die Nummer hinter "?v=" in src/app.html, pwa/manifest.webmanifest und pwa/sw.js erhöhen:
// Chrome tauscht das Symbol installierter Apps nur, wenn sich die Adresse ändert.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const svg = fs.readFileSync(new URL('./logo.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
for (const n of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: n, height: n } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
  await page.screenshot({ path: new URL(`../pwa/icon-${n}.png`, import.meta.url).pathname });
}
await browser.close();
