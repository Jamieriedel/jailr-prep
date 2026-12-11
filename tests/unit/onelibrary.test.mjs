// OneLibrary (exportLibrary.db): SQLCipher 4 ent-/verschlüsseln, SQLite lesen, mit export.pdb abgleichen. Nur lesen (Stufe 3, Schritt 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { decrypt, encrypt, isEncrypted } from '../../src/core/formats/sqlcipher.js';
import { openSqlite } from '../../src/core/formats/sqlite-read.js';
import { decryptOneLibrary, readOneLibrary, compareLibraries, oneLibraryKey } from '../../src/core/formats/onelibrary.js';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { buildSqlite } from '../fixtures/lib/sqlite-mini.mjs';

const root = path.resolve(import.meta.dirname, '..', 'fixtures');
const load = (p) => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const FIX = path.join(root, 'generated/stick/JAILRSTICK/PIONEER/rekordbox');
const REAL = path.join(root, 'private/stick/PIONEER/rekordbox');
// ohne die 64 HMAC-Bytes am Seitenende (die stehen erst nach dem Verschlüsseln fest)
const noMac = (u) => { const c = u.slice(); for (let p = 0; p < c.length; p += 4096) c.fill(0, p + 4032, p + 4096); return c; };
const mini = () => buildSqlite([{ name: 't', sql: 'CREATE TABLE t(id integer primary key, name varchar, n integer)', rows: [{ id: 5, name: 'Ä', n: -300 }, { id: 9, name: 'b', n: 2 ** 40 }] }], { ivSeed: 3 });

test('SQLCipher: verschlüsseln und entschlüsseln, gleiche IVs → bytegleich, falscher Schlüssel und kaputte Seite fallen auf', async () => {
  const plain = mini(), salt = new Uint8Array(16).fill(9);
  const enc = await encrypt(plain, 'geheim', salt);
  assert.equal(isEncrypted(enc), true);
  assert.equal(isEncrypted(plain), false);
  const back = await decrypt(enc, 'geheim');
  assert.deepEqual(noMac(back), noMac(plain));
  assert.deepEqual(await encrypt(back, 'geheim', salt), enc, 'gleiche IVs → gleiche Datei');
  const fresh = await encrypt(back, 'geheim', salt, { keepIv: false });
  assert.notDeepEqual(fresh, enc, 'neue IVs → andere Bytes');
  assert.deepEqual((await decrypt(fresh, 'geheim')).subarray(0, 4016), plain.subarray(0, 4016), 'Inhalt bleibt gleich');
  await assert.rejects(decrypt(enc, 'falsch'), /Schlüssel passt nicht/);
  const bad = enc.slice(); bad[4096 + 100] ^= 1;
  await assert.rejects(decrypt(bad, 'geheim'), /Seite 2 beschädigt/);
});

test('SQLite-Leser: Mini-Datenbank (eigener Schreiber) mit INTEGER PRIMARY KEY, Umlauten, großen Zahlen', () => {
  const db = openSqlite(mini());
  assert.deepEqual(db.tables, ['t']);
  assert.deepEqual(db.rows('t'), [{ id: 5, name: 'Ä', n: -300 }, { id: 9, name: 'b', n: 2 ** 40 }]);
  assert.throws(() => db.rows('fehlt'), /Tabelle fehlt fehlt/);
  assert.throws(() => openSqlite(new Uint8Array(4096)), /Keine SQLite-Datei/);
});

test('SQLite-Leser: von SQLite selbst geschrieben (Python), mit Überlaufseiten und mehrstufigem B-Baum', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavr-sqlite-')), f = path.join(dir, 'x.db');
  const py = `import sqlite3,json,sys
c=sqlite3.connect(sys.argv[1]);c.execute('create table a(id integer primary key, s text, b blob, f real, n integer)')
rows=[(i,('x'*(i*37%9000))+'é',bytes([i%256])*(i%50),i/7,(-1)**i*(i**5)) for i in range(1,700)]
c.executemany('insert into a values(?,?,?,?,?)',rows);c.commit()
print(json.dumps([[r[0],r[1],len(r[2]),r[3],r[4]] for r in c.execute('select * from a order by id')]))`;
  const want = JSON.parse(execFileSync('python3', ['-I', '-c', py, f], { maxBuffer: 64 << 20 }).toString());
  const db = openSqlite(fs.readFileSync(f));
  const got = db.rows('a').map((r) => [r.id, r.s, r.b ? r.b.length : 0, r.f, r.n]);
  assert.equal(got.length, 699);
  assert.deepEqual(got, want);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Test-Stick: OneLibrary lesen, gleich wie export.pdb; Abweichungen werden benannt', async () => {
  const one = readOneLibrary(await decryptOneLibrary(load(path.join(FIX, 'exportLibrary.db'))));
  const pdb = RB.parse(load(path.join(FIX, 'export.pdb')));
  assert.deepEqual(one.tracks.map((t) => [t.id, t.title, t.artist, t.path]), pdb.tracks.map((t) => [t.id, t.title, t.artist, t.path]));
  assert.deepEqual(one.tree, pdb.tree);
  assert.equal(one.property.deviceName, 'JAILRSTICK');
  assert.deepEqual(compareLibraries(pdb, one), { same: true, tracks: [3, 3], playlists: [2, 2], diffs: [] });

  const changed = { ...one, entries: one.entries.filter((e) => !(e.pl === 11 && e.idx === 1)), tree: one.tree.filter((x) => x.id !== 12), tracks: one.tracks.slice(1) };
  assert.deepEqual(compareLibraries(pdb, changed).diffs, ['1 Track nur in export.pdb', 'Playlist „Fixtures / Stick Set“ ist unterschiedlich', 'Playlist „Nur einer“ fehlt in exportLibrary.db']);
});

test('Passwort: 64 Zeichen, nicht im Klartext im Quelltext', () => {
  const k = oneLibraryKey();
  assert.equal(k.length, 64);
  assert.equal(fs.readFileSync('src/core/formats/onelibrary.js', 'utf8').includes(k), false);
});

test('Echter Stick (nur lokal): beide Libraries lesen, gleich; entschlüsseln → verschlüsseln ergibt dieselbe Datei', { skip: !fs.existsSync(path.join(REAL, 'exportLibrary.db')) && 'private Fixture fehlt' }, async () => {
  const raw = new Uint8Array(load(path.join(REAL, 'exportLibrary.db'))), plain = await decryptOneLibrary(raw);
  assert.deepEqual(await encrypt(plain, oneLibraryKey(), raw.slice(0, 16)), raw);
  const one = readOneLibrary(plain), pdb = RB.parse(load(path.join(REAL, 'export.pdb')));
  const c = compareLibraries(pdb, one);
  assert.equal(c.same, true, c.diffs.join('; '));
  assert.equal(one.tracks.length, pdb.tracks.length);
  assert.equal(one.entries.length, 642);
});
