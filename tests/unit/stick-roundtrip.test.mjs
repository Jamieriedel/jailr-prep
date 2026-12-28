// Stick-Round-Trip (Stufe 1, Schritt 1.3, Rest; Arbeitsplan P3): Stick lesen → Cues in die ANLZ-Dateien schreiben →
// Playlist an export.pdb und OneLibrary anhängen → wieder lesen. Kein Track, kein Grid, kein alter Cue und keine alte Playlist
// darf verloren gehen, neue Cues und die neue Playlist müssen genau so ankommen, beide Libraries bleiben gleich.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readRekordboxStick } from '../../src/core/adapters/rekordbox-stick.js';
import { editCues, checkCueEdit } from '../../src/core/formats/anlz-cues.js';
import { addPlaylists, checkPlaylists } from '../../src/core/formats/pdb-write.js';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { decryptOneLibrary, readOneLibrary, compareLibraries, mapToOneLibrary, addOnePlaylists, checkOnePlaylists, encryptOneLibrary } from '../../src/core/formats/onelibrary.js';
import * as M from '../../src/core/model/index.js';

const ROOT = path.resolve('tests/fixtures/generated/stick/JAILRSTICK');
const ab = (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);

/** Stick als Dateien im Speicher (Pfad ab Stick-Wurzel, mit führendem /). */
function loadStick() {
  const files = new Map();
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = rel + '/' + e.name; if (e.isDirectory()) walk(p, r); else if (r.startsWith('/PIONEER/')) files.set(r, new Uint8Array(fs.readFileSync(p))); } };
  walk(ROOT, '');
  return files;
}
const read = (files) => readRekordboxStick({ pdb: ab(files.get('/PIONEER/rekordbox/export.pdb')), volume: 'JAILRSTICK', read: async (rel) => (files.has(rel) ? ab(files.get(rel)) : null) });
const ms = (s) => Math.round(s * 1000);
const plain = (x) => JSON.parse(JSON.stringify(x));

test('Stick: lesen → Cues und Playlist schreiben (beide Libraries) → lesen, nichts geht verloren', async () => {
  const files = loadStick(), before = new Map([...files].map(([k, v]) => [k, v.slice()]));
  const { lib: A, issues } = await read(files);
  assert.deepEqual(issues, []);

  // 1) Jeder Track bekommt Hot Cue H (Slot 7) auf Beat 33, nur wenn H noch frei ist. Alte Cues bleiben.
  const pdb = RB.parse(ab(files.get('/PIONEER/rekordbox/export.pdb'))), added = new Map();
  for (const t of pdb.tracks) {
    const mt = A.tracks['stick:' + t.id]; if (!mt || mt.cues.some((c) => c.kind === 'hot' && c.slot === 7)) continue;
    const g = mt.grid[0], at = ms(g.t + 32 * 60 / g.bpm);
    for (const ext of ['DAT', 'EXT']) {
      const rel = t.anlz.replace(/\.DAT$/i, '.' + ext); if (!files.has(rel)) continue;
      const r = editCues(files.get(rel), { remove: () => false, add: [{ hot: 8, start: at, name: 'Round-Trip', rgb: [255, 0, 0] }] });
      assert.deepEqual(checkCueEdit(files.get(rel), r.buf, r.expect), [], rel);
      files.set(rel, new Uint8Array(r.buf));
    }
    added.set(mt.id, at / 1000);
  }
  assert.ok(added.size >= 2, 'mindestens zwei Tracks bekommen einen Cue');

  // 2) Playlist in beide Libraries
  const ids = pdb.tracks.map((t) => t.id).reverse(), lists = [{ name: 'Round-Trip Set', tracks: ids }];
  const pOut = addPlaylists(ab(files.get('/PIONEER/rekordbox/export.pdb')), lists);
  assert.deepEqual(checkPlaylists(ab(files.get('/PIONEER/rekordbox/export.pdb')), pOut.buf, lists, pOut.ids), []);
  files.set('/PIONEER/rekordbox/export.pdb', new Uint8Array(pOut.buf));
  const oneEnc = files.get('/PIONEER/rekordbox/exportLibrary.db'), onePlain = await decryptOneLibrary(oneEnc);
  const m = mapToOneLibrary(pdb, readOneLibrary(onePlain), ids);
  assert.deepEqual(m.missing, []);
  const oLists = [{ name: 'Round-Trip Set', tracks: m.ids }], oOut = addOnePlaylists(onePlain, oLists);
  assert.deepEqual(checkOnePlaylists(onePlain, oOut.plain, oLists, oOut.ids), []);
  files.set('/PIONEER/rekordbox/exportLibrary.db', await encryptOneLibrary(oOut.plain, oneEnc));

  // 3) wieder lesen und vergleichen
  const { lib: B, issues: iss2 } = await read(files);
  assert.deepEqual(iss2, []);
  assert.deepEqual(M.check(B), []);
  assert.deepEqual(Object.keys(B.tracks).sort(), Object.keys(A.tracks).sort(), 'gleiche Tracks');
  for (const [id, a] of Object.entries(A.tracks)) {
    const b = B.tracks[id];
    assert.deepEqual(plain({ ...b, cues: null }), plain({ ...a, cues: null }), `${a.title}: alles außer Cues gleich (Grid, Datei, Key …)`);
    for (const c of a.cues) assert.ok(b.cues.some((x) => JSON.stringify(plain(x)) === JSON.stringify(plain(c))), `${a.title}: alter Cue ${c.kind} ${c.start} bleibt`);
    const neu = b.cues.filter((x) => !a.cues.some((c) => JSON.stringify(plain(x)) === JSON.stringify(plain(c))));
    if (added.has(id)) { assert.equal(neu.length, 1, a.title); assert.equal(neu[0].slot, 7); assert.ok(Math.abs(neu[0].start - added.get(id)) < 0.002); }
    else assert.equal(neu.length, 0, a.title);
  }
  const names = (L) => [...M.walkPlaylists(L.playlists)].map((p) => p.name ?? p.node?.name).filter(Boolean);
  for (const n of names(A)) assert.ok(names(B).includes(n), `Playlist ${n} bleibt`);
  assert.ok(names(B).includes('Round-Trip Set'));
  const cmp = compareLibraries(RB.parse(ab(files.get('/PIONEER/rekordbox/export.pdb'))), readOneLibrary(await decryptOneLibrary(files.get('/PIONEER/rekordbox/exportLibrary.db'))));
  assert.deepEqual(cmp.diffs, [], 'export.pdb und OneLibrary stimmen überein');
  // nur die erwarteten Dateien haben sich geändert
  const changed = [...files.keys()].filter((k) => !before.get(k).every((b, i) => b === files.get(k)[i]) || before.get(k).length !== files.get(k).length);
  assert.ok(changed.every((k) => /export\.pdb$|exportLibrary\.db$|ANLZ0000\.(DAT|EXT)$/.test(k)), changed.join());
});
