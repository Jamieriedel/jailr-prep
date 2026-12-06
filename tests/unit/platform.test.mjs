// Plattform-Schicht: Datei-Helfer gegen einen Ordner im Speicher (gleicher Handle-Vertrag wie in src/platform/index.js),
// und eine Wache: Die App geht nur über src/platform an Dateidialoge, Schreibzugriff, Audio-Kontext und Teilen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { childDir, writeFileAt, readFileAt, walkDir, writeFile, ensurePermission, hasPermission } from '../../src/platform/web/files.js';

/** Minimaler Ordner im Speicher mit genau dem Teil der File System Access API, den die App nutzen darf. */
function memDir(name = 'root', perm = 'granted') {
  const kids = new Map();
  const d = {
    kind: 'directory', name, perm,
    async *entries() { for (const e of kids) yield e; },
    async getDirectoryHandle(n, o = {}) { let c = kids.get(n); if (!c) { if (!o.create) throw Object.assign(new Error(n), { name: 'NotFoundError' }); c = memDir(n); kids.set(n, c); } return c; },
    async getFileHandle(n, o = {}) {
      let c = kids.get(n);
      if (!c) {
        if (!o.create) throw Object.assign(new Error(n), { name: 'NotFoundError' });
        let data = new Uint8Array(0);
        c = { kind: 'file', name: n, async getFile() { const f = new Blob([data]); f.name = n; return f; },
          async createWritable() { const parts = []; return { async write(x) { parts.push(typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x)); }, async close() { data = new Uint8Array(Buffer.concat(parts)); } }; } };
        kids.set(n, c);
      }
      return c;
    },
    async queryPermission() { return d.perm; },
    async requestPermission() { d.asked = true; return d.perm === 'prompt' ? 'granted' : d.perm; },
  };
  return d;
}

test('Dateien schreiben, lesen, Ordner finden', async () => {
  const root = memDir();
  await writeFileAt(root, '_Serato_/Subcrates/Test.crate', new Uint8Array([1, 2, 3]));
  await writeFileAt(root, 'PIONEER/rekordbox/export.pdb', 'pdb');
  assert.deepEqual([...new Uint8Array(await (await readFileAt(root, '_Serato_/Subcrates/Test.crate')).arrayBuffer())], [1, 2, 3]);
  await assert.rejects(readFileAt(root, '_Serato_/fehlt.crate'), (e) => e.name === 'NotFoundError');
  assert.equal((await childDir(root, 'pioneer')).name, 'PIONEER'); // Groß-/Kleinschreibung egal
  assert.equal(await childDir(root, 'Contents'), null);
  const fh = await (await root.getDirectoryHandle('PIONEER')).getDirectoryHandle('rekordbox').then((d) => d.getFileHandle('export.pdb'));
  await writeFile(fh, 'neu');
  assert.equal(await (await fh.getFile()).text(), 'neu');
});

test('Ordner durchgehen: Filter, versteckte Dateien, Pfade', async () => {
  const root = memDir('STICK');
  for (const p of ['Contents/A/a.mp3', 'Contents/B/b.wav', 'Contents/B/.c.mp3', 'PIONEER/x.DAT', 'notes.txt']) await writeFileAt(root, p, 'x');
  const files = await walkDir(root, 'STICK/', (p) => /\.(mp3|wav)$/i.test(p));
  assert.deepEqual(files.map((f) => f._rel).sort(), ['STICK/Contents/A/a.mp3', 'STICK/Contents/B/b.wav']);
});

test('Zugriff: erst prüfen, dann fragen', async () => {
  assert.equal(await hasPermission(memDir('a', 'granted')), true);
  const p = memDir('b', 'prompt');
  assert.equal(await hasPermission(p), false);
  assert.equal(await ensurePermission(p, 'readwrite'), true);
  assert.equal(p.asked, true);
  assert.equal(await ensurePermission(memDir('c', 'denied')), false);
});

test('Wache: src/ui ruft Dateidialoge, Schreibzugriff, Audio-Kontext und Teilen nur über src/platform auf', () => {
  const direct = /show(Directory|SaveFile|OpenFile)Picker|createWritable|queryPermission|requestPermission|(Offline)?AudioContext\b|navigator\.share|requestMIDIAccess|\bindexedDB\b/;
  for (const f of fs.readdirSync('src/ui')) {
    const bad = fs.readFileSync('src/ui/' + f, 'utf8').split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => direct.test(l.replace(/^import .*$/, '')));
    assert.deepEqual(bad.map(([n, l]) => `${f}:${n}: ${l.match(direct)[0]}`), []);
  }
});
