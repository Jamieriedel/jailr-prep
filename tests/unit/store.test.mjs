// Repository-Schnittstelle (ADR-004): der Vertrag, den jede Speicher-Umsetzung erfüllen muss.
import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore, withHooks, STORES } from '../../src/core/library/store.js';

/** Vertragstest. Eine neue Umsetzung (z. B. SQLite in der iPad-Hülle) bekommt denselben Test. */
export async function contract(store) {
  for (const st of STORES) assert.deepEqual([...(await store.all(st))], []);
  await store.put('manual', 'a.mp3|1', { cue: 1, A: 12.5 });
  await store.put('manual', 'b.mp3|2', { ok: true });
  assert.deepEqual(await store.get('manual', 'a.mp3|1'), { cue: 1, A: 12.5 });
  assert.equal(await store.get('manual', 'fehlt'), null);
  assert.equal(await store.get('analysis', 'a.mp3|1'), null, 'Bereiche sind getrennt');
  const all = await store.all('manual');
  assert.equal(all.size, 2);
  // Kopien: Ändern des gelesenen Werts ändert den Speicher nicht
  const v = await store.get('manual', 'a.mp3|1'); v.A = 99;
  assert.equal((await store.get('manual', 'a.mp3|1')).A, 12.5);
  // Überschreiben und Löschen mit null
  await store.put('manual', 'a.mp3|1', { cue: 0 });
  assert.deepEqual(await store.get('manual', 'a.mp3|1'), { cue: 0 });
  await store.put('manual', 'a.mp3|1', null);
  assert.equal(await store.get('manual', 'a.mp3|1'), null);
  assert.equal((await store.all('manual')).size, 1);
  // Binärdaten (Analysen haben Float32Array)
  await store.put('analysis', 'x', { v: 13, bf: new Float32Array([1, 2.5]) });
  const a = await store.get('analysis', 'x');
  assert.ok(a.bf instanceof Float32Array);
  assert.deepEqual([...a.bf], [1, 2.5]);
  // unbekannter Bereich wirft nicht
  assert.deepEqual([...(await store.all('gibtsnicht'))], []);
}

test('Speicher im Arbeitsspeicher erfüllt den Vertrag', async () => { await contract(memoryStore()); });

test('withHooks meldet jedes Schreiben und ändert sonst nichts', async () => {
  const seen = [];
  const s = withHooks(memoryStore(), { onPut: (st, k) => seen.push(st + ':' + k) });
  await contract(s);
  assert.ok(seen.includes('manual:a.mp3|1'));
  assert.ok(seen.includes('analysis:x'));
});
