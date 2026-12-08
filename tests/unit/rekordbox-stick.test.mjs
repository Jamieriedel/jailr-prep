// Stick-Adapter: Mini-Stick aus den Fixtures und, falls lokal vorhanden, Jamies echter Stick.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readRekordboxStick } from '../../src/core/adapters/rekordbox-stick.js';
import * as M from '../../src/core/model/index.js';

const stick = (root) => ({
  pdb: new Uint8Array(fs.readFileSync(path.join(root, 'PIONEER/rekordbox/export.pdb'))).buffer,
  read: async (rel) => { const f = path.join(root, rel); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)).buffer : null; },
});
const dirOf = (base) => { const d = fs.readdirSync(base).find((x) => fs.existsSync(path.join(base, x, 'PIONEER'))); return d ? [path.join(base, d), d] : [null, null]; };

test('Mini-Stick: Tracks, Grid, Cues und Playlists wie in der App', async () => {
  const [root, vol] = dirOf('tests/fixtures/generated/stick');
  const { lib, issues } = await readRekordboxStick({ ...stick(root), volume: vol });
  assert.deepEqual(issues, []);
  assert.deepEqual(M.check(lib), []);
  const t2 = Object.values(lib.tracks).find((t) => t.cues.length === 4);
  assert.ok(t2, 'Track mit 4 Cues');
  // dieselben Werte, die tests/e2e/usb.spec.js in der App erwartet
  assert.deepEqual(t2.cues.map((c) => [c.kind === 'hot' ? c.slot : -1, c.end != null ? 4 : 0, c.start, c.end]), [[0, 0, 29.141, null], [2, 0, 72.777, null], [-1, 0, 0.05, null], [-1, 4, 101.868, 103.686]]);
  assert.ok(Object.values(lib.tracks).every((t) => t.files[0].place === 'stick' && t.files[0].path.startsWith('/Volumes/' + vol + '/')));
  assert.ok([...M.walkPlaylists(lib.playlists)].length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(lib)), lib);
});

test('Active Loop vom Stick wird erkannt', async () => {
  const [root, vol] = dirOf('tests/fixtures/generated/stick-active');
  const { lib } = await readRekordboxStick({ ...stick(root), volume: vol });
  const loops = Object.values(lib.tracks).flatMap((t) => t.cues.filter((c) => c.end != null && c.kind === 'memory'));
  assert.ok(loops.some((c) => c.active), 'ein Loop mit Status 4');
  assert.ok(loops.some((c) => !c.active), 'ein Loop mit Status 1');
  assert.deepEqual(M.check(lib), []);
});

const REAL = 'tests/fixtures/private/stick';
test('echter Stick (nur lokal): 479 Tracks, 6 Playlists, 642 Einträge (vor dem Fix vom 08.12.2026 fehlten 2), Prüfung sauber', { skip: !fs.existsSync(REAL + '/PIONEER/rekordbox/export.pdb') && 'kein echter Stick hinterlegt' }, async () => {
  const { lib, issues } = await readRekordboxStick({ ...stick(REAL), volume: 'JAILR' });
  assert.equal(lib.order.length, 479);
  const pls = [...M.walkPlaylists(lib.playlists)];
  assert.equal(pls.length, 6);
  assert.equal(pls.reduce((a, p) => a + p.node.trackIds.length, 0), 642);
  assert.deepEqual(M.check(lib), []);
  assert.ok(issues.every((i) => i.startsWith('ANLZ fehlt')), issues.find((i) => !i.startsWith('ANLZ fehlt')));
});
