// SQLite-Schreiber (Zeilen + Indizes einfügen) und Playlists in die OneLibrary schreiben (Stufe 3, CDJ-3000X).
// Gegenprobe ist SQLite selbst (Python): integrity_check und Abfragen über die Indizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openSqliteWriter, makeRecord, readRecord } from '../../src/core/formats/sqlite-write.js';
import { openSqlite } from '../../src/core/formats/sqlite-read.js';
import { decrypt } from '../../src/core/formats/sqlcipher.js';
import { decryptOneLibrary, readOneLibrary, compareLibraries, oneLibraryKey, mapToOneLibrary, addOnePlaylists, checkOnePlaylists, encryptOneLibrary, oneLibraryWritable } from '../../src/core/formats/onelibrary.js';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { addPlaylists } from '../../src/core/formats/pdb-write.js';
import { buildSqlite } from '../fixtures/lib/sqlite-mini.mjs';

const FIX = path.join(import.meta.dirname, '..', 'fixtures', 'generated/stick/JAILRSTICK/PIONEER/rekordbox');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wavr-sqlw-'));
const py = (code, ...args) => execFileSync('python3', ['-I', '-c', code, ...args], { maxBuffer: 64 << 20 }).toString();
const integrity = (file) => py('import sqlite3,sys\nc=sqlite3.connect(sys.argv[1])\nprint(c.execute("pragma integrity_check").fetchall())', file).trim();

const SCHEMA = `create table playlist(playlist_id integer primary key, sequenceNo integer, name varchar, image_id integer, attribute integer, playlist_id_parent integer);
create table playlist_content(playlist_id integer, content_id integer, sequenceNo integer, primary key(playlist_id, content_id));
create index pl_parent on playlist(playlist_id_parent, sequenceNo);
create index pl_name on playlist(name collate nocase desc);
create index pc_content on playlist_content(content_id);
create table other(x integer, note text default 'leer');`;

function makeDb(file, nPl, perPl) {
  py(`import sqlite3,sys
c=sqlite3.connect(sys.argv[1]);c.executescript(sys.argv[2])
for i in range(1,${nPl}+1):
  c.execute('insert into playlist values(?,?,?,?,?,?)',(i,i,('Liste %d '%i)+('x'*(i%40))+('É' if i%3==0 else ''),None,0,0))
  c.executemany('insert into playlist_content values(?,?,?)',[(i,(i*7+k*13)%5000+1,k+1) for k in range(${perPl})])
c.execute("insert into other(x) values(1)");c.commit()`, file, SCHEMA);
}

test('Record: bauen und lesen (Zahlen aller Größen, Text, NULL, Kommazahl, Blob)', () => {
  const v = [null, 0, 1, -1, 127, -129, 70000, -(2 ** 31), 2 ** 40, -(2 ** 47) - 3, Number.MAX_SAFE_INTEGER, 1.5, 'Größe ✓', new Uint8Array([1, 2, 3])];
  assert.deepEqual(readRecord(makeRecord(v)), v);
});

