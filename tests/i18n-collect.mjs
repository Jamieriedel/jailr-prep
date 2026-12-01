// Sammelt alle deutschen UI-Texte, die im Englisch-Modus noch keine Übersetzung haben (LANG.miss), indem die App durch viele Zustände geklickt wird.
// node tests/i18n-collect.mjs > /tmp/miss.json
import { createRequire } from 'node:module';
import { serve } from './run.mjs';
import { genXml, audioLib, genAudio, addAudio, analyzeAll } from './helpers.mjs';
import { variant } from './report.test.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = await serve(); srv.dir = variant(process.cwd(), 'i18n', { support: 'x@example.test' });
const br = await chromium.launch(), miss = new Set();
async function run(viewport, mobile) {
  const ctx = await br.newContext({ viewport, isMobile: mobile, hasTouch: mobile, locale: 'en-US' }), p = await ctx.newPage();
  p.on('pageerror', e => console.error('ERR', e.message));
  const grab = async () => { for (const x of await p.evaluate(() => { I18N.walk(document.body); return [...LANG.miss]; })) miss.add(x); };
  const ev = async js => { try { await p.evaluate(js); await p.waitForTimeout(250); await grab(); } catch (e) { console.error('step', js.slice(0, 60), e.message); } };
  await p.goto(srv.url); await p.waitForTimeout(900); await grab(); // tour opens on first visit
  for (let i = 0; i < 8; i++) await ev(`openModal('tour',{i:${i}})`);
  for (const dj of ['rb', 'serato', 'both']) await ev(`tourDj='${dj}';openModal('tour',{i:1})`);
  await ev(`closeModal()`);
  for (const m of ['settings', 'guide', 'legal', 'report', 'shareopen', 'smintro', 'activeintro']) await ev(`openModal('${m}');document.querySelectorAll('#modal details').forEach(d=>d.open=true)`);
  await ev(`closeModal();setView('master')`); await ev(`closeModal()`); await ev(`setView('prep')`);
  const items = ['techno126.wav', 'short132.wav'].map((n, i) => { const a = genAudio(n, i ? ['--bpm', '132', '--layout', 'short', '--seed', '5'] : ['--bpm', '126']); return { file: a.file, bpm: a.truth.bpm, offset: a.truth.offset, dur: a.truth.dur, title: n }; });
  await p.setInputFiles('#inXml', audioLib('i18n.xml', items)); await p.waitForTimeout(500); await grab();
  await addAudio(p, items.map(x => x.file)); await analyzeAll(p); await grab();
  await ev(`state.focus=[...state.tracks.keys()][0];renderAll()`);
  await ev(`setManual(state.tracks.get(state.focus),{cue:true});renderAll()`);
  for (const m of ['xml', 'serato', 'share', 'guide', 'libwarn', 'needdir']) await ev(`try{openModal('${m}',${m === 'needdir' ? "{what:'Contents'}" : m === 'guide' ? "{n:1,total:2,name:'X',mode:'new',file:{name:'a.xml',fresh:true},m3u:'x'}" : 'undefined'})}catch(e){};document.querySelectorAll('#modal details').forEach(d=>d.open=true)`);
  await ev(`openModal('edit',state.tracks.get(state.focus))`);
  await ev(`closeModal();document.querySelectorAll('.menu').forEach(m=>m.classList.add('on'))`);
  await ev(`document.querySelectorAll('.menu').forEach(m=>m.classList.remove('on'));state.filter='warn';renderAll()`);
  await ev(`state.filter='all';MAP.on=true;renderAll()`); await ev(`MAP.on=false;renderAll()`);
  await ev(`setView('plan');PLAN.pls=new Set([-1]);PLAN.min=10;buildSet();PLAN.open.v=true;renderPlan()`);
  await ev(`PLAN.sel=PLAN.ids[0];renderPlan()`); await ev(`MIX.open(1)`); await ev(`MIX.stop();openModal('planxml')`); await ev(`closeModal();openModal('share')`);
  await ev(`closeModal();setView('master')`);
  await ev(`setView('prep');exportCsv()`);
  await p.setInputFiles('#inXml', genXml('i18n-big.xml', ['--n', '40'])); await p.waitForTimeout(600); await grab();
  await ev(`state.filter='err';renderAll()`);
  await ctx.close();
}
await run({ width: 1440, height: 900 }, false);
await run({ width: 390, height: 844 }, true);
await br.close(); srv.close();
console.log(JSON.stringify([...miss].sort(), null, 0).replace(/","/g, '",\n"'));
