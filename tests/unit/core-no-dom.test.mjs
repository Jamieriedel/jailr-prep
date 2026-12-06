// Der Kern (src/core) muss ohne Browser laufen: kein DOM, kein window, kein Speicher des Browsers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); } })('src/core');

test('src/core hat Module', () => assert.ok(files.length >= 10, files.join(', ')));

const FORBIDDEN = /(?<![\w$.'"])(document|window|localStorage|indexedDB|navigator|AudioContext|OfflineAudioContext|DOMParser|XMLSerializer|showDirectoryPicker|requestAnimationFrame|toast|\$\$?\()(?![\w$])/;
for (const f of files) {
  test(`${f}: kein Browser-Zugriff`, () => {
    // Kommentare (auch mehrzeilige) durch Leerzeichen ersetzen, Zeilennummern bleiben gleich
    const code = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    const lines = code.split('\n');
    const bad = lines.map((l, i) => [i + 1, l.replace(/\/\/.*$/, '')]).filter(([, l]) => FORBIDDEN.test(l));
    assert.deepEqual(bad.map(([n, l]) => `${n}: ${l.slice(0, 80)}`), []);
  });
  test(`${f}: lädt in Node`, async () => { await import(path.resolve(f)); });
}