test('Einfügen in eine von SQLite geschriebene Datenbank: viele Zeilen, Seiten teilen, Wurzel teilen, integrity_check ok', () => {
  const dir = tmp(), f = path.join(dir, 'a.db'), g = path.join(dir, 'b.db');
  makeDb(f, 300, 25);
  const w = openSqliteWriter(fs.readFileSync(f));
  assert.deepEqual(w.checkWritable('playlist'), []);
  assert.deepEqual(w.checkWritable('playlist_content'), []);
  const before = w.rows('playlist').length;
  for (let i = 0; i < 120; i++) {
    const id = w.insert('playlist', { playlist_id: 1000 + i, sequenceNo: 301 + i, name: `Neu ${i} ${'ü'.repeat(i % 30)}`, attribute: 0, playlist_id_parent: 0 });
    assert.equal(id, 1000 + i);
    for (let k = 0; k < 40; k++) w.insert('playlist_content', { playlist_id: id, content_id: (i * 31 + k * 17) % 6000 + 1, sequenceNo: k + 1 });
  }
  assert.deepEqual(w.checkIndexes('playlist'), []);
  assert.deepEqual(w.checkIndexes('playlist_content'), []);
  assert.throws(() => w.insert('playlist_content', { playlist_id: 1000, content_id: 1, sequenceNo: 9 }), /verletzt/, 'Primärschlüssel doppelt');
  assert.throws(() => w.insert('playlist', { playlist_id: 1000 }), /gibt es schon/);
  assert.throws(() => w.insert('playlist', { wer: 1 }), /gibt es nicht/);
  const out = w.finish();
  fs.writeFileSync(g, out);
  assert.equal(integrity(g), "[('ok',)]");
  const res = JSON.parse(py(`import sqlite3,sys,json
c=sqlite3.connect(sys.argv[1])
print(json.dumps({
 'n': c.execute('select count(*) from playlist').fetchone()[0],
 'pc': c.execute('select count(*) from playlist_content').fetchone()[0],
 'byIdx': c.execute("select name from playlist indexed by pl_name where name = 'NEU 5 üüüüü' collate nocase").fetchall(),
 'content': c.execute('select count(*) from playlist_content indexed by pc_content where content_id = ?', (1,)).fetchone()[0],
 'contentScan': c.execute('select count(*) from playlist_content not indexed where content_id = ?', (1,)).fetchone()[0],
 'order': [r[0] for r in c.execute('select sequenceNo from playlist indexed by pl_parent where playlist_id_parent=0 order by sequenceNo')][-3:],
 'other': c.execute('select * from other').fetchall()}))`, g));
  assert.equal(res.n, before + 120);
  assert.equal(res.pc, 300 * 25 + 120 * 40);
  assert.deepEqual(res.byIdx, [['Neu 5 üüüüü']]);
  assert.equal(res.content, res.contentScan);
  assert.deepEqual(res.order, [418, 419, 420]);
  assert.deepEqual(res.other, [[1, 'leer']]);
  // Unser Leser liest das Ergebnis genauso
  assert.equal(openSqlite(out).rows('playlist_content').length, res.pc);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Kleine Datenbank (jede Tabelle eine Seite, 80 reservierte Bytes): Wurzel wird geteilt, alte Seiten bleiben, wo nichts dazukam', () => {
  const plain = buildSqlite([
    { name: 'a', sql: 'CREATE TABLE a(id integer primary key, s varchar)', rows: [{ id: 1, s: 'x' }] },
    { name: 'b', sql: 'CREATE TABLE b(id integer primary key, s varchar)', rows: [{ id: 1, s: 'y' }] },
  ], { ivSeed: 5 });
  const w = openSqliteWriter(plain, { clearReserve: true });
  for (let i = 2; i < 400; i++) w.insert('a', { s: 'Zeile ' + i });
  const out = w.finish();
  assert.deepEqual(w.touched().filter((n) => n <= 3), [2], 'nur Seite von a angefasst');
  assert.deepEqual(out.subarray(2 * 4096, 3 * 4096), plain.subarray(2 * 4096, 3 * 4096), 'Seite von b bitgleich');
  assert.ok(out.subarray(4096 + 4016, 4096 * 2).every((b) => !b), 'reservierte Bytes geänderter Seiten genullt');
  const dir = tmp(), f = path.join(dir, 'c.db'); fs.writeFileSync(f, out);
  assert.equal(integrity(f), "[('ok',)]");
  assert.equal(py('import sqlite3,sys\nprint(sqlite3.connect(sys.argv[1]).execute("select max(id), count(*) from a").fetchone())', f).trim(), '(399, 399)');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Unbekanntes wird abgelehnt, bevor etwas geschrieben wird: Trigger, WAL, Auto-Vacuum, ohne rowid, Index mit WHERE', () => {
  const dir = tmp(), mk = (name, sql) => { const f = path.join(dir, name); py('import sqlite3,sys\nc=sqlite3.connect(sys.argv[1]);c.executescript(sys.argv[2]);c.commit();c.close()', f, sql); return openSqliteWriter(fs.readFileSync(f)); };
  assert.match(mk('t.db', 'create table p(id integer primary key, n text); create trigger tr after insert on p begin select 1; end;').checkWritable('p').join(), /Trigger/);
  assert.match(mk('w.db', 'pragma journal_mode=wal; create table p(id integer primary key);').checkWritable('p').join(), /WAL/);
  assert.match(mk('v.db', 'pragma auto_vacuum=full; create table p(id integer primary key);').checkWritable('p').join(), /Auto-Vacuum/);
  assert.match(mk('r.db', 'create table p(a text primary key, b text) without rowid;').checkWritable('p').join(), /ohne rowid/);
  assert.match(mk('i.db', 'create table p(id integer primary key, n text); create index ix on p(n) where n is not null;').checkWritable('p').join(), /Index ix/);
  assert.throws(() => mk('t2.db', 'create table p(id integer primary key); create trigger tr after insert on p begin select 1; end;').insert('p', {}), /Kann nicht schreiben/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('OneLibrary vom Test-Stick: Set als Playlist anhängen, zurücklesen, beide Libraries bleiben gleich, unveränderte Seiten bytegleich verschlüsselt', async () => {
  const encOld = new Uint8Array(fs.readFileSync(path.join(FIX, 'exportLibrary.db'))), pdbBuf = fs.readFileSync(path.join(FIX, 'export.pdb'));
  const pdbAb = pdbBuf.buffer.slice(pdbBuf.byteOffset, pdbBuf.byteOffset + pdbBuf.byteLength);
  const plainOld = await decryptOneLibrary(encOld), one = readOneLibrary(plainOld), pdb = RB.parse(pdbAb);
  assert.deepEqual(oneLibraryWritable(plainOld), []);
  const pick = pdb.tracks.slice(0, 3).map((t) => t.id).reverse();
  const m = mapToOneLibrary(pdb, one, [...pick, 999999]);
  assert.equal(m.ids.length, 3); assert.deepEqual(m.missing, [999999]);
  const lists = [{ name: 'Mein Set – Größe', tracks: m.ids }];
  const r = addOnePlaylists(plainOld, lists);
  assert.deepEqual(checkOnePlaylists(plainOld, r.plain, lists, r.ids), []);
  // dieselbe Playlist auch in die export.pdb → beide Libraries wieder gleich
  const pdbNew = addPlaylists(pdbAb.slice(0), [{ name: lists[0].name, tracks: pick }]);
  const cmp = compareLibraries(RB.parse(pdbNew.buf), readOneLibrary(r.plain));
  assert.equal(cmp.same, true, cmp.diffs.join('; '));
  // verschlüsseln: Salz bleibt, nur geänderte Seiten ändern sich, Rücklesen ergibt den Inhalt
  const encNew = await encryptOneLibrary(r.plain, encOld);
  assert.deepEqual(encNew.subarray(0, 16), encOld.subarray(0, 16));
  const changed = []; for (let p = 0; p < encNew.length / 4096; p++) if (p >= encOld.length / 4096 || !encNew.subarray(p * 4096, (p + 1) * 4096).every((b, i) => b === encOld[p * 4096 + i])) changed.push(p + 1);
  assert.deepEqual(changed, r.touched.concat(r.touched.includes(1) ? [] : [1]).sort((a, b) => a - b), 'nur angefasste Seiten (und der Kopf) ändern sich');
  const back = await decrypt(encNew, oneLibraryKey());
  assert.deepEqual(checkOnePlaylists(plainOld, back, lists, r.ids), []);
  const dir = tmp(), f = path.join(dir, 'one.db'); fs.writeFileSync(f, back);
  assert.equal(integrity(f), "[('ok',)]");
  fs.rmSync(dir, { recursive: true, force: true });
});

test('OneLibrary: Prüfung merkt, wenn etwas nicht stimmt', () => {
  const plain = buildSqlite([
    { name: 'content', sql: 'CREATE TABLE content(content_id integer primary key, title varchar, path varchar)', rows: [{ content_id: 1, title: 'a', path: '/a.mp3' }, { content_id: 2, title: 'b', path: '/b.mp3' }] },
    { name: 'playlist', sql: 'CREATE TABLE playlist(playlist_id integer primary key, sequenceNo integer, name varchar, image_id integer, attribute integer, playlist_id_parent integer)', rows: [{ playlist_id: 4, sequenceNo: 1, name: 'Alt', attribute: 0, playlist_id_parent: 0 }] },
    { name: 'playlist_content', sql: 'CREATE TABLE playlist_content(playlist_id integer, content_id integer, sequenceNo integer)', rows: [{ playlist_id: 4, content_id: 1, sequenceNo: 1 }] },
  ]);
  const lists = [{ name: 'Neu', tracks: [2, 1, 2] }];
  const r = addOnePlaylists(plain, lists);
  assert.equal(r.dropped, 1, 'doppelter Track einmal');
  assert.deepEqual(r.ids, [5]);
  const lib = readOneLibrary(r.plain);
  assert.deepEqual(lib.tree.map((x) => [x.id, x.name, x.sort, x.parent]), [[4, 'Alt', 1, 0], [5, 'Neu', 2, 0]]);
  assert.deepEqual(checkOnePlaylists(plain, r.plain, lists, r.ids), []);
  assert.match(checkOnePlaylists(plain, r.plain, [{ name: 'Neu', tracks: [1, 2] }], r.ids).join(), /nicht die geplanten Tracks/);
  assert.match(checkOnePlaylists(plain, plain, lists, r.ids).join(), /fehlt/);
});
