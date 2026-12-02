// V2: Export wählt das Ziel – zur JAILR-Datei hinzufügen (frühere Exporte bleiben), ersetzen, eigene neue Datei; Sterne/Kommentar schaltbar.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
// in-memory file handles instead of the real file picker
const fakeFs = page => page.evaluate(() => {
  window.__files = {};
  const mk = name => ({ name, kind: 'file', queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    createWritable: async () => { let buf = ''; return { write: async x => { buf += x; }, close: async () => { window.__files[name] = buf; } }; },
    getFile: async () => ({ text: async () => window.__files[name] || '' }) });
  window.showSaveFilePicker = async o => mk(o.suggestedName); XMLF.handle = mk('JAILR Prep.xml');
});
const pls = xml => [...xml.matchAll(/<NODE Name="([^"]+)" Type="1"/g)].map(m => m[1]);
export default [
  { name: 'Hinzufügen behält frühere Sets, Ersetzen nicht, neue Datei lässt die JAILR-Datei unberührt', fn: async ({ page, url }) => {
    await loadGolden(page, url); await fakeFs(page);
    const exp = async (name, ids, target) => { await page.evaluate(([name, ids, target]) => { S.xTarget = target; setView('plan'); PLAN.ids = ids; PLAN.name = name; renderPlan(); openModal('planxml'); }, [name, ids, target]);
      assert(await page.isVisible('input[name=xtarget][value=' + target + ']:checked'), 'Ziel gewählt'); await page.click('[data-act=doPlanXml]'); await page.waitForFunction(() => document.querySelector('#modal h2')?.textContent === 'Gespeichert'); await page.evaluate(() => closeModal()); };
    await exp('Freitag', ['1', '2'], 'replace'); await exp('Samstag', ['2', '3'], 'add');
    let f = await page.evaluate(() => window.__files['JAILR Prep.xml']);
    eq(pls(f), ['Freitag', 'Samstag'], 'beide Sets in der Datei'); eq((f.match(/<TRACK TrackID=/g) || []).length, 3, 'jeder Track einmal');
    await exp('Samstag', ['3', '1'], 'add'); f = await page.evaluate(() => window.__files['JAILR Prep.xml']); eq((f.match(/<\?xml/g) || []).length, 1, 'eine XML-Deklaration');
    eq(pls(f), ['Freitag', 'Samstag'], 'gleichnamig ersetzt, nicht doppelt');
    await exp('Sonntag', ['1'], 'new'); const names = await page.evaluate(() => Object.keys(window.__files));
    assert(names.some(n => /^Sonntag \d{4}-\d\d-\d\d\.xml$/.test(n)), 'eigene Datei: ' + names); eq(await page.evaluate(() => window.__files['JAILR Prep.xml']), f, 'JAILR-Datei unberührt');
    await exp('Montag', ['2'], 'replace'); eq(pls(await page.evaluate(() => window.__files['JAILR Prep.xml'])), ['Montag'], 'ersetzt');
  } },
  { name: 'Sterne und Kommentar im Export-Dialog schaltbar', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => { for (const t of state.tracks.values()) t.manual = { cue: true }; openModal('xml'); });
    await page.uncheck('#xRate'); eq(await page.evaluate(() => S.writeRating), false, 'aus');
    const r0 = await page.evaluate(() => buildXmlDoc(exportCtx()).match(/Rating="\d+"/g)); eq(r0, await page.evaluate(() => [...state.tracks.values()].map(t => `Rating="${t.rating || 0}"`)), 'Rating bleibt wie in rekordbox');
    await page.check('#xRate'); eq(await page.evaluate(() => S.writeRating), true, 'an');
  } },
];
