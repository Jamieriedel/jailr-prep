// @ts-nocheck
// Die Oberfläche von WAVR: State, Speicher, Import, Ansichten, Exporte, Events.
// Noch ein großes Modul. Es wird Abschnitt für Abschnitt nach src/core (ohne DOM) und src/ui aufgeteilt, siehe docs/ARCHITEKTUR.md (ADR-002).
import { esc, clamp, fmtT, r1, pct, sleep, nfc, today, safeName, med } from '../core/util.js';
import { ALG_V, APP_V, RATING_VAL, ENERGY_T, DEFAULTS, CUE, LBL, KEY2CUE, HOT, HLC, HL_LEN, MK, T1, PAIR, ERR, FIX, AErr } from '../core/constants.js';
import { KEY2CAM, CAM2KEY, parseKey } from '../core/keys.js';
import { T as TH, a as rgba } from './theme.js';
import { RB } from '../core/formats/rekordbox-pdb.js';
import { readCueLists, editCues, checkCueEdit } from '../core/formats/anlz-cues.js';
import { ssz, readApic } from '../core/formats/id3.js';
import { parseAiff } from '../core/formats/aiff.js';
import { biq, filt, lufs, FFTN, NBD, KICKB, SUB, FD, DIM, CHB, BANDS, HANN, FFTT, fftMag, beatSpec } from '../core/analysis/dsp.js';
import { gridBeats, downbeats, GBIAS, gridCheck } from '../core/analysis/grid.js';
import { kickBeats, kickPhase } from '../core/analysis/kick.js';
import { analyzePcm } from '../core/analysis/analyze.js';
import { S, setSettings } from '../core/settings.js';
import { DRIFT_T, GRID_T, fixedTempos, gridErr, gridFix, gridOn, gridState } from '../core/cues/quantize.js';
import { LOOP_LENS, LOOP_T, bRows, barD, barI, barT, beatD, beatNo, beatT, computeCues, cueCache, findA, findB, findH, findT1, loopAt, loopErr, pickLoop, rowsCache, structCache, structure, uniq, uniqCache, vocalIn } from '../core/cues/cues.js';
import { DEMO_TRACKS, renderDemo, demoWav, demoXml, demoFile } from '../core/demo/demo.js';
import { RECIPES, STEPS, recipeOf, okRules, okAnchors, okRecipes, allRecipes, COUPLE, COUPLE_BARS, coupledBars, withCouple, okStyle, styleRecipe, okSkip, STYLE_ID } from '../core/cues/anchors.js';
import { NEXT_BARS, PADS, nextStep, offWith, offWithout, pushPartner, removable } from '../core/cues/place.js';
import { blocked, cueTimes, isHl, isOurLoop, isOurLoad, loadAt, LOAD_NAME, needsConfirm, ownAt, slotState, validate, cuesOn } from '../core/cues/plan.js';
import { hasDirectoryPicker, canPickDirectory, canSaveFile, pickDirectory, pickSaveFile, hasPermission, ensurePermission, openWritable, writeFile, childDir, writeFileAt, readFileAt, walkDir, download, audioContext, offlineContext, canShare, share, openStore, canMidi, openMidi } from '../platform/index.js';
import { zip } from '../core/formats/zip.js';
import { seratoLoc, crateBytes, dbBytes, writeSeratoMp3 } from '../core/formats/serato.js';
import ANALYSIS_WORKER from 'virtual:analysis-worker';
import MASTER_WORKER from 'virtual:master-worker';
import { SMCORE } from '../core/master/setmaster.js';
import { withHooks } from '../core/library/store.js';
import { keyRel, bpmRel, scorer, keyIx } from '../core/plan/score.js';
import { pickSet } from '../core/plan/build.js';
import { LEVELS, ORDER_PRESETS, okLevels, orderTracks, orderStats } from '../core/plan/order.js';
import { parseQuery, matchQuery, findDuplicates, cleanTags, COLORS } from '../core/library/query.js';
import { readRekordboxXml, trackElement } from '../core/adapters/rekordbox-xml.js';
import { readRekordboxStick } from '../core/adapters/rekordbox-stick.js';
import { linkTracks, isStickLoc, matchSetToStick } from '../core/adapters/link.js';
import { addPlaylists, checkPlaylists } from '../core/formats/pdb-write.js';
import { decryptOneLibrary, readOneLibrary, compareLibraries, mapToOneLibrary, oneLibraryWritable, addOnePlaylists, checkOnePlaylists, encryptOneLibrary } from '../core/formats/onelibrary.js';
import { writeXml } from '../core/formats/xml.js';
import { starsToRb } from '../core/model/index.js';
import { initDecks, showDecks, deckAction, decksOn, deckLeds, render as renderDecks, DECKS, heardLag } from './decks.js';
import { heardPos } from '../core/play/deck.js';
import { parseMidi, msgKey, keyText, ACTIONS, PRESETS as CTL_PRESETS, okMapping, makeDecoder, guessControl, learn as ctlLearn, confirm as ctlConfirm, ledTargets, ledDiff } from '../core/control/midi.js';

/* ================= utils ================= */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
// Meldungen landen in der Statuszeile unten (#status): die neueste bleibt stehen und wird nach ein paar Sekunden blasser, Fehler bleiben rot. „Verlauf“ zeigt die letzten 30.
function toast(msg,err,withUndo){const box=$('#toasts'),d=document.createElement('div');d.className='toast'+(err?' err':'');const tx=document.createElement('span');tx.className='tx';tx.textContent=msg;tx.title=msg;const tm=document.createElement('span');tm.className='tm';tm.textContent=new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});d.append(tx);if(withUndo){const b=document.createElement('button');b.className='lnk';b.textContent='Rückgängig';b.onclick=()=>{b.remove();undo()};d.append(b)}d.append(tm);for(const o of box.children)o.classList.add('old');while(box.children.length>=30)box.firstChild.remove();box.append(d);box.scrollTop=box.scrollHeight;$('#stLog').hidden=box.children.length<2;if(!err)setTimeout(()=>d.classList.add('old'),4000)}
function stLog(open){const s=$('#status');open=open??!s.classList.contains('open');s.classList.toggle('open',open);$('#stLog').setAttribute('aria-expanded',open);$('#stLog').textContent=open?'Schließen':'Verlauf';if(open)$('#toasts').scrollTop=1e9}
/* download() kommt aus src/platform */


/* ================= keys ================= */

/* ================= settings & storage ================= */
/* S (Einstellungen) kommt aus src/core/settings.js */
try{Object.assign(S,JSON.parse(localStorage.getItem('jailr-prep-settings')||'{}'))}catch(e){}
if(S.mixV!==2){S.mixBars=8;S.mixV=2} // v2.5: Fenster wird in Beats gedacht, Standard 32 Beats
function saveS(){ACC.mark('settings','main');try{localStorage.setItem('jailr-prep-settings',JSON.stringify(S))}catch(e){}}
// Speicher nur über die Repository-Schnittstelle (ADR-004), IndexedDB steckt in src/platform/web/storage.js
const IDB=withHooks(openStore({onBlocked:()=>toast('WAVR ist noch in einem anderen Tab offen. Bitte den anderen Tab schließen.',1)}),
  {onPut:(st,k)=>{if(st==='manual')ACC.mark('track',k);else if(st==='sets')ACC.mark('set',k)}});
const mKey=t=>nfc(t.fname).toLowerCase()+'|'+t.size;
const aKey=t=>ALG_V+'|'+mKey(t)+'|'+(t.tempos[0]?t.tempos[0].t.toFixed(3)+'@'+t.tempos[0].bpm:'-');

/* ================= state ================= */
const state={source:null,libName:'',volName:'',tracks:new Map(),order:[],playlists:[],tree:[],cur:-1,collapsed:new Set(),
  sort:[{k:'idx',d:1}],filter:'all',q:'',smart:-1,qErr:[],view:[],idxOf:new Map(),sel:new Set(),focus:null,anchor:null,
  files:new Map(),byRel:new Map(),fileCount:0,busy:false,cancel:false,refLufs:null};
window.APP=state;
function mkTrack(o){
  const t=Object.assign({id:'',src:null,title:'',artist:'',album:'',genre:'',bpm:0,keyRaw:'',dur:0,size:0,rating:0,comments:'',loc:'',path:'',fname:'',kind:'',kbps:0,srate:0,
    tempos:[],marks:[],analysis:null,manual:null,file:null,fileAmb:false,status:'idle',errCode:'',error:''},o);
  t.key=parseKey(t.keyRaw);t.cam=t.key?t.key.n+t.key.l:'';t.keyName=t.key?(CAM2KEY[t.cam]||t.keyRaw):t.keyRaw;
  return t;
}
function resetLib(){stop();REDO.length=0;PB.last=null;state.lib=null;state.locSet=new Set();state.tracks.clear();state.order=[];state.playlists=[];state.tree=[];state.sel.clear();state.focus=null;HIST.length=0}

/* ================= import: rekordbox XML ================= */
/* Gelesen wird mit dem Adapter aus src/core (ohne DOM). Jeder Track behält seinen Modell-Track in t.src, daraus baut der Export das TRACK-Element. */
function parseLib(text){
  let r;try{r=readRekordboxXml(text,{idOf:tid=>tid})}catch(e){
    if(/DOCTYPE|ENTITY/.test(e.message))throw new Error('XML mit DOCTYPE/ENTITY wird aus Sicherheitsgründen nicht geladen. Bitte direkt aus rekordbox exportieren.');
    throw new Error('Das ist keine gültige rekordbox-XML-Datei.')}
  const L=r.lib,tracks=[],byLoc=new Map();
  for(const id of L.order){const m=L.tracks[id],f=m.files[0]||{},path=f.path||'',x=m.extra;
    const t=mkTrack({id,src:m,title:m.title||path.split('/').pop(),artist:m.artist,album:m.album,genre:m.genre,bpm:m.bpm,keyRaw:m.key,dur:m.duration,size:f.size||0,
      rating:'Rating' in x?(+x.Rating||0):starsToRb(m.rating),comments:m.comments,loc:f.location||'',path,fname:path.split('/').pop(),kind:f.kind||'',kbps:f.bitrate||0,srate:f.sampleRate||0,
      tempos:m.grid.filter(g=>g.bpm>0&&isFinite(g.t)).map(g=>({t:g.t,bpm:g.bpm,beat:g.beat||1})),
      marks:m.cues.map(c=>({num:c.extra.Num!=null?+c.extra.Num:(c.kind==='hot'?c.slot:-1),type:+(c.extra.Type??(c.end!=null?4:0)),start:c.start,end:c.end,name:c.name}))});
    tracks.push(t);if(!byLoc.has(t.loc))byLoc.set(t.loc,id)}
  return{model:L,tracks,byLoc,product:L.source.product}}
const libNodes=lib=>{const out=[];const w=n=>{out.push(n);for(const c of n.children||[])w(c)};w(lib.model.playlists);return out};
function libInfo(lib){ // is this really the collection – or one of our own exports / a stick-based file?
  const files=lib.tracks.filter(t=>/^file:\/\/(localhost)?\//i.test(t.loc)),stick=files.filter(t=>isStickLoc(t.loc)).length;
  const nodes=libNodes(lib),own=nodes.some(n=>n.name==='WAVR'||n.name==='JAILR Prep')&&nodes.filter(n=>n.type==='playlist').length<=2;
  return{own,stick,files:files.length,stickMost:files.length>0&&stick/files.length>0.5}}
function loadXml(text,name){
  const lib=parseLib(text);
  if(state.source==='usb'&&state.tracks.size){attachLib(lib,name);return}
  resetLib();state.source='xml';state.libName=name;state.product=lib.product;state.libInfo=libInfo(lib);
  for(const t of lib.tracks){if(!state.tracks.has(t.id))state.order.push(t.id);state.tracks.set(t.id,t);state.locSet.add(t.loc)}
  loadTree(lib.model.playlists);
  const done=afterLoad();
  if(state.libInfo.own||state.libInfo.stickMost)setTimeout(()=>openModal('libwarn'),900);
  return done;
}
/* demo library: a few small tracks made on the device, so anyone can try the app without their own music */
async function loadDemo(){if(state.busy)return;const box=$('#main .empty .row');if(box)box.setAttribute('aria-busy','true');toast('Demo wird erzeugt …');const files=[],sizes={},durs={};
  for(const t of DEMO_TRACKS){await sleep(0);const r=renderDemo(t),w=demoWav(r.pcm,r.sr),f=new File([w],demoFile(t),{type:'audio/wav'});f._rel='WAVR Demo/'+demoFile(t);files.push(f);sizes[t.id]=w.length;durs[t.id]=r.dur}
  try{await loadXml(demoXml(sizes,durs),'WAVR Demo.xml')}catch(e){toast(e.message,1);return}state.demo=true;addFiles(files,true);
  const i=state.playlists.findIndex(p=>p.name==='Demo-Set');if(i>=0)state.cur=i;renderAll();toast('Demo geladen: 6 Tracks, jetzt wird analysiert');analyzeIds(state.view)}
/* Stick as source: every track is tied to its entry in the real collection (same Location, TrackID, cues, grid), so rekordbox never sees a second copy */
function attachLib(lib,name){
  const inf=libInfo(lib);if(inf.own||inf.stickMost){state.libInfo=inf;openModal('libwarn',{attach:1});return}
  state.lib={name,n:lib.tracks.length,tracks:lib.tracks};state.locSet=new Set(lib.tracks.map(t=>t.loc));state.product=lib.product;
  // Zuordnung Stick ↔ Collection: Regeln im Kern (src/core/adapters/link.js)
  let ok=0;const hit=linkTracks([...state.tracks.values()],lib.tracks),byId=new Map(lib.tracks.map(l=>[l.id,l]));
  for(const t of state.tracks.values())t.libT=hit.has(t.id)?byId.get(hit.get(t.id)):null;
  for(const t of state.tracks.values()){if(!t.libT)continue;ok++;const l=t.libT;t.stick={marks:t.stick?.marks||t.marks,tempos:t.stick?.tempos||t.tempos};
    t.src=l.src;t.loc=l.loc;t.marks=l.marks;if(l.tempos.length)t.tempos=l.tempos;t.rating=l.rating;t.outId=l.id;t.path=l.path;t.stickPath=t.stickPath||('/Volumes/'+state.volName+t.usbRel);
    if(!t.orig)t.comments=l.comments;else t.orig.comments=l.comments;applyMeta(t)}
  afterLoad(true);
  const miss=state.tracks.size-ok;toast(`Collection verknüpft: ${ok} von ${state.tracks.size} Stick-Tracks zugeordnet${miss?`, ${miss} ohne Treffer`:''}. Exporte zeigen jetzt auf deine Library.`,miss>ok);
}
/* ================= import: rekordbox USB export (export.pdb + ANLZ) ================= */
/* Playlist-Baum des Datenmodells → Baum und Playlists der App (für XML und Stick gleich) */
function loadTree(rootNode){
  const walk=(node,depth,path)=>{for(const ch of node.children){const nm=ch.name;
    if(ch.type==='folder'){const fp=[...path,nm];state.tree.push({type:'folder',name:nm,depth,key:fp.join('/')});walk(ch,depth+1,fp)}
    else{const ids=ch.trackIds.filter(id=>state.tracks.has(id));
      const idx=state.playlists.length;state.playlists.push({name:nm,folder:path,ids});state.tree.push({type:'list',name:nm,depth,idx,parent:path.join('/')})}}};
  walk(rootNode,0,[]);
}
/* Gelesen wird mit dem Stick-Adapter aus src/core (export.pdb + ANLZ → Datenmodell), daraus entstehen die Tracks der App. */
async function loadUsb(files,volHint){
  const pdbF=files.find(f=>/(^|\/)PIONEER\/rekordbox\/export\.pdb$/i.test(relOf(f)));
  const rp=relOf(pdbF);const root=rp.slice(0,rp.search(/PIONEER\/rekordbox\/export\.pdb$/i));
  const vol=volHint||(root.split('/').filter(Boolean).pop())||'USB';
  const fm=new Map(files.map(f=>[nfc(relOf(f)).toLowerCase(),f]));
  const get=p=>fm.get(nfc(root+String(p).replace(/^\//,'')).toLowerCase());
  const pdbBuf=await pdbF.arrayBuffer();
  const{lib:L,previews}=await readRekordboxStick({pdb:pdbBuf,volume:vol,idOf:String,read:async rel=>{const f=get(rel);return f?f.arrayBuffer():null}});
  resetLib();state.source='usb';state.libName=vol+' (USB)';state.volName=vol;state.usbRoot=root;state.product='';
  for(const id of L.order){const m=L.tracks[id],f=m.files[0];
    const t=mkTrack({id,title:m.title,artist:m.artist,album:m.album,genre:m.genre,bpm:m.bpm,keyRaw:m.key,dur:m.duration,size:f.size,rating:RATING_VAL[m.rating]||0,
      comments:m.comments,path:f.path,usbRel:f.location,fname:f.location.split('/').pop(),kind:f.kind,kbps:f.bitrate,srate:f.sampleRate,
      tempos:m.grid.map(g=>({t:g.t,bpm:g.bpm,beat:g.beat})),
      marks:m.cues.map(c=>({num:c.extra.Num!=null?+c.extra.Num:(c.kind==='hot'?c.slot:-1),type:c.end!=null||c.extra.Type==='4'?4:0,start:c.start,end:c.end,name:c.name}))});
    t.loc='usb:'+f.location;if(previews.has(id))t.pwav=previews.get(id);
    if(m.extra.artwork)t.artFile=get(m.extra.artwork)||null;
    t.file=get(f.location)||null;
    state.tracks.set(t.id,t);state.order.push(t.id)}
  loadTree(L.playlists);
  addFiles(files,true);
  afterLoad();
  const oneF=get('PIONEER/rekordbox/exportLibrary.db');state.oneLib=null;if(oneF)checkOneLib(pdbBuf,oneF);
}
/* Zweite Library auf dem Stick (OneLibrary, exportLibrary.db, rekordbox 7): nur lesen und mit export.pdb abgleichen (Stufe 3, Schritt 1).
   Läuft im Hintergrund und ändert nichts. Das Ergebnis steht in state.oneLib und in der Statuszeile. */
async function checkOneLib(pdbBuf,f){
  try{const one=readOneLibrary(await decryptOneLibrary(await f.arrayBuffer())),c=compareLibraries(RB.parse(pdbBuf),one);state.oneLib={...c,device:one.property?.deviceName||''};
    if(c.same)toast(`Stick hat zwei Libraries (export.pdb und OneLibrary). Beide stimmen überein: ${c.tracks[1]} Tracks, ${c.playlists[1]} Playlists.`);
    else toast(`Die zwei Libraries auf dem Stick weichen voneinander ab: ${c.diffs.slice(0,2).join('; ')}${c.diffs.length>2?` und ${c.diffs.length-2} weitere`:''}. Am besten in rekordbox neu exportieren.`,1)}
  catch(e){state.oneLib={error:e.message||String(e)};toast('Die neue Library auf dem Stick (OneLibrary) ließ sich nicht lesen: '+state.oneLib.error,1)}}
const META=[['title','Titel'],['artist','Artist'],['album','Album'],['genre','Genre'],['keyRaw','Key'],['comments','Kommentar']];
function applyMeta(t){LIB.ver++;if(!t.orig)t.orig=Object.fromEntries(META.map(([k])=>[k,t[k]]));const me=(t.manual&&t.manual.meta)||{};for(const[k]of META)t[k]=me[k]!=null?me[k]:t.orig[k];
  t.key=parseKey(t.keyRaw);t.cam=t.key?t.key.n+t.key.l:'';t.keyName=t.key?(CAM2KEY[t.cam]||t.keyRaw):t.keyRaw}
const hasMeta=t=>!!(t.manual&&t.manual.meta&&Object.keys(t.manual.meta).length);
/* artwork: rekordbox stick artwork, else embedded MP3 cover (ID3 APIC) */
const ART=new Map(),ARTQ=new Set();let artBusy=0;
async function loadArt(t){
  if(ART.has(t.id))return ART.get(t.id);let url=null;
  try{if(t.artFile)url=URL.createObjectURL(t.artFile);
    else if(t.file&&/\.mp3$/i.test(t.file.name)){const h=new Uint8Array(await t.file.slice(0,10).arrayBuffer());if(h[0]===0x49&&h[1]===0x44&&h[2]===0x33){const sz=10+ssz(h,6);if(sz<6e6){const b=readApic(new Uint8Array(await t.file.slice(0,sz).arrayBuffer()));if(b)url=URL.createObjectURL(b)}}}}catch(e){}
  ART.set(t.id,url);return url}
/* Farbstimmung hinter der Oberfläche: kommt aus dem Cover des Tracks, der gerade dran ist. Rechnet nur auf 16 × 16 Pixeln. */
const AMB=new Map();let ambTok=0;
function artColor(url){return new Promise(res=>{const im=new Image();im.onerror=()=>res(null);im.onload=()=>{try{const cv=document.createElement('canvas');cv.width=cv.height=16;const c=cv.getContext('2d',{willReadFrequently:true});c.drawImage(im,0,0,16,16);const d=c.getImageData(0,0,16,16).data;let r=0,g=0,b=0,n=0;
  for(let i=0;i<d.length;i+=4){const hi=Math.max(d[i],d[i+1],d[i+2]),lo=Math.min(d[i],d[i+1],d[i+2]),w=(hi?(hi-lo)/hi:0)*hi/255+.02;r+=d[i]*w;g+=d[i+1]*w;b+=d[i+2]*w;n+=w}
  r/=n;g/=n;b/=n;const k=170/Math.max(r,g,b,1);res(`rgb(${[r,g,b].map(v=>Math.min(255,Math.round(v*k))).join(' ')})`)}catch(e){res(null)}};im.src=url})}
async function ambient(t){const k=++ambTok;let c=null;if(t){c=AMB.get(t.id);if(c===undefined){const u=await loadArt(t);c=u?await artColor(u):null;AMB.set(t.id,c)}}if(k===ambTok)document.documentElement.style.setProperty('--amb',c||'var(--amb0)')}
function pumpArt(){while(artBusy<4&&ARTQ.size){const id=ARTQ.values().next().value;ARTQ.delete(id);const t=state.tracks.get(id);if(!t)continue;artBusy++;
  loadArt(t).then(url=>{artBusy--;for(const img of $$(`img[data-art="${CSS.escape(id)}"]`)){if(url){img.src=url;img.classList.add('on')}}pumpArt()})}}
function artTag(t,cls,play){const u=ART.get(t.id);if(u===undefined&&(t.artFile||t.file))ARTQ.add(t.id);return`<span class="art ${cls||''}">${u?`<img class="on" src="${u}" alt="">`:`<img data-art="${esc(t.id)}" alt="">`}<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/></svg>${play?`<button class="pb" data-play="${esc(t.id)}" tabindex="-1" aria-label="Abspielen oder stoppen" title="Abspielen / Stopp"><svg viewBox="0 0 24 24">${PB.id===t.id&&PB.st!=='stop'?ICO_STOP:ICO_PLAY}</svg></button>`:''}</span>`}
async function afterLoad(keep){
  if(!keep){state.cur=state.playlists.length?0:-1;state.sel.clear();state.focus=null}
  if(state.source==='xml')matchFiles();
  const[an,mn]=await Promise.all([IDB.all('analysis'),IDB.all('manual')]);let n=0;
  for(const t of state.tracks.values()){const m=mn.get(mKey(t));if(m){t.manual=m;applyMeta(t)}const a=an.get(aKey(t));if(a&&a.v===ALG_V){t.analysis=a;t.status='done';n++}else if(keep&&t.analysis){t.analysis=null;t.status='idle'}}
  await planLoad();renderAll();if(SHARE.cur&&!keep&&!SHARE.seen){SHARE.seen=1;SHARE.match();setTimeout(()=>{if(!$('#modalBg').classList.contains('on'))openModal('shared')},500)}
  const nf=[...state.tracks.values()].filter(t=>!t.tempos.length).length;
  if(!keep)toast(`${state.tracks.size} Tracks · ${state.playlists.length} Playlists geladen${n?` · ${n} frühere Analysen wiederhergestellt`:''}${nf?` · ${nf} ohne Beatgrid`:''}`);
}

/* ================= music files ================= */
const AUDIO_RE=/\.(mp3|wav|aiff?|flac|m4a|aac|mp4|ogg)$/i;
const relOf=f=>(f.webkitRelativePath||f._rel||f.name);
function linkUsbAudio(){const m=new Map();for(const arr of state.files.values())for(const x of arr)m.set(x.rp.toLowerCase(),x.f);for(const t of state.tracks.values()){if(t.file)continue;const r=nfc(t.usbRel).toLowerCase();for(const[k,f]of m)if(('/'+k).endsWith(r)){t.file=f;break}}}
function addFiles(list,quiet){
  let n=0;
  for(const f of list){if(!AUDIO_RE.test(f.name)||/(^|\/)\._/.test(relOf(f)))continue;
    const k=nfc(f.name).toLowerCase();if(!state.files.has(k))state.files.set(k,[]);
    const arr=state.files.get(k),rp=nfc(relOf(f));
    if(!arr.some(x=>x.rp===rp&&x.f.size===f.size)){arr.push({f,rp});state.byRel.set(rp.toLowerCase(),f);n++}}
  state.fileCount+=n;if(state.source==='xml')matchFiles();
  if(!quiet){renderAll();toast(`${n} Audiodateien verbunden`)}
}
function prefixMatch(t){ // rekordbox USB exports shorten long file names: "Long Title (Extended Mix).mp3" → "Long Title (Exte.mp3"
  const stem=n=>nfc(n).toLowerCase().replace(/\.[a-z0-9]{2,4}$/,'').trim(),ts=stem(t.fname),ext=(t.fname.split('.').pop()||'').toLowerCase();if(ts.length<12)return null;
  const hits=[];for(const[k,arr]of state.files){if(!k.endsWith('.'+ext))continue;const cs=stem(k);if(cs.length>=12&&cs.length<ts.length&&ts.startsWith(cs))hits.push(...arr)}
  if(!hits.length)return null;const tp=t.path.toLowerCase().split('/');const sc=hits.map(x=>({x,s:x.rp.toLowerCase().split('/').filter(seg=>tp.includes(seg)).length+stem(x.f.name).length/1000})).sort((a,b)=>b.s-a.s);
  if(sc.length>1&&Math.floor(sc[0].s)===Math.floor(sc[1].s)&&Math.abs(sc[0].s-sc[1].s)<1e-9)t.fileAmb=true;return sc[0].x.f}
function matchFiles(){
  for(const t of state.tracks.values()){if(state.source==='usb')continue;
    const c=state.files.get(nfc(t.fname).toLowerCase());t.fileAmb=false;
    if(!c||!c.length){t.file=prefixMatch(t);continue}
    if(c.length===1){t.file=c[0].f;continue}
    const tp=t.path.toLowerCase();const sc=c.map(x=>{const rp=x.rp.toLowerCase();let i=0;while(i<rp.length&&i<tp.length&&rp[rp.length-1-i]===tp[tp.length-1-i])i++;return{x,s:i+(t.size&&x.f.size===t.size?1000:0)}}).sort((a,b)=>b.s-a.s);
    t.file=sc[0].x.f;t.fileAmb=sc.length>1&&sc[0].s===sc[1].s;
  }
}
async function readDropEntries(items){
  const out=[];const walk=async(entry,path)=>{
    if(entry.isFile){try{const f=await new Promise((res,rej)=>entry.file(res,rej));f._rel=path+f.name;out.push(f)}catch(e){}}
    else if(entry.isDirectory){const rd=entry.createReader();let batch;do{batch=await new Promise(res=>rd.readEntries(res,()=>res([])));for(const e of batch)await walk(e,path+entry.name+'/')}while(batch.length)}};
  for(const it of items){const e=it.webkitGetAsEntry&&it.webkitGetAsEntry();if(e)await walk(e,'')}
  return out;
}
async function handleFiles(files,vol){
  if(files.length===1&&/\.json$/i.test(files[0].name)&&files[0].size<3e6){const tx=await files[0].text();if(/^\s*\{\s*"app"\s*:\s*"(WAVR|JAILR) Set"/.test(tx))await SHARE.open(tx);else await backupLoad(files[0]);return}
  if(files.length===1&&/\.(m3u8?|txt|csv)$/i.test(files[0].name)){await readXmlFile(files[0]);return}
  const xml=files.find(f=>/\.xml$/i.test(f.name)&&!/(^|\/)\._/.test(relOf(f)));
  const pdb=files.some(f=>/(^|\/)PIONEER\/rekordbox\/export\.pdb$/i.test(relOf(f)));
  if(xml&&!pdb){await readXmlFile(xml)}
  if(pdb&&!state.source){try{await loadUsb(files,vol);return}catch(e){toast('USB-Stick konnte nicht gelesen werden: '+e.message,1)}}
  if(pdb&&state.source==='xml')toast('Stick erkannt. Die Audiodateien werden genutzt, deine Collection-XML bleibt Grundlage.');
  if(!pdb&&state.source==='usb'&&files.some(f=>AUDIO_RE.test(f.name))){addFiles(files,true);linkUsbAudio();renderAll();toast(`${[...state.tracks.values()].filter(t=>t.file).length} von ${state.tracks.size} Stick-Tracks mit Musik verbunden`);return}
  if(files.some(f=>AUDIO_RE.test(f.name)))addFiles(files);
}

/* ----- folder access without the "upload?" prompt (Chrome/Edge): read-only directory handles, remembered for next time ----- */
const dirApi=canPickDirectory;
const DIRS={list:[],
  async init(){this.list=((await IDB.get('handles','dirs'))||[]).filter(h=>h&&h.kind==='directory')},
  async save(h){const keep=[];for(const o of this.list){try{if(!(await o.isSameEntry(h)))keep.push(o)}catch(e){}}this.list=[h,...keep].slice(0,4);await IDB.put('handles','dirs',this.list)},
  async rootOf(h){for(const o of this.list){try{const p=await o.resolve(h);if(p&&p.length&&await hasPermission(o,'read'))return o}catch(e){}}return null}};
/* childDir() kommt aus src/platform */
async function stickParts(h){ // find PIONEER and Contents from whatever folder was chosen
  const nm=h.name.toLowerCase();
  let pio=await childDir(h,'PIONEER'),con=await childDir(h,'Contents');if(pio||con)return{root:h,pio,con};
  if(nm==='pioneer'||await childDir(h,'USBANLZ'))return{root:null,pio:h,con:null};
  if(nm==='contents')return{root:null,pio:null,con:h};
  let n=0;for await(const[,c]of h.entries()){if(c.kind!=='directory'||n++>40)continue;try{pio=await childDir(c,'PIONEER');if(pio)return{root:c,pio,con:await childDir(c,'Contents')}}catch(e){}}
  return{root:null,pio:null,con:null}}
/* walkDir() kommt aus src/platform */
let picking=false;
function scanMsg(on,txt){$('#progress').classList.toggle('on',on);if(on){$('#progTxt').textContent=txt;$('#progBar').style.width='100%'}$('#btnCancel').hidden=on}
async function openDir(h,remember=true){
  if(remember){const r=await DIRS.rootOf(h);if(r){const sp=await stickParts(r);if(sp.pio&&/^(pioneer|contents)$/i.test(h.name))h=r}}
  scanMsg(true,'Ordner wird gelesen…');
  try{
    const sp=await stickParts(h);const tick=(a,b)=>scanMsg(true,`${a} von ${b} Dateien…`);
    if(sp.pio||sp.con){
      const pre=sp.root?sp.root.name+'/':'',files=[];
      if(sp.pio)files.push(...await walkDir(sp.pio,pre+'PIONEER/',p=>/PIONEER\/(rekordbox\/export\.pdb|USBANLZ\/.+\.(DAT|EXT)|Artwork\/.+\.(jpg|png))$/i.test(p),tick));
      if(sp.con)files.push(...await walkDir(sp.con,pre+'Contents/',p=>AUDIO_RE.test(p),tick));
      else if(sp.root)files.push(...await walkDir(sp.root,pre,p=>AUDIO_RE.test(p)&&!/(^|\/)(PIONEER|_WAVR Serato|_JAILR Serato)\//.test(p),tick));
      if(remember)await DIRS.save(sp.root||h);scanMsg(false);state.stickHandle=sp.root||h;
      await handleFiles(files,sp.root?sp.root.name:'');
      if(sp.pio&&!sp.con&&!sp.root&&state.source==='usb'&&!files.some(f=>AUDIO_RE.test(f.name)))openModal('needdir',{what:'Contents',h});
      else if(sp.con&&!sp.pio&&!state.source)openModal('needdir',{what:'PIONEER',h});
      return}
    const files=await walkDir(h,h.name+'/',p=>AUDIO_RE.test(p)||/\.xml$/i.test(p)&&p.split('/').length<=3,tick);scanMsg(false);
    const audio=files.filter(f=>AUDIO_RE.test(f.name));if(!audio.length){toast('In diesem Ordner liegt keine Musik und kein rekordbox-Stick.',1);return}
    if(remember)await DIRS.save(h);await handleFiles(audio);
  }catch(e){toast('Ordner konnte nicht gelesen werden: '+(e.message||e.name),1)}finally{scanMsg(false)}
}
async function pickDir(startIn){
  if(picking)return;picking=true;
  try{const o={id:'jailr-music',mode:'read'};if(startIn)o.startIn=startIn;const h=await pickDirectory(o);await openDir(h)}
  catch(e){if(e.name!=='AbortError')toast(e.name==='SecurityError'?'Dieser Ordner ist vom Browser gesperrt. Bitte den Stick oder den Musikordner selbst wählen.':'Auswahl fehlgeschlagen: '+e.message,1)}
  finally{picking=false}
}
async function reconnect(i){const h=DIRS.list[i];if(!h)return;try{if(!(await ensurePermission(h,'read'))){toast('Zugriff nicht erlaubt.');return}await openDir(h,false)}catch(e){toast(`„${h.name}“ ist gerade nicht erreichbar – Stick eingesteckt?`,1)}}

/* ================= audio decoding ================= */
const getCtx=audioContext;
async function decodeFile(file,targetSr){
  let ab;try{ab=await file.arrayBuffer()}catch(e){throw new AErr('nofile','Datei konnte nicht gelesen werden (entfernt oder Stick getrennt?)')}
  try{const ctx=targetSr?offlineContext(2,1,targetSr):getCtx();return await ctx.decodeAudioData(ab.slice(0))}
  catch(e){
    if(e instanceof RangeError||/memory/i.test(e.message||''))throw new AErr('mem');
    if(!/\.aif/i.test(file.name))throw new AErr('decode',`Format nicht dekodierbar (.${(file.name.split('.').pop()||'').toLowerCase()})`);
    const a=parseAiff(ab);const buf=getCtx().createBuffer(a.ch.length,a.frames,a.sr);a.ch.forEach((d,i)=>buf.copyToChannel(d,i));
    if(!targetSr||a.sr===targetSr)return buf;
    const oc=offlineContext(Math.min(2,a.ch.length),Math.ceil(a.frames*targetSr/a.sr),targetSr);const src=oc.createBufferSource();src.buffer=buf;src.connect(oc.destination);src.start();return await oc.startRendering();
  }
}

/* ================= analysis ================= */
/* worker pool: every core analyses its own track, the page stays smooth. The worker is its own bundle (src/workers/analysis.worker.js), built by esbuild and inlined as text. */
const POOL={idle:[],all:0,off:false,url:null,wait:[],max:(()=>{try{return clamp((navigator.hardwareConcurrency||4)-2,1,6)}catch(e){return 1}})(),
  make(){if(!this.url){this.url=URL.createObjectURL(new Blob([ANALYSIS_WORKER],{type:'text/javascript'}))}
    const w=new Worker(this.url);this.all++;return w},
  async run(t,buf){if(this.off||typeof Worker==='undefined'||typeof document==='undefined'||!document.scripts)return analyzePcm(t,buf,{maxMin:S.maxMin});
    let w=this.idle.pop();if(!w){if(this.all<this.max){try{w=this.make()}catch(e){this.off=true;return analyzePcm(t,buf,{maxMin:S.maxMin})}}else w=await new Promise(r=>this.wait.push(r))}
    const ch=[];for(let c=0;c<Math.min(2,buf.numberOfChannels);c++)ch.push(new Float32Array(buf.getChannelData(c)));
    try{return await new Promise((ok,no)=>{w.onmessage=e=>{const m=e.data;m.r?ok(m.r):no(m.code?new AErr(m.code,m.e):new Error(m.e))};w.onerror=e=>{e.preventDefault&&e.preventDefault();w.dead=1;no(new Error(e.message||'Worker'))};
      w.postMessage({t:{tempos:t.tempos,dur:t.dur,srate:t.srate,kbps:t.kbps,bpm:t.bpm,size:t.size},sr:buf.sampleRate,ch,S:{...S}},ch.map(x=>x.buffer))})}
    catch(e){if(w.dead){this.all--;this.off=true;return analyzePcm(t,buf,{maxMin:S.maxMin})}throw e}
    finally{if(!w.dead){const n=this.wait.shift();n?n(w):this.idle.push(w)}else{const n=this.wait.shift();if(n){try{n(this.make())}catch(e){}}}}}
};
async function analyzeTrack(t){
  if(!t.file)throw new AErr('nofile');
  if(!t.tempos.length)throw new AErr('nogrid');
  if((t.dur&&t.dur>S.maxMin*60)||t.file.size>250e6)throw new AErr('toolong',`Länger als ${S.maxMin} Minuten`);
  const buf=await decodeFile(t.file,22050);return POOL.run(t,buf)}

/* ================= energy rating ================= */
let relCache=null;
function autoStars(t){const a=t.analysis;if(!a)return 0;
  if(S.energyMode==='rel'){if(!relCache)relCache=listIds().map(id=>state.tracks.get(id)).filter(x=>x&&x.analysis).map(x=>x.analysis.score).sort((x,y)=>x-y);
    const sc=relCache;if(sc.length>=5){let i=0;while(i<sc.length&&sc[i]<a.score)i++;return 1+Math.min(4,Math.floor(i/sc.length*5))}}
  const s=a.score;return s<ENERGY_T[0]?1:s<ENERGY_T[1]?2:s<ENERGY_T[2]?3:s<ENERGY_T[3]?4:5}
function stars(t){return t.manual&&t.manual.E?t.manual.E:autoStars(t)}

/* ================= manual edits + undo ================= */
const HIST=[],REDO=[];
const cloneM=m=>m?JSON.parse(JSON.stringify(m)):null;
function pushHist(list){HIST.push(list);REDO.length=0;if(HIST.length>300)HIST.shift()}
function snap(t){pushHist([{id:t.id,m:cloneM(t.manual)}])}
function cleanM(t){if(!t.manual)return;for(const k in t.manual)if(t.manual[k]==null)delete t.manual[k];if(!Object.keys(t.manual).length)t.manual=null}
function setManual(t,patch,noSnap){if(!noSnap)snap(t);t.manual=Object.assign({},t.manual||{},patch);cleanM(t);IDB.put('manual',mKey(t),t.manual);refreshTrack(t)}
function setMany(ids,patch,msg){const ts=ids.map(id=>state.tracks.get(id)).filter(Boolean);if(!ts.length)return;pushHist(ts.map(t=>({id:t.id,m:cloneM(t.manual)})));for(const t of ts){t.manual=Object.assign({},t.manual||{},typeof patch==='function'?patch(t):patch);cleanM(t);t._gb=null;IDB.put('manual',mKey(t),t.manual)}relCache=null;renderAll();if(msg)toast(msg,0,1)}
function stepHist(from,to,word){const h=from.pop();if(!h){toast(word==='Rückgängig'?'Nichts zum Rückgängigmachen':'Nichts zum Wiederholen');return}
  const back=[];for(const x of h){const t=state.tracks.get(x.id);if(!t)continue;back.push({id:x.id,m:cloneM(t.manual)});t.manual=cloneM(x.m);IDB.put('manual',mKey(t),t.manual);applyMeta(t)}
  to.push(back);if(h.length===1){const t=state.tracks.get(h[0].id);if(t&&state.focus!==t.id&&state.view.includes(t.id)){stop();state.focus=t.id;state.sel=new Set([t.id])}}
  renderAll();const t=state.tracks.get(h[0].id);toast(`${word}: ${h.length>1?h.length+' Tracks':t?t.title:''}`)}
function undo(){stepHist(HIST,REDO,'Rückgängig')}
function redo(){stepHist(REDO,HIST,'Wiederholt')}
function refreshTrack(t){relCache=null;updateRow(t);if(t.id===state.focus)renderDetail();renderBar();if(PLAN.on)renderPlan()}

/* ================= quality / status ================= */
function gainOf(t){if(!t.analysis||state.refLufs==null)return null;return Math.round((state.refLufs-t.analysis.lufs)*10)/10}
/** Eigene Gain-Korrektur in dB (t.manual.gain), wirkt beim Abspielen in WAVR und steht im Kommentar. Die Audiodatei bleibt unverändert. */
const GAIN_MAX=12,gainSet=t=>Number.isFinite(t.manual?.gain)?t.manual.gain:null,gainFit=t=>{const g=gainOf(t);return g==null?null:clamp(Math.round(g*2)/2,-GAIN_MAX,GAIN_MAX)};
function gainLeft(t){const g=gainOf(t);return g==null?null:Math.round((g-(gainSet(t)||0))*10)/10}
const dbTxt=g=>Math.abs(g)<0.05?'±0':(g>0?'+':'−')+Math.abs(g).toFixed(1);
function setGain(ids,v,msg){const ts=ids.map(id=>state.tracks.get(id)).filter(t=>t&&t.analysis);if(!ts.length){toast('Keiner der Tracks ist analysiert.');return}
  const val=t=>{const x=typeof v==='function'?v(t):v;return x==null||Math.abs(x)<0.05?null:clamp(Math.round(x*2)/2,-GAIN_MAX,GAIN_MAX)};
  if(ts.length===1){const t=ts[0];setManual(t,{gain:val(t)});toast(msg||(gainSet(t)==null?`Gain für „${t.title}“ zurückgesetzt`:`Gain für „${t.title}“: ${dbTxt(gainSet(t))} dB`),0,1)}else setMany(ts.map(t=>t.id),t=>({gain:val(t)}),msg);
  if(PB.gain&&ts.some(t=>t.id===PB.id)&&PB.st==='play'){const t=state.tracks.get(PB.id);try{PB.gain.gain.setTargetAtTime(dbLin(gainSet(t)||0),getCtx().currentTime,0.02)}catch(e){}}}
const dbLin=d=>Math.pow(10,d/20);
function qFlags(t){const f=[];if(t.kbps&&t.kbps<160)f.push(`Niedrige Bitrate: ${t.kbps} kbps${t.kbps<128?' – deutlich hörbar, besser neu besorgen':' – auf großer Anlage hörbar'}`);
  if(t.fileAmb)f.push('Mehrere Dateien mit gleichem Namen – Zuordnung prüfen (Pfad im Tooltip)');
  const a=t.analysis;if(a){const g=gainLeft(t);if(g!=null&&Math.abs(g)>=3)f.push(`Lautstärke weicht ${g>0?'+':''}${g.toFixed(1)} dB vom Playlist-Schnitt ab – Gain anpassen`);if(a.clip>0.0005)f.push(`Übersteuert: ${(a.clip*100).toFixed(2)} % der Samples am Anschlag`)}return f}
const HL={err:'Fehler',nofile:'Datei fehlt',nogrid:'Kein Beatgrid',open:'Nicht analysiert',grid:'Quantize prüfen',conf:'Cues bestätigen',cue:'Cues prüfen',qual:'Qualität prüfen',loud:'Lautheit prüfen'};
const acked=(t,k)=>!!(t.manual&&t.manual.ack&&t.manual.ack[k]);
function hints(t){ // everything worth a look, most important first; each with the reason and what to do
  const h=[],add=(k,why,fix)=>{if(!acked(t,k))h.push({k,l:HL[k],why,fix})};
  if(t.status==='error'){h.push({k:'err',l:HL.err,why:t.error,fix:FIX[t.errCode]||FIX.other});return h}
  if(!t.analysis){if(!t.file)h.push({k:'nofile',l:HL.nofile,why:ERR.nofile,fix:FIX.nofile});else if(!t.tempos.length)h.push({k:'nogrid',l:HL.nogrid,why:ERR.nogrid,fix:FIX.nogrid});else h.push({k:'open',l:HL.open,why:'',fix:'Analysieren (Enter)'});return h}
  const gs=(gridState(t)||[]).filter(x=>x.k!=='unk');if(gs.length&&!gridOn(t))add('grid',gs.map(x=>x.l).join(', '),'Mit Klick anhören, dann „Grid korrigieren“ oder in rekordbox richten.');
  const c=computeCues(t);if(cuesOn(t)&&c.ok&&validate(t).length)h.push({k:'cue',bad:1,l:HL.cue,why:validate(t).join(', ')+'. So exportiert WAVR die Cues dieses Tracks nicht.',fix:'Marker verschieben.'});else if(cuesOn(t)&&!c.ok){if(needsConfirm(t)||validate(t).length)add('conf',[...validate(t),...c.flags].join(', '),'Anhören, Marker anpassen, dann bestätigen (C).');else if(c.conf!=='high'||c.flags.length)add('cue',[...c.flags,...c.info.filter(x=>/anhören|ungerade|schwach|Mehrere|nicht eindeutig|davor|Vocal/.test(x))].join(', ')||'Sicherheit mittel','Kurz anhören, dann bestätigen (C).')}
  const q=[];if(t.kbps&&t.kbps<160)q.push(`${t.kbps} kbps`);if(t.analysis.clip>0.0005)q.push(`übersteuert (${(t.analysis.clip*100).toFixed(2)} %)`);if(t.fileAmb)q.push('mehrere Dateien mit gleichem Namen');if(q.length)add('qual',q.join(', '),t.fileAmb?'Prüfen, ob die richtige Datei verbunden ist.':'Wenn möglich bessere Datei besorgen (ab 256 kbps oder WAV).');
  const g=gainLeft(t);if(g!=null&&Math.abs(g)>=3)add('loud',`${g>0?'+':'−'}${Math.abs(g).toFixed(1)} dB zum Playlist-Schnitt`,'Im Detail „Vorschlag“ beim Gain drücken oder im Filter für alle angleichen.');
  return h}
function statusOf(t){if(t.status==='busy')return'busy';const h=hints(t)[0];return!h?'done':h.k==='err'?'err':h.k==='nofile'?'nofile':h.k==='open'||h.k==='nogrid'?'open':'warn'}
function statusHtml(t){if(t.status==='busy')return'<span class="st"><span class="spin"></span>läuft</span>';const h=hints(t);if(!h.length)return'<span class="st ok">Fertig</span>';const x=h[0],cls=x.k==='err'||x.k==='nofile'||x.k==='nogrid'?'err':x.k==='open'?'':'warn';return`<span class="st ${cls}" title="${esc(h.map(y=>y.l+(y.why?': '+y.why:'')).join('\n'))}">${x.l}${h.length>1?` <b>+${h.length-1}</b>`:''}</span>`}

/* ================= views ================= */
function listIds(){if(state.smart>=0&&S.smart[state.smart]){const P=parseQuery(S.smart[state.smart].q);return state.order.filter(id=>{const t=state.tracks.get(id);return t&&matchQuery(P,LIB.of(t,P))})}if(state.cur===SETL)return PLAN.ids.filter(id=>state.tracks.has(id));return state.cur<0?state.order:(state.playlists[state.cur]?.ids||[])}
const noPl=()=>state.cur===SETL?planName():'Collection';
const SETL=-2; // state.cur für „aktuelles Set“: Tracks in Set-Reihenfolge, zum Cues setzen mit Blick auf davor und danach
/* ----- library care (Stufe 2): tags, colour, note, duplicates, search language, smart playlists ----- */
const LIB={ver:0,key:'',dup:new Map(),
  dups(){const k=state.tracks.size+':'+this.ver;if(k!==this.key){this.key=k;this.dup=findDuplicates([...state.tracks.values()])}return this.dup},
  of(t,P){const m=t.manual||{},needDup=P&&P.parts.some(p=>p.k==='is'&&p.v==='dup');return{title:t.title,artist:t.artist,album:t.album||'',genre:t.genre||'',cam:t.cam||'',keyName:t.keyName||'',bpm:t.bpm||0,energy:t.analysis?stars(t):0,tags:m.tags||[],note:m.note||'',color:Number.isInteger(m.col)?m.col:-1,analyzed:!!t.analysis,dup:needDup?this.dups().has(t.id):false}},
  allTags(){const c=new Map();for(const t of state.tracks.values())for(const x of t.manual?.tags||[])c.set(x,(c.get(x)||0)+1);return[...c].sort((a,b)=>b[1]-a[1]).map(x=>x[0])},
  saveSmart(){const q=state.q.trim();if(!q)return;if(S.smart.length>=30){toast('Höchstens 30 Smart Playlists. Lösche eine in der Seitenleiste.',1);return}const n=(prompt('Name der Smart Playlist',q)||'').trim();if(!n)return;S.smart=[...S.smart,{n:n.slice(0,40),q}];saveS();state.smart=S.smart.length-1;state.cur=-1;state.q='';$('#q').value='';renderAll();toast(`Smart Playlist „${n}“ gespeichert. Sie füllt sich von selbst.`)},
  delSmart(i){const x=S.smart[i];if(!x||!confirm(`Smart Playlist „${x.n}“ löschen? Die Tracks bleiben.`))return;S.smart=S.smart.filter((_,j)=>j!==i);saveS();if(state.smart===i)state.smart=-1;else if(state.smart>i)state.smart--;renderAll()}};
const PRESETS={idx:[{k:'idx',d:1}],harm:[{k:'key',d:1},{k:'bpm',d:1},{k:'energy',d:1}],build:[{k:'energy',d:1},{k:'bpm',d:1},{k:'key',d:1}],peak:[{k:'energy',d:-1},{k:'bpm',d:-1}]};
const SORTS={idx:{l:'#'},title:{l:'Titel'},artist:{l:'Artist'},bpm:{l:'BPM'},key:{l:'Key'},energy:{l:'Energie'},lufs:{l:'LUFS'},gain:{l:'Gain'},kbps:{l:'kbps'},dur:{l:'Länge'}};
function sortVal(t,k,i){switch(k){case'idx':return i;case'title':return t.title.toLowerCase();case'artist':return t.artist.toLowerCase();case'bpm':return t.bpm||null;
  case'key':return t.key?t.key.n*2+(t.key.l==='B'?1:0):null;case'energy':return t.analysis?stars(t)*1000+t.analysis.score:null;case'lufs':return t.analysis?t.analysis.lufs:null;
  case'gain':return t.analysis?gainOf(t):null;case'kbps':return t.kbps||null;case'dur':return t.dur}}
function sortRows(rows){const keys=state.sort.map(s=>({d:s.d,v:new Map(rows.map(r=>[r,sortVal(r.t,s.k,r.i)]))}));
  return rows.sort((x,y)=>{for(const s of keys){const a=s.v.get(x),b=s.v.get(y);if(a===b)continue;if(a==null)return 1;if(b==null)return -1;return(a<b?-1:1)*s.d}return x.i-y.i})}
function sortedIds(ids){return sortRows(ids.map((id,i)=>({t:state.tracks.get(id),i})).filter(r=>r.t)).map(r=>r.t.id)}
function computeView(){
  relCache=null;const ids=listIds();
  {const L=ids.map(id=>state.tracks.get(id)).filter(t=>t&&t.analysis).map(t=>t.analysis.lufs).sort((a,b)=>a-b);state.refLufs=L.length?L[Math.floor(L.length/2)]:null}
  const P=parseQuery(state.q);state.qErr=P.errors;let rows=ids.map((id,i)=>({t:state.tracks.get(id),i})).filter(r=>r.t);
  if(P.parts.length)rows=rows.filter(r=>matchQuery(P,LIB.of(r.t,P)));
  const f=state.filter;
  if(f!=='all')rows=rows.filter(r=>{const s=statusOf(r.t);return f==='open'?s==='open':f==='done'?s==='done':f==='warn'?s==='warn'&&(!state.warnK||hints(r.t).some(h=>h.k===state.warnK)):(s==='err'||s==='nofile')});
  rows=sortRows(rows);state.view=rows.map(r=>r.t.id);state.idxOf=new Map(rows.map(r=>[r.t.id,r.i]));
}

/* ================= render ================= */
function renderAll(){if(WANT&&state.source&&state.tracks.size){const v=WANT;WANT=null;setView(v);if(v!=='prep')renderSide();return}if(EXP.on)renderExp();renderTop();renderSide();renderBar();renderMain();renderDetail();if(PLAN.on||SM.on||decksOn()){$('#bar').hidden=true;$('#main').hidden=true;$('#detail').classList.add('hidden');if(PLAN.on)renderPlan();if(decksOn())renderDecks()}}
function musicLabel(){const all=[...state.tracks.values()],found=all.filter(t=>t.file).length;return state.fileCount?(all.length?`Musik: ${found}/${all.length} gefunden`:`${state.fileCount} Dateien`):'Musik verbinden'}
function renderTop(){
  const pl=$('#pillLib'),pm=$('#pillMusic'),all=[...state.tracks.values()],found=all.filter(t=>t.file).length,lw=state.source==='usb'&&!state.lib;
  pl.className=lw?'warn':state.source?'ok':'';pl.querySelector('.mt').textContent=state.source==='usb'?(state.lib?`${state.volName}, Collection verknüpft`:`${state.volName}, Collection fehlt`):state.source?`${state.libName}, ${state.tracks.size} Tracks`:'Library laden';
  pm.className=state.fileCount&&found?'ok':state.source?'warn':'';pm.querySelector('.mt').textContent=state.fileCount?(all.length?`Musik: ${found} von ${all.length} gefunden`:`${state.fileCount} Dateien`):'Musik verbinden';
  $('#btnSrc').className='pill'+(state.source?(lw||!found?' warn':' ok'):'');$('#srcTxt').textContent=!state.source?'Quellen':lw?'Collection fehlt':!found?'Musik verbinden':state.source==='usb'?state.volName:`${state.tracks.size} Tracks`;
  $('#srcRe').innerHTML=DIRS.list.slice(0,2).map((d,i)=>`<button data-re="${i}" role="menuitem"><span class="dot"></span><div>„${esc(d.name)}“ wieder verbinden</div></button>`).join('');
  $('#btnAnalyze').disabled=!state.source||state.busy;$('#btnAnalyze').style.display=state.source?'':'none';
  const n=state.sel.size>1?state.sel.size:0;$('#btnAnalyzeTxt').textContent=n?`${n} analysieren`:'Playlist analysieren';
  renderSelBar();
}
/* Mehrere Tracks auf einmal bearbeiten: Leiste für die Auswahl und „für alle“ bei einem Hinweis, immer mit Vorschau bzw. Rückgängig (⌘Z) */
const BULK_HINT={grid:'grid',conf:'confirm',cue:'confirm',qual:'ack',loud:'gainfit'};
const BULK_L={on:()=>'Cues an',off:()=>'Cues aus',confirm:()=>'Cues bestätigen',grid:()=>'Grid korrigieren',ack:()=>'Als geprüft abhaken',gainfit:()=>'Gain angleichen',gainreset:()=>'Gain zurücksetzen',E:n=>n?`Energie ${n}/5`:'Energie automatisch'};
const BULK_W={confirm:'Cues an und als geprüft markiert. Hör vorher besser ein paar an.',grid:'Das erkannte Beatgrid geht beim nächsten Export mit, rekordbox übernimmt es beim Import. Die Cues rasten darauf ein.',gainfit:'Jeder Track bekommt eine eigene Gain-Korrektur, damit er so laut ist wie der Schnitt der Playlist. Wirkt beim Abspielen in WAVR und steht im Kommentar, die Dateien bleiben unverändert.',ack:'Der Hinweis verschwindet für diese Tracks. An Datei und Export ändert sich nichts.'};
function bulkIds(op,ids,k){const ts=[...new Set(ids)].map(id=>state.tracks.get(id)).filter(Boolean);
  if(op==='grid')return ts.filter(t=>t.analysis&&!gridOn(t)&&(gridState(t)||[]).some(x=>x.k!=='unk')).map(t=>t.id);
  if(op==='ack')return ts.filter(t=>hints(t).some(h=>h.k===k)).map(t=>t.id);
  if(op==='gainfit')return ts.filter(t=>{const f=gainFit(t);return f!=null&&f!==(gainSet(t)??0)}).map(t=>t.id);
  if(op==='gainreset')return ts.filter(t=>gainSet(t)!=null).map(t=>t.id);
  return ts.filter(t=>t.analysis).map(t=>t.id)}
function bulkRun(op,ids,k,n){ids=bulkIds(op,ids,k);if(!ids.length){toast('Keiner der Tracks passt dafür.');return 0}const N=ids.length;
  const patch=op==='on'?{cue:true}:op==='off'?{cue:false}:op==='confirm'?{ok:true,cue:true}:op==='grid'?{grid:true}:op==='E'?{E:n||null}:op==='gainfit'?t=>({gain:gainFit(t)||null}):op==='gainreset'?{gain:null}:t=>({ack:{...(t.manual?.ack||{}),[k]:1}});
  setMany(ids,patch,`${BULK_L[op](n)}: ${N} Tracks`);return N}
function bulkAsk(op,ids,k,n){const ok=bulkIds(op,ids,k);if(ok.length<2||!BULK_W[op]){bulkRun(op,ids,k,n);return}openModal('bulk',{op,ids:ok,k,n})}
const selIds=()=>[...state.sel].filter(id=>state.tracks.has(id));
function renderSelBar(){const b=$('#selBar');if(!b)return;const ids=selIds(),n=ids.length;b.hidden=n<2||PLAN.on||SM.on||decksOn();if(b.hidden){b.innerHTML='';return}
  const an=bulkIds('on',ids).length,g=bulkIds('grid',ids).length,gf=bulkIds('gainfit',ids).length,gr=bulkIds('gainreset',ids).length,dis=an?'':' disabled title="Erst analysieren"';
  b.innerHTML=`<span class="sn">${n} ausgewählt</span><button class="btn sm" data-bulk="on"${dis}>Cues an</button><button class="btn sm" data-bulk="off"${dis}>Cues aus</button><button class="btn sm" data-bulk="confirm"${dis}>Cues bestätigen</button>${g?`<button class="btn sm" data-bulk="grid">Grid korrigieren (${g})</button>`:''}${gf?`<button class="btn sm" data-bulk="gainfit" title="Alle so laut wie der Schnitt der Playlist">Gain angleichen (${gf})</button>`:''}${gr?`<button class="btn sm ghost" data-bulk="gainreset">Gain zurück (${gr})</button>`:''}<select data-bulke aria-label="Energie für die Auswahl setzen"${an?'':' disabled'}><option value="">Energie …</option>${[1,2,3,4,5].map(x=>`<option value="${x}">${'★'.repeat(x)} ${x}/5</option>`).join('')}<option value="0">Automatisch</option></select>${an<n?`<span class="sn" style="font-weight:400;color:var(--fg2)">${an} von ${n} analysiert</span>`:''}<span class="spacer"></span><button class="btn sm ghost" data-selclear>Auswahl aufheben</button>`}
document.addEventListener('click',e=>{if(e.target.closest('[data-selclear]')){state.sel.clear();updateSel();return}const b=e.target.closest('[data-bulk]');if(!b||b.closest('#modal'))return;const k=b.dataset.bk;
  const ids=k?listIds().filter(id=>{const t=state.tracks.get(id);return t&&statusOf(t)==='warn'&&hints(t).some(h=>h.k===k)}):selIds();bulkAsk(b.dataset.bulk,ids,k)});
document.addEventListener('change',e=>{if(!e.target.matches('[data-bulke]')||e.target.value==='')return;const v=+e.target.value;e.target.value='';bulkRun('E',selIds(),null,v)});
/** Quellen-Kasten in der Seitenleiste: Library und Musik, je mit Status und Knopf. */
function srcCard(){
  const all=[...state.tracks.values()],found=all.filter(t=>t.file).length,usb=state.source==='usb',lw=usb&&!state.lib,coarse=matchMedia('(pointer:coarse)').matches;
  const lib=!state.source?['','Nicht geladen','XML laden',0]:lw?['warn',`${state.volName}, Collection fehlt`,'XML laden',0]:['ok',usb?`Stick „${state.volName}“`:state.libName.replace(/\.xml$/i,''),'Wechseln',0];
  const mus=!state.fileCount?[state.source?'warn':'',state.source?'Nicht verbunden':'Nicht verbunden',coarse?'Wählen':'Verbinden',!!state.source]:all.length?[found===all.length?'ok':'warn',found===all.length?(usb?'Vom Stick, alle da':`Alle ${found} gefunden`):`${found} von ${all.length} gefunden`,'Ändern',!found]:['ok',`${state.fileCount} Dateien`,'Ändern',0];
  const row=(k,l,[c,t,b,pr])=>`<div class="src-row ${c}"><span class="dot"></span><div class="t"><small>${l}</small><span title="${esc(t)}">${esc(t)}</span></div><button class="btn sm${pr?' primary':''}" data-src="${k}">${b}</button></div>`;
  const re=!musicOk()&&DIRS.list.length?`<div class="re">${DIRS.list.slice(0,2).map((d,i)=>`<button class="btn sm" data-re="${i}" title="Gemerkten Ordner wieder verbinden">„${esc(d.name)}“ verbinden</button>`).join('')}</div>`:'';
  return`<div class="srcs" aria-label="Quellen"><div class="side-h">Quellen</div>${row('lib',state.source&&!lw?`Library · ${all.length} Tracks`:'Library',lib)}${row('music','Musik',mus)}${re}${state.source?'':`<p class="note2">${coarse?'Erst die XML, dann die Audiodateien.':'Ein rekordbox-Stick bringt beides mit: unter Musik den Stick wählen.'}</p>`}</div>`}
/** Hinweis über der Trackliste, solange die Library ohne Musik geladen ist. */
function needMusic(){const all=[...state.tracks.values()];if(!state.source||!all.length||all.some(t=>t.file))return'';const coarse=matchMedia('(pointer:coarse)').matches;
  return`<div class="t"><b>Noch ein Schritt: Musik verbinden</b>${state.source==='usb'?'Playlists und Cues vom Stick sind da, die Audiodateien noch nicht. Wähl den Stick selbst (oberste Ebene).':`Die Library ist geladen, aber WAVR hat die Audiodateien noch nicht. Ohne sie gibt es keine Analyse und kein Abspielen. ${coarse?'Wähl die Tracks aus der Library aus.':'Wähl den Ordner, in dem deine Tracks liegen. Eine Ebene höher schadet nicht.'}`}</div><div class="acts">${DIRS.list.slice(0,2).map((d,i)=>`<button class="btn sm" data-re="${i}">„${esc(d.name)}“ wieder verbinden</button>`).join('')}<button class="btn sm primary" data-src="music">${coarse?'Audiodateien wählen':state.source==='usb'?'Stick wählen':'Musikordner wählen'}</button></div>`}
const musicOk=()=>state.fileCount>0&&[...state.tracks.values()].some(t=>t.file);
function renderSide(){const srcEnd=!!state.source&&musicOk(); // verbunden: Quellen nach unten, Playlists nach oben
  
  const el=$('#side'),extra='<div class="srcbox only-m"><button class="btn sm ghost" data-src="shared">Geteiltes Set öffnen</button><button class="btn sm ghost" data-src="tour">Tutorial</button></div>';if(!state.source){el.innerHTML=srcCard()+extra+'<div class="side-h">Playlists</div><div class="pl" style="color:var(--fg3)">Erscheinen hier, sobald eine Library geladen ist</div>';return}
  const prog=ids=>{const n=ids.length,d=ids.filter(id=>state.tracks.get(id)?.analysis).length;return`<span class="prog" title="${d}/${n} analysiert"><i style="width:${n?d/n*100:0}%"></i></span>`};
  let h=`${srcEnd?'':srcCard()}${extra}<div class="side-h">Library</div><div class="pl ${state.cur===-1&&state.smart<0?'active':''}" data-pl="-1" tabindex="0"><svg class="i" viewBox="0 0 24 24"><path d="M4 5h16M4 12h16M4 19h10"/></svg><span class="nm">Collection</span>${prog(state.order)}<span class="ct">${state.order.length}</span></div>${PLAN.ids.length?`<div class="pl ${state.cur===SETL?'active':''}" data-pl="${SETL}" tabindex="0" title="Dein Set in seiner Reihenfolge: Cues setzen und sehen, was davor und danach kommt"><svg class="i" viewBox="0 0 24 24"><path d="M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10"/></svg><span class="nm">${esc(PLAN.name||'Aktuelles Set')}</span>${prog(PLAN.ids)}<span class="ct">${PLAN.ids.length}</span></div>`:''}<div class="side-h">Playlists</div>`;
  const hidden=p=>{for(const c of state.collapsed)if(p===c||p.startsWith(c+'/'))return true;return false};
  for(const n of state.tree){
    if(n.type==='folder'){const par=n.key.split('/').slice(0,-1).join('/');if(par&&hidden(par))continue;
      h+=`<div class="pl folder ${state.collapsed.has(n.key)?'collapsed':''}" data-folder="${esc(n.key)}" tabindex="0" style="padding-left:${8+n.depth*14}px"><svg class="i chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg><span class="nm">${esc(n.name)}</span></div>`}
    else{if(n.parent&&hidden(n.parent))continue;const p=state.playlists[n.idx];
      h+=`<div class="pl ${state.cur===n.idx?'active':''}" data-pl="${n.idx}" tabindex="0" style="padding-left:${8+n.depth*14+(n.depth?4:0)}px"><svg class="i" viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg><span class="nm">${esc(p.name)}</span>${prog(p.ids)}<span class="ct">${p.ids.length}</span></div>`}}
  if(S.smart.length){h+=`<div class="side-h">Smart Playlists</div>`;S.smart.forEach((x,i)=>{h+=`<div class="pl ${state.smart===i?'active':''}" data-smart="${i}" tabindex="0" title="${esc(x.q)}"><svg class="i" viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span class="nm">${esc(x.n)}</span><button class="x" data-smartdel="${i}" aria-label="${esc(x.n)} löschen" title="Löschen">×</button></div>`})}
  el.innerHTML=h+`<div class="hin ${state.busy?'glow':''}">${HIN(null)}</div><div class="side-legal">${LEGAL()}</div>${srcEnd?`<div class="srcend">${srcCard()}</div>`:''}`;
}
function qUi(){$('#qSave').hidden=!state.q.trim()||!!state.qErr.length;$('#qErr').textContent=state.qErr.length?state.qErr[0]:'';const d=state.tracks.size?LIB.dups().size:0,b=$('#qDup');b.hidden=!d||!!state.q.trim();b.textContent=`Duplikate (${d})`}
function renderBar(){
  const bar=$('#bar');bar.style.display=state.source?'':'none';if(!state.source)return;{const n=needMusic(),el=$('#need');el.hidden=!n;if(el.innerHTML!==n)el.innerHTML=n}
  const pl=state.cur>=0?state.playlists[state.cur]:null;
  const ids=listIds().map(id=>state.tracks.get(id)).filter(Boolean),cnt={all:ids.length,open:0,done:0,warn:0,err:0};
  {const sec=ids.reduce((s,t)=>s+(t.dur||0),0),h=Math.floor(sec/3600),mi=Math.round(sec%3600/60),an=ids.filter(t=>t.analysis).length;
   const meta=[`${ids.length} Tracks`,sec?(h?`${h} h ${mi} min`:`${mi} min`):'',an&&an<ids.length?`${an} analysiert`:an?'alle analysiert':''].filter(Boolean).join(' · ');
   $('#curPl').innerHTML=`<span class="plnm">${esc(state.smart>=0&&S.smart[state.smart]?S.smart[state.smart].n:pl?pl.name:state.cur===SETL?PLAN.name||'Aktuelles Set':'Collection')}</span><span class="plmeta no-m">${meta}</span><svg class="i only-m" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`}
  qUi();$('#btnSet').hidden=ids.length<2||state.cur<0&&state.smart<0;
  for(const t of ids){const s=statusOf(t);if(s==='done')cnt.done++;else if(s==='warn')cnt.warn++;else if(s==='open')cnt.open++;else if(s==='err'||s==='nofile')cnt.err++}
  $('#filt').dataset.on=state.filter==='all'?'':'1';$('#filt').innerHTML=[['all','Alle'],['done','Fertig'],['warn','Prüfen'],['open','Offen'],['err','Fehler']].filter(([k])=>k==='all'||cnt[k]||state.filter===k).map(([k,l])=>`<button data-f="${k}" class="${state.filter===k?'on':''}" aria-pressed="${state.filter===k}">${l}<span class="n">${cnt[k]}</span></button>`).join('');
  {const kc={};for(const t of ids)if(statusOf(t)==='warn')for(const h of hints(t))kc[h.k]=(kc[h.k]||0)+1;$('#warnK').innerHTML=state.filter==='warn'&&Object.keys(kc).length?['grid','conf','cue','qual','loud'].filter(k=>kc[k]).map(k=>`<button class="pchip ${state.warnK===k?'on':''}" data-wk="${k}">${HL[k]} <small>${kc[k]}</small></button>`).join('')+(state.warnK&&kc[state.warnK]&&BULK_HINT[state.warnK]?`<button class="btn sm primary" data-bulk="${BULK_HINT[state.warnK]}" data-bk="${state.warnK}" title="Für alle Tracks mit diesem Hinweis, mit Vorschau">${BULK_L[BULK_HINT[state.warnK]]()} · alle ${kc[state.warnK]}</button>`:''):''}
  {const an=ids.filter(t=>t.analysis),on=an.filter(cuesOn).length;const sel=state.sel.size>1?[...state.sel].map(id=>state.tracks.get(id)).filter(t=>t&&t.analysis):null,scope=sel||an,sOn=scope.filter(cuesOn).length;
   $('#cueBar').innerHTML=scope.length?`<button class="cuesw ${sOn===scope.length?'on':''}" id="cueAll" title="${sel?'Cues für die Auswahl':'Cues für alle analysierten Tracks dieser Playlist'} an- oder ausschalten"><span class="kn"></span>Cues${sel?' (Auswahl)':''} ${sOn}/${scope.length}</button>`:''}
  const used=new Set(state.sort.map(s=>s.k));
  $('#sorts').innerHTML=`<span class="lbl">Ebenen</span>`+state.sort.map((s,i)=>`<span class="chip" draggable="true" data-i="${i}" title="Ziehen zum Umsortieren"><span class="lv">${i+1}</span>${SORTS[s.k].l}<button class="dir" data-dir="${i}" aria-label="Richtung umkehren">${s.d>0?'↑':'↓'}</button>${state.sort.length>1||s.k!=='idx'?`<button class="x" data-rm="${i}" aria-label="Ebene entfernen">×</button>`:''}</span>`).join('')
   +`<select class="add" id="addSort" aria-label="Sortierebene hinzufügen"><option value="">+ Ebene</option>${Object.entries(SORTS).filter(([k])=>!used.has(k)).map(([k,v])=>`<option value="${k}">${v.l}</option>`).join('')}</select>`;const cur=JSON.stringify(state.sort);for(const b of $$('#presets button'))b.classList.toggle('on',JSON.stringify(PRESETS[b.dataset.ps])===cur);$('#btnView').textContent=state.sort[0].k==='idx'?'Ansicht':'Sortiert: '+state.sort.map(x=>SORTS[x.k].l).slice(0,2).join(', ')+(state.sort.length>2?' …':'');
}
function gainCell(t){const own=gainSet(t);if(own!=null&&t.analysis){const f=gainOf(t);return`<span class="gn own" title="Deine Gain-Korrektur${f!=null?` (Vorschlag ${dbTxt(f)} dB zum Playlist-Schnitt)`:''}">${dbTxt(own)}</span>`}const g=gainOf(t);if(g==null)return'–';const ab=Math.abs(g);return`<span class="gn ${ab>=3?'bad':ab>=1.5?'mid':''}" title="Gain-Korrektur ggü. Playlist-Schnitt (${state.refLufs} LUFS)">${ab<0.5?'±0':(g>0?'+':'−')+ab.toFixed(1)}</span>`}
function rowHtml(t,pos){
  const a=t.analysis,s=stars(t),ct=a?computeCues(t):null;
  const cb=k=>{if(!ct||!con)return`<span class="cb ${k}" data-ck="${k}">${LBL[k]}</span>`;let st=slotState(t,k);const bw=k!=='L'&&st!=='kept'&&st!=='none'?blocked(t,cueTimes(t),k):'';return`<span data-ck="${k}" class="cb ${k} ${st==='kept'?'kept':st==='none'||bw?'none':'on'}" title="${k==='L'?'Emergency Loop':CUE[k].name}${bw?' – wird nicht gesetzt: '+esc(bw):st==='kept'?' – vorhandener Cue bleibt':st==='none'?' – keine passende Stelle':st==='repl'?' – ersetzt vorhandenen':''}">${LBL[k]}</span>`};
  const cls=['r',state.sel.has(t.id)?'sel':'',state.focus===t.id?'focus':'',PB.id===t.id&&PB.st!=='stop'?'isplay':''].join(' ');const con=cuesOn(t);
  return`<tr data-id="${esc(t.id)}" class="${cls}"><td class="num">${pos}</td><td class="tt" title="${esc(t.path)}"><div class="ttw">${artTag(t,'',t.file)}<div class="ttx"><div class="ti">${Number.isInteger(t.manual?.col)?`<i class="tcol" style="--c:${COLORS[t.manual.col].css}" title="${COLORS[t.manual.col].name}"></i>`:''}${esc(t.title)}${hasMeta(t)?'<span class="edt" title="Infos bearbeitet">●</span>':''}</div><div class="ar">${esc(t.artist)||'&nbsp;'}${t.manual?.tags?.length?`<span class="ttg">${t.manual.tags.slice(0,3).map(x=>'#'+esc(x)).join(' ')}</span>`:''}</div></div></div></td>
  <td class="r">${t.bpm?t.bpm.toFixed(1):'–'}</td>
  <td>${t.key?`<span class="kc" title="${esc(t.keyName)}" style="--h:${(t.key.n-1)*30}">${t.cam}</span>`:`<span class="kn">${esc(t.keyRaw)||'–'}</span>`}</td>
  <td>${a?`<span class="meter" data-s="${s}"><i></i><i></i><i></i><i></i><i></i></span>${t.manual&&t.manual.E?'<span class="man" title="manuell gesetzt">●</span>':''}<span class="esc" title="Energie ${s} von 5 (Messwert ${a.score})">${s}</span>`:'<span class="meter"><i></i><i></i><i></i><i></i><i></i></span>'}</td>
  <td class="r lu">${a?a.lufs.toFixed(1):'–'}</td><td class="r">${gainCell(t)}</td><td class="r lu">${t.kbps?`<span class="kb ${t.kbps<128?'bad':t.kbps<160?'mid':''}">${t.kbps}</span>`:'–'}</td><td class="r du">${fmtT(t.dur)}</td>
  <td>${a&&!con?`<button class="ctog" data-cue="${esc(t.id)}" title="Vorschlag ansehen und Cues für diesen Track aktivieren">+ Cues</button>`:`<span class="cues" ${a?`data-cset="${esc(t.id)}" role="button" style="cursor:pointer" title="Cues setzen"`:''}>${MK.filter(k=>k!=='L'||S.writeLoop).map(cb).join('')}</span>`}</td>
  <td class="sp">${a?spark(t,con?ct:null):t.pwav?pspark(t):''}</td><td>${statusHtml(t)}</td></tr>`;
}
function pspark(t){const v=t.pwav,W=120,H=22,n=v.length;let d='M0 '+H;for(let i=0;i<n;i++)d+=` L${(i/n*W).toFixed(1)} ${(H-1-v[i]/31*(H-3)).toFixed(1)}`;d+=` L${W} ${H}Z`;return`<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><title>Vorschau aus rekordbox – noch nicht analysiert</title><path d="${d}" fill="${TH.dim}" opacity=".55"/></svg>`}
function spark(t,c){
  const a=t.analysis,W=120,H=22,n=a.rms.length;if(n<2)return'';const top=pct(a.rms,0.95),lo=top-24;const x=i=>i/n*W,y=v=>H-1-clamp((v-lo)/24)*(H-3);
  let d='M0 '+H;for(let i=0;i<n;i++)d+=` L${x(i).toFixed(1)} ${y(a.rms[i]).toFixed(1)} L${x(i+1).toFixed(1)} ${y(a.rms[i]).toFixed(1)}`;d+=` L${W} ${H}Z`;
  return`<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${c?`<rect x="${x(c.F)}" y="0" width="${Math.max(1,x(c.G)-x(c.F))}" height="${H}" fill="#FF9A1F" opacity=".16"/>${S.writeLoop?`<rect x="${x(c.L)}" y="0" width="${Math.max(1,x(c.L+c.LB/4)-x(c.L))}" height="${H}" fill="#3D9BFF" opacity=".28"/>`:''}`:''}<path d="${d}" fill="#BDBEC4" opacity=".55"/>${c?`${['B','D','X'].filter(k=>c[k]!=null).map(k=>`<rect x="${x(c[k])}" y="0" width="1.5" height="${H}" fill="${CUE[k].col}"/>`).join('')}<rect x="${x(c.A)}" y="0" width="1.5" height="${H}" fill="#28E214"/><rect x="${x(c.F)}" y="0" width="1.5" height="${H}" fill="#FF9A1F"/><rect x="${x(c.G)}" y="0" width="1.5" height="${H}" fill="#F0443A"/>`:''}</svg>`;
}
const isM=()=>matchMedia('(max-width:760px)').matches;const isDrawer=()=>matchMedia('(max-width:1100px)').matches;let ROWH=54,HEADH=36;const rowDims=()=>{ROWH=isM()?66:54;HEADH=isM()?0:36};
const ASSETS={hero:false,usb:false}; // set true once the Higgsfield images are in /assets
function heroDeck(){
  let r=7;const rnd=()=>(r=(r*9301+49297)%233280)/233280;const N=88,bars=[];
  for(let i=0;i<N;i++){const p=i/N;let e=p<.09?.35+p*3:p<.36?.82:p<.47?.38:p<.88?.9:.55-(p-.88)*2.5;bars.push(Math.max(.12,Math.min(1,e*(.78+rnd()*.3))))}
  const W=440,H=120,mid=78,bw=W/N,F=.62,G=.88,L0=.8;
  let svg='';bars.forEach((v,i)=>{const p=i/N,x=(i*bw).toFixed(1),hu=(v*(mid-14)).toFixed(1),hd=(v*.55*(H-mid-6)).toFixed(1);
    const col=p>=L0&&p<G?'#78B6FF':p>=F&&p<G?'#FFBE78':TH.bone,op=p>=F&&p<G?.95:.42+v*.4;
    svg+=`<rect x="${x}" y="${(mid-hu).toFixed(1)}" width="${(bw-1.2).toFixed(1)}" height="${hu}" rx="1" fill="${col}" opacity="${op.toFixed(2)}"/><rect x="${x}" y="${mid+1}" width="${(bw-1.2).toFixed(1)}" height="${hd}" fill="${TH.smoke}" opacity=".3"/>`});
  const mk=(p,c,l)=>`<g><rect x="${(p*W-1).toFixed(1)}" y="8" width="2" height="${H-8}" fill="${c}"/><rect x="${(p*W-1).toFixed(1)}" y="0" width="${l.length>1?30:16}" height="14" rx="3.5" fill="${c}"/><text x="${(p*W+(l.length>1?3:4)).toFixed(1)}" y="10.5" font-size="9.5" font-weight="700" fill="${TH.night}">${l}</text></g>`;
  const pads=[['A','var(--cA)',1],['B','var(--cB)',1],['C','',0],['D','var(--cD)',2],['E','',0],['F','var(--cX)',2],['G','var(--cF)',2],['H','var(--cG)',3]];
  return`<div class="deck" aria-hidden="true">${ASSETS.hero?'<img data-opt class="photo" src="assets/hero-960.webp" alt="">':''}<div class="deck-in">
    <div class="deck-head"><span class="art big"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/></svg></span><div><b>Hermès</b><span>Vermeer</span></div><span class="chip-k">6A</span><span class="chip-b">150 BPM</span></div>
    <div class="padgrid">${pads.map(([l,c,o])=>`<i class="${o?'lit':''}" style="${c?`--c:${c};`:''}--d:${o*0.45}s">${o?l:''}</i>`).join('')}</div>
    <svg class="wave" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect x="${F*W}" y="0" width="${(G-F)*W}" height="${H}" fill="rgba(255,154,31,.08)"/>${svg}${mk(0.012,CUE.A.col,'A')}${mk(F,'#FF9A1F','G')}${mk(L0,'#3D9BFF','Loop')}${mk(G,'#F0443A','H')}<rect class="ph" x="0" y="4" width="1.5" height="${H-4}" fill="#fff"/></svg></div></div>`}
/** Die Wege zu Tracks, auf der Startseite und im Dialog „Erst Tracks laden“: Stick (ein Schritt) oder rekordbox-XML plus Musik (zwei Schritte), dazu die Demo. */
function choices(coarse){
  const one=coarse?`<div class="path"><div class="path-h"><b>Nur ein paar Tracks</b><span>Audiodateien vom Gerät wählen. Ganze Ordner und USB-Sticks gehen nur am Rechner.</span></div><button class="btn" data-act="dir">Audiodateien wählen</button></div>`
    :`<div class="path"><div class="path-h"><b>USB-Stick</b><span>Mit rekordbox exportiert. Playlists, Beatgrids, Cues und Musik kommen in einem Schritt mit.</span></div><button class="btn primary" data-act="dir">Stick auswählen</button></div>`;
  const rb=`<div class="path"><div class="path-h"><b>rekordbox-Library</b><span>Deine Collection ${coarse?'als XML':'am Rechner'}, in zwei Schritten:</span></div><ol class="rbsteps"><li><i>1</i><div><b>XML aus rekordbox öffnen</b><small>In rekordbox: Datei → Collection im xml-Format exportieren. Alle Wiedergabelisten sind drin, du wählst hier eine aus. Eine einzelne Wiedergabeliste als XML geht auch.</small></div><button class="btn sm${coarse?' primary':''}" data-act="xml">XML öffnen</button></li><li class="later"><i>2</i><div><b>${coarse?'Audiodateien wählen':'Musikordner verbinden'}</b><small>Kommt direkt danach dran: ${coarse?'die Tracks aus der Library auswählen':'der Ordner, in dem deine Tracks liegen'}.</small></div></li></ol></div>`;
  return`<div class="paths">${coarse?rb+one:one+rb}<button class="pick demo" data-act="demo"><b>Erst mal ausprobieren</b><span>6 Demo-Tracks, keine eigene Musik nötig.</span></button></div>`}
const INST={ev:null,done:false};
const appMode=()=>matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: window-controls-overlay)').matches||navigator.standalone===true;
function instUi(){const w=INST.done||appMode();$('#btnInst').hidden=w;$('#btnInstTop').hidden=w||!!state.source}
/** Welcher Weg gilt hier? Reihenfolge wichtig: Edge und Chrome nennen sich auch „Safari“, das iPad „Macintosh“. */
function instWay(){const u=navigator.userAgent;if(location.protocol==='file:')return'file';if(/iPhone|iPad/.test(u)||/Macintosh/.test(u)&&navigator.maxTouchPoints>1)return'ios';if(/Android/.test(u))return'android';if(/Edg\//.test(u))return'edge';if(/Chrome\//.test(u))return'chrome';if(/Safari\//.test(u)&&/Macintosh/.test(u))return'safari';return'other'}
async function instGo(){const e=INST.ev;if(!e){openModal('install');return}INST.ev=null;e.prompt();await e.userChoice;instUi()}
function renderMain(){instUi();
  const m=$('#main');
  if(!state.source){
    const coarse=matchMedia('(pointer:coarse)').matches;
    m.innerHTML=`<div class="empty"><section class="hero"><div class="hero-txt"><h1>Jeder Track bereit für den Mix.</h1>
    <p>Analysieren, Cues setzen, Set planen, Übergänge hören, Aufnahme mastern. Alles läuft auf deinem Gerät, deine Musik verlässt es nie.</p>
    ${choices(coarse)}<p class="sub2"><button class="lnk" data-act="tour">Kurze Tour: so funktioniert WAVR</button></p></div>${heroDeck()}</section>
    <ol class="three"><li><b>Vorbereiten</b>Library oder Stick laden, analysieren. Energie, Lautheit, Beatgrid, auf Wunsch Cues.</li><li><b>Planen</b>Set vorschlagen lassen und jeden Übergang fertig gemixt anhören.</li><li><b>Spielen</b>Auf zwei Decks auflegen, gern mit Controller. Oder zurück nach rekordbox und Serato.</li><li><b>Mastern</b>Aufnahme nach dem Gig fertig machen. <button class="lnk" data-act="master">Set Master öffnen</button></li></ol>
    ${DIRS.list.length?`<div class="row" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px">${DIRS.list.map((d,i)=>`<button class="btn" data-re="${i}">„${esc(d.name)}“ wieder verbinden</button>`).slice(0,2).join('')}</div>`:''}
    <p class="foot-tip">${coarse?'Am Handy lassen sich XML und einzelne Audiodateien wählen, ganze Ordner und Sticks nur am Rechner.':'Tipp: XML, Musikordner oder Stick einfach ins Fenster ziehen.'}</p><div class="hin">${HIN(null)}</div><p class="foot-legal">${LEGAL()}</p></div>`;
    $$('#main img[data-opt]').forEach(i=>{i.addEventListener('error',()=>i.remove());i.addEventListener('load',()=>i.classList.add('on'));if(i.complete&&i.naturalWidth)i.classList.add('on')});return}
  computeView();
  for(const b of $$('#mapSw button'))b.classList.toggle('on',(b.dataset.map==='1')===MAP.on);
  if(MAP.on){MAP.render();return}
  delete m.dataset.mh;
  const th=(k,l,cls='')=>{const i=state.sort.findIndex(s=>s.k===k);return`<th class="${cls}" data-sort="${k}" title="Klick: sortieren · Shift+Klick: weitere Ebene">${l}${i>=0?`<span class="si">${state.sort[i].d>0?'↑':'↓'}${state.sort.length>1?i+1:''}</span>`:''}</th>`};
  m.innerHTML=`<table><thead><tr>${th('idx','#')}${th('title','Track')}${th('bpm','BPM','r')}${th('key','Key')}${th('energy','Energie')}${th('lufs','LUFS','r lu')}${th('gain','Gain','r')}${th('kbps','kbps','r lu')}${th('dur','Zeit','r du')}<th>Cues</th><th class="sp">Verlauf</th><th>Status</th></tr></thead><tbody id="tb"></tbody></table>${state.view.length?'':'<div class="empty" style="margin-top:40px"><p>Keine Tracks in dieser Ansicht.</p></div>'}`;
  renderRows();
}
function renderRows(){
  const tb=$('#tb');if(!tb)return;rowDims();const m=$('#main');const n=state.view.length;
  const top=Math.max(0,Math.floor((m.scrollTop-HEADH)/ROWH)-15),end=Math.min(n,top+Math.ceil(m.clientHeight/ROWH)+30);
  let h=top?`<tr class="sp"><td colspan="12" style="height:${top*ROWH}px"></td></tr>`:'';
  for(let i=top;i<end;i++){const id=state.view[i];h+=rowHtml(state.tracks.get(id),state.idxOf.get(id)+1)}
  if(end<n)h+=`<tr class="sp"><td colspan="12" style="height:${(n-end)*ROWH}px"></td></tr>`;
  tb.innerHTML=h;state.rendered=[top,end];pumpArt();
}
function updateRow(t){const tr=$(`tr[data-id="${CSS.escape(t.id)}"]`);if(!tr)return;const tmp=document.createElement('tbody');tmp.innerHTML=rowHtml(t,(state.idxOf.get(t.id)??0)+1);tr.replaceWith(tmp.firstElementChild)}
function updateSel(){for(const tr of $$('#main tbody tr.r')){const id=tr.dataset.id;tr.classList.toggle('sel',state.sel.has(id));tr.classList.toggle('focus',state.focus===id)}if(MAP.on)MAP.draw();renderTop()}
function scrollToId(id){rowDims();const i=state.view.indexOf(id);if(i<0)return;const m=$('#main'),y=HEADH+i*ROWH;if(y<m.scrollTop+HEADH)m.scrollTop=y-HEADH;else if(y+ROWH>m.scrollTop+m.clientHeight)m.scrollTop=y+ROWH-m.clientHeight;renderRows()}

/* ================= detail ================= */
const TL={drag:null,hover:-1,sel:'G',zc:null,dx:0,edit:false,ghost:null,want:null,step:16};
function renderDetail(){
  const d=$('#detail'),t=state.focus&&state.tracks.get(state.focus);const wasOpen=!d.classList.contains('hidden'),wasCue=document.body.classList.contains('cueing');document.body.classList.toggle('cueing',!!(TL.edit&&t&&t.analysis));if(t&&(!wasOpen||wasCue!==document.body.classList.contains('cueing')))requestAnimationFrame(()=>{if(state.focus&&!MAP.on)scrollToId(state.focus)}); // die Liste wird kleiner, der gewählte Track soll sichtbar bleiben
  if(t||!PLAN.on)ambient(t);if(!t){d.classList.add('hidden');renderPlayer();return}d.classList.remove('hidden');renderSetCtx(t);
  $('#dTitle').textContent=t.title;$('#dArtist').textContent=t.artist;$('#dArt').innerHTML=artTag(t,'big');pumpArt();const a=t.analysis,ct=a?cueTimes(t):null;
  const es=stars(t);
  $('#dFacts').innerHTML=`<span><small>BPM</small><b>${t.bpm?t.bpm.toFixed(1):'–'}</b></span><span><small>Key</small><b>${t.key?`<span class="kc" title="${esc(t.keyName)}" style="--h:${(t.key.n-1)*30}">${t.cam}</span>`:t.keyRaw?`<span class="kname" title="Diese Schreibweise kennt WAVR nicht. Unter „Infos“ kannst du den Key eintragen.">${esc(t.keyRaw)}</span>`:'–'}</b></span>`
    +(a?`<span title="Klick auf die Balken = eigene Bewertung"><small>Energie</small><b><span class="estars">${[1,2,3,4,5].map(i=>`<button data-e="${i}" class="${i<=es?'on':''}" aria-label="Energie ${i}"></button>`).join('')}</span>${es}${t.manual&&t.manual.E?`<button class="lnk" data-e="0">auto ${autoStars(t)}</button>`:''}</b></span><span title="Eigene Gain-Korrektur: wirkt beim Abspielen in WAVR und steht im Kommentar. Die Datei bleibt unverändert."><small>Gain</small><b class="gnb"><button class="gnbt" data-gn="-0.5" aria-label="Gain 0,5 dB leiser">−</button>${gainCell(t)}<button class="gnbt" data-gn="0.5" aria-label="Gain 0,5 dB lauter">+</button>${gainFit(t)!=null&&gainFit(t)!==(gainSet(t)??0)?`<button class="lnk" data-gn="fit" title="So laut wie der Schnitt der Playlist">Vorschlag ${dbTxt(gainFit(t))}</button>`:''}${gainSet(t)!=null?'<button class="lnk" data-gn="reset">zurück</button>':''}</b></span>`:'');
  const con=cuesOn(t);$('#dJumps').innerHTML=ct?MK.filter(k=>k!=='L'||S.writeLoop).map(k=>[k,k==='L'?ct.L0:ct[k],CUE[k].col]).map(([k,tm,col])=>`<button class="jb ${TL.sel===k?'sel':''} ${con&&tm!=null?'':'off'}" style="--c:${col}" data-jump="${k}" title="${k==='L'?'Emergency Loop anspielen (loopt), Taste L':`${LBL[k]} · ${CUE[k].name}: tippen = ${tm==null?'auswählen (läuft der Track: hier setzen)':'anspielen'}, auf die Welle ziehen = setzen. ${k==='H1'?'':`Taste ${LBL[k]}, `}Shift+${LBL[k]} setzt an der Abspielposition`}">${LBL[k]}<span class="t">${tm==null?'–':fmtT(tm)}</span></button>`).join(''):'';
  let acts='';
  if(ct)acts+=`<button class="cuesw ${con?'on':''}" data-act="cues" title="Nur wenn Cues an sind, schreibt der Export A, G, H und Loop"><span class="kn"></span>${con?'Cues an':'Cues aus'}</button>`;
      
  if(t.file&&t.status==='error')acts+=`<button class="btn sm" data-act="reanalyze">Erneut versuchen</button>`;
  if(ct)acts+=`<button class="btn sm ghost" data-act="adj" aria-pressed="${TL.edit}">${TL.edit?'Fertig angepasst':'Anpassen'}</button>`;
  acts+=`<div class="menu-wrap"><button class="btn sm ghost icon" data-menu="dMenu" aria-label="Mehr" title="Mehr">⋯</button><div class="menu up" id="dMenu"><button data-act="edit"><div>Infos bearbeiten<small>Titel, Artist, Key, Kommentar</small></div></button>${a?`<button data-act="reanalyze"><div>Neu analysieren</div></button><button data-act="click"><div>${CLICK.on?'Klick ausschalten':'Klick einschalten'}<small>Metronom auf dem Beatgrid, zum Prüfen von Quantize</small></div></button>${gridOn(t)?'<button data-act="gridOff"><div>Grid-Korrektur zurücknehmen</div></button>':''}${t.manual&&t.manual.ack?'<button data-act="unack"><div>Hinweise wieder zeigen</div></button>':''}`:''}</div></div>`;
  $('#dActs').innerHTML=acts;
  let foot='';
  const hs=hints(t);
  if(a){const c=ct.c;
    foot+=hs.length?`<div class="hl">${hs.map(h=>`<div class="hr"><span class="st warn">${h.l}</span><span class="hw">${esc(h.why)}</span><span class="ha">${h.k==='grid'?`<button class="btn sm" data-act="clickplay">Klick anhören</button><button class="btn sm" data-act="gridOn" title="Schreibt das verschobene Beatgrid mit in die XML. rekordbox übernimmt es beim Import.">Grid korrigieren</button>`:''}${h.bad?'':h.k==='conf'||h.k==='cue'?`<button class="btn sm okb" data-act="confirm">Passt so</button>`:`<button class="btn sm ghost" data-ack="${h.k}" title="${esc(h.fix)}">Passt so</button>`}</span></div>`).join('')}</div>`:`<div class="hl"><div class="hr"><span class="st ok">Fertig</span><span class="hw">${gridOn(t)?'Grid-Korrektur geht beim Export mit.':con?'':'Cues sind aus. Vorschlag ansehen und bei Bedarf einschalten.'}</span></div></div>`;
    let more='';const g=a.grid;
    more+=`<span class="tag">Sicherheit ${{high:'hoch',mid:'mittel',low:'niedrig'}[c.conf]}</span><span class="tag">${HOT.filter(k=>c[k]!=null).map(k=>LBL[k]+' '+posTxt(c[k])).join(', ')}, Loop ${posTxt(c.L)} (${c.LB} Beats)</span><span class="tag">Grid ${g&&g.q>=1.5?`${g.res>0?'+':''}${g.res} ms, Drift ${g.drift} ms`:'nicht messbar'}</span><span class="tag">${a.lufs.toFixed(1)} LUFS, Peak ${a.peak} dBFS</span>${t.kbps?`<span class="tag">${t.kbps} kbps</span>`:''}<span class="tag">Tempo ${a.parts[0]}, Dichte ${a.parts[1]}, Drive ${a.parts[2]}, Bass ${a.parts[3]}, Höhen ${a.parts[4]}</span>`;
    for(const k of HOT)if(con&&slotState(t,k)==='kept')more+=`<span>Dein Hot Cue ${LBL[k]} bleibt</span>`;
    for(const k of['B','D','F']){const pb=con&&slotState(t,k)==='set'&&blocked(t,ct,k);if(pb)more+=`<span>${k==='B'?'B wird':k==='D'?'D/F werden':'G/H werden'} nicht gesetzt: ${esc(pb)}</span>`}
    for(const f of c.info)more+=`<span>${esc(f)}</span>`;
    {const sim=MAP.similar(t,4).filter(x=>x.p>=40);if(sim.length)more+=`<span class="tag">Klingt ähnlich: ${sim.map(x=>`<button class="lnk" data-sim="${esc(x.t.id)}">${esc(x.t.title)}</button>`).join(', ')}</span>`}
    foot+=`<details class="dm" ${TL.more?'open':''}><summary>Details</summary><div class="dml">${more}</div></details>`}
  else if(hs.length)foot=`<div class="hl"><div class="hr"><span class="st ${hs[0].k==='open'?'':'err'}">${hs[0].l}</span><span class="hw">${esc(hs[0].why)}</span><span class="hw">${esc(hs[0].fix)}</span></div></div>`;
  {const m=t.manual||{},tg=m.tags||[];foot+=`<div class="dlib"><span class="dcols" role="group" aria-label="Farbe">${COLORS.map((c,i)=>`<button class="dcol ${m.col===i?'on':''}" style="--c:${c.css}" data-col="${i}" title="Farbe ${c.name}${m.col===i?' (nochmal tippen = keine Farbe)':''}" aria-label="Farbe ${c.name}" aria-pressed="${m.col===i}"></button>`).join('')}</span>
    <span class="dtags">${tg.map(x=>`<span class="dtg">#${esc(x)}<button data-untag="${esc(x)}" aria-label="Tag ${esc(x)} entfernen">×</button></span>`).join('')}<input id="dTag" class="inp" placeholder="+ Tag" list="dTagList" enterkeyhint="done" aria-label="Tag hinzufügen"><datalist id="dTagList">${LIB.allTags().filter(x=>!tg.includes(x)).slice(0,50).map(x=>`<option value="${esc(x)}">`).join('')}</datalist></span>
    <input id="dNote" class="inp" maxlength="1000" placeholder="Notiz, z. B. „Vocal ab 2:10“" value="${esc(m.note||'')}" aria-label="Notiz zum Track"></div>`}
  $('#dFoot').innerHTML=foot;renderAdj(t,ct);renderPlayer();
}
const CNAME={A:'A – Start',B:'B – Bass Swap',D:'D – Transition 1 beginnt',X:'F – Transition 1 endet',H1:'C – Highlight 1',H2:'E – Highlight 2',F:'G – Mix-Out beginnt',G:'H – Energieabfall',L:'Emergency Loop'};
const HTYPE={outro:'Outro',break:'Breakdown',end:'Trackende'};
function renderAdj(t,ct){
  const el=$('#dAdj');el.hidden=!ct||!TL.edit;if(el.hidden){el.innerHTML='';return}
  const k=TL.sel,c=ct.c,col=CUE[k].col,v=c[k],a=t.analysis;
  const alt=k==='G'?c.hCands.filter(h=>h.score>-0.3).slice(0,4).sort((x,y)=>x.b-y.b).map(h=>`<button data-set="G:${h.b}" class="${c.G===h.b?'on':''}" title="Energieabfall ${h.d} dB">${HTYPE[h.type]} ${fmtT(barT(a,h.b))}</button>`).join(''):k==='B'?c.bCands.map(h=>`<button data-set="B:${h.b}" class="${c.B===h.b?'on':''}">${fmtT(barT(a,h.b))}</button>`).join(''):k==='D'||k==='X'?[...c.dCands].sort((x,y)=>x.b-y.b).map(h=>`<button data-set="X:${h.b}" class="${c.X===h.b?'on':''}" title="D ${fmtT(barT(a,h.b-T1))}, F ${fmtT(barT(a,h.b))}">${fmtT(barT(a,h.b-T1))}–${fmtT(barT(a,h.b))}</button>`).join(''):'';
  el.innerHTML=`<canvas id="tlz" aria-label="Zoom um den gewählten Marker, ziehen verschiebt in Beats"></canvas>
  <div class="adjrow"><span class="nm" style="--c:${col}"><i></i>${CNAME[k]}<span class="kn">${v==null?'nicht gesetzt':posTxt(v)}</span></span>
   <span class="grp lbl" data-l="Schieben"><button data-mv="-8" title="8 Takte zurück (Shift ←)">« 8</button><button data-mv="-1" title="1 Takt zurück (←)">‹ Takt</button><button data-mv="-0.25" title="1 Beat zurück (Alt ←)">‹ Beat</button><button data-mv="0.25" title="1 Beat vor (Alt →)">Beat ›</button><button data-mv="1" title="1 Takt vor (→)">Takt ›</button><button data-mv="8" title="8 Takte vor (Shift →)">8 »</button></span>
   ${k==='L'?'':`<span class="grp"><button data-adj="here" title="${LBL[k]} auf die Abspielposition setzen (Shift+${LBL[k]})">Hier setzen</button>${v!=null&&removable(k)?`<button data-hx="clear" title="${LBL[k]} aus diesem Track entfernen (Entf)">Entfernen</button>`:''}</span>`}
   ${k==='L'?`<span class="grp lbl" data-l="Länge">${[16,8,4].map(n=>`<button data-lb="${n}" class="${c.LB===n?'on':''}">${n}</button>`).join('')}</span>`:''}${HLC.includes(k)?`<span class="grp lbl" data-l="Loop (Beats)">${[0,4,8,16,32].map(n=>`<button data-hb="${n}" class="${c.HB[k]===n?'on':''}" title="${n?`Loop über ${n} Beats`:'Normaler Hot Cue ohne Loop'}">${n||'Aus'}</button>`).join('')}</span>`:''}
   <span class="grp"><button data-adj="undo" title="Rückgängig (⌘Z)" ${HIST.length?'':'disabled'} aria-label="Rückgängig"><svg class="i" viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button><button data-adj="redo" title="Wiederholen (⇧⌘Z)" ${REDO.length?'':'disabled'} aria-label="Wiederholen"><svg class="i" viewBox="0 0 24 24"><path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg></button>${c.manual?`<button data-adj="reset" title="Alle Marker, Regeln und Anker dieses Tracks auf Automatik (R)">Auto</button>`:''}</span></div>${nextRow(a,c,k)}${alt?`<div class="adjrow nxrow"><span class="nm sub">Vorschläge für ${LBL[k]}</span><span class="grp">${alt}</span></div>`:''}<details class="adjmore" ${TL.rules?'open':''}><summary>Regeln, Kopplung und Rezepte</summary>${cpRow(t,c,k)}${ruleRows(t,c,k)}</details>`;
  bindZoom();
}
/* „Nächster Cue“: ab dem gewählten Cue 8/16/32 … Takte weiter den nächsten setzen. Danach ist der neue Cue gewählt, der nächste Klick setzt den übernächsten. */
function nextRow(a,c,k){const st=nextStep(k,c,TL.want);if(!st)return'';const nb=a.rms.length,from=c[st.from],empty=c[k]==null;
  const bs=NEXT_BARS.map(n=>{const b=from+n,ok=b>=0&&b<nb;return`<button data-nx="${n}" ${ok?'':'disabled'} title="${ok?`${LBL[st.to]} auf ${posTxt(b)} (${fmtT(barT(a,b))})`:'Liegt außerhalb des Tracks'}">${n>0?'+':'−'}${Math.abs(n)}</button>`}).join('');
  return`<div class="adjrow nxrow"><span class="nm sub">Ab ${LBL[st.from]} weiter</span><span class="grp lbl" data-l="Takte">${bs}</span>${empty?`<span class="nxto">setzt <b style="--c:${CUE[k].col}">${LBL[k]}</b></span>`:`<span class="grp lbl nxpads" data-l="setzt">${PADS.filter(x=>x!==k).map(x=>`<button data-nt="${x}" class="${x===st.to?'on':''}" style="--c:${CUE[x].col}" title="Als Nächstes ${LBL[x]} setzen${c[x]==null?' (noch frei)':''}">${LBL[x]}</button>`).join('')}</span>`}<span class="nxhint">Pads und Marker lassen sich auf der Welle ziehen, Doppelklick setzt ${LBL[k]}.</span></div>`}
function tlGeom(){const cv=$('#tl'),w=cv.clientWidth,h=cv.clientHeight,t=state.tracks.get(state.focus),a=t&&t.analysis,dur=a?a.dur:(t?t.dur:1)||1;return{cv,w,h,t,a,dur,x:s=>s/dur*w,s:x=>x/w*dur}}
function drawTL(){
  const g=tlGeom(),{cv,w,h,t,a,x}=g;if(!t||!w)return;const dpr=window.devicePixelRatio||1;
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
  const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);const F='"Space Grotesk",sans-serif';
  if(!a&&t.pwav){const v=t.pwav,n=v.length,mid=h*0.6;for(let i=0;i<n;i++){const X=i/n*w,bw=Math.max(1,w/n-0.8),hh=v[i]/31*(mid-14);c.fillStyle='rgba(122,125,134,.55)';c.fillRect(X,mid-hh,bw,hh);c.fillStyle='rgba(122,125,134,.28)';c.fillRect(X,mid+1,bw,hh*0.45)}
    c.fillStyle=TH.smoke;c.font=`12px ${F}`;c.fillText('Vorschau aus rekordbox – analysieren für Cues und Energie',12,18);return}
  if(!a){c.fillStyle=TH.dim;c.font=`13px ${F}`;c.fillText(t.status==='error'?'Analyse fehlgeschlagen':t.file?'Noch keine Analyse – Enter drücken':'Keine Audiodatei verbunden',14,h/2+4);return}
  const ct=cueTimes(t),cc=ct.c,n=a.rms.length,TOP=24,BOT=h-14,mid=TOP+(BOT-TOP)*0.62,up=mid-TOP-2,dn=BOT-mid-2;
  const rT=pct(a.rms,0.97),lT=pct(a.low,0.97),m9=pct(a.mid,0.9),nv=(v,top)=>clamp((v-(top-30))/30);
  const SC={intro:'#5B8CFF',main:'#F0443A',groove:'#FFB224',break:TH.dim,build:'#B07CFF',outro:'#4CD07D'},SN={intro:'Intro',main:'Drop',groove:'Groove',break:'Break',build:'Build',outro:'Outro'};
  {let i=0;const sg=cc.seg;while(i<sg.length){let j=i;while(j+1<sg.length&&sg[j+1].t===sg[i].t)j++;const x0=x(barT(a,sg[i].s)),x1=x(barT(a,sg[j].e));c.globalAlpha=.75;c.fillStyle=SC[sg[i].t];c.fillRect(x0+.5,h-3,Math.max(1,x1-x0-1),3);c.globalAlpha=1;if(x1-x0>46){c.fillStyle=TH.dim;c.font=`10.5px ${F}`;c.fillText(SN[sg[i].t],x0+4,h-6)}i=j+1}}
  c.globalAlpha=cuesOn(t)?1:.45;
  c.fillStyle='rgba(255,154,31,.10)';c.fillRect(x(ct.F),TOP,x(ct.G)-x(ct.F),BOT-TOP);
  if(ct.D!=null&&ct.X!=null){c.fillStyle='rgba(80,220,205,.10)';c.fillRect(x(ct.D),TOP,x(ct.X)-x(ct.D),BOT-TOP)}
  if(S.writeLoop){c.fillStyle='rgba(61,155,255,.16)';c.fillRect(x(ct.L0),TOP,x(ct.L1)-x(ct.L0),BOT-TOP);}for(const k of HLC)if(isHl(ct,k)){c.fillStyle=rgba(CUE[k].col,.14);c.fillRect(x(ct[k]),TOP,x(ct[k+'e'])-x(ct[k]),BOT-TOP)}c.globalAlpha=1;
  for(let b=0;b<=n;b++){const rel=b-cc.p0;if(rel%S.phrase)continue;const X=Math.round(x(barT(a,b)));c.fillStyle=rel%32===0?TH.line2:TH.raised;c.fillRect(X,TOP,1,BOT-TOP)}
  for(let b=0;b<n;b++){const x0=x(a.db[b]),bw=Math.max(1,x(a.db[b+1])-x0-0.8),inLoop=S.writeLoop&&a.db[b]>=ct.L0-0.01&&a.db[b]<ct.L1-0.01,inFG=a.db[b]>=ct.F-0.01&&a.db[b]<ct.G-0.01;
    const hu=Math.max(1,nv(a.rms[b],rT)*up),hd=Math.max(1,nv(a.low[b],lT)*dn),mn=clamp((a.mid[b]-(m9-24))/24);
    c.fillStyle=inLoop?`rgba(120,182,255,${0.45+0.5*mn})`:inFG?`rgba(255,190,120,${0.4+0.55*mn})`:`rgba(233,232,228,${0.25+0.65*mn})`;
    c.beginPath();c.roundRect?c.roundRect(x0,mid-hu,bw,hu,[Math.min(2,bw/2),Math.min(2,bw/2),0,0]):c.rect(x0,mid-hu,bw,hu);c.fill();
    c.fillStyle=inLoop?'rgba(61,155,255,.55)':'rgba(163,165,173,.38)';c.fillRect(x0,mid+1,bw,hd)}
  c.fillStyle=TH.night;c.fillRect(0,mid,w,1);
  const mk=(k,tm,col)=>{const X=Math.round(x(tm));c.fillStyle=col;c.fillRect(X-1,TOP-2,2,BOT-TOP+2);const lw=k==='L'?34:20,lx=Math.min(Math.max(0,X-1),w-lw);
    c.beginPath();c.roundRect?c.roundRect(lx,2,lw,18,5):c.rect(lx,2,lw,18);c.fill();if(TL.sel===k){c.strokeStyle=TH.bone;c.lineWidth=1.5;c.beginPath();c.roundRect?c.roundRect(lx-1.5,0.5,lw+3,21,6):c.rect(lx-1.5,0.5,lw+3,21);c.stroke()}
    c.fillStyle=TH.night;c.font=`700 11px ${F}`;c.fillText(LBL[k],lx+(k==='L'?5:6),15)};
  {const ra=cc.rule?.[TL.sel]?.a;for(const an of cc.anchors||[]){if(an.id==='first')continue;const X=Math.round(x(barT(a,an.b))),on=an.id===ra;c.fillStyle=on?TH.bone:an.own?TH.smoke:TH.dim;c.beginPath();c.moveTo(X-4,BOT+1);c.lineTo(X+4,BOT+1);c.lineTo(X,BOT-5);c.fill();
    if(on){c.fillRect(X,TOP,1,BOT-TOP);c.font=`600 10.5px ${F}`;const tw=c.measureText(an.name).width;c.fillText(an.name,Math.min(Math.max(2,X-tw/2),w-tw-2),BOT-8)}}} // anchors: small marks on the base line, the one the selected cue hangs on is labelled
  c.globalAlpha=cuesOn(t)?1:.5;if(S.writeLoop)mk('L',ct.L0,CUE.L.col);for(const k of HLC)if(ct[k]!=null)mk(k,ct[k],CUE[k].col);for(const k of HOT)if(ct[k]!=null)mk(k,ct[k],CUE[k].col);c.globalAlpha=1;
  if(TL.ghost){const{k,b}=TL.ghost;c.globalAlpha=.9;mk(k,barT(a,b),CUE[k].col);c.globalAlpha=1}
  if(TL.hover>=0){c.fillStyle='rgba(233,232,228,.4)';c.fillRect(x(barT(a,TL.hover)),TOP,1,BOT-TOP)}
  if(PB.id===t.id&&PB.src){const X=x(PB.heard());c.fillStyle='#fff';c.fillRect(X-0.75,TOP-2,1.5,BOT-TOP+2);c.beginPath();c.moveTo(X-5,TOP-6);c.lineTo(X+5,TOP-6);c.lineTo(X,TOP);c.fill()}
  drawZoom();
}
function nearestBar(a,s){return nearestPos(a,s,1)}
function nearestPos(a,s,step){let best=0,bd=1e9;for(let b=0;b<a.db.length;b++){const d=Math.abs(a.db[b]-s);if(d<bd){bd=d;best=b}}
  if(step<1)for(let q=best*4-4;q<=best*4+4;q++){if(q<0)continue;const d=Math.abs(barT(a,q/4)-s);if(d<bd){bd=d;best=q/4}}return best}
const posTxt=b=>`Takt ${Math.floor(b)+1}${b%1?'.'+(Math.round((b%1)*4)+1):''}`;
function phPatch(t,skip){const p={},ph=t.analysis.phase||0,m=t.manual||{};if((m.ph||0)!==ph){const d=((m.ph||0)-ph)/4;for(const j of MK)if(j!==skip&&m[j]!=null)p[j]=Math.max(0,m[j]+d);if(m.anc)p.anc=Object.fromEntries(Object.entries(m.anc).map(([k,v])=>[k,Math.max(0,v+d)]));p.ph=ph||null}return p} // stored positions follow a changed grid phase
function markerPatch(t,k,nv,c=computeCues(t)){const nb=t.analysis.rms.length;nv=clamp(beatNo(nv),0,k==='L'?nb-1:nb);const p={...phPatch(t,k),...pushPartner(c,k,nv,nb,S.mixBars),[k]:nv,ok:true};if(t.manual?.off)p.off=offWithout(t.manual.off,k);if(t.manual?.cue==null)p.cue=true;return p}
/* cues from anchors and distances: rule[k]={a: anchor or slot, o: beats}, anc[id]=bar (your correction of an anchor) */
const RDEF={A:'kick',B:'drop1',H1:'drop1',D:'X',H2:'drop2',X:'break',F:'G',G:'outro',L:'outro'},RREF={A:[],B:['A'],H1:['A','B'],D:['X','A'],H2:['H1'],X:['D'],F:['G'],G:['F'],L:['G','F']},ROFF=[...STEPS].reverse().map(n=>-n).concat([0],STEPS);
const bTxt=o=>`${o>0?'+':o<0?'−':'±'}${Math.abs(o)} Beats`+(o&&Math.abs(o)%4===0?` (${Math.abs(o)/4} Takt${Math.abs(o)===4?'':'e'})`:'');
const aName=(c,id)=>MK.includes(id)?'Cue '+LBL[id]:(c.anchors.find(x=>x.id===id)||{name:id==='own'?'Eigener Anker':id}).name;
function setRule(t,k,r,ex){const rule={...(t.manual?.rule||computeCues(t).rule||{})};if(r)rule[k]=r;else delete rule[k];const p={...phPatch(t),...(ex||{}),rule:Object.keys(rule).length?rule:null,ok:true};if(r){p[k]=null;if(t.manual?.off)p.off=offWithout(t.manual.off,k)}if(t.manual?.cue==null)p.cue=true;setManual(t,p);previewMarker(t,k)}
function ruleAnchor(t,k,a){const c=computeCues(t),old=c.rule?.[k];let ex=null;if(a==='own'&&!c.anchors.some(x=>x.id==='own')){const nb=t.analysis.rms.length,here=PB.id===t.id&&PB.src?nearestBar(t.analysis,PB.heard()):c[k]??0,p=phPatch(t);ex={anc:{...(p.anc||t.manual?.anc||{}),own:clamp(here,0,nb)}}}setRule(t,k,{a,o:old?old.o:0},ex)}
function moveAnchor(t,id,how){const c=computeCues(t),an=c.anchors.find(x=>x.id===id);if(!an)return;const a=t.analysis,nb=a.rms.length,p=phPatch(t),anc={...(p.anc||t.manual?.anc||{})};
  if(how==='reset')delete anc[id];else if(how==='here'){if(PB.id!==t.id||!PB.src){toast('Erst den Track abspielen, dann an der Stelle „Hierher“ drücken');return}anc[id]=nearestBar(a,PB.heard())}else anc[id]=clamp(beatNo(an.b+ +how),0,nb);
  setManual(t,{...p,anc:Object.keys(anc).length?anc:null});toast(`${an.name}: ${how==='reset'?'wieder wie erkannt':posTxt(anc[id])}`,0,1)}
function saveRecipe(t){const name=($('#rcpName')?.value||'').trim().slice(0,40);if(!name){toast('Gib dem Rezept einen Namen');$('#rcpName')?.focus();return}const rule=okRules(computeCues(t).rule);if(!rule||!Object.keys(rule).length)return;
  if((S.recipes||[]).length>=20){toast('Höchstens 20 eigene Rezepte. Lösche eins in den Einstellungen.',1);return}S.recipes=[...(S.recipes||[]),{id:'u'+Date.now().toString(36),name,rule}];saveS();TL.rsave=false;relCache=null;renderDetail();toast(`Rezept „${name}“ gespeichert`)}
function applyRecipe(ids,id){const R=allRecipes(S.recipes)[id];if(!R)return;const keys=Object.keys(R.rule),patch=t=>({off:null,rule:id===S.recipe?null:keys.length?{...R.rule}:{},...Object.fromEntries(keys.map(k=>[k,null])),...(keys.length&&t.manual?.cue==null?{cue:true}:{})});
  if(ids.length===1){const t=state.tracks.get(ids[0]);if(t){setManual(t,patch(t));toast(`Rezept „${R.name}“: ${R.hint}`,0,1)}}else setMany(ids,patch,`Rezept „${R.name}“ auf ${ids.length} Tracks`)}
// Cue-Paare koppeln: „A liegt 32 Takte vor B“, „G liegt 32 Takte vor H“. Du setzt B bzw. H, der Partner wandert mit.
const cpOf=k=>k==='A'||k==='B'?'A':k==='F'||k==='G'?'F':null;
function cpRow(t,c,k){const f=cpOf(k);if(!f)return'';const lead=COUPLE[f],cur=coupledBars(c.rule,f),sf=c.src?.[f],nSel=state.sel.size;
  const bs=[0,...COUPLE_BARS].map(n=>`<button data-cp="${n}" class="${cur===n&&(n===0||sf==='rule')?'on':''}" title="${n?`${LBL[f]} immer ${n} Takte vor ${LBL[lead]}`:'Nicht koppeln'}">${n?n+' Takte':'Aus'}</button>`).join('');
  const hint=!cur?'':sf==='fix'?`${LBL[f]} ist gerade von Hand verschoben. Klick auf die Länge hängt ihn wieder an.`:sf==='rule'?`Setz ${LBL[lead]}, ${LBL[f]} wandert mit.`:`Passt hier nicht (zu nah am Anfang), ${LBL[f]} kommt von der Automatik.`;
  return`<div class="adjrow rrow cprow"><span class="nm sub">Koppeln</span><span class="grp lbl" data-l="${LBL[f]} liegt vor ${LBL[lead]}">${bs}</span>${hint?`<span class="cphint">${hint}</span>`:''}${nSel>1&&state.sel.has(t.id)?`<label class="rmany"><input type="checkbox" id="cpMany"> für alle ${nSel} markierten Tracks</label>`:''}</div>`}
function setCouple(ids,f,bars){const ts=ids.map(id=>state.tracks.get(id)).filter(t=>t&&t.analysis);if(!ts.length)return;
  const patch=t=>{const rule=withCouple(t.manual?.rule||computeCues(t).rule||{},f,bars);return{...phPatch(t),rule:Object.keys(rule).length?rule:null,...(bars?{[f]:null}:{}),ok:true,...(t.manual?.cue==null?{cue:true}:{})}};
  const msg=bars?`${LBL[f]} liegt ${bars} Takte vor ${LBL[COUPLE[f]]}`:`${LBL[f]} nicht mehr gekoppelt`;
  if(ts.length===1){setManual(ts[0],patch(ts[0]));toast(msg,0,1);previewMarker(ts[0],f)}else setMany(ts.map(t=>t.id),patch,`${msg}: ${ts.length} Tracks`)}
function ruleRows(t,c,k){const r=c.rule?.[k],src=c.src?.[k]||'auto',ra=r?r.a:RDEF[k],ro=r?r.o:null;
  const st=src==='fix'?`<span class="rst fix" title="Von Hand gesetzt, folgt keinem Anker">fest</span>`:src==='rule'?`<span class="rst rule">${esc(aName(c,r.a))} ${bTxt(r.o)}</span>`:`<span class="rst">${r?'Regel passt nicht, Automatik':'Automatik'}</span>`;
  const ids=[...c.anchors.filter(x=>x.id!=='first'||k==='A').map(x=>x.id),...(c.anchors.some(x=>x.id==='own')?[]:['own']),...RREF[k]];
  const ab=ids.map(id=>`<button data-ra="${id}" class="${r&&r.a===id?'on':''}" title="${MK.includes(id)?'am Cue '+LBL[id]:(c.anchors.find(x=>x.id===id)?posTxt(c.anchors.find(x=>x.id===id).b):'neu, an der Abspielposition')}">${esc(aName(c,id))}</button>`).join('');
  const ob=ROFF.map(o=>`<button data-ro="${o}" class="${ro===o?'on':''}" title="${bTxt(o)}">${o>0?'+':''}${o||'0'}</button>`).join('');
  const an=r&&!MK.includes(r.a)?c.anchors.find(x=>x.id===r.a):null,rc=recipeOf(c.rule,S.recipes),nSel=state.sel.size,own=c.ruleFrom==='track'&&c.rule&&Object.keys(c.rule).length&&!rc;
  return`<div class="adjrow rrow"><span class="nm sub">Regel ${st}</span><span class="grp lbl wrap" data-l="Anker">${ab}</span><span class="grp lbl" data-l="Beats">${ob}</span>
   <span class="grp">${src==='fix'&&r?`<button data-rx="attach" title="Handkorrektur verwerfen, Cue folgt wieder der Regel">An Regel hängen</button>`:''}${r?`<button data-rx="drop" title="Regel für ${LBL[k]} entfernen, Automatik">Regel lösen</button>`:`<button data-rx="new" title="${LBL[k]} an ${esc(aName(c,ra))} hängen">An ${esc(aName(c,ra))} hängen</button>`}</span></div>
  ${an?`<div class="adjrow rrow"><span class="nm sub">${esc(an.name)} <span class="kn">${posTxt(an.b)}${an.own?' · von dir':''}</span></span><span class="grp lbl" data-l="Anker schieben"><button data-am="-8">« 8</button><button data-am="-1">‹ Takt</button><button data-am="1">Takt ›</button><button data-am="8">8 »</button><button data-am="here" title="Anker auf die Abspielposition (nächster Downbeat)">Hierher</button>${an.own?'<button data-am="reset">Wie erkannt</button>':''}</span></div>`:''}
  <div class="adjrow rrow"><span class="nm sub">Rezept${c.ruleFrom==='default'?' <span class="rst" title="Dieser Track folgt dem Standard-Rezept aus den Einstellungen">Standard</span>':''}</span><span class="grp wrap">${Object.entries(allRecipes(S.recipes)).map(([id,x])=>`<button data-rcp="${id}" class="${rc===id?'on':''}" title="${esc(x.hint)}${id===S.recipe?' · dein Standard':''}">${esc(x.name)}${id===S.recipe?' ★':''}</button>`).join('')}</span>${own?(TL.rsave?`<span class="rsave"><input id="rcpName" maxlength="40" placeholder="Name, z. B. Techno lang" aria-label="Name des Rezepts"><button class="btn sm" data-rsave="1">Speichern</button></span>`:`<button class="btn sm ghost" data-rsave="ask" title="Die Regeln dieses Tracks als Rezept für andere Tracks merken">Als Rezept speichern</button>`):''}${nSel>1&&state.sel.has(t.id)?`<label class="rmany"><input type="checkbox" id="rcpMany"> für alle ${nSel} markierten Tracks</label>`:''}</div>`}
function moveMarker(k,delta){const t=state.tracks.get(state.focus);if(!t||!t.analysis)return;const c=computeCues(t);if(c[k]==null)return;const p=markerPatch(t,k,c[k]+delta);if(p[k]===c[k])return;setManual(t,p);previewMarker(t,k)}
function setMarker(k,v){const t=state.tracks.get(state.focus);if(!t||!t.analysis)return;const p=markerPatch(t,k,v);if(k==='X')p.D=null;setManual(t,p);previewMarker(t,k)}
/** Einen Cue setzen (Ziehen, Doppelklick, „Hier setzen“, „+16 Takte“): wählen, speichern, sagen wo er liegt und ob der Export ihn schreibt. */
function placeCue(t,k,b){const c0=computeCues(t),p=markerPatch(t,k,b,c0),moved=Object.keys(pushPartner(c0,k,p[k],t.analysis.rms.length,S.mixBars))[0];TL.sel=k;TL.want=null;TL.edit=true;setManual(t,p);
  const ct=cueTimes(t),own=slotState(t,k)==='kept',why=own?'':blocked(t,ct,k);
  toast(`${LBL[k]}: ${posTxt(p[k])} · ${fmtT(ct[k])}${moved?`, ${LBL[moved]} rückt mit`:''}${own?`. Achtung: In rekordbox liegt auf ${LBL[k]} schon dein eigener Cue, der bleibt. Ersetzen: Einstellungen → „Vorhandene Hot Cues überschreiben“`:why?`. Wird nicht exportiert: ${why}`:''}`,0,1);previewMarker(t,k)}
function placeHere(k){const t=state.tracks.get(state.focus);if(!t||!t.analysis)return;if(PB.id!==t.id||!(PB.src||PB.last?.id===t.id)){toast(`Erst den Track abspielen, dann ${LBL[k]} an der Stelle setzen.`);return}placeCue(t,k,nearestBar(t.analysis,PB.heard()))}
function placeNext(bars){const t=state.tracks.get(state.focus);if(!t||!t.analysis)return;const c=computeCues(t),st=nextStep(TL.sel,c,TL.want);if(!st)return;const b=c[st.from]+bars;if(b<0||b>=t.analysis.rms.length){toast(`${bars>0?'+':'−'}${Math.abs(bars)} Takte ab ${LBL[st.from]} liegen außerhalb des Tracks.`);return}TL.step=bars;placeCue(t,st.to,b)}
function removeCue(t,k){if(!t||!t.analysis||computeCues(t)[k]==null)return;if(!removable(k)){toast(`${LBL[k]} braucht jeder Track (A zum Laden, G und H für den Mix-Out). Verschieben geht, entfernen nicht.`);return}
  let rule=t.manual?.rule||null;if(rule?.[k]){rule={...rule};delete rule[k]}setManual(t,{...phPatch(t,k),[k]:null,rule,off:offWith(t.manual?.off,k)});toast(`${LBL[k]} entfernt`,0,1)}
function previewMarker(t,k){if(!S.playOnDrop||PB.st==='stop'||PB.id!==t.id)return;const ct=cueTimes(t);if(k==='L')play(ct.L0,[ct.L0,ct.L1],t.id);else if(ct[k]==null)return;else if(isHl(ct,k))play(ct[k],[ct[k],ct[k+'e']],t.id);else play(ct[k],null,t.id)} // keeps playing from the new spot
/* zoom view: ±6 bars around the chosen marker, eighth-of-a-beat resolution from the fingerprint */
const ZB=6;
function zGeom(){const cv=$('#tlz'),t=state.tracks.get(state.focus),a=t&&t.analysis;if(!a||!cv)return null;const w=cv.clientWidth,h=cv.clientHeight,c=computeCues(t);const mid=TL.drag&&TL.zc!=null?TL.zc:c[TL.sel]??c[nextStep(TL.sel,c)?.from]??c.G;return{cv,w,h,t,a,c,b0:mid-ZB,x:b=>(b-(mid-ZB))/(2*ZB)*w,b:x=>(mid-ZB)+x/w*2*ZB,mid}}
function drawZoom(){
  const g=zGeom();if(!g||!g.w)return;const{cv,w,h,t,a,c}=g,dpr=window.devicePixelRatio||1;
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
  const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);const F='"Space Grotesk",sans-serif',B=bRows(a),nb=a.rms.length,TOP=20,BOT=h-14,mid=TOP+(BOT-TOP)*0.6;
  if(!B)return;const peak=pct(a.rms,0.9);
  const q0=Math.max(0,Math.floor(g.b0*4)),q1=Math.min(nb*4,Math.ceil((g.b0+2*ZB)*4));
  const L0=c.L,L1=c.L+c.LB/4;if(S.writeLoop){x.fillStyle='rgba(61,155,255,.14)';x.fillRect(g.x(L0),TOP,g.x(L1)-g.x(L0),BOT-TOP);}if(c.D!=null&&c.X!=null){x.fillStyle='rgba(80,220,205,.10)';x.fillRect(g.x(c.D),TOP,g.x(c.X)-g.x(c.D),BOT-TOP)}x.fillStyle='rgba(255,154,31,.10)';x.fillRect(g.x(c.F),TOP,g.x(c.G)-g.x(c.F),BOT-TOP);
  for(let q=q0;q<q1;q++){const X=Math.round(g.x(q/4));x.fillStyle=q%4===0?TH.line2:TH.line;x.fillRect(X,TOP,1,BOT-TOP);if(q%4===0){x.fillStyle=TH.dim;x.font=`10px ${F}`;x.fillText(String(q/4+1),X+3,h-3)}}
  const cw=g.w/(2*ZB*4*SUB);
  for(let q=q0;q<q1;q++)for(let u=0;u<SUB;u++){const r=B[q],o=u*FD;let lo=-128,hi=-128;for(let j=0;j<8;j++)if(r[o+j]>lo)lo=r[o+j];for(let j=8;j<NBD;j++)if(r[o+j]>hi)hi=r[o+j];
    const top=zTop(a),hu=Math.max(1,clamp((hi-(top.hi-36))/36)*(mid-TOP-2)),hd=Math.max(1,clamp((lo-(top.lo-30))/30)*(BOT-mid-2)),X=g.x(q/4+u/(4*SUB));
    x.fillStyle=a.kk&&a.kk[q]>=50&&u<2?TH.bone:rgba(TH.bone,.5);x.fillRect(X,mid-hu,Math.max(1,cw-0.4),hu);x.fillStyle=a.kk&&a.kk[q]>=50&&u<3?TH.smoke:rgba(TH.smoke,.4);x.fillRect(X,mid+1,Math.max(1,cw-0.4),hd)}
  for(const b of c.bnd)if(b>g.b0&&b<g.b0+2*ZB){x.fillStyle='rgba(47,212,78,.55)';x.fillRect(Math.round(g.x(b))-1,BOT-5,3,5)}
  const on=cuesOn(t);for(const[k,b,col]of[...[...(S.writeLoop?['L']:[]),...HLC,...HOT].filter(k=>c[k]!=null).map(k=>[k,c[k],CUE[k].col]),...(TL.ghost?[[TL.ghost.k,TL.ghost.b,CUE[TL.ghost.k].col]]:[])]){if(b<g.b0-.1||b>g.b0+2*ZB+.1)continue;const X=Math.round(g.x(b));x.globalAlpha=on?1:.45;x.fillStyle=col;x.fillRect(X-1,TOP-2,TL.sel===k?3:2,BOT-TOP+2);const lw=k==='L'?34:20,lx=clamp(X-lw/2,0,w-lw);x.beginPath();x.roundRect?x.roundRect(lx,1,lw,18,5):x.rect(lx,1,lw,18);x.fill();if(TL.sel===k){x.strokeStyle=TH.bone;x.lineWidth=1.5;x.stroke()}x.fillStyle=TH.night;x.font=`700 11px ${F}`;x.fillText(LBL[k],lx+(k==='L'?5:6),14);x.globalAlpha=1}
  if(PB.id===t.id&&PB.src){const s=PB.heard();let b=0;while(b+1<a.db.length&&a.db[b+1]<=s)b++;const f=(s-a.db[b])/((a.db[b+1]??a.db[b]+1.5)-a.db[b]);const X=g.x(b+f);if(X>=0&&X<=w){x.fillStyle='#fff';x.fillRect(X-.75,TOP-2,1.5,BOT-TOP+2)}}
}
const zTopC=new WeakMap();function zTop(a){let v=zTopC.get(a);if(v)return v;const B=bRows(a),lo=[],hi=[];for(let q=0;q<B.length;q+=3){let l=-128,h=-128;for(let j=0;j<8;j++)l=Math.max(l,B[q][FD+j]);for(let j=8;j<NBD;j++)h=Math.max(h,B[q][FD+j]);lo.push(l);hi.push(h)}v={lo:pct(lo,0.95),hi:pct(hi,0.95)};zTopC.set(a,v);return v}

/* ================= playback: exactly one track at a time ================= */
const PB={src:null,gain:null,id:null,buf:new Map(),t0:0,off:0,loop:null,raf:0,req:0,st:'stop',last:null,aoff:0,
  raw(){if(!this.src)return 0;const el=getCtx().currentTime-this.t0+this.off;if(this.loop){const[ls,le]=this.loop;if(el>le)return ls+((el-ls)%(le-ls))}return el},
  pos(){return this.src?Math.max(0,this.raw()-this.aoff):(this.last&&this.last.id===this.id?this.last.at:0)}, // position in rekordbox time
  heard(){const p=this.pos();if(!this.src)return p;const L=this.loop?[this.loop[0]-this.aoff,this.loop[1]-this.aoff]:null;return Math.min(p,heardPos(p,Math.min(heardLag(),Math.max(0,getCtx().currentTime-this.t0)),1,L))}}; // was gerade aus der Box kommt (Ausgabe-Latenz)
const CLICK={on:false,next:0,tick(t){if(!this.on||!PB.src)return;const c=getCtx(),pos=PB.pos();if(!t._gb||t._gbk!==gridOn(t)){t._gbk=gridOn(t);t._gb=gridBeats(t,t.analysis?t.analysis.dur:t.dur).map(b=>[gridFix(t,b[0]),((b[1]-1-(gridOn(t)&&t.analysis.phase||0)+8)%4)+1])}const B=t._gb;let lo=0,hi=B.length;while(lo<hi){const m=(lo+hi)>>1;B[m][0]<pos+0.02?lo=m+1:hi=m}for(let i=lo;i<B.length&&B[i][0]<pos+0.16;i++){if(B[i][0]<=this.next)continue;this.next=B[i][0];const at=c.currentTime+(B[i][0]-pos),o=c.createOscillator(),g=c.createGain();o.frequency.value=B[i][1]===1?1900:1300;g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(0.55,at+0.001);g.gain.exponentialRampToValueAtTime(0.001,at+0.035);o.connect(g);g.connect(c.destination);o.start(at);o.stop(at+0.04)}}};
const offOf=t=>t&&t.analysis&&t.analysis.off||0;
async function getPreview(t){if(PB.buf.has(t.id))return PB.buf.get(t.id);const b=await decodeFile(t.file,0);PB.buf.set(t.id,b);if(PB.buf.size>3)PB.buf.delete(PB.buf.keys().next().value);return b}
function killSrc(){const s=PB.src,g=PB.gain;PB.src=null;PB.gain=null;if(!s)return;s.onended=null;try{const c=getCtx();g.gain.cancelScheduledValues(c.currentTime);g.gain.setTargetAtTime(0,c.currentTime,0.004);s.stop(c.currentTime+0.03)}catch(e){try{s.stop()}catch(e2){}}}
function stop(){if(SM.playing())SM.quiet();if(MIX.st!=='stop')MIX.stop();PB.req++;if(PB.src&&PB.id)PB.last={id:PB.id,at:PB.pos()};killSrc();PB.st='stop';PB.loop=null;cancelAnimationFrame(PB.raf);renderPlayer()}
async function play(at,loop,id){ // at/loop in rekordbox time; the MP3 delay of the decoder is added here
  const t=state.tracks.get(id||state.focus);if(!t){toast('Erst einen Track wählen.');return}if(!t.file){toast('Keine Audiodatei verbunden',1);return}
  stop();const r=PB.req;PB.id=t.id;PB.st='load';renderPlayer();
  let buf;try{const ctx=getCtx();if(ctx.state==='suspended')await ctx.resume();buf=await getPreview(t)}catch(e){if(r===PB.req){PB.st='stop';renderPlayer();toast(e.message,1)}return}
  if(r!==PB.req)return; // something else was started or stopped meanwhile
  const ctx=getCtx(),o=offOf(t),s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buf;s.connect(g);g.connect(ctx.destination);
  const st=clamp(at+o,0,Math.max(0,buf.duration-0.05));if(loop){s.loop=true;s.loopStart=Math.max(0,loop[0]+o);s.loopEnd=Math.min(buf.duration,loop[1]+o)}
  g.gain.setValueAtTime(0,ctx.currentTime);g.gain.linearRampToValueAtTime(dbLin(gainSet(t)||0),ctx.currentTime+0.004);
  s.start(0,st);PB.src=s;PB.gain=g;PB.t0=ctx.currentTime;PB.off=st;PB.aoff=o;PB.loop=loop?[s.loopStart,s.loopEnd]:null;PB.st='play';PB.last={id:t.id,at};
  s.onended=()=>{if(PB.src===s){PB.src=null;PB.st='stop';PB.last={id:t.id,at:0};cancelAnimationFrame(PB.raf);renderPlayer()}};
  renderPlayer();let n=0;CLICK.next=-1;let lastP=-1;const tick=()=>{if(PB.src!==s)return;const pp=PB.pos();if(pp<lastP)CLICK.next=-1;lastP=pp;CLICK.tick(t);drawTL();if(n++%6===0)playerTime();PB.raf=requestAnimationFrame(tick)};tick();
}
function togglePlay(){
  if(MIX.st!=='stop'){MIX.stop();return}
  if(PB.st!=='stop'){stop();return}
  const id=(PLAN.on?PLAN.sel:state.focus)||(PB.last&&PB.last.id)||(PLAN.on?PLAN.ids[0]:state.view[0]);if(!id){toast('Erst einen Track wählen.');return}
  if(!state.focus&&state.tracks.has(id)&&!PLAN.on){state.focus=id;state.sel=new Set([id]);renderDetail();updateSel()}
  const t=state.tracks.get(id),ct=t&&t.analysis?cueTimes(t):null;
  play(PB.last&&PB.last.id===id?PB.last.at:ct?ct.A:0,null,id)}
function playId(id){if(PB.id===id&&PB.st!=='stop'){stop();return}const t=state.tracks.get(id);if(!t)return;const ct=t.analysis?cueTimes(t):null;play(PB.last&&PB.last.id===id?PB.last.at:ct?ct.A:0,null,id)}
const ICO_PLAY='<path d="M8 5.5v13l11-6.5z"/>',ICO_STOP='<path d="M7 7h10v10H7z"/>';
function playerTime(){const t=state.tracks.get(PB.id||'');if(!t)return;const d=t.analysis?t.analysis.dur:t.dur||1;$('#plTime').textContent=`${fmtT(PB.heard())} / ${fmtT(d)}`;$('#plBar').style.width=clamp(PB.heard()/d)*100+'%'}
function renderPlayer(){
  const on=PB.st!=='stop',t=state.tracks.get(PB.id||''),cur=state.tracks.get((PLAN.on?PLAN.sel:state.focus)||'')||t;
  document.body.classList.toggle('playing',on);document.body.classList.toggle('haslib',!!state.source);
  $('#plIco').innerHTML=on?ICO_STOP:ICO_PLAY;$('#plBtn').setAttribute('aria-label',on?'Stopp':'Abspielen');$('#plBtn').disabled=!state.source;
  $('#plTitle').textContent=on&&t?t.title:cur?cur.title:'Nichts ausgewählt';$('#plState').textContent=PB.st==='load'?'lädt…':on?(PB.loop?'Loop läuft':'läuft'):'gestoppt';
  if(on&&t)playerTime();else{$('#plTime').textContent='';$('#plBar').style.width='0'}
  const mine=on&&PB.id===state.focus;$('#playIco').innerHTML=mine?ICO_STOP:ICO_PLAY;$('#btnPlay').classList.toggle('on',mine);
  for(const tr of $$('[data-id].isplay'))tr.classList.remove('isplay');if(on&&PB.id)for(const tr of $$(`[data-id="${CSS.escape(PB.id)}"]`))tr.classList.add('isplay');
  drawTL()}
function jump(k,id){const t=state.tracks.get(id||state.focus);if(!t||!t.analysis)return;if(TL.sel!==k)TL.want=null;TL.sel=k;TL.edit=true;let ct=cueTimes(t);
  if(k!=='L'&&ct[k]==null){if(PB.st==='play'&&PB.id===t.id){placeCue(t,k,nearestBar(t.analysis,PB.heard()));return}toast(`${LBL[k]} ist frei. Zieh das Pad auf die Welle oder tipp es an, während der Track läuft.`);renderDetail();return}
  if(k==='L')play(ct.L0,[ct.L0,ct.L1]);else if(isHl(ct,k))play(ct[k],[ct[k],ct[k+'e']]);else play(ct[k]);renderDetail()}

/* ================= batch analysis ================= */
async function analyzeIds(ids,force){
  const q=ids.map(id=>state.tracks.get(id)).filter(t=>t&&(force||!t.analysis));
  if(!q.length){toast('Alles schon analysiert');return}
  if(q.every(t=>!t.file)){toast('Keine Audiodateien verbunden – Musikordner oder USB-Stick verbinden',1);return}
  state.busy=true;state.cancel=false;renderTop();$('#progress').classList.add('on');
  let done=0;const errs={};const total=q.length,t0=performance.now();
  const upd=()=>{const el=(performance.now()-t0)/1000,eta=done?el/done*(total-done):0;$('#progTxt').textContent=`${done}/${total}${done?` · noch ~${fmtT(eta)}`:''}`;$('#progBar').style.width=(done/total*100)+'%';hin(done?eta:total*0.5)};upd();
  const worker=async()=>{while(q.length&&!state.cancel){const t=q.shift();t.status='busy';t.error='';t.errCode='';updateRow(t);
    try{t.analysis=await analyzeTrack(t);t.status='done';IDB.put('analysis',aKey(t),t.analysis)}
    catch(e){t.status='error';t.errCode=e.code||'other';t.error=e.message||String(e);if(!e.code)console.warn('Analyse',t.title,e);errs[t.errCode]=(errs[t.errCode]||0)+1}
    done++;upd();relCache=null;updateRow(t);if(t.id===state.focus)renderDetail();await sleep(0)}};
  await Promise.all(Array.from({length:Math.max(2,Math.min(POOL.max+1,total))},worker));
  state.busy=false;hin(null);$('#progress').classList.remove('on');for(const t of state.tracks.values())if(t.status==='busy')t.status=t.analysis?'done':'idle';
  renderAll();if(PLAN.on)renderPlan();const ne=Object.values(errs).reduce((a,b)=>a+b,0);
  toast(state.cancel?'Analyse gestoppt':`${done-ne} Tracks analysiert${ne?` · ${ne} Fehler (${Object.entries(errs).map(([k,v])=>ERR[k]+': '+v).join(', ')}) – Filter „Fehler“ zeigt sie`:''}`,ne>0);
}

/* ================= export plan / diff ================= */
function planTrack(t){
  const p={t,changed:false,cues:false,reason:'',cueReason:'',rows:[],ratingOld:Math.round((t.rating||0)/51),ratingNew:null};
  if(state.source==='usb'&&!t.libT&&!state.forceStick){p.reason='nicht in deiner Collection gefunden';p.excluded=true;return p}
  if(t.status==='error')p.reason=ERR[t.errCode]||'Fehler';
  else if(!t.analysis)p.reason=t.file?'nicht analysiert':'keine Datei';
  if(p.reason)return p;
  if(!cuesOn(t))p.cueReason='Cues aus';
  else{const v=validate(t);if(v.length)p.cueReason='Prüfung: '+v[0];else if(needsConfirm(t))p.cueReason='unsicher, nicht bestätigt'}
  p.cues=!p.cueReason;p.grid=gridOn(t);p.changed=p.cues||p.grid||S.writeRating||S.writeComment;
  if(p.cues){const ct=cueTimes(t);p.ct=ct;
    for(const k of HOT){const st=slotState(t,k),old=t.marks.find(m=>m.num===CUE[k].num),why=st==='kept'||st==='none'?'':blocked(t,ct,k);p.rows.push({k,why,act:st==='kept'?'bleibt':st==='none'?'keine':why?'übersprungen':st==='set'?'neu':'ersetzt',old:old?old.start:null,nw:st==='kept'||st==='none'||why?null:ct[k]})}
    for(const k of HLC)if(ct[k]!=null){const st=slotState(t,k),old=t.marks.find(m=>m.num===CUE[k].num),why=st==='kept'?'':blocked(t,ct,k);p.rows.push({k,why,act:st==='kept'?'bleibt':why?'übersprungen':st==='set'?'neu':'ersetzt',old:old?old.start:null,nw:st==='kept'||why?null:ct[k]})}
    if(S.writeLoop)p.rows.push({k:'L',act:slotState(t,'L')==='repl'?'ersetzt':'neu',nw:ct.L0});else if(slotState(t,'L')==='repl')p.rows.push({k:'L',act:'entfernt',old:(t.marks.find(m=>m.num===-1&&isOurLoop(m.name))||{}).start??null,nw:null});p.load=loadAt(t.marks,ct,p.rows)}
  if(S.writeRating)p.ratingNew=stars(t);return p;
}
/* comment: short and readable, e.g. "Energie 4/5 · Gain +3 dB". Own text stays in front, older tags of this app are replaced. */
const TAG_RE=/\s*(?:\[E\d[^\]]*\]|(?:·\s*)?Energie [1-5]\/5(?: · (?:Lautheit ok|Gain [+\-−]\s?\d+(?:[.,]\d+)? dB))?)/g;
function commentTag(t){const g=gainSet(t)??gainOf(t),r=g==null?0:Math.round(g);return`Energie ${stars(t)}/5 · ${Math.abs(r)<2?'Lautheit ok':`Gain ${r>0?'+':'−'}${Math.abs(r)} dB`}`}
function withTag(old,tagTxt){const own=String(old||'').replace(TAG_RE,' ').replace(/\s{2,}/g,' ').replace(/^[\s·]+|[\s·]+$/g,'').trim();return own?own+' · '+tagTxt:tagTxt}
const replNums=p=>new Set((p.rows||[]).filter(r=>r.k!=='L'&&r.act==='ersetzt').map(r=>CUE[r.k].num)); // only slots that really get a new cue
// TRACK-Element aus dem Modell-Track (alle Attribute und Kinder wie in der geladenen Collection), als DOM für den bestehenden Export
function srcEl(m){return new DOMParser().parseFromString(writeXml(trackElement(m),{decl:false,depth:2}),'application/xml').documentElement}
function buildTrackEl(doc,t,plan,locOverride){
  let el;
  if(t.src){el=doc.importNode(srcEl(t.src),true)}
  else{el=doc.createElement('TRACK');const at={TrackID:t.id,Name:t.title,Artist:t.artist,Album:t.album,Genre:t.genre,Kind:t.kind,Size:t.size,TotalTime:t.dur,AverageBpm:(t.bpm||0).toFixed(2),BitRate:t.kbps,SampleRate:t.srate,Comments:t.comments,Rating:t.rating,Location:t.loc,Tonality:t.keyRaw};
    for(const[k,v]of Object.entries(at))el.setAttribute(k,v==null?'':String(v));
    for(const tm of t.tempos){const e=doc.createElement('TEMPO');e.setAttribute('Inizio',tm.t.toFixed(3));e.setAttribute('Bpm',tm.bpm.toFixed(2));e.setAttribute('Metro','4/4');e.setAttribute('Battito',String(tm.beat||1));el.appendChild(e)}
    for(const m of t.marks){const e=doc.createElement('POSITION_MARK');e.setAttribute('Name',m.name||'');e.setAttribute('Type',String(m.type||0));e.setAttribute('Start',m.start.toFixed(3));if(m.end!=null)e.setAttribute('End',m.end.toFixed(3));e.setAttribute('Num',String(m.num));el.appendChild(e)}}
  if(locOverride)el.setAttribute('Location',locOverride);
  if(gridOn(t)){for(const e of[...el.querySelectorAll('TEMPO')])e.remove();const first=el.querySelector('POSITION_MARK');for(const tm of fixedTempos(t)){const e=doc.createElement('TEMPO');e.setAttribute('Inizio',tm.t.toFixed(3));e.setAttribute('Bpm',tm.bpm.toFixed(2));e.setAttribute('Metro','4/4');e.setAttribute('Battito',String(tm.beat));el.insertBefore(e,first)}}
  if(hasMeta(t)){const map={title:'Name',artist:'Artist',album:'Album',genre:'Genre',keyRaw:'Tonality',comments:'Comments'};for(const[k,attr]of Object.entries(map))if(t.manual.meta[k]!=null)el.setAttribute(attr,t.manual.meta[k])}
  if(Number.isInteger(t.manual?.col)&&COLORS[t.manual.col])el.setAttribute('Colour',COLORS[t.manual.col].hex);
  if(plan&&plan.changed){const ct=plan.ct;if(plan.cues){
    for(const pm of[...el.querySelectorAll('POSITION_MARK')]){const num=+pm.getAttribute('Num'),nm=pm.getAttribute('Name')||'';if((num===-1&&(isOurLoop(nm)||(isOurLoad(nm)&&!pm.hasAttribute('End'))))||replNums(plan).has(num))pm.remove()}
    const add=attrs=>{const pm=doc.createElement('POSITION_MARK');for(const[k,v]of Object.entries(attrs))pm.setAttribute(k,String(v));el.appendChild(pm)};
    for(const r of plan.rows)if(r.k!=='L'&&(r.act==='neu'||r.act==='ersetzt')){const C=CUE[r.k];add(isHl(ct,r.k)?{Name:`${C.name} ${ct.c.HB[r.k]} Beats`,Type:4,Start:ct[r.k].toFixed(3),End:ct[r.k+'e'].toFixed(3),Num:C.num,Red:C.rgb[0],Green:C.rgb[1],Blue:C.rgb[2]}:{Name:C.name,Type:0,Start:ct[r.k].toFixed(3),Num:C.num,Red:C.rgb[0],Green:C.rgb[1],Blue:C.rgb[2]})}
    if(S.writeLoop)add({Name:`${CUE.L.name} ${ct.c.LB} Beats`,Type:4,Start:ct.L0.toFixed(3),End:ct.L1.toFixed(3),Num:-1})
    if(plan.load!=null)add({Name:LOAD_NAME,Type:0,Start:plan.load.toFixed(3),Num:-1})}
    const st=stars(t);if(S.writeRating)el.setAttribute('Rating',String(RATING_VAL[st]));
    if(S.writeComment)el.setAttribute('Comments',withTag(el.getAttribute('Comments'),commentTag(t)))}
  return el;
}
const encLoc=p=>'file://localhost'+p.split('/').map(s=>encodeURIComponent(s)).join('/');
function makeCtx(cx){const all=cx.ids.map(id=>planTrack(state.tracks.get(id)));cx.excluded=all.filter(p=>p.excluded);cx.plans=all.filter(p=>!p.excluded);return cx}
const outId=t=>t.outId||t.id;
function exportCtx(){
  const mode=$('input[name=xmode]:checked')?.value||'new';const pl=state.cur>=0?state.playlists[state.cur]:null;
  const scope=mode==='over'?'all':($('input[name=xscope]:checked')?.value||'all');
  const ids=scope==='view'?state.view:sortedIds(listIds());
  const name=mode==='over'&&pl?pl.name:(($('#xName')?.value||'').trim()||((pl?pl.name:noPl())+' Edited'));
  const root=(($('#xRoot')?.value||'').trim()||('/Volumes/'+state.volName)).replace(/\/+$/,'');
  return makeCtx({mode,pl,ids,name,root});
}
function buildXmlDoc(cx){
  const doc=document.implementation.createDocument(null,'DJ_PLAYLISTS',null);const R=doc.documentElement;R.setAttribute('Version','1.0.0');
  const nl=(p,d)=>p.appendChild(doc.createTextNode('\n'+'  '.repeat(d)));
  nl(R,1);const pr=doc.createElement('PRODUCT');pr.setAttribute('Name','WAVR');pr.setAttribute('Version',APP_V);pr.setAttribute('Company','WAVR');R.appendChild(pr);
  nl(R,1);const col=doc.createElement('COLLECTION');const uniqPlans=[...new Map(cx.plans.map(p=>[outId(p.t),p])).values()];col.setAttribute('Entries',String(uniqPlans.length));R.appendChild(col);
  for(const p of uniqPlans){nl(col,2);col.appendChild(buildTrackEl(doc,p.t,p,state.source==='usb'&&!p.t.libT?encLoc(cx.root+p.t.usbRel):null))}
  nl(col,1);nl(R,1);const pls=doc.createElement('PLAYLISTS');R.appendChild(pls);nl(pls,2);
  const root=doc.createElement('NODE');root.setAttribute('Type','0');root.setAttribute('Name','ROOT');root.setAttribute('Count','1');pls.appendChild(root);
  const folders=cx.mode==='over'&&cx.pl?cx.pl.folder:['WAVR'];let parent=root,d=3;
  for(const f of folders){nl(parent,d);const n=doc.createElement('NODE');n.setAttribute('Name',f);n.setAttribute('Type','0');n.setAttribute('Count','1');parent.appendChild(n);parent=n;d++}
  nl(parent,d);const pn=doc.createElement('NODE');pn.setAttribute('Name',cx.name);pn.setAttribute('Type','1');pn.setAttribute('KeyType','0');pn.setAttribute('Entries',String(cx.plans.length));parent.appendChild(pn);
  for(const p of cx.plans){nl(pn,d+1);const tr=doc.createElement('TRACK');tr.setAttribute('Key',outId(p.t));pn.appendChild(tr)}
  nl(pn,d);nl(pls,1);nl(R,0);
  return'<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc);
}
function selfCheckXml(xml,cx){ // parse what we produced and verify it before it is written
  const d=new DOMParser().parseFromString(xml,'application/xml');if(d.querySelector('parsererror'))return['XML nicht wohlgeformt'];
  const e=[];const trs=d.querySelectorAll('COLLECTION > TRACK');if(trs.length!==new Set(cx.plans.map(p=>outId(p.t))).size)e.push('Track-Anzahl stimmt nicht');
  const keys=[...d.querySelectorAll('PLAYLISTS NODE[Type="1"] > TRACK')].map(x=>x.getAttribute('Key'));if(keys.join()!==cx.plans.map(p=>outId(p.t)).join())e.push('Reihenfolge der Playlist stimmt nicht');
  const byId=new Map(cx.plans.map(p=>[outId(p.t),p])),locs=new Set();
  trs.forEach(tr=>{const nm=tr.getAttribute('Name'),loc=tr.getAttribute('Location'),p=byId.get(tr.getAttribute('TrackID')),dur=+tr.getAttribute('TotalTime')||1e9;const m={};
    if(!p){e.push(`${nm}: unbekannte TrackID`);return}
    if(locs.has(loc))e.push(`${nm}: Location doppelt`);locs.add(loc);
    if(!state.forceStick&&!state.locSet.has(loc))e.push(`${nm}: Pfad steht nicht in deiner Collection`);
    tr.querySelectorAll('POSITION_MARK').forEach(x=>{const st=+x.getAttribute('Start');if(!(st>=0&&st<=dur+1.5))e.push(`${nm}: Cue außerhalb`);if(x.hasAttribute('End')&&!(+x.getAttribute('End')>st))e.push(`${nm}: Loop ohne Länge`);m[x.getAttribute('Num')+'|'+(x.getAttribute('Name')||'')]=st});
    for(const o of p.t.marks){if((o.num===-1&&(isOurLoop(o.name)||(isOurLoad(o.name)&&o.end==null)))||(p.cues&&replNums(p).has(o.num)))continue; // every existing cue must survive: the import replaces all cues of a track
      if(![...tr.querySelectorAll('POSITION_MARK')].some(x=>+x.getAttribute('Num')===o.num&&Math.abs(+x.getAttribute('Start')-o.start)<0.002&&(+x.getAttribute('Type'))===o.type))e.push(`${nm}: vorhandener Cue fehlt`)}
    if(p.cues&&p.load!=null){const mem=[...tr.querySelectorAll('POSITION_MARK')].filter(x=>x.getAttribute('Num')==='-1').sort((x,y)=>+x.getAttribute('Start')-+y.getAttribute('Start'));if(!mem.length||isOurLoop(mem[0].getAttribute('Name')))e.push(`${nm}: Track würde am Emergency Loop laden`)}
    const ti=[...tr.querySelectorAll('TEMPO')].map(x=>+x.getAttribute('Inizio'));if(p.t.tempos.length&&!ti.length)e.push(`${nm}: Beatgrid fehlt`);if(ti.some((x,i)=>!(x>=0)||i&&x<=ti[i-1]))e.push(`${nm}: Beatgrid unplausibel`);
    const g=m['6|Mix-Out Start'],h=m['7|Mix-Out Ende'];if(g!=null&&h!=null&&!(g<h))e.push(`${nm}: Reihenfolge G/H`);{const d=m['3|Transition 1 Start'],f=m['5|Transition 1 Ende'];if((d==null)!==(f==null)&&p.cues&&p.rows.some(r=>r.k==='D'&&r.nw!=null))e.push(`${nm}: D und F nicht als Paar`);if(d!=null&&f!=null&&!(d<f))e.push(`${nm}: Reihenfolge D/F`)}
    const hot=[...tr.querySelectorAll('POSITION_MARK')].map(x=>+x.getAttribute('Num')).filter(n=>n>=0);if(new Set(hot).size!==hot.length&&new Set(p.t.marks.filter(o=>o.num>=0).map(o=>o.num)).size===p.t.marks.filter(o=>o.num>=0).length)e.push(`${nm}: Hot Cue doppelt belegt`)});
  return e;
}
const m3u8=cx=>'#EXTM3U\n'+cx.ids.map(id=>state.tracks.get(id)).filter(t=>t&&!/^soundcloud|^tidal|^beatport/i.test(t.path)).map(t=>`#EXTINF:${Math.round(t.dur||0)},${t.artist?t.artist+' - ':''}${t.title}\n${t.path}`).join('\n')+'\n';
/* ----- one and the same XML file: handle is remembered, every export overwrites it ----- */
const XMLF={handle:null,name:'WAVR.xml',
  async init(){this.handle=await IDB.get('handles','xml')},
  async pick(){const h=await pickSaveFile({id:'jailr-xml',suggestedName:this.name,types:[{description:'rekordbox XML',accept:{'application/xml':['.xml']}}]});this.handle=h;await IDB.put('handles','xml',h);return h},
  /** own: eigener Dateiname (Set). Dann fragt der Dialog jedes Mal, und die gemerkte WAVR.xml bleibt unberührt. */
  async write(xml,own){
    if(own){const h=await pickSaveFile({id:'jailr-xml',suggestedName:own,types:[{description:'rekordbox XML',accept:{'application/xml':['.xml']}}]});if(this.handle&&await h.isSameEntry?.(this.handle))throw new Error('Das ist deine feste WAVR-Datei. Nimm für das Set einen anderen Namen.');
      await writeFile(h,xml);if(await(await h.getFile()).text()!==xml)throw new Error('Die Datei wurde nicht vollständig geschrieben');return{name:h.name,fresh:true,own:true}}
    let h=this.handle,fresh=false;
    if(h){let ok=false;try{ok=await ensurePermission(h,'readwrite')}catch(e){}if(!ok){h=null;toast('Kein Schreibzugriff auf die gemerkte Datei – bitte neu wählen.')}}
    for(let i=0;i<2;i++){
      if(!h){h=await this.pick();fresh=true}
      try{await writeFile(h,xml);const back=await(await h.getFile()).text();if(back!==xml)throw new Error('Die Datei wurde nicht vollständig geschrieben');return{name:h.name,fresh}}
      catch(e){if(i===0&&(e.name==='NotFoundError'||e.name==='InvalidStateError')){h=null;this.handle=null;toast('Die gemerkte Datei gibt es nicht mehr – bitte neu wählen.');continue}throw e}}
  }};
const xmlApi=canSaveFile;
const setFile=nm=>safeName('WAVR '+nm)+'.xml';
async function exportXml(cxIn,own){
  const cx=cxIn||exportCtx();if(!cx.plans.length){toast(cx.excluded&&cx.excluded.length?'Kein Track dieser Auswahl ist in deiner Collection – erst die Collection-XML laden.':'Keine Tracks im Export',1);return false}
  if(!cxIn&&!cx.plans.some(p=>p.changed||hasMeta(p.t))){toast('Nichts zu exportieren. Erst analysieren oder Cues aktivieren.',1);return false}
  const xml=buildXmlDoc(cx);const errs=selfCheckXml(xml,cx);
  if(errs.length){toast(`Export abgebrochen, Selbstprüfung: ${errs.slice(0,2).join('; ')}${errs.length>2?` (+${errs.length-2})`:''}`,1);return false}
  let res=null;
  if(xmlApi()){try{res=await XMLF.write(xml,own)}catch(e){if(e.name==='AbortError'){toast('Abgebrochen – nichts gespeichert.');return false}toast('Speichern fehlgeschlagen: '+(e.message||e.name),1);return false}}
  else download(own||XMLF.name,xml,'application/xml');
  closeModal();
  setTimeout(()=>openModal('guide',{n:cx.plans.filter(p=>p.cues).length,total:cx.plans.length,name:cx.name,mode:cx.mode,file:res,own,m3u:m3u8(cx)}),250);return true;
}

/* ================= export: Serato ================= */
const sPath=t=>state.source==='usb'?(t.stickPath||'/Volumes/'+state.volName+t.usbRel):t.path;
/* Formate (Crate, database V2, Markers2 in MP3) liegen in src/core/formats/serato.js, ZIP in src/core/formats/zip.js. Dateizugriff über src/platform. */

async function exportSerato(){
  const chosen=$$('#modal .plsel input:checked').map(i=>+i.value);if(!chosen.length){toast('Keine Playlist gewählt',1);return}
  const useSort=$('#srtSort')?.checked,withDb=$('#srtDb')?.checked,mode=$('input[name=smode]:checked')?.value||'over',suffix=($('#sSuffix')?.value||' Edited');
  const cueMode=$('input[name=scue]:checked')?.value||'none';
  const crates=[],groups=new Map(),names=[];
  for(const idx of chosen){const p=state.playlists[idx];const ids=useSort?sortedIds(p.ids):p.ids;const nm=mode==='over'?p.name:p.name+suffix;names.push(nm);
    crates.push({cname:[...p.folder,nm].map(safeName).join('%%'),ids});for(const id of ids){const t=state.tracks.get(id),L=seratoLoc(sPath(t));if(!groups.has(L.vol))groups.set(L.vol,new Map());groups.get(L.vol).set(id,t)}}
  const vols=[...groups.keys()];
  if(cueMode==='none'){ // ZIP like before
    const multi=vols.length>1,files=[];
    for(const c of crates){const byVol=new Map();for(const id of c.ids){const L=seratoLoc(sPath(state.tracks.get(id)));if(!byVol.has(L.vol))byVol.set(L.vol,[]);byVol.get(L.vol).push(L.rel)}for(const[vol,rels]of byVol)files.push({vol,name:`_Serato_/Subcrates/${c.cname}.crate`,data:crateBytes(rels)})}
    if(withDb)for(const[vol,m]of groups)files.push({vol,name:'_Serato_/database V2',data:dbBytes([...m.values()],sPath)});
    const readme=`WAVR – Serato Export (${today()})\n\nCrates: ${names.join(', ')}\n\n`+vols.map(v=>v==='Systemlaufwerk'?`• "${multi?v+'/':''}_Serato_" → in deinen Musik-Ordner (Mac: ~/Music/_Serato_) kopieren.`:`• "${multi?v+'/':''}_Serato_" → ins Hauptverzeichnis von "${v}" kopieren (neben PIONEER und Contents).`).join('\n')+
      `\n\nVorher einen vorhandenen _Serato_-Ordner sichern. ${mode==='over'?'Crates mit gleichem Namen werden ersetzt.':'Bestehende Crates bleiben, die neuen haben den Zusatz "'+suffix.trim()+'".'}${withDb?' Die "database V2" wird ersetzt.':''}\nOhne Cues exportiert.\n`;
    const zf=files.map(f=>({name:(multi?f.vol+'/':'')+f.name,data:f.data}));zf.push({name:'LIESMICH.txt',data:readme});
    download(`WAVR_Serato_${today()}.zip`,zip(zf));closeModal();toast(`${chosen.length} Crates exportiert → ${vols.join(', ')}`);return}
  // with cues: write straight onto the drive (Chrome/Edge)
  if(!hasDirectoryPicker()){toast('Cues schreiben geht nur in Chrome oder Edge am Desktop.',1);return}
  const drives=vols.filter(v=>v!=='Systemlaufwerk');
  if(drives.length!==1){toast(drives.length?'Bitte nur Playlists von einem Laufwerk gleichzeitig wählen.':'Cues schreiben geht nur für Tracks auf einem USB-Stick/externen Laufwerk.',1);return}
  const vol=drives[0];let root;
  try{toast(`Bitte jetzt das Hauptverzeichnis von „${vol}“ wählen und Schreibzugriff erlauben.`);root=await pickDirectory({id:'jailr-serato',mode:'readwrite'})}catch(e){toast('Abgebrochen – nichts wurde geschrieben.');return}
  const tracks=[...groups.get(vol).values()];
  try{await readFileAt(root,seratoLoc(sPath(tracks[0])).rel)}catch(e){toast(`Im gewählten Ordner fehlt „${seratoLoc(sPath(tracks[0])).rel}“. Bitte das Hauptverzeichnis von „${vol}“ wählen.`,1);return}
  closeModal();state.busy=true;renderTop();$('#progress').classList.add('on');
  const relMap=new Map(),rep={ok:0,cues:0,skip:[],err:[]};let done=0;
  for(const t of tracks){if(state.cancel)break;const rel=seratoLoc(sPath(t)).rel;relMap.set(t.id,rel);
    $('#progTxt').textContent=`Serato-Cues ${++done}/${tracks.length}`;$('#progBar').style.width=(done/tracks.length*100)+'%';
    if(!/\.mp3$/i.test(rel)){rep.skip.push(`${t.title}: nur MP3 unterstützt`);continue}
    try{const src=await readFileAt(root,rel);const r=writeSeratoMp3(await src.arrayBuffer(),t);if(!r.count){rep.skip.push(`${t.title}: keine Cues`);continue}
      const tgt=cueMode==='copy'?'_WAVR Serato/'+rel:rel;await writeFileAt(root,tgt,r.bytes);relMap.set(t.id,tgt);rep.ok++;rep.cues+=r.wrote}
    catch(e){rep.err.push(`${t.title}: ${e.name==='NotFoundError'?'Datei nicht auf dem Laufwerk gefunden':e.name==='QuotaExceededError'?'Laufwerk ist voll':e.name==='NotAllowedError'?'Kein Schreibzugriff':e.message||e}`)}
    await sleep(0)}
  try{for(const c of crates)await writeFileAt(root,`_Serato_/Subcrates/${c.cname}.crate`,crateBytes(c.ids.filter(id=>relMap.has(id)).map(id=>relMap.get(id))));
    if(withDb)await writeFileAt(root,'_Serato_/database V2',dbBytes(tracks.map(t=>Object.assign(Object.create(t),{path:'/Volumes/'+vol+'/'+relMap.get(t.id),stickPath:'/Volumes/'+vol+'/'+relMap.get(t.id)})),sPath))}
  catch(e){rep.err.push('Crates: '+(e.message||e))}
  state.busy=false;$('#progress').classList.remove('on');renderTop();
  const log=`WAVR – Serato-Cues (${today()})\nModus: ${cueMode==='copy'?'Kopien in "_WAVR Serato"':'Originaldateien ergänzt'}\n${rep.ok} Dateien mit Cues, ${rep.cues} neue Cues/Loops\n\nÜbersprungen:\n${rep.skip.join('\n')||'–'}\n\nFehler:\n${rep.err.join('\n')||'–'}\n`;
  try{await writeFileAt(root,`_Serato_/WAVR-Log ${today()}.txt`,log)}catch(e){}
  toast(`Serato: ${rep.ok} Dateien mit Cues, ${names.length} Crates geschrieben${rep.err.length?` · ${rep.err.length} Fehler (Log in _Serato_)`:''}`,rep.err.length>0);
}

/* ================= set planner ================= */
const CURVES={warm:{l:'Warm-up',d:'ruhig rein, stetig hoch',p:[1.3,1.5,1.8,2.1,2.5,2.9,3.3,3.6]},peak:{l:'Peak-Time',d:'schnell hoch, oben bleiben',p:[3,3.8,4.4,4.7,4.4,4.9,4.6,4.8]},journey:{l:'Journey',d:'zwei Wellen mit Luft dazwischen',p:[1.8,2.8,3.8,3.1,2.6,3.7,4.8,3.4]},closing:{l:'Closing',d:'von oben sanft raus',p:[4.4,4.5,4,3.5,3,2.5,1.9,1.4]}};
const PLAN={vers:{},on:false,pls:new Set(),ids:[],lock:new Set(),intro:'',outro:'',min:60,play:'full',curve:'journey',pts:null,tol:4,half:false,boost:true,prio:50,all:false,order:'curve',levels:ORDER_PRESETS.hart.p.map(x=>({...x})),sel:null,name:'',hist:[],redo:[],seed:1,drag:null,names:[],open:{v:false,p:false},moreSug:false};
const CN=48;
function curveAt(x){const P=PLAN.pts||CURVES[PLAN.curve].p,f=clamp(x)*(P.length-1),i=Math.min(P.length-2,Math.floor(f));return P[i]+(P[i+1]-P[i])*(f-i)}
function poolIds(){const out=[];const seen=new Set();for(const i of PLAN.pls)for(const id of(i<0?state.order:state.playlists[i]?.ids||[]))if(!seen.has(id)&&state.tracks.has(id)){seen.add(id);out.push(id)}return out}
function eAbs(t){if(t.manual&&t.manual.E)return t.manual.E;if(t.analysis){const s=t.analysis.score,T=[20,...ENERGY_T,90];for(let i=0;i<5;i++)if(s<T[i+1]||i===4)return clamp(i+1+(s-T[i])/(T[i+1]-T[i])-0.5,1,5)}return t.rating?t.rating/51:null}
function planCtx(){ // relative energy 1–5 inside the chosen pool, so a curve always uses the whole range you own
  const ids=[...new Set([...poolIds(),...PLAN.ids])],ts=ids.map(id=>state.tracks.get(id)).filter(Boolean),v=ts.map(eAbs).filter(x=>x!=null).sort((a,b)=>a-b),rel=new Map();
  const below=(e,eq)=>{let a=0,b=v.length;while(a<b){const m=(a+b)>>1;if(v[m]<e||eq&&v[m]===e)a=m+1;else b=m}return a}; // binär: bei 10.000 Tracks sonst 100 Mio. Vergleiche je Ansicht
  for(const t of ts){const e=eAbs(t);if(e==null||v.length<3){rel.set(t.id,e==null?3:e);continue}rel.set(t.id,1+4*((below(e)+below(e,true))/2)/v.length)}
  return{rel,e:id=>rel.get(id)??3}}
function playLen(t){const f={full:1,mid:0.75,fast:0.55}[PLAN.play]||1;let l;if(t.analysis){const c=cueTimes(t);l=Math.max(60,c.G-c.A)}else l=Math.max(60,(t.dur||240)-40);return Math.min(Math.max(60,l*f),t.dur||l)}
// Eigene Bewertung und Notiz einer Kombination A→B (S.pairs, gilt in jedem Set). for-in bricht beim ersten Schlüssel ab: ohne Einträge kostet das nichts.
const pairKey=(a,b)=>mKey(a)+'>'+mKey(b),pairOf=(a,b)=>{for(const _ in S.pairs)return S.pairs[pairKey(a,b)]};
function setPair(a,b,patch){const k=pairKey(a,b),o={r:0,n:'',...S.pairs[k],...patch};S.pairs={...S.pairs};if(!o.r&&!o.n)delete S.pairs[k];else S.pairs[k]={r:o.r,n:o.n};saveS()}
function trans(a,b,cx,want){ // a→b: score 0–100, reason, warnings
  const k=keyRel(a.key,b.key,PLAN.boost),p=bpmRel(a.bpm,b.bpm,PLAN),ea=cx.e(a.id),eb=cx.e(b.id),artist=!!a.artist&&a.artist===b.artist,pr=pairOf(a,b),rt=pr?pr.r:0;
  const s=scorer(PLAN)(keyIx(a.key),keyIx(b.key),a.bpm,b.bpm,ea,eb,want??null,artist,rt)%1000;
  const sa=stars0(a),sb=stars0(b),ds=sa!=null&&sb!=null?sb-sa:null,warn=[];if(k.clash)warn.push('Key-Clash');if(p.jump)warn.push('BPM-Sprung');if(k.k==='?')warn.push('Key fehlt');if(rt<0)warn.push('Von dir abgelehnt');
  const why=`${k.t}${k.boost&&PLAN.boost?' (Boost)':''}, ${p.t}${ds==null?'':ds===0?', Energie gleich':`, Energie ${ds>0?'+':'−'}${Math.abs(ds)}`}${artist?', gleicher Artist':''}${rt>0?', von dir gemocht':''}`;
  return{s,why,warn,k,p,de:eb-ea,rt,note:pr?pr.n:''}}
const stars0=t=>t.manual&&t.manual.E?t.manual.E:t.analysis?autoStars(t):t.rating?Math.round(t.rating/51):null;
/* Vorschlag und Mehrfach-Sortierung rechnen in src/core/plan (ohne DOM, mit Tests). Hier werden nur Tracks und Einstellungen übergeben. */
const sorting=()=>PLAN.order==='sort';
const ordItem=t=>({id:t.id,genre:t.genre,key:t.key,bpm:t.bpm||null,energy:eAbs(t),title:t.title});
const curLevels=()=>okLevels(PLAN.levels)||ORDER_PRESETS.hart.p;
const presetOf=l=>Object.keys(ORDER_PRESETS).find(k=>JSON.stringify(ORDER_PRESETS[k].p)===JSON.stringify(l));
/** IDs nach den gewählten Ebenen ordnen. Fixierte Tracks behalten ihren Platz, erster und letzter Track stehen außen. */
function orderIds(ids,lockAt=new Map()){const has=new Set(ids),lk=new Map([...lockAt].filter(([,id])=>has.has(id)&&id!==PLAN.intro&&id!==PLAN.outro));if(has.has(PLAN.intro))lk.set(0,PLAN.intro);if(has.has(PLAN.outro)&&PLAN.outro!==PLAN.intro)lk.set(ids.length-1,PLAN.outro);
  return orderTracks(ids.map(id=>ordItem(state.tracks.get(id))),curLevels(),{half:PLAN.half,locked:lk})}
function buildSet(){
  const pl0=poolIds(),pool=pl0.length?pl0:PLAN.ids,cx=planCtx();if(pool.length<2){toast('Wähle oben mindestens eine Playlist mit Tracks.',1);return}
  const lockAt=new Map();PLAN.ids.forEach((id,i)=>{if(PLAN.lock.has(id))lockAt.set(i,id)});const has=id=>state.tracks.has(id)?id:null;
  const avail=[...new Set([...pool,...lockAt.values(),...[PLAN.intro,PLAN.outro].filter(has)])];let ids=avail,rated=false;for(const _ in S.pairs){rated=true;break}
  if(!(PLAN.all&&sorting()))ids=pickSet(avail.map(id=>{const t=state.tracks.get(id);return{id,key:t.key,bpm:t.bpm,artist:t.artist,e:cx.e(id),len:playLen(t)}}),{total:PLAN.min*60,all:PLAN.all,locks:lockAt,intro:has(PLAN.intro),outro:has(PLAN.outro),seed:PLAN.seed,curve:curveAt,opt:PLAN,rate:rated?(a,b)=>pairOf(state.tracks.get(a),state.tracks.get(b))?.r||0:null});
  if(sorting())ids=orderIds(ids,lockAt);
  planDo(()=>{PLAN.ids=ids;PLAN.lock=new Set([...PLAN.lock].filter(id=>ids.includes(id)));PLAN.sel=null});
}
/** Reihenfolge des fertigen Sets neu rechnen, wenn sich die Ebenen ändern. Ohne Set nur merken. */
function setLevels(l,order='sort'){const lv=okLevels(l)||ORDER_PRESETS.hart.p.map(x=>({...x}));planDo(()=>{PLAN.levels=lv;PLAN.order=order;if(order==='sort'&&PLAN.ids.length>1){const lk=new Map();PLAN.ids.forEach((id,i)=>{if(PLAN.lock.has(id))lk.set(i,id)});PLAN.ids=orderIds(PLAN.ids,lk)}})}
/** Ein Klick aus der Trackliste: alle Tracks der offenen Playlist ins Set, sortiert nach den zuletzt gewählten Ebenen. */
/** Das Set als Liste in der Track-Ansicht: Set-Reihenfolge, ohne Filter. id = Track, der gleich offen ist. */
function setListView(){state.sort=[{k:'idx',d:1}];state.filter='all';state.warnK=null;state.q='';$('#q').value=''}
/** Klick auf die Cue-Felder A–H einer Zeile: „Cues setzen“ öffnen, das angeklickte Feld ist gewählt. Ändert und spielt nichts. */
function openCues(id,k){const t=state.tracks.get(id);if(!t||!t.analysis)return;if(state.focus!==id)stop();state.focus=id;state.anchor=id;state.sel=new Set([id]);if(k&&TL.sel!==k){TL.want=null;TL.sel=k}TL.edit=true;renderDetail();updateSel()}
function openSetList(id){if(!PLAN.ids.length)return;setView('prep');state.smart=-1;state.cur=SETL;setListView();const f=PLAN.ids.includes(id)?id:PLAN.ids[0];stop();state.focus=f;state.anchor=f;state.sel=new Set([f]);TL.edit=true;renderAll();scrollToId(f)}
/** Streifen über der Welle: Track davor und danach im Set, was der Übergang bedeutet, zum Anhören und Weiterspringen. */
function renderSetCtx(t){const el=$('#dSet'),i=state.cur===SETL&&t?PLAN.ids.indexOf(t.id):-1;el.hidden=i<0;if(i<0){el.innerHTML='';return}
  const cx=planCtx(),P=state.tracks.get(PLAN.ids[i-1]),N=state.tracks.get(PLAN.ids[i+1]),len=(x,a,b)=>{const c=x.analysis&&computeCues(x);return c&&c[a]!=null&&c[b]!=null?`${LBL[a]} → ${LBL[b]}: ${num(c[b]-c[a],(c[b]-c[a])%1?2:0)} Takte`:''};
  const card=(x,w)=>x?`<button class="sctx" data-go="${esc(x.id)}" title="${esc(x.title)} öffnen"><small>${w<0?'Davor':'Danach'} · Nr. ${i+w+1}</small><b>${esc(x.title)}</b><span>${[x.cam,x.bpm?x.bpm.toFixed(1):'',w<0?len(x,'F','G'):len(x,'A','B')].filter(Boolean).join(' · ')}</span></button>`:`<div class="sctx none"><small>${w<0?'Davor':'Danach'}</small><span>${w<0?'Das Set beginnt hier':'Das Set endet hier'}</span></div>`;
  const tr=(a,b,j)=>{if(!a||!b)return'';const x=trans(a,b,cx,null),on=MIX.i===j&&MIX.st!=='stop';return`<div class="sctr"><button class="btn sm ${on?'on':''}" data-hear="${j}" aria-label="Übergang anhören" title="Übergang mit deinen Cues anhören: ${esc(x.why)}"><svg class="hi" viewBox="0 0 24 24">${on?ICO_STOP:ICO_PLAY}</svg></button><span>${esc(x.why.replace(/, /g,' · '))}</span>${x.warn.map(w=>`<span class="flag">${w}</span>`).join('')}</div>`};
  el.innerHTML=card(P,-1)+tr(P,t,i)+`<div class="scnow"><b>${i+1}</b><small>von ${PLAN.ids.length}</small></div>`+tr(t,N,i+1)+card(N,1)}
function setFromList(){const ids=listIds().filter(id=>state.tracks.has(id));if(ids.length<2){toast('Diese Playlist hat zu wenig Tracks.',1);return}
  const old=PLAN.ids.length,snap=planSnap(true),pl=state.cur>=0&&state.smart<0?state.playlists[state.cur]:null;
  PLAN.pls=new Set(state.smart>=0?[]:[state.cur]);PLAN.lock.clear();PLAN.intro=PLAN.outro='';PLAN.all=true;PLAN.order='sort';PLAN.sel=null;PLAN.name=pl?pl.name+' Set':state.smart>=0&&S.smart[state.smart]?S.smart[state.smart].n+' Set':'';
  PLAN.hist.push(snap);PLAN.redo.length=0;PLAN.ids=orderIds([...new Set(ids)]);planSave();setView('plan');if($('#pScroll'))$('#pScroll').scrollTop=0;toast(old?`Alle ${PLAN.ids.length} Tracks sind im Set. Dein voriges Set holst du mit Rückgängig zurück.`:`Alle ${PLAN.ids.length} Tracks sind im Set.`)}
/* ---- plan state: undo, storage ---- */
/* full: auch Name, Playlists und „Alle“ merken (nur „Set aus Playlist“). Sonst würde Rückgängig einen später vergebenen Namen zurückdrehen. */
const planSnap=full=>JSON.stringify({ids:PLAN.ids,lock:[...PLAN.lock],pts:PLAN.pts,curve:PLAN.curve,intro:PLAN.intro,outro:PLAN.outro,order:PLAN.order,levels:PLAN.levels,...(full?{src:{all:PLAN.all,name:PLAN.name,pls:[...PLAN.pls]}}:{})});
function planDo(fn){PLAN.hist.push(planSnap());PLAN.redo.length=0;if(PLAN.hist.length>100)PLAN.hist.shift();fn();planSave();renderPlan()}
function planStep(a,b){const s=a.pop();if(!s){toast('Nichts mehr');return}const o=JSON.parse(s);b.push(planSnap(!!o.src));PLAN.ids=o.ids.filter(id=>state.tracks.has(id));PLAN.lock=new Set(o.lock);PLAN.pts=o.pts;PLAN.curve=o.curve;PLAN.intro=o.intro;PLAN.outro=o.outro;PLAN.order=o.order;PLAN.levels=o.levels;if(o.src){PLAN.all=o.src.all;PLAN.name=o.src.name;PLAN.pls=new Set(o.src.pls)}planSave();renderPlan()}
const planData=()=>({v:1,name:PLAN.name,tracks:PLAN.ids.map(id=>mKey(state.tracks.get(id))),lock:[...PLAN.lock].filter(id=>state.tracks.has(id)).map(id=>mKey(state.tracks.get(id))),intro:state.tracks.has(PLAN.intro)?mKey(state.tracks.get(PLAN.intro)):'',outro:state.tracks.has(PLAN.outro)?mKey(state.tracks.get(PLAN.outro)):'',min:PLAN.min,play:PLAN.play,curve:PLAN.curve,pts:PLAN.pts,tol:PLAN.tol,half:PLAN.half,boost:PLAN.boost,prio:PLAN.prio,all:PLAN.all,order:PLAN.order,levels:PLAN.levels,pls:[...PLAN.pls].map(i=>i<0?'*':[...state.playlists[i].folder,state.playlists[i].name].join('/'))});
let planT=0;function planSave(){clearTimeout(planT);planT=setTimeout(()=>{if(state.source)IDB.put('sets','__cur',planData())},300)}
function planApply(d){const by=new Map();for(const t of state.tracks.values())if(!by.has(mKey(t)))by.set(mKey(t),t.id);const m=k=>by.get(k);
  PLAN.ids=[...new Set(d.tracks.map(m).filter(Boolean))];PLAN.lock=new Set((d.lock||[]).map(m).filter(Boolean));PLAN.intro=m(d.intro)||'';PLAN.outro=m(d.outro)||'';
  for(const k of['name','min','play','curve','pts','tol','half','boost','prio','all'])if(d[k]!=null||k==='pts')PLAN[k]=d[k]??null;if(!CURVES[PLAN.curve])PLAN.curve='journey';PLAN.order=d.order==='sort'?'sort':'curve';PLAN.levels=okLevels(d.levels)||ORDER_PRESETS.hart.p.map(x=>({...x}));
  PLAN.pls=new Set((d.pls||[]).map(n=>n==='*'?-1:state.playlists.findIndex(p=>[...p.folder,p.name].join('/')===n)).filter(i=>i>=-1&&(i===-1||state.playlists[i])));PLAN.sel=null;return d.tracks.length-PLAN.ids.length}
// Set-Versionen: Speichern unter einem vorhandenen Namen legt den alten Stand in d.vers ab (neueste zuerst, höchstens SET_VERS).
const SET_VERS=5,verAts=d=>(d&&Array.isArray(d.vers)?d.vers:[]).map(v=>v.at||0);
function withVersion(d,old){d.at=Date.now();if(!old||!Array.isArray(old.tracks))return d;const{vers,...prev}=old,same=JSON.stringify(prev.tracks)===JSON.stringify(d.tracks)&&JSON.stringify(prev.lock||[])===JSON.stringify(d.lock);d.vers=same?(vers||[]):[prev,...(vers||[])].slice(0,SET_VERS);return d}
/* Andere XML geladen (z. B. die nächste Wiedergabeliste): Das offene Set hat Tracks, die hier fehlen. Bevor es überschrieben wird, unter „gespeicherte Sets“ ablegen. */
async function planKeep(d){if(!d||!Array.isArray(d.tracks)||d.tracks.length<2)return;const all=await IDB.all('sets'),k=JSON.stringify(d.tracks);
  if(![...all].some(([n,x])=>n!=='__cur'&&x&&JSON.stringify(x.tracks)===k)){const n=(d.name||'').trim()||`Set ${today()}`;await IDB.put('sets',n,withVersion({...d,name:n},all.get(n)));setTimeout(()=>toast(`Dein Set „${n}“ gehört zu einer anderen Library und ist gespeichert (Set-Planer → Mehr Optionen).`),50)}
  if(!PLAN.ids.length){PLAN.name='';PLAN.lock.clear();PLAN.intro=PLAN.outro=''}}
async function planLoad(){PLAN.ids=[];PLAN.lock.clear();PLAN.pls.clear();PLAN.hist.length=0;PLAN.redo.length=0;PLAN.intro=PLAN.outro='';const d=await IDB.get('sets','__cur');if(d&&planApply(d))await planKeep(d);const all=await IDB.all('sets');PLAN.names=[...all.keys()].filter(k=>k!=='__cur');PLAN.vers={};for(const n of PLAN.names)PLAN.vers[n]=verAts(all.get(n));if(PLAN.on)renderPlan()}
let WANT=null; // Ansicht, die nach dem Laden der Tracks geöffnet wird
/* ---- Modi (22.12.2026): Prep (Tracks + Set-Planer), Performance (Decks), Export, Master. Jeder Modus steht für sich. ---- */
let PREPV='prep'; // zuletzt offener Reiter in Prep
const EXP={on:false,scope:'pl'}; // Export-Seite: Playlist/Auswahl oder Set
const modeOf=v=>v==='plan'||v==='prep'?'prep':v;
try{const m=localStorage.getItem('wavr-mode');if(['plan','decks','export','master'].includes(m))WANT=m}catch(e){}
const setScope=()=>PLAN.ids.length>0&&(PLAN.on||EXP.on&&EXP.scope==='set');
const EXI={xml:'<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>',serato:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>',stick:'<rect x="7" y="2" width="10" height="7" rx="1"/><path d="M5 9h14v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/>',active:'<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>',share:'<path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8"/>',csv:'<path d="M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'};
function exCard(x,ico,t,d,tag){return`<button class="excard" data-x="${x}"><svg class="i" viewBox="0 0 24 24">${EXI[ico]}</svg><b>${t}${tag?`<span class="tag">${tag}</span>`:''}</b><small>${d}</small></button>`}
function renderExp(){const el=$('#expv');if(!EXP.on)return;const set=PLAN.ids.length>0;if(!set)EXP.scope='pl';const isSet=EXP.scope==='set';
  const plName=state.smart>=0&&S.smart[state.smart]?S.smart[state.smart].n:state.cur>=0&&state.playlists[state.cur]?state.playlists[state.cur].name:state.cur===SETL?planName():'Collection',sel=state.sel.size>1?state.view.filter(id=>state.sel.has(id)).length:0,nPl=listIds().length;
  const scope=`<div class="exscope" role="radiogroup" aria-label="Was exportieren?"><button role="radio" data-scope="pl" class="${isSet?'':'on'}" aria-checked="${!isSet}"><b>Playlist: ${esc(plName)}</b><small>${sel?`${sel} markierte Tracks`:`${nPl} Tracks`} · andere Playlist: hier tippen oder links wählen</small></button><button role="radio" data-scope="set" class="${isSet?'on':''}" aria-checked="${isSet}" ${set?'':'disabled'}><b>Set: ${set?esc(planName()):'noch keins'}</b><small>${set?`${PLAN.ids.length} Tracks in Reihenfolge`:'Im Prep-Modus unter „Set-Planer“ bauen'}</small></button></div>`;
  const rb=exCard('xml','xml','rekordbox XML',isSet?'Set als Playlist, dazu Cues, Rating und Energie zurück nach rekordbox':'Cues, Rating und Energie zurück nach rekordbox');
  const st=isSet?exCard('setstick','stick','Set auf den Stick','Neue Playlist direkt in die Stick-Library, für CDJs ohne Laptop','Beta'):exCard('stick','stick','Cues direkt auf den Stick','Für CDJs ohne Laptop, mit Sicherung und Rücklesen','Beta')+exCard('active','active','Active Loops auf dem Stick','Emergency Loops scharf schalten, nach dem Export aus rekordbox','Beta');
  el.innerHTML=`<div class="pmain"><div class="ptop"><h2>Export</h2><p class="sub">Was soll raus, und wohin? Vor jedem Schreiben siehst du eine Vorschau, auf den Stick kommt vorher eine Sicherung.</p>${scope}</div><div class="pwrap"><div class="exgrp">rekordbox</div><div class="excards">${rb}</div><div class="exgrp">USB-Stick</div><div class="excards">${st}</div><div class="exgrp">Serato</div><div class="excards">${exCard('serato','serato','Serato',isSet?'Set als Crate, auf Wunsch Cues direkt auf den Stick':'Crates und auf Wunsch Cues direkt auf den Stick')}</div><div class="exgrp">Weitergeben</div><div class="excards">${exCard('share','share','Teilen',(isSet?'Set':'Playlist')+' als Link, ohne Musik')+exCard('csv','csv','Problemliste (CSV)','Alle Tracks mit Fehlern, Warnungen und Hinweisen')}</div></div></div>`}
function doExport(x){const isSet=setScope();
  if(x==='csv')exportCsv();else if(x==='share')openModal('share');else if(x==='active')openModal('activeintro');else if(x==='stick')openModal('stickintro');else if(x==='setstick')stickSet();
  else if(x==='xml')isSet?openModal('planxml'):openModal('xml');else if(x==='serato')isSet?planSerato():openModal('serato')}
function setView(v){if(MIX.st!=='stop')MIX.stop();const on=v==='plan',sm=v==='master',dk=v==='decks',ex=v==='export';if((on||dk||ex)&&!state.source){openModal('needsrc',{v});WANT=v;return}if(dk||ex)stop();if(v==='prep'||on)PREPV=v;if(ex&&!EXP.on)EXP.scope=(PLAN.on||state.cur===SETL)&&PLAN.ids.length?'set':'pl';EXP.on=ex;const md=modeOf(v);for(const k of['prep','decks','export','master'])document.body.classList.toggle('mode-'+k,md===k);document.body.classList.toggle('exporting',ex);try{localStorage.setItem('wavr-mode',v)}catch(e){}for(const b of $$('#prepSw button')){const x=b.dataset.view===v;b.classList.toggle('on',x);b.setAttribute('aria-pressed',x)}document.body.classList.toggle('decking',dk);$('#decks').hidden=!dk;showDecks(dk);if(SM.on!==sm){stop();SM.quiet()}PLAN.on=on;SM.on=sm;document.body.classList.toggle('planning',on||sm||ex);document.body.classList.toggle('mastering',sm);for(const b of $$('#viewSw button')){const x=b.dataset.mode===md;b.classList.toggle('on',x);b.setAttribute('aria-pressed',x)}
  $('#plan').hidden=!on;$('#master').hidden=!sm;$('#expv').hidden=!ex;$('#main').hidden=on||sm||dk||ex;$('#bar').hidden=on||sm||dk||ex;if(ex){state.focus=null;$('#detail').classList.add('hidden');renderExp();renderTop();renderPlayer();return}if(dk){state.focus=null;$('#detail').classList.add('hidden');renderTop();renderPlayer();return}
  if(on){if(!PLAN.pls.size&&!PLAN.ids.length)PLAN.pls.add(state.cur===SETL?-1:state.cur);state.focus=null;$('#detail').classList.add('hidden');renderPlan()}
  else if(sm){state.focus=null;$('#detail').classList.add('hidden');renderSm();}
  else renderAll();renderTop();renderPlayer()}
/* ---- view ---- */
const hms=s=>{s=Math.round(s/60);return s>=60?`${Math.floor(s/60)} h ${String(s%60).padStart(2,'0')} min`:`${s} min`};
const scCls=s=>s>=80?'ok':s>=60?'mid':'bad';
function planTimes(){let t=0;return PLAN.ids.map(id=>{const L=playLen(state.tracks.get(id)),o={s:t,L};t+=L;return o})}
function renderPlan(){
  const el=$('#plan');if(!PLAN.on)return;PLAN.ids=PLAN.ids.filter(id=>state.tracks.has(id));if(MIX.i!=null&&(MIX.i>=PLAN.ids.length||MIX.pk&&MIX.pk!==MIX.key(MIX.i))){MIX.stop();MIX.i=null}MIX.pk=MIX.i!=null?MIX.key(MIX.i):null;
  const pool=poolIds(),cx=planCtx(),T=planTimes(),tot=T.reduce((x,y)=>x+y.L,0),ts=PLAN.ids.map(id=>state.tracks.get(id)),tr=ts.slice(1).map((t,i)=>trans(ts[i],t,cx,sorting()?null:planWant(T,i+1,PLAN.all?tot:Math.max(tot,PLAN.min*60))));
  const avg=tr.length?Math.round(tr.reduce((x,y)=>x+y.s,0)/tr.length):0,warns=tr.reduce((n,x)=>n+x.warn.length,0),noA=pool.filter(id=>{const t=state.tracks.get(id);return!t.analysis&&t.file&&t.tempos.length}).length;
  const opt=(id,label)=>`<option value="">${label}</option>`+[...new Set([...pool,...(id?[id]:[])])].map(x=>state.tracks.get(x)).sort((a,b)=>a.title.localeCompare(b.title)).map(t=>`<option value="${esc(t.id)}" ${t.id===id?'selected':''}>${esc(t.title)}${t.cam?` · ${t.cam}`:''}</option>`).join('');
  const names=[...PLAN.pls].map(i=>i<0?'Collection':state.playlists[i]?.name).filter(Boolean),src=!names.length?'Playlist wählen':names.length<=2?names.join(' + '):`${names.length} Playlists`;
  const extra=[PLAN.intro,PLAN.outro,PLAN.half,PLAN.play!=='full',PLAN.tol!==4,PLAN.prio!==50,!PLAN.boost].filter(Boolean).length;
  const keep=$('#pScroll')?.scrollTop||0;
  el.innerHTML=`<div class="pmain" id="pScroll"><div class="ptop">
   ${ts.length?`<div class="phead"><input class="pname" id="pName" value="${esc(PLAN.name)}" placeholder="Name des Sets" aria-label="Name des Sets"><span class="pstat">${ts.length} Tracks · ${hms(tot)} · <b class="${scCls(avg)}t">Übergänge ${avg}</b>${warns?` · <span class="flag">${warns} Warnung${warns>1?'en':''}</span>`:''}</span>
     <span class="pacts"><button class="btn sm" data-p="cues" title="Tracks in Set-Reihenfolge öffnen und Cues setzen, mit dem Track davor und danach im Blick">Cues setzen</button>${ts.length>1?'<button class="btn sm" id="pAllHear" data-p="hear"><svg class="hi" viewBox="0 0 24 24">'+ICO_PLAY+'</svg><span>'+(MIX.all&&MIX.st!=='stop'?'Stopp':'Übergänge anhören')+'</span></button>':''}<button class="btn sm ghost icon" data-p="undo" ${PLAN.hist.length?'':'disabled'} title="Rückgängig (⌘Z)" aria-label="Rückgängig"><svg class="i" viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button><span class="menu-wrap"><button class="btn sm ghost icon" data-menu="pMenu" aria-label="Mehr" title="Mehr">⋯</button><span class="menu" id="pMenu"><button data-p="shuffle" ${PLAN.all&&sorting()?'disabled':''}><div>Andere Variante<small>${PLAN.all&&sorting()?'Beim Sortieren gibt es nur eine':'Fixierte Tracks bleiben'}</small></div></button><button data-p="redo" ${PLAN.redo.length?'':'disabled'}><div>Wiederholen</div></button><button data-p="save"><div>Set speichern</div></button><button data-p="clear"><div>Set leeren</div></button></span></span>
     <span class="menu-wrap"><button class="btn sm" data-menu="pEx">Exportieren</button><span class="menu" id="pEx"><button data-p="xml"><div>rekordbox-Playlist<small>In genau dieser Reihenfolge</small></div></button><button data-p="serato"><div>Serato-Crate</div></button><button data-p="share"><div>Teilen<small>Als Link, ohne Musik</small></div></button><button data-p="stick"><div>Auf den Stick<small>Beta: als Playlist in die export.pdb</small></div></button></span></span></span></div>`:`<div class="phead"><span class="pname pnone">Set-Planer</span><span class="pstat">noch kein Set</span></div>`}
   <div class="pset">
    <details class="pdrop" data-d="p" ${PLAN.open.p?'open':''}><summary class="btn">${esc(src)}</summary><div class="ppop">${[[-1,'Collection',state.order.length],...state.playlists.map((p,i)=>[i,p.name,p.ids.length])].filter(x=>x[2]).map(([i,n,c])=>`<label class="pchk"><input type="checkbox" data-pl1="${i}" ${PLAN.pls.has(i)?'checked':''}> ${esc(n)} <small>${c}</small></label>`).join('')}</div></details>
    <div class="seg" role="group" aria-label="Wie viele Tracks?"><button data-pm="all" class="${PLAN.all?'on':''}" aria-pressed="${PLAN.all}" title="Jeder Track kommt ins Set, egal wie lang es wird">Alle ${pool.length||ts.length||''} Tracks</button><button data-pm="time" class="${PLAN.all?'':'on'}" aria-pressed="${!PLAN.all}" title="WAVR wählt passende Tracks für eine feste Dauer">Nach Zeit</button></div>
    ${PLAN.all?'':`<span class="pin"><input type="number" class="inp" id="pMin" min="10" max="480" step="5" value="${PLAN.min}" aria-label="Ziel-Dauer in Minuten"> min</span>`}
    <div class="seg" role="group" aria-label="Reihenfolge"><button data-po="curve" class="${sorting()?'':'on'}" aria-pressed="${!sorting()}" title="Reihenfolge folgt einer Energiekurve">Kurve</button><button data-po="sort" class="${sorting()?'on':''}" aria-pressed="${sorting()}" title="Reihenfolge nach Genre, Tonart, BPM und Energie, in deiner Rangfolge">Sortieren</button></div>
    ${sorting()?'':`<div class="pcurves" role="group" aria-label="Energiekurve">${Object.entries(CURVES).map(([k,c])=>`<button data-cv="${k}" class="${!PLAN.pts&&PLAN.curve===k?'on':''}" title="${c.l}: ${c.d}"><svg viewBox="0 0 70 26" aria-hidden="true"><polyline points="${c.p.map((v,i)=>`${i*10},${24-(v-1)*5.5}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>${c.l}</button>`).join('')}<button class="${PLAN.pts?'on':''}" data-cv="free" title="Selbst zeichnen"><svg viewBox="0 0 70 26" aria-hidden="true"><path d="M2 20c10-16 20 8 30-6s20-14 36-2" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>Frei</button></div>`}
    <button class="btn primary" data-p="build"${PLAN.all&&ts.length?' title="Nimmt wieder alle Tracks der gewählten Playlists, auch von Hand entfernte. Fixierte bleiben an ihrem Platz."':''}>${PLAN.all&&sorting()?ts.length?'Neu sortieren':'Set sortieren':ts.length?'Neu vorschlagen':'Set vorschlagen'}</button>
   </div>
   ${sorting()?levelsHtml():''}
   <details class="pmore" data-d="v" ${PLAN.open.v?'open':''}><summary>Mehr Optionen${extra?` (${extra} geändert)`:''}</summary><div class="pform">
    <div class="pgrid"><label>Erster Track<select class="inp" id="pIntro">${opt(PLAN.intro,'automatisch')}</select></label><label>Letzter Track<select class="inp" id="pOutro">${opt(PLAN.outro,'automatisch')}</select></label><label>Spielweise<select class="inp" id="pPlay"><option value="full" ${PLAN.play==='full'?'selected':''}>Ganze Tracks</option><option value="mid" ${PLAN.play==='mid'?'selected':''}>Kompakt (75 %)</option><option value="fast" ${PLAN.play==='fast'?'selected':''}>Schnell (55 %)</option></select></label></div>
    <div class="pgrid"><label class="prg">BPM-Toleranz <b id="pTolV">±${PLAN.tol}</b><input type="range" id="pTol" min="1" max="12" step="1" value="${PLAN.tol}"></label><label class="prg"><span>Key</span><input type="range" id="pPrio" min="0" max="100" step="10" value="${PLAN.prio}" aria-label="Key oder Tempo wichtiger"><span>Tempo</span></label></div>
    <div class="pgrid"><label class="pchk"><input type="checkbox" id="pBoost" ${PLAN.boost?'checked':''}> Energy Boost (+2 / +7)</label><label class="pchk"><input type="checkbox" id="pHalf" ${PLAN.half?'checked':''}> Half/Double Time</label></div>
    <div class="psets">${PLAN.names.map(n=>`<span class="psaved"><button class="lnk" data-load="${esc(n)}">${esc(n)}</button>${(PLAN.vers[n]||[]).length?`<select class="inp psv" data-ver="${esc(n)}" aria-label="Ältere Version von ${esc(n)} laden"><option value="">${PLAN.vers[n].length} ältere</option>${PLAN.vers[n].map((at,j)=>`<option value="${j}">${at?new Date(at).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'Version '+(j+1)}</option>`).join('')}</select>`:''}<button class="lnk" data-del="${esc(n)}" aria-label="${esc(n)} löschen">×</button></span>`).join('')}</div></div></details>
   ${noA?`<div class="pnote">${noA} von ${pool.length} Tracks sind nicht analysiert. <button class="lnk" data-p="analyze">Analysieren</button></div>`:''}
   </div><div class="pwrap">
   ${ts.length?`<div class="psec">${sorting()?'Verlauf':'Energiekurve'}</div><canvas id="pCv" class="${PLAN.pts&&!sorting()?'draw':''}" aria-label="${sorting()?'Energie und Tempo über das Set':'Energiekurve und Tracks'}"></canvas>${sorting()?statHtml(ts):''}${PLAN.pts&&!sorting()?'<div class="pnote">Linie im Diagramm ziehen, um die Kurve zu zeichnen.</div>':''}
   <div class="psec">Reihenfolge</div><div class="plist" id="pList" role="list">${ts.map((t,i)=>(i?trHtml(tr[i-1],i):'')+piHtml(t,i,T[i],cx)+(PLAN.sel===t.id?sugHtml(cx,T,tot):'')).join('')}</div>`
   :sorting()?`<div class="pempty">Oben die Playlist wählen und festlegen, was zuerst zählt. Dann <b>${PLAN.all?'Set sortieren':'Set vorschlagen'}</b>. Danach von Hand umsortieren, fixieren, tauschen.</div>`:`<canvas id="pCv" class="${PLAN.pts?'draw':''}" aria-label="Energiekurve"></canvas><div class="pempty">Playlist und Dauer wählen, Kurve antippen, <b>Set vorschlagen</b>. Danach umsortieren, fixieren, tauschen.</div>`}
  </div></div>`;
  {const sg=PLAN.ids.length+'|'+PLAN.name;if(PLAN.sideSig!==sg){PLAN.sideSig=sg;if(!PLAN.ids.length&&state.cur===SETL)state.cur=-1;renderSide()}}
  ambient(state.tracks.get(PLAN.sel)||ts[0]);$('#pScroll').scrollTop=keep;drawCurve();bindCurve();pumpArt();renderPlayer();MIX.draw();
}
/* Ebenen der Sortierung: oben zählt am meisten. Ziehen geht auch mit den Pfeilen, damit es am Handy und mit der Tastatur klappt. */
function levelsHtml(){const l=curLevels(),cur=presetOf(l),used=new Set(l.map(x=>x.k)),rest=Object.keys(LEVELS).filter(k=>!used.has(k));
  const unit=(k,n)=>k==='bpm'?n?`${n}er-Schritte`:'genau':`${n} Stufen`;
  return`<div class="plev"><div class="vmp" role="group" aria-label="Vorlagen">${Object.entries(ORDER_PRESETS).map(([k,p])=>`<button class="pchip ${cur===k?'on':''}" data-op="${k}" aria-pressed="${cur===k}" title="${esc(p.d)}">${p.l}</button>`).join('')}${cur?'':'<span class="pnote">Eigene Reihenfolge</span>'}</div>
  <ol class="plvs" aria-label="Rangfolge der Sortierung">${l.map((x,i)=>{const L=LEVELS[x.k];return`<li class="plv"><span class="lv">${i+1}</span><b title="${esc(L.d)}">${L.l}</b>${L.noDir?'':`<button class="dir" data-ld="${i}" aria-label="${L.l}: Richtung umkehren" title="${x.d>0?'steigend':'fallend'}">${x.d>0?'↑':'↓'}</button>`}${L.steps?`<select data-ls="${i}" aria-label="${L.l}: Schrittweite" title="Gröber heißt: die nächste Ebene hat mehr Spielraum">${L.steps.map(n=>`<option value="${n}" ${n===x.step?'selected':''}>${unit(x.k,n)}</option>`).join('')}</select>`:''}<button class="mv" data-lu="${i}" ${i?'':'disabled'} aria-label="${L.l} wichtiger" title="Wichtiger">◂</button><button class="mv" data-ln="${i}" ${i<l.length-1?'':'disabled'} aria-label="${L.l} weniger wichtig" title="Weniger wichtig">▸</button><button class="x" data-lx="${i}" ${l.length>1?'':'disabled'} aria-label="${L.l} entfernen">×</button></li>`}).join('')}${rest.length?`<li><select class="add" id="pLvAdd" aria-label="Ebene hinzufügen"><option value="">+ Ebene</option>${rest.map(k=>`<option value="${k}">${LEVELS[k].l}</option>`).join('')}</select></li>`:''}</ol>
  <div class="pnote">${esc(cur?ORDER_PRESETS[cur].d:l.length>1?`Erst zählt ${LEVELS[l[0].k].l}, darin ${l.slice(1).map(x=>LEVELS[x.k].l).join(', dann ')}.`:`Nur ${LEVELS[l[0].k].l} zählt.`)}</div></div>`}
function levelClick(e){const q=k=>{const b=e.target.closest(`[data-${k}]`);return b&&!b.disabled?b.getAttribute('data-'+k):null},l=curLevels().map(x=>({...x}));let v;
  if((v=q('op'))!=null)setLevels(ORDER_PRESETS[v].p);else if((v=q('ld'))!=null){l[v].d*=-1;setLevels(l)}else if((v=q('lx'))!=null){l.splice(v,1);setLevels(l)}
  else if((v=q('lu'))!=null){v=+v;[l[v-1],l[v]]=[l[v],l[v-1]];setLevels(l)}else if((v=q('ln'))!=null){v=+v;[l[v],l[v+1]]=[l[v+1],l[v]];setLevels(l)}else return false;return true}
/** Was die Sortierung wirklich gebracht hat, in Zahlen aus der aktuellen Reihenfolge. */
function statHtml(ts){const s=orderStats(ts.map(t=>({genre:t.genre,key:t.key,bpm:t.bpm||null,energy:stars0(t)}))),n=x=>String(r1(x)).replace('.',','),o=[];
  if(s.bpm)o.push(`BPM ${n(s.bpm[0])} → ${n(s.bpm[1])}${s.bpmBack>=0.5?`, zwischendurch höchstens ${n(s.bpmBack)} zurück`:', nie zurück'}`);if(s.energy)o.push(`Energie ${s.energy[0]} → ${s.energy[1]}${s.energyBack?`, höchstens ${s.energyBack} zurück`:''}`);
  if(s.keyAll)o.push(`Tonart passt bei ${s.keyOk} von ${s.keyAll} Übergängen`);o.push(s.genres?`${s.genres} Genrewechsel`:'ein Genre');
  const miss=[[s.noEnergy,'ohne Energie'],[s.noGenre,'ohne Genre'],[s.noKey,'ohne Tonart'],[s.noBpm,'ohne BPM']].filter(x=>x[0]).map(x=>`${x[0]} ${x[1]}`);
  return`<div class="pnote" id="pOrd">${o.join(' · ')}${miss.length?`<br><span class="flag">${miss.join(', ')}</span>${s.noEnergy?' Energie kommt aus der Analyse oder deinen Sternen in rekordbox. Fehlt sie, zählt bei diesen Tracks nur das Tempo.':''}`:''}</div>`}
const planWant=(T,i,tot)=>{const m=x=>(T[x].s+T[x].L/2)/tot;return curveAt(m(i))-curveAt(m(i-1))};
function trHtml(x,i){const hot=x.warn.length||x.s<65;return`<div class="ptr ${scCls(x.s)}" data-tr="${i}" title="Übergangs-Score ${x.s} von 100"><button class="hear ${MIX.i===i&&MIX.st!=='stop'?'on':''}" data-hear="${i}" aria-label="Übergang anhören" title="Übergang anhören"><svg viewBox="0 0 24 24">${MIX.i===i&&MIX.st!=='stop'?ICO_STOP:ICO_PLAY}</svg></button><i></i><span class="pwhy">${esc(x.why.replace(/, /g,' · '))}</span>${x.warn.map(w=>`<span class="pw">${w}</span>`).join('')}${hot?`<button class="lnk" data-bridge="${i}" title="Track suchen, der zwischen beide passt">Brücke suchen</button>`:''}<span class="prate" role="group" aria-label="Kombination bewerten"><button data-rate="${i}" data-v="1" aria-pressed="${x.rt>0}" title="Passt gut: in allen Sets bevorzugen" aria-label="Passt gut"><svg viewBox="0 0 24 24"><path d="M7 11v9H4v-9zm2 9V10l4-7c1.4 0 2.3 1 2 2.4L14.3 9H19c1.2 0 2 1 1.8 2.2l-1.3 7c-.2 1-1 1.8-2 1.8z"/></svg></button><button data-rate="${i}" data-v="-1" aria-pressed="${x.rt<0}" title="Passt nicht: in allen Sets meiden" aria-label="Passt nicht"><svg viewBox="0 0 24 24"><path d="M17 13V4h3v9zm-2-9v10l-4 7c-1.4 0-2.3-1-2-2.4l.7-3.6H5c-1.2 0-2-1-1.8-2.2l1.3-7c.2-1 1-1.8 2-1.8z"/></svg></button></span><button class="lnk ptn${x.note?' has':''}" data-trn="${i}" title="Notiz zu diesem Übergang (gilt in jedem Set)">${x.note?esc(x.note):'Notiz'}</button><span class="psc">${x.s}</span></div>${MIX.i===i?MIX.html(i):''}`}
/** Verlauf für die Set-Zeile: Farbe = Energie, Striche = Cues. Dünne Striche, weil das SVG in die Breite gezogen wird. */
const ECOL=['#5B8CFF','#45C2D8','#7BD65A','#FFB224','#F0443A'];
function pwave(t,s){return t.analysis?spark(t,cuesOn(t)?computeCues(t):null).replace(/width="\d+" height="\d+"/,'preserveAspectRatio="none"').replace(/width="1\.5"/g,'width=".55"').replace('fill="#BDBEC4" opacity=".55"',`fill="${ECOL[clamp(s||1,1,5)-1]}" opacity=".5"`):''}
function piHtml(t,i,T,cx){const s=stars0(t),lk=isLk(t.id,i);return`<div class="pi ${PLAN.sel===t.id?'sel':''} ${lk?'lock':''} ${PB.id===t.id&&PB.st!=='stop'?'isplay':''}" role="listitem" data-id="${esc(t.id)}" data-i="${i}" tabindex="0"><span class="pgrip" data-grip="${i}" title="${lk?'Fixiert':'Ziehen zum Umsortieren'}" aria-hidden="true">⠿</span><span class="pnum">${i+1}</span>${artTag(t,'',t.file)}<div class="ptx"><div class="ptitle">${esc(t.title)}</div><div class="part">${esc(t.artist)||'&nbsp;'}</div></div>
  <span class="pwave" title="${t.analysis?'Verlauf mit Cues':''}">${pwave(t,s)}</span><span class="pmeta">${t.key?`<span class="kc" style="--h:${(t.key.n-1)*30}">${t.cam}</span>`:'<span class="kn">–</span>'}<span class="pbpm">${t.bpm?t.bpm.toFixed(0):'–'}</span><span class="meter" data-s="${s||0}" title="${s?`Energie ${s}/5`:'nicht analysiert'}"><i></i><i></i><i></i><i></i><i></i></span></span>
  <span class="pbtn"><button data-cues="${esc(t.id)}" aria-label="Cues setzen" title="Cues setzen, mit dem Track davor und danach im Blick"><svg class="i" viewBox="0 0 24 24"><path d="M6 21V4M6 4h11l-3 4 3 4H6"/></svg></button><button data-lock="${esc(t.id)}" class="${PLAN.lock.has(t.id)?'on':''}" aria-pressed="${PLAN.lock.has(t.id)}" aria-label="Fixieren" title="An dieser Stelle fixieren (F)"><svg class="i" viewBox="0 0 24 24"><path d="${PLAN.lock.has(t.id)?'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z':'M7 11V8a5 5 0 0 1 9.6-2M5 11h14v9H5z'}"/></svg></button><button data-rm="${esc(t.id)}" aria-label="Aus dem Set entfernen" title="Entfernen (Entf)">×</button></span></div>`}
function suggest(afterI,cx,T,tot,mode){ // mode 'next': after track i · 'swap': instead of i · 'bridge': between i-1 and i
  const us=new Set(PLAN.ids),total=Math.max(tot,PLAN.min*60),prev=mode==='next'?PLAN.ids[afterI]:PLAN.ids[afterI-1],next=mode==='swap'||mode==='next'?PLAN.ids[afterI+1]:PLAN.ids[afterI];
  const pt=prev&&state.tracks.get(prev),nt=next&&state.tracks.get(next),so=sorting(),pos=mode==='swap'?(T[afterI].s+T[afterI].L/2)/total:mode==='next'?(T[afterI].s+T[afterI].L*1.5)/total:T[afterI].s/total,want=so?cx.e(prev&&next&&mode!=='next'?PLAN.ids[afterI]:prev||next):curveAt(pos);
  return poolIds().filter(id=>!us.has(id)).map(id=>{const t=state.tracks.get(id),x=pt?trans(pt,t,cx,want-cx.e(prev)):null,y=nt?trans(t,nt,cx):null,ef=clamp(1-Math.abs(cx.e(id)-want)/2.5)*100;
    const s=x&&y?0.45*x.s+0.4*y.s+0.15*ef:x?0.8*x.s+0.2*ef:y?0.8*y.s+0.2*ef:ef;return{t,s:Math.round(s),why:x?x.why:y?y.why:'',warn:[...(x?x.warn:[]),...(y?y.warn.map(w=>w+' danach'):[])],y}}).sort((a,b)=>b.s-a.s).slice(0,8)}
function sugHtml(cx,T,tot){const i=PLAN.ids.indexOf(PLAN.sel),mode=PLAN.smode||'next',n=PLAN.moreSug?8:4,L=suggest(i,cx,T,tot,mode);
  return`<div class="psug"><div class="pshead"><div class="seg"><button data-sm="next" class="${mode==='next'?'on':''}">Danach</button><button data-sm="bridge" class="${mode==='bridge'?'on':''}" ${i?'':'disabled'}>Davor</button><button data-sm="swap" class="${mode==='swap'?'on':''}">Ersetzen</button></div><button class="lnk" data-p="closeSug">schließen</button></div>
  ${L.slice(0,n).map(x=>`<div class="psi ${PB.id===x.t.id&&PB.st!=='stop'?'isplay':''}" data-id="${esc(x.t.id)}">${artTag(x.t,'',x.t.file)}<div class="ptx"><div class="ptitle">${esc(x.t.title)}</div><div class="pwhy">${esc(x.why.replace(/, /g,' · '))}${x.warn.length?` <span class="pw">${esc(x.warn.join(', '))}</span>`:''}</div></div><span class="psc ${scCls(x.s)}t">${x.s}</span><button class="btn sm" data-add="${esc(x.t.id)}">${mode==='swap'?'Tauschen':'Einfügen'}</button></div>`).join('')||'<div class="pnote">Keine weiteren Tracks in der Auswahl.</div>'}${L.length>n?'<button class="lnk" data-p="moreSug">Mehr zeigen</button>':''}</div>`}
function drawCurve(){const cv=$('#pCv');if(!cv)return;const w=cv.clientWidth,h=cv.clientHeight,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
  const T=planTimes(),tot=T.reduce((x,y)=>x+y.L,0),full=PLAN.all?Math.max(1,tot):Math.max(tot,PLAN.min*60),cx=planCtx(),y=e=>h-14-(e-1)/4*(h-26),col=['#5B8CFF','#45C2D8','#7BD65A','#FFB224','#F0443A'];
  c.strokeStyle=TH.line;for(let e=1;e<=5;e++){c.beginPath();c.moveTo(0,y(e));c.lineTo(w,y(e));c.stroke()}
  const so=sorting();PLAN.ids.forEach((id,i)=>{const x0=T[i].s/full*w,x1=(T[i].s+T[i].L)/full*w,no=so&&eAbs(state.tracks.get(id))==null,e=no?1.3:cx.e(id);c.globalAlpha=PLAN.sel===id?1:no?.3:.8;{const k=no?TH.dim:col[clamp(Math.round(e),1,5)-1],gr=c.createLinearGradient(0,y(e),0,h-11);gr.addColorStop(0,k);gr.addColorStop(1,rgba(k,.28));c.fillStyle=gr}c.beginPath();c.roundRect?c.roundRect(x0+1,y(e),Math.max(2,x1-x0-2),h-14-y(e)+3,[6,6,2,2]):c.rect(x0+1,y(e),Math.max(2,x1-x0-2),h-14-y(e)+3);c.fill();c.globalAlpha=1;if(x1-x0>18){const low=h-14-y(e)<16;c.fillStyle=low?TH.smoke:TH.bone;c.font='600 10.5px "Space Grotesk",sans-serif';c.fillText(String(i+1),x0+5,low?y(e)-4:h-17)}});
  c.strokeStyle=TH.bone;c.lineWidth=2.5;c.beginPath();
  if(so){const B=PLAN.ids.map(id=>state.tracks.get(id).bpm||0),v=B.filter(Boolean),lo=Math.min(...v),hi=Math.max(...v);let on=false;if(hi>lo){B.forEach((b,i)=>{if(!b)return;const X=(T[i].s+T[i].L/2)/full*w,Y=y(1+4*(b-lo)/(hi-lo));on?c.lineTo(X,Y):c.moveTo(X,Y);on=true});c.stroke()}
    if(v.length){c.fillStyle=TH.bone;c.font='600 10.5px "Space Grotesk",sans-serif';c.fillText(`Linie: BPM ${Math.round(lo)}–${Math.round(hi)}`,6,12)}}
  else{for(let i=0;i<=100;i++){const X=i/100*w,Y=y(curveAt(i/100));i?c.lineTo(X,Y):c.moveTo(X,Y)}c.stroke()}
  c.fillStyle=TH.dim;c.font='10.5px "Space Grotesk",sans-serif';for(let m=0;m<=full/60;m+=full>21600?60:full>5400?30:15)c.fillText(m+'′',clamp(m*60/full*w+2,2,w-24),h-2)}
function bindCurve(){const cv=$('#pCv');if(!cv)return;let d=null,last=null,moved=false;const put=e=>{const r=cv.getBoundingClientRect();let i=Math.round(clamp((e.clientX-r.left)/r.width)*(CN-1));if(i<=1)i=0;if(i>=CN-2)i=CN-1;const v=clamp(1+(r.height-14-(e.clientY-r.top))/(r.height-26)*4,1,5);if(last!=null)for(let k=Math.min(last.i,i);k<=Math.max(last.i,i);k++)d[k]=last.i===i?v:last.v+(v-last.v)*(k-last.i)/(i-last.i);else d[i]=v;last={i,v};PLAN.pts=d;drawCurve()};
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);PLAN.preCurve=planSnap();d=Array.from({length:CN},(_,k)=>curveAt(k/(CN-1)));last=null;moved=false;cv._x=e.clientX;cv._y=e.clientY});
  cv.addEventListener('pointermove',e=>{if(!d||!PLAN.pts||sorting())return;if(!moved&&Math.hypot(e.clientX-cv._x,e.clientY-cv._y)<5)return;if(!moved){moved=true;put({clientX:cv._x,clientY:cv._y})}put(e)});
  const up=e=>{if(!d)return;d=null;if(moved){PLAN.hist.push(PLAN.preCurve);PLAN.redo.length=0;planSave();renderPlan()}else{const r=cv.getBoundingClientRect(),T=planTimes(),tot=T.reduce((x,y)=>x+y.L,0),full=PLAN.all?Math.max(1,tot):Math.max(tot,PLAN.min*60),s=(e.clientX-r.left)/r.width*full,i=T.findIndex(o=>s>=o.s&&s<o.s+o.L);if(i>=0){PLAN.sel=PLAN.ids[i];PLAN.smode='next';renderPlan();$(`.pi[data-i="${i}"]`)?.scrollIntoView({block:'nearest'})}}};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',()=>{d=null})}
/* reorder: locked tracks keep their slot, the others flow around them */
function moveTo(from,to){const ids=[...PLAN.ids],id=ids[from];const lk=new Map();ids.forEach((x,i)=>{if(isLk(x,i))lk.set(i,x)});if(lk.has(from))return null;const free=ids.filter((x,i)=>!lk.has(i)&&x!==id);let slot=0;for(let i=0;i<to;i++)if(!lk.has(i)&&i!==from)slot++;if(to>from){slot=0;for(let i=0;i<=to;i++)if(!lk.has(i)&&i!==from)slot++}free.splice(slot,0,id);const out=[];let f=0;for(let i=0;i<ids.length;i++)out.push(lk.has(i)?lk.get(i):free[f++]);return out}
const isLk=(id,i)=>PLAN.lock.has(id)||id===PLAN.intro&&i===0||id===PLAN.outro&&i===PLAN.ids.length-1;
function planMove(i,j){const n=moveTo(i,clamp(j,0,PLAN.ids.length-1));if(!n||n.join()===PLAN.ids.join())return;planDo(()=>{PLAN.ids=n})}
function planKey(e){
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z')return;const i=PLAN.ids.indexOf(PLAN.sel);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const d=e.key==='ArrowDown'?1:-1;if(e.altKey&&i>=0){planMove(i,i+d);return}const n=PLAN.ids[clamp(i<0?0:i+d,0,PLAN.ids.length-1)];if(n){if(n!==PLAN.sel)stop();PLAN.sel=n;renderPlan();$(`.pi[data-id="${CSS.escape(n)}"]`)?.scrollIntoView({block:'nearest'})}return}
  if((e.key==='Delete'||e.key==='Backspace')&&i>=0){e.preventDefault();planDo(()=>{const id=PLAN.sel;PLAN.ids.splice(i,1);PLAN.lock.delete(id);PLAN.sel=PLAN.ids[Math.min(i,PLAN.ids.length-1)]||null});return}
  if(e.key.toLowerCase()==='f'&&i>=0&&!e.metaKey&&!e.ctrlKey){planDo(()=>{PLAN.lock.has(PLAN.sel)?PLAN.lock.delete(PLAN.sel):PLAN.lock.add(PLAN.sel)});return}
  if(e.key==='Escape'){PLAN.sel=null;renderPlan()}}
function bindPlan(){
  const el=$('#plan');
  el.addEventListener('click',async e=>{const q=s=>e.target.closest(s);let b;
    if(b=q('[data-play]')){playId(b.dataset.play);renderPlan();return}
    if(b=q('[data-p]')){const a=b.dataset.p;
      if(a==='build'||a==='shuffle'){PLAN.open.p=false;PLAN.seed=a==='shuffle'?PLAN.seed+1:1;buildSet();$('#pScroll').scrollTop=0}
      else if(a==='undo')planStep(PLAN.hist,PLAN.redo);else if(a==='redo')planStep(PLAN.redo,PLAN.hist);
      else if(a==='analyze')analyzeIds(poolIds());else if(a==='hear'){if(MIX.all&&MIX.st!=='stop')MIX.stop();else{MIX.all=true;MIX.play(MIX.i||1)}}else if(a==='closeSug'){PLAN.sel=null;renderPlan()}else if(a==='moreSug'){PLAN.moreSug=true;renderPlan()}
      else if(a==='cues')openSetList(PLAN.sel);else if(a==='share')openModal('share');else if(a==='stick')stickSet();else if(a==='xml')openModal('planxml');else if(a==='serato')planSerato();
      else if(a==='clear')planDo(()=>{PLAN.ids=[];PLAN.lock.clear();PLAN.sel=null});
      else if(a==='save'){const n=planName(),d=withVersion(planData(),await IDB.get('sets',n));await IDB.put('sets',n,d);PLAN.vers[n]=verAts(d);if(!PLAN.names.includes(n))PLAN.names.push(n);toast(`Set „${n}“ gespeichert`);renderPlan()}return}
    if(b=q('[data-load]')){const d=await IDB.get('sets',b.dataset.load);if(d){PLAN.hist.push(planSnap());const miss=planApply(d);planSave();renderPlan();toast(miss?`${miss} Tracks dieses Sets sind nicht in der geladenen Library`:'Set geladen')}return}
    if(b=q('[data-del]')){const n=b.dataset.del;if(!confirm(`Set „${n}“ löschen?`))return;await IDB.put('sets',n,null);PLAN.names=PLAN.names.filter(x=>x!==n);renderPlan();return}
    if(b=q('summary')){const d=b.parentElement;if(d.dataset.d)PLAN.open[d.dataset.d]=!d.open;return}if(q('label.pchk'))return;
    if(b=q('[data-pm]')){PLAN.all=b.dataset.pm==='all';planSave();renderPlan();return}
    if(b=q('[data-po]')){if((b.dataset.po==='sort')!==sorting())setLevels(PLAN.levels,b.dataset.po);return}if(levelClick(e))return;
    if(b=q('[data-cv]')){const k=b.dataset.cv;planDo(()=>{if(k==='free')PLAN.pts=Array.from({length:CN},(_,i)=>curveAt(i/(CN-1)));else{PLAN.curve=k;PLAN.pts=null}});return}
    if(b=q('[data-sm]')){PLAN.smode=b.dataset.sm;renderPlan();return}
    if(b=q('[data-add]')){const i=PLAN.ids.indexOf(PLAN.sel),id=b.dataset.add,m=PLAN.smode||'next';planDo(()=>{if(m==='swap'){PLAN.lock.delete(PLAN.ids[i]);PLAN.ids[i]=id;PLAN.sel=id}else{PLAN.ids.splice(m==='next'?i+1:i,0,id);if(m==='next')PLAN.sel=id}});return}
    if(b=q('[data-hear]')){const i=+b.dataset.hear;MIX.all=false;if(MIX.i===i)MIX.toggle(i);else MIX.open(i);return}
    if(b=q('[data-mx]')){const[k,v]=b.dataset.mx.split(':'),i=MIX.i,o=MIX.o[MIX.key(i)]||(MIX.o[MIX.key(i)]={});if(k==='toggle')MIX.toggle(i);else if(k==='close'){MIX.stop();MIX.i=null;renderPlan()}else{if(k==='exit')o.exit=v;else o.len=+v;const on=MIX.st!=='stop';MIX.stop();MIX.last=0;renderPlan();MIX.play(i,0);if(!on)MIX.all=false}return}
    if(b=q('#mixCv')){const r=b.getBoundingClientRect();if(MIX.m)MIX.play(MIX.i,(e.clientX-r.left)/r.width*MIX.m.dur);return}
    if(q('.pmix'))return;
    if(b=q('[data-rate]')){const i=+b.dataset.rate,a=state.tracks.get(PLAN.ids[i-1]),c=state.tracks.get(PLAN.ids[i]);if(a&&c){const v=+b.dataset.v,o=pairOf(a,c);setPair(a,c,{r:o&&o.r===v?0:v});renderPlan()}return}
    if(b=q('[data-trn]')){const i=+b.dataset.trn,a=state.tracks.get(PLAN.ids[i-1]),c=state.tracks.get(PLAN.ids[i]);if(a&&c){const o=pairOf(a,c),n=prompt(`Notiz zum Übergang ${a.title||a.fname} → ${c.title||c.fname}`,o?o.n:'');if(n!=null){setPair(a,c,{n:n.trim().slice(0,200)});renderPlan()}}return}
    if(b=q('[data-bridge]')){PLAN.sel=PLAN.ids[+b.dataset.bridge];PLAN.smode='bridge';renderPlan();$('.psug')?.scrollIntoView({block:'nearest',behavior:'smooth'});return}
    if(b=q('[data-cues]')){openSetList(b.dataset.cues);return}
    if(b=q('[data-lock]')){const id=b.dataset.lock;planDo(()=>{PLAN.lock.has(id)?PLAN.lock.delete(id):PLAN.lock.add(id)});return}
    if(b=q('[data-rm]')){const id=b.dataset.rm;planDo(()=>{PLAN.ids=PLAN.ids.filter(x=>x!==id);PLAN.lock.delete(id);if(PLAN.sel===id)PLAN.sel=null;if(PLAN.intro===id)PLAN.intro='';if(PLAN.outro===id)PLAN.outro=''});return}
    if(b=q('.pi')){const id=b.dataset.id;if(PLAN.sel!==id){if(PB.id!==id)stop();PLAN.sel=id;PLAN.smode='next';PLAN.moreSug=false;renderPlan()}else{PLAN.sel=null;renderPlan()}}});
  el.addEventListener('change',async e=>{const i=e.target.id,v=e.target.value;
    if(e.target.dataset.ver!=null){const n=e.target.dataset.ver,d=await IDB.get('sets',n),x=d&&d.vers&&d.vers[+v];if(v===''||!x)return;PLAN.hist.push(planSnap());const miss=planApply(x);planSave();renderPlan();toast(`Ältere Version von „${n}“ geladen${miss?`, ${miss} Tracks fehlen`:''}. Speichern macht sie zur aktuellen.`);return}
    if(e.target.dataset.pl1!=null){const k=+e.target.dataset.pl1;e.target.checked?PLAN.pls.add(k):PLAN.pls.delete(k);planSave();renderPlan();return}
    if(e.target.dataset.ls!=null){const l=curLevels().map(x=>({...x}));l[+e.target.dataset.ls].step=+v;setLevels(l);return}if(i==='pLvAdd'){if(v)setLevels([...curLevels(),{k:v,d:1}]);return}
    if(i==='pName'){PLAN.name=v.trim();planSave()}else if(i==='pMin'){PLAN.min=clamp(+v||60,10,480);planSave();renderPlan()}else if(i==='pPlay'){PLAN.play=v;planSave();renderPlan()}
    else if(i==='pIntro'||i==='pOutro'){planDo(()=>{const k=i==='pIntro'?'intro':'outro';PLAN[k]=v;if(v&&PLAN.ids.length){const r=PLAN.ids.filter(x=>x!==v);PLAN.ids=k==='intro'?[v,...r]:[...r,v]}})}
    else if(i==='pTol'){PLAN.tol=+v;planSave();renderPlan()}else if(i==='pPrio'){PLAN.prio=+v;planSave();renderPlan()}else if(i==='pBoost'){PLAN.boost=e.target.checked;planSave();renderPlan()}else if(i==='pHalf'){PLAN.half=e.target.checked;planSave();renderPlan()}});
  el.addEventListener('input',e=>{if(e.target.id==='pTol')$('#pTolV').textContent='±'+e.target.value});
  el.addEventListener('toggle',e=>{const k=e.target.dataset&&e.target.dataset.d;if(k)PLAN.open[k]=e.target.open},true);
  // drag & drop with pointer events – same on mouse and touch
  let D=null;
  el.addEventListener('pointerdown',e=>{const g=e.target.closest('[data-grip]');if(!g)return;const i=+g.dataset.grip;if(isLk(PLAN.ids[i],i)){toast('Fixiert. Erst das Schloss lösen.');return}e.preventDefault();D={id:PLAN.ids[i],pre:planSnap(),start:PLAN.ids.join()};el.setPointerCapture(e.pointerId);el.classList.add('dragging');$(`.pi[data-i="${i}"]`)?.classList.add('drag')});
  el.addEventListener('pointermove',e=>{if(!D)return;const sc=$('#pScroll'),r=sc.getBoundingClientRect(),host=sc;if(e.clientY<r.top+50)host.scrollTop-=14;else if(e.clientY>Math.min(r.bottom,innerHeight)-60)host.scrollTop+=14;
    const rows=$$('#pList .pi'),from=PLAN.ids.indexOf(D.id);let to=from;for(const x of rows){const b=x.getBoundingClientRect();if(e.clientY>b.top&&e.clientY<b.bottom){const j=+x.dataset.i;if(j>from&&e.clientY>b.top+b.height*0.5||j<from&&e.clientY<b.top+b.height*0.5)to=j}}
    if(rows.length&&e.clientY<rows[0].getBoundingClientRect().top)to=0;if(rows.length&&e.clientY>rows[rows.length-1].getBoundingClientRect().bottom)to=rows.length-1;
    if(to!==from){const n=moveTo(from,to);if(n&&n.join()!==PLAN.ids.join()){PLAN.ids=n;renderPlan();$(`.pi[data-id="${CSS.escape(D.id)}"]`)?.classList.add('drag')}}});
  const end=()=>{if(!D)return;el.classList.remove('dragging');if(PLAN.ids.join()!==D.start){PLAN.hist.push(D.pre);PLAN.redo.length=0;planSave()}D=null;renderPlan()};
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
  $('#viewSw').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)setView(b.dataset.mode==='prep'?PREPV:b.dataset.view)});
  $('#stLog').onclick=()=>stLog();document.addEventListener('pointerdown',e=>{if($('#status').classList.contains('open')&&!e.target.closest('#status'))stLog(false)});
}
const planName=()=>{const v=($('#pName')?.value||PLAN.name||'').trim();if(v)PLAN.name=v;return PLAN.name||`Set ${today()}`};
function planCx(){return makeCtx({mode:'new',pl:null,ids:[...PLAN.ids],name:planName(),root:'/Volumes/'+state.volName})}
function planSerato(){ // hand the set over as a playlist, the Serato dialog does the rest (crate only or with cues)
  const nm=planName(),i0=state.playlists.findIndex(p=>p.set&&p.name===nm),pl={name:nm,folder:[],ids:[...PLAN.ids],set:true};let i=i0;if(i0>=0)state.playlists[i0]=pl;else{i=state.playlists.length;state.playlists.push(pl);state.tree.push({type:'list',name:nm,depth:0,idx:i,parent:''})}
  renderSide();openModal('serato',{only:i})}

/* ================= Active Loops on the stick =================
   rekordbox XML has no field for "active loop". On a rekordbox stick the flag is one number in the memory list of ANLZ0000.DAT
   (PCOB type 0 → PCPT, status at +0x10: 4 = active). Only that number is changed, every file is backed up, written and read back. */
const ACT={
  scan(buf){ // memory loops of a .DAT
    const dv=new DataView(buf),id=o=>String.fromCharCode(dv.getUint8(o),dv.getUint8(o+1),dv.getUint8(o+2),dv.getUint8(o+3)),out=[];if(dv.byteLength<28||id(0)!=='PMAI')return out;
    let p=dv.getUint32(4),g=0;while(p+12<=dv.byteLength&&g++<1000){const lh=dv.getUint32(p+4),lt=dv.getUint32(p+8);if(lt<12||p+lt>dv.byteLength)break;
      if(id(p)==='PCOB'&&dv.getUint32(p+12)===0){let q=p+lh;while(q+40<=p+lt&&id(q)==='PCPT'){const ql=dv.getUint32(q+8)||56;if(dv.getUint32(q+12)===0)out.push({o:q+16,status:dv.getUint32(q+16),loop:dv.getUint8(q+28)===2,t:dv.getUint32(q+32),e:dv.getUint32(q+36)});q+=ql}}
      p+=lt}
    return out},
  names(buf){ // comments of memory cues in .EXT
    const dv=new DataView(buf),id=o=>String.fromCharCode(dv.getUint8(o),dv.getUint8(o+1),dv.getUint8(o+2),dv.getUint8(o+3)),out=[];if(dv.byteLength<28||id(0)!=='PMAI')return out;
    let p=dv.getUint32(4),g=0;while(p+12<=dv.byteLength&&g++<1000){const lh=dv.getUint32(p+4),lt=dv.getUint32(p+8);if(lt<12||p+lt>dv.byteLength)break;
      if(id(p)==='PCO2'&&dv.getUint32(p+12)===0){let q=p+lh;while(q+44<=p+lt&&id(q)==='PCP2'){const ql=dv.getUint32(q+8)||0x2c,n=dv.getUint32(q+40);let c='';for(let i=0;i+1<n&&q+45+i<q+ql;i+=2){const u=dv.getUint16(q+44+i);if(!u)break;c+=String.fromCharCode(u)}out.push({t:dv.getUint32(q+20),e:dv.getUint32(q+24),name:c,loop:dv.getUint8(q+16)===2});q+=ql}}
      p+=lt}
    return out},
  async file(root,path){const ps=path.split('/').filter(Boolean),n=ps.pop();let d=root;for(const x of ps){const c=await childDir(d,x);if(!c)return null;d=c}try{return await d.getFileHandle(n)}catch(e){return null}},
  async plan(root,pio,on){
    const pdb=await this.file(pio,'rekordbox/export.pdb');if(!pdb)throw new Error('Kein rekordbox-Stick: export.pdb fehlt');
    const lib=RB.parse(await(await pdb.getFile()).arrayBuffer()),known=new Map();for(const t of state.tracks.values())if(t.analysis&&cuesOn(t)){const c=cueTimes(t);known.set(nfc(t.title).toLowerCase()+'|'+nfc(t.artist).toLowerCase(),c)}
    const R={jobs:[],already:0,none:0,other:[],err:[],total:lib.tracks.length};
    for(const t of lib.tracks){if(!t.anlz){R.none++;continue}try{
      const rel=t.anlz.replace(/^\/?PIONEER\//i,''),fh=await this.file(pio,rel);if(!fh){R.none++;continue}const buf=await(await fh.getFile()).arrayBuffer(),loops=this.scan(buf).filter(x=>x.loop);if(!loops.length){R.none++;continue}
      let ours=null;const ext=await this.file(pio,rel.replace(/\.DAT$/i,'.EXT'));if(ext){const nm=this.names(await(await ext.getFile()).arrayBuffer()).filter(x=>x.loop&&isOurLoop(x.name));ours=loops.find(l=>nm.some(n=>Math.abs(n.t-l.t)<=3&&Math.abs(n.e-l.e)<=3))}
      if(!ours){const k=known.get(nfc(t.title).toLowerCase()+'|'+nfc(t.artist).toLowerCase());if(k)ours=loops.find(l=>Math.abs(l.t-k.L0*1000)<=12&&Math.abs(l.e-k.L1*1000)<=12)}
      if(!ours){R.none++;continue}
      const act=this.scan(buf).find(l=>l.status===4&&l.o!==ours.o);if(on&&act){R.other.push(t.title);continue}
      if((ours.status===4)===on){R.already++;continue}
      R.jobs.push({t,fh,rel,buf,o:ours.o,at:ours.t/1000,old:ours.status})}catch(e){R.err.push(`${t.title}: ${e.message||e}`)}}
    return R},
  async write(root,R,on){
    let ok=0;const err=[],stamp=today()+' '+new Date().toTimeString().slice(0,5).replace(':','-');
    for(const j of R.jobs){try{
      const now=await(await j.fh.getFile()).arrayBuffer();if(now.byteLength!==j.buf.byteLength||new Uint8Array(now).some((v,i)=>v!==new Uint8Array(j.buf)[i]))throw new Error('Datei hat sich inzwischen geändert');
      if(root)await writeFileAt(root,`WAVR/Active-Loop-Sicherung/${stamp}/${j.rel}`,j.buf);
      const nb=j.buf.slice(0);new DataView(nb).setUint32(j.o,on?4:0);await writeFile(j.fh,nb);
      const back=new Uint8Array(await(await j.fh.getFile()).arrayBuffer()),want=new Uint8Array(nb);if(back.length!==want.length||back.some((v,i)=>v!==want[i]))throw new Error('Prüfung nach dem Schreiben fehlgeschlagen');ok++}
      catch(e){err.push(`${j.t.title}: ${e.message||e.name}`)}}
    return{ok,err,stamp}}
};
/* ================= Cues on the stick (Stufe 3, Beta) =================
   Writes the prepared cues straight into the ANLZ files of a rekordbox stick (DAT: PCOB, EXT: PCO2). Same rules as the XML export
   (planTrack: own cues stay, slots are only replaced where the export would replace them), but measured against the cues that are
   really on the stick. Every file is backed up first (WAVR/Stick-Sicherung/<time>/PIONEER/…), written, read back and checked:
   everything except the cue lists must be byte-equal and the lists must be exactly as planned. If anything fails, the original goes back. */
const STK={
  key:t=>nfc(t.title).toLowerCase()+'|'+nfc(t.artist||'').toLowerCase(),
  same:(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]),
  sig:buf=>readCueLists(buf).map(l=>l.entries.map(e=>`${e.hot}|${e.loop?1:0}|${e.start}|${e.loop?e.end:''}|${e.name}|${e.status??''}`).sort().join(';')).join('#'),
  async plan(pio){
    const pdb=await ACT.file(pio,'rekordbox/export.pdb');if(!pdb)throw new Error('Kein rekordbox-Stick: export.pdb fehlt');
    const lib=RB.parse(await(await pdb.getFile()).arrayBuffer()),by=new Map();for(const t of state.tracks.values()){const k=this.key(t);by.set(k,by.has(k)&&by.get(k)!==t?'dup':t)}
    const R={jobs:[],skip:[],unknown:0,same:0,err:[],total:lib.tracks.length},ms=x=>Math.round(x*1000);
    for(const s of lib.tracks){const t=by.get(this.key(s));
      if(!t){R.unknown++;continue}if(t==='dup'){R.skip.push([s.title,'Titel und Artist kommen in WAVR doppelt vor']);continue}
      if(!s.anlz){R.skip.push([s.title,'keine Analyse-Datei auf dem Stick']);continue}
      try{
        const rel=s.anlz.replace(/^\/?PIONEER\//i,''),fd=await ACT.file(pio,rel);if(!fd){R.skip.push([s.title,'Analyse-Datei fehlt']);continue}
        const fe=await ACT.file(pio,rel.replace(/\.DAT$/i,'.EXT')),dat=new Uint8Array(await(await fd.getFile()).arrayBuffer()),ext=fe?new Uint8Array(await(await fe.getFile()).arrayBuffer()):null;
        const lists=[...readCueLists(dat),...(ext?readCueLists(ext):[])],src=readCueLists(ext||dat);
        const marks=src.flatMap(l=>l.entries.map(e=>({num:e.hot?e.hot-1:-1,type:e.loop?4:0,start:e.start/1000,end:e.end!=null?e.end/1000:null,name:e.name||''})));
        const f0=state.forceStick;state.forceStick=true;let p;try{p=planTrack({...t,marks})}finally{state.forceStick=f0}if(!p.cues){R.skip.push([t.title,p.reason||p.cueReason||'Cues aus']);continue}
        const ct=p.ct,repl=replNums(p),add=[];
        for(const r of p.rows)if(r.k!=='L'&&(r.act==='neu'||r.act==='ersetzt')){const C=CUE[r.k],lp=isHl(ct,r.k);add.push({k:r.k,hot:C.num+1,loop:lp,start:ms(ct[r.k]),end:lp?ms(ct[r.k+'e']):null,beats:lp?ct.c.HB[r.k]:0,name:lp?`${C.name} ${ct.c.HB[r.k]} Beats`:C.name,rgb:C.rgb})}
        const named=lists.flatMap(l=>l.entries).filter(e=>!e.hot&&e.loop&&isOurLoop(e.name));
        const ours=e=>!e.hot&&e.loop&&(e.name?isOurLoop(e.name):named.some(o=>Math.abs(o.start-e.start)<=3&&Math.abs(o.end-e.end)<=3));
        const act=lists.flatMap(l=>l.entries).some(e=>ours(e)&&e.status===4);
        if(S.writeLoop)add.push({k:'L',hot:0,loop:true,start:ms(ct.L0),end:ms(ct.L1),beats:ct.c.LB,name:`${CUE.L.name} ${ct.c.LB} Beats`,status:act?4:1});
        const namedLoad=lists.flatMap(l=>l.entries).filter(e=>!e.hot&&!e.loop&&isOurLoad(e.name)),oursLoad=(e,L)=>!e.hot&&!e.loop&&(L&&L.tag==='PCO2'?isOurLoad(e.name):namedLoad.some(o=>Math.abs(o.start-e.start)<=3));
        const ld=loadAt(marks.filter(m=>!(m.num===-1&&m.type===0&&isOurLoad(m.name))),ct,p.rows);if(ld!=null)add.push({k:'M',hot:0,loop:false,start:ms(ld),end:null,beats:0,name:LOAD_NAME});
        const remove=(e,L)=>(e.hot>0&&repl.has(e.hot-1))||ours(e)||oursLoad(e,L);
        const dh=readCueLists(dat).some(l=>l.hot&&l.entries.some(e=>e.hot>3)),addDat=add.filter(c=>!c.hot||c.hot<=3||dh); // ältere Player lesen in der DAT nur A–C
        for(const[b,a]of[[dat,addDat],[ext,add]])if(b){const kept=readCueLists(b).flatMap(l=>l.entries).filter(e=>e.hot&&!remove(e));const hit=a.find(c=>c.hot&&kept.some(e=>e.hot===c.hot));if(hit)throw new Error(`Hot Cue ${LBL[hit.k]} ist auf dem Stick schon belegt`)}
        const nd=editCues(dat,{remove,add:addDat}),ne=ext?editCues(ext,{remove,add}):null;
        if(this.sig(nd.buf)===this.sig(dat)&&(!ext||this.sig(ne.buf)===this.sig(ext))){R.same++;continue}
        R.jobs.push({t,title:s.title,rel,fd,fe,dat,ext,nd,ne,add:add.filter(c=>c.k!=='L'&&c.k!=='M').map(c=>LBL[c.k]),repl:p.rows.filter(r=>r.act==='ersetzt'&&r.k!=='L').map(r=>LBL[r.k]),keep:p.rows.filter(r=>r.act==='bleibt'||r.act==='übersprungen').map(r=>LBL[r.k])})
      }catch(e){R.err.push(`${s.title}: ${e.message||e}`)}}
    return R},
  async write(root,R){
    let ok=0;const err=[],stamp=today()+' '+new Date().toTimeString().slice(0,8).replace(/:/g,'-');
    for(const j of R.jobs){const files=[[j.fd,j.dat,j.nd,j.rel],[j.fe,j.ext,j.ne,j.rel.replace(/\.DAT$/i,'.EXT')]].filter(f=>f[0]),done=[];
      try{
        for(const[fh,old]of files){const now=new Uint8Array(await(await fh.getFile()).arrayBuffer());if(!this.same(now,old))throw new Error('Datei hat sich inzwischen geändert')}
        for(const[,old,,rel]of files){const at=`WAVR/Stick-Sicherung/${stamp}/PIONEER/${rel}`;await writeFileAt(root,at,old);if(!this.same(new Uint8Array(await(await readFileAt(root,at)).arrayBuffer()),old))throw new Error('Sicherung ließ sich nicht prüfen')}
        for(const[fh,old,nw]of files){done.push([fh,old]);await writeFile(fh,nw.buf);const back=new Uint8Array(await(await fh.getFile()).arrayBuffer());
          if(!this.same(back,nw.buf))throw new Error('Prüfung nach dem Schreiben fehlgeschlagen');const ck=checkCueEdit(old,back,nw.expect);if(ck.length)throw new Error('Prüfung: '+ck[0])}
        ok++}
      catch(e){let back='';for(const[fh,old]of done){try{await writeFile(fh,old)}catch(x){back=' Original nicht zurückgeschrieben, bitte „Sicherung zurückspielen“.'}}err.push(`${j.title}: ${e.message||e.name}${back}`)}}
    return{ok,err,stamp}},
  async backups(root){const m=new Map();for(const top of['WAVR','JAILR Prep']){const a=await childDir(root,top),b=a&&await childDir(a,'Stick-Sicherung');if(!b)continue;const fs=await walkDir(b,'',()=>true);for(const f of fs){const i=f._rel.indexOf('/');const st=f._rel.slice(0,i);if(!m.has(st))m.set(st,[]);m.get(st).push([f._rel.slice(i+1),f])}}return[...m].sort((x,y)=>x[0]<y[0]?1:-1)},
  async restore(root,files){let ok=0;const err=[];for(const[rel,f]of files){try{const d=new Uint8Array(await f.arrayBuffer());await writeFileAt(root,rel,d);if(!this.same(new Uint8Array(await(await readFileAt(root,rel)).arrayBuffer()),d))throw new Error('Prüfung fehlgeschlagen');ok++}catch(e){err.push(`${rel}: ${e.message||e.name}`)}}return{ok,err}}
};
async function stickCues(mode='plan'){
  if(!dirApi()){toast('Geht nur in Chrome oder Edge am Rechner. Am iPad kommt das mit der App.',1);return}
  let h;try{h=await pickDirectory({id:'jailr-music',mode:'readwrite',...(state.stickHandle?{startIn:state.stickHandle}:{})})}catch(e){if(e.name!=='AbortError')toast('Auswahl fehlgeschlagen: '+e.message,1);return}
  try{scanMsg(true,'Stick wird gelesen…');const sp=await stickParts(h);
    if(!sp.pio)throw new Error('Kein PIONEER-Ordner gefunden. Bitte den Stick selbst wählen.');
    if(!sp.root)throw new Error('Bitte den Stick selbst wählen, nicht nur den PIONEER-Ordner. Sonst kann die App keine Sicherung anlegen.');
    if(mode==='restore'){const B=await STK.backups(sp.root);scanMsg(false);openModal('stickrestore',{B,root:sp.root});return}
    const R=await STK.plan(sp.pio);scanMsg(false);openModal('stickcues',{R,root:sp.root})}
  catch(e){toast(e.message||String(e),1)}finally{scanMsg(false)}}
async function stickWrite(ctx){closeModal();scanMsg(true,'Cues werden auf den Stick geschrieben…');const r=await STK.write(ctx.root,ctx.R);scanMsg(false);
  toast(`${r.ok} Tracks haben jetzt ihre Cues auf dem Stick${r.err.length?`, ${r.err.length} Fehler: ${r.err[0]}`:''}. Sicherung: WAVR/Stick-Sicherung/${r.stamp}. Stick vor dem Abziehen auswerfen.`,r.err.length>0)}
/* ================= Set on the stick (Stufe 3, Beta) =================
   Adds the set as a new playlist to PIONEER/rekordbox/export.pdb (src/core/formats/pdb-write.js): only new pages and the header change.
   Same safety net as the cues: preview, file unchanged since the preview, backup (WAVR/Stick-Sicherung/<time>/PIONEER/rekordbox/export.pdb),
   write, read back byte-equal, checkPlaylists (old playlists and tracks unchanged, new one exactly as planned). Any failure: original goes back. */
const STKSET={
  async plan(pio){
    const fh=await ACT.file(pio,'rekordbox/export.pdb');if(!fh)throw new Error('Kein rekordbox-Stick: export.pdb fehlt');
    const ab=await(await fh.getFile()).arrayBuffer(),lib=RB.parse(ab),ts=PLAN.ids.map(id=>state.tracks.get(id)).filter(Boolean),m=matchSetToStick(ts,lib.tracks);
    const taken=new Set(lib.tree.map(x=>nfc(x.name).toLowerCase())),base=planName().slice(0,120);let name=base;for(let i=2;taken.has(nfc(name).toLowerCase());i++)name=`${base} (${i})`;
    const P={fh,old:new Uint8Array(ab),name,ids:m.ids,missing:m.missing.map(t=>t.title||t.fname||'?'),total:ts.length,lists:lib.tree.filter(x=>!x.folder).length,one:null};
    const ofh=await ACT.file(pio,'rekordbox/exportLibrary.db');
    if(ofh){P.one={fh:ofh};try{const old=new Uint8Array(await(await ofh.getFile()).arrayBuffer()),plain=await decryptOneLibrary(old),why=oneLibraryWritable(plain);
        if(why.length)throw new Error(why.join(', '));const mm=mapToOneLibrary(lib,readOneLibrary(plain),P.ids);Object.assign(P.one,{old,plain,ids:mm.ids,missing:mm.missing.length})}
      catch(e){P.one.err=e.message||String(e)}}
    return P},
  async write(root,P){
    const now=new Uint8Array(await(await P.fh.getFile()).arrayBuffer());if(!STK.same(now,P.old))throw new Error('export.pdb hat sich seit der Vorschau geändert. Bitte noch mal.');
    const lists=[{name:P.name,tracks:P.ids}],out=addPlaylists(P.old.slice().buffer,lists),nb=new Uint8Array(out.buf);
    const pre=checkPlaylists(P.old.slice().buffer,out.buf,lists,out.ids);if(pre.length)throw new Error('Vorab-Prüfung: '+pre[0]);
    // OneLibrary (CDJ-3000X und neuere): dieselbe Playlist, vorher komplett im Speicher bauen und prüfen
    const O=P.one&&!P.one.err?P.one:null;let oneNew=null,oneLists=null,oneIds=null;
    if(O){if(!STK.same(new Uint8Array(await(await O.fh.getFile()).arrayBuffer()),O.old))throw new Error('exportLibrary.db hat sich seit der Vorschau geändert. Bitte noch mal.');
      oneLists=[{name:P.name,tracks:O.ids}];const r=addOnePlaylists(O.plain,oneLists);oneIds=r.ids;
      const ck=checkOnePlaylists(O.plain,r.plain,oneLists,r.ids);if(ck.length)throw new Error('Vorab-Prüfung OneLibrary: '+ck[0]);
      oneNew=await encryptOneLibrary(r.plain,O.old)}
    const stamp=today()+' '+new Date().toTimeString().slice(0,8).replace(/:/g,'-'),dir=`WAVR/Stick-Sicherung/${stamp}/PIONEER/rekordbox/`;
    const files=[[P.fh,P.old,nb,'export.pdb']];if(O)files.push([O.fh,O.old,oneNew,'exportLibrary.db']);
    for(const[,old,,n]of files){await writeFileAt(root,dir+n,old);if(!STK.same(new Uint8Array(await(await readFileAt(root,dir+n)).arrayBuffer()),old))throw new Error('Sicherung ließ sich nicht prüfen')}
    try{for(const[fh,,nu,n]of files){await writeFile(fh,nu);const back=new Uint8Array(await(await fh.getFile()).arrayBuffer());if(!STK.same(back,nu))throw new Error(`Prüfung nach dem Schreiben fehlgeschlagen (${n})`);
        const ck=n==='export.pdb'?checkPlaylists(P.old.slice().buffer,back.slice().buffer,lists,out.ids):checkOnePlaylists(O.plain,await decryptOneLibrary(back),oneLists,oneIds);if(ck.length)throw new Error(`Prüfung ${n}: `+ck[0])}}
    catch(e){let msg=e.message||e.name;try{for(const[fh,old]of files){await writeFile(fh,old);if(!STK.same(new Uint8Array(await(await fh.getFile()).arrayBuffer()),old))throw 0}msg+='. Originale sind wieder drauf.'}catch(x){msg+='. Originale nicht zurückgeschrieben, bitte „Sicherung zurückspielen“.'}throw new Error(msg)}
    return{stamp,n:P.ids.length,one:O?O.ids.length:-1}}
};
async function stickSet(){
  if(!PLAN.ids.length){toast('Das Set ist noch leer.',1);return}
  if(!dirApi()){toast('Geht nur in Chrome oder Edge am Rechner. Am iPad kommt das mit der App.',1);return}
  let h;try{h=await pickDirectory({id:'jailr-music',mode:'readwrite',...(state.stickHandle?{startIn:state.stickHandle}:{})})}catch(e){if(e.name!=='AbortError')toast('Auswahl fehlgeschlagen: '+e.message,1);return}
  try{scanMsg(true,'Stick wird gelesen…');const sp=await stickParts(h);
    if(!sp.pio)throw new Error('Kein PIONEER-Ordner gefunden. Bitte den Stick selbst wählen.');
    if(!sp.root)throw new Error('Bitte den Stick selbst wählen, nicht nur den PIONEER-Ordner. Sonst kann die App keine Sicherung anlegen.');
    const P=await STKSET.plan(sp.pio);scanMsg(false);openModal('stickset',{P,root:sp.root})}
  catch(e){toast(e.message||String(e),1)}finally{scanMsg(false)}}
async function stickSetWrite(ctx){closeModal();scanMsg(true,'Playlist wird auf den Stick geschrieben…');
  try{const r=await STKSET.write(ctx.root,ctx.P);toast(`Playlist „${ctx.P.name}“ mit ${r.n} Tracks ist auf dem Stick${r.one>=0?' (export.pdb und OneLibrary)':''}. Sicherung: WAVR/Stick-Sicherung/${r.stamp}. Stick vor dem Abziehen auswerfen.`)}
  catch(e){toast(e.message||String(e),1)}finally{scanMsg(false)}}
async function activeLoops(on=true){
  if(!dirApi()){toast('Geht nur in Chrome oder Edge am Rechner.',1);return}
  let h;try{h=await pickDirectory({id:'jailr-music',mode:'readwrite',...(state.stickHandle?{startIn:state.stickHandle}:{})})}catch(e){if(e.name!=='AbortError')toast('Auswahl fehlgeschlagen: '+e.message,1);return}
  try{scanMsg(true,'Stick wird gelesen…');let root=h,sp=await stickParts(h);if(!sp.root&&sp.pio){root=null;for(const o of DIRS.list){try{const p=await o.resolve(h);if(p&&p.length&&await hasPermission(o,'readwrite')){root=o;break}}catch(e){}}}else if(sp.root)root=sp.root;
    if(!sp.pio)throw new Error('Kein PIONEER-Ordner gefunden. Bitte den Stick wählen.');const R=await ACT.plan(root,sp.pio,on);scanMsg(false);openModal('active',{R,root,on})}
  catch(e){toast(e.message||String(e),1)}finally{scanMsg(false)}}
async function activeWrite(ctx){closeModal();scanMsg(true,'Active Loops werden geschrieben…');const r=await ACT.write(ctx.root,ctx.R,ctx.on);scanMsg(false);toast(`${r.ok} Loops ${ctx.on?'sind jetzt Active Loops':'sind wieder normale Loops'}${r.err.length?`, ${r.err.length} Fehler: ${r.err[0]}`:''}. Stick vor dem Abziehen auswerfen.`,r.err.length>0)}

/* ================= backup file: everything you set yourself, independent of browser and address ================= */
const CFG=__CONFIG__;
async function backupData(){const man=Object.fromEntries(await IDB.all('manual')),sets=Object.fromEntries(await IDB.all('sets'));return{app:'WAVR',v:1,date:new Date().toISOString(),settings:S,tracks:man,sets}}
async function backupSave(){const d=await backupData();download(`WAVR Sicherung ${today()}.json`,JSON.stringify(d),'application/json');toast(`${Object.keys(d.tracks).length} Tracks gesichert`)}
const okPairs=o=>{const r={};if(o&&typeof o==='object'&&!Array.isArray(o))for(const[k,x]of Object.entries(o).slice(0,5000))if(k.length<1200&&k.includes('>')&&x&&typeof x==='object'){const v=x.r===1||x.r===-1?x.r:0,n=typeof x.n==='string'?x.n.slice(0,200):'';if(v||n)r[k]={r:v,n}}return r};
const okSmart=a=>(Array.isArray(a)?a:[]).filter(x=>x&&typeof x.n==='string'&&typeof x.q==='string'&&x.n.trim()&&x.q.trim()).slice(0,30).map(x=>({n:x.n.trim().slice(0,40),q:x.q.trim().slice(0,200)}));
const okSettings=o=>{const r={};for(const k of Object.keys(DEFAULTS).concat('allCols'))if(o&&k in o&&(typeof o[k]===typeof DEFAULTS[k]||k==='allCols'))r[k]=o[k];if('recipes'in r)r.recipes=okRecipes(r.recipes);if('style'in r)r.style=r.style?okStyle(r.style):null;if('skip'in r)r.skip=okSkip(r.skip);if('smart'in r)r.smart=okSmart(r.smart);if('pairs'in r)r.pairs=okPairs(r.pairs);if('recipe'in r&&!allRecipes(r.recipes||S.recipes)[r.recipe])r.recipe='auto';return r};
const okManual=m=>{if(!m||typeof m!=='object'||Array.isArray(m))return null;const r={};{const o=okSkip(m.off);if(o.length)r.off=o}for(const k of[...MK,'LB','H1B','H2B','E','ph'])if(Number.isFinite(m[k])&&m[k]>=0&&m[k]<1e5)r[k]=m[k];for(const k of['ok','cue','grid'])if(typeof m[k]==='boolean')r[k]=m[k];if(Number.isFinite(m.gain)&&Math.abs(m.gain)<=GAIN_MAX)r.gain=m.gain;{const ru=okRules(m.rule),an=okAnchors(m.anc);if(ru)r.rule=ru;if(an)r.anc=an}if(m.ack&&typeof m.ack==='object'){r.ack={};for(const k of Object.keys(HL))if(m.ack[k])r.ack[k]=1}{const tg=cleanTags(Array.isArray(m.tags)?m.tags:[]);if(tg.length)r.tags=tg}if(Number.isInteger(m.col)&&m.col>=0&&m.col<COLORS.length)r.col=m.col;if(typeof m.note==='string'&&m.note.trim())r.note=m.note.slice(0,1000);if(m.meta&&typeof m.meta==='object'){r.meta={};for(const k of['title','artist','album','genre','keyRaw','comments'])if(typeof m.meta[k]==='string')r.meta[k]=m.meta[k].slice(0,500)}return Object.keys(r).length?r:null};
const okSet=(d,top=true)=>{if(!(d&&typeof d==='object'&&Array.isArray(d.tracks)&&d.tracks.every(x=>typeof x==='string')))return null;const{vers,...r}=d;if(top&&Array.isArray(vers))r.vers=vers.map(v=>okSet(v,false)).filter(Boolean).slice(0,SET_VERS);return r};
async function backupLoad(file){
  let d;try{d=JSON.parse(await file.text())}catch(e){toast('Das ist keine lesbare Sicherung.',1);return}
  if(!d||!['WAVR','JAILR Prep'].includes(d.app)||!d.tracks){toast('Das ist keine WAVR-Sicherung.',1);return}
  let n=0;for(const[k,m]of Object.entries(d.tracks)){const x=okManual(m);if(x&&k.length<400){await IDB.put('manual',k,x);n++}}
  for(const[k,x]of Object.entries(d.sets||{})){const y=okSet(x);if(y&&k.length<120)await IDB.put('sets',k,y)}
  Object.assign(S,okSettings(d.settings));saveS();await reloadLocal();closeModal();toast(`Sicherung geladen: ${n} Tracks`)}
async function reloadLocal(){ // stored edits → tracks on screen
  const mn=await IDB.all('manual');HIST.length=0;REDO.length=0;for(const t of state.tracks.values()){t.manual=mn.get(mKey(t))||null;if(typeof applyMeta==='function')applyMeta(t)}
  if(state.source){await planLoad();relCache=null;renderAll()}}
/* ================= account and sync (only active when a server is configured) =================
   Local first: everything keeps working offline. What goes to the server: settings, your edits per track (key = file name and size), saved sets. Never audio, covers, file paths or the collection. */
const ACC={on:!!(CFG.api&&CFG.key),s:null,busy:false,state:'',timer:0,last:'',
  ls(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}},
  dirty(){return this.ls('jailr-dirty')||{}},
  mark(kind,key){if(!this.on||this.applying)return;const d=this.dirty();d[kind+'|'+key]=Date.now();this.ls('jailr-dirty',d);if(this.s){clearTimeout(this.timer);this.timer=setTimeout(()=>this.sync(),2500)}},
  async req(path,o={},auth=true){
    if(auth){if(!this.s)throw new Error('Nicht angemeldet');if(this.s.exp-Date.now()<60000)await this.refresh()}
    const h={apikey:CFG.key,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+this.s.at}:{}),...o.headers};
    let r;try{r=await fetch(CFG.api+path,{method:o.method||'GET',headers:h,body:o.body?JSON.stringify(o.body):undefined,cache:'no-store',referrerPolicy:'no-referrer'})}catch(e){const x=new Error('Keine Verbindung zum Server');x.net=1;throw x}
    const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}
    if(!r.ok){const x=new Error(r.status===429?'Zu viele Versuche. Bitte kurz warten.':(j&&(j.msg||j.message||j.error_description))||'Serverfehler '+r.status);x.status=r.status;throw x}return j},
  keep(j){this.s={at:j.access_token,rt:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,id:j.user.id,mail:j.user.email||''};this.ls('jailr-session',this.s)},
  async refresh(){if(this.rf)return this.rf;this.rf=(async()=>{try{this.keep(await this.req('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:this.s.rt}},false))}catch(e){if(!e.net){this.s=null;this.ls('jailr-session',null);this.show('Bitte neu anmelden')}throw e}finally{this.rf=null}})();return this.rf},
  async code(mail){await this.req('/auth/v1/otp',{method:'POST',body:{email:mail,create_user:true}},false)},
  async verify(mail,code){this.keep(await this.req('/auth/v1/verify',{method:'POST',body:{type:'email',email:mail,token:code}},false))},
  show(t){this.state=t;const e=$('#accState');if(e)e.textContent=t;const b=$('#btnAcc');if(b)b.classList.toggle('in',!!this.s)},
  async remote(since){const out=[];for(let o=0;;o+=1000){const q=await this.req(`/rest/v1/jailr_items?select=kind,key,data,updated_at&order=updated_at.asc,key.asc&limit=1000&offset=${o}${since?'&updated_at=gt.'+encodeURIComponent(since):''}`);out.push(...q);if(q.length<1000)return out}},
  async local(){const m=new Map();for(const[k,v]of await IDB.all('manual'))m.set('track|'+k,v);for(const[k,v]of await IDB.all('sets'))m.set('set|'+k,v);m.set('settings|main',{...S});return m},
  async apply(rows){{const loc=await this.local(),J=x=>JSON.stringify(x??null),C=x=>x&&typeof x==='object'?Array.isArray(x)?x.map(C):Object.fromEntries(Object.keys(x).sort().map(k=>[k,C(x[k])])):x;rows=rows.filter(r=>J(C(r.data))!==J(C(loc.get(r.kind+'|'+r.key))))} // only what really differs – own pushes come back, undo must survive
    this.applying=true;try{for(const r of rows){const d=r.data;if(r.kind==='track')await IDB.put('manual',r.key,d?okManual(d):null);else if(r.kind==='set')await IDB.put('sets',r.key,d?okSet(d):null);else if(r.kind==='settings'&&d){Object.assign(S,okSettings(d));saveS()}}}finally{this.applying=false}if(rows.length)await reloadLocal()},
  async push(keys){const loc=await this.local(),rows=keys.map(k=>{const i=k.indexOf('|');return{user_id:this.s.id,kind:k.slice(0,i),key:k.slice(i+1),data:loc.get(k)??null}}).filter(r=>r.key.length<=400);
    for(let i=0;i<rows.length;i+=200)await this.req('/rest/v1/jailr_items?on_conflict=user_id,kind,key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:rows.slice(i,i+200)})},
  async first(){ // first sync of this device with this account: nothing is thrown away without asking
    const rem=await this.remote(),loc=await this.local(),rm=new Map(rem.map(r=>[r.kind+'|'+r.key,r])),C=x=>x&&typeof x==='object'?Array.isArray(x)?x.map(C):Object.fromEntries(Object.keys(x).sort().map(k=>[k,C(x[k])])):x,J=x=>JSON.stringify(C(x));
    const diff=[...loc].filter(([k,v])=>rm.has(k)&&!k.startsWith('settings')&&!k.endsWith('|__cur')&&J(rm.get(k).data)!==J(v)).map(x=>x[0]);let mine=false;
    if(diff.length){mine=await new Promise(res=>openModal('accmerge',{n:diff.length,res}));if(mine==null)throw new Error('Abgleich abgebrochen')}
    const mk=new Set(mine?diff:[]);await this.apply(rem.filter(r=>!mk.has(r.kind+'|'+r.key)));
    await this.push([...loc.keys()].filter(k=>!rm.has(k)||mk.has(k)));
    this.ls('jailr-dirty',{});this.ls('jailr-sync',{id:this.s.id,at:rem.length?rem[rem.length-1].updated_at:''})},
  async sync(manual){if(!this.on||!this.s||this.busy){return}this.busy=true;this.show('Wird abgeglichen …');
    try{const c=this.ls('jailr-sync');if(!c||c.id!==this.s.id)await this.first();
      else{const d=this.dirty(),keys=Object.keys(d),rem=await this.remote(c.at);await this.apply(rem.filter(r=>!(r.kind+'|'+r.key in d)));if(keys.length)await this.push(keys);
        const now=this.dirty();for(const k of keys)if(now[k]===d[k])delete now[k];this.ls('jailr-dirty',now);if(rem.length)this.ls('jailr-sync',{id:this.s.id,at:rem[rem.length-1].updated_at})}
      this.show('Gespeichert, '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}))}
    catch(e){this.show(e.net?'Offline, wird später abgeglichen':e.message);if(manual&&!e.net)toast(e.message,1)}
    finally{this.busy=false}},
  async logout(wipe){try{await this.req('/auth/v1/logout',{method:'POST'})}catch(e){}this.s=null;for(const k of['jailr-session','jailr-sync','jailr-dirty'])this.ls(k,null);
    if(wipe){for(const st of['manual','sets'])for(const k of(await IDB.all(st)).keys())await IDB.put(st,k,null);setSettings({...DEFAULTS});saveS();await reloadLocal()}this.show('')},
  async remove(){await this.req('/rest/v1/rpc/jailr_delete_account',{method:'POST',body:{}});this.s=null;for(const k of['jailr-session','jailr-sync','jailr-dirty'])this.ls(k,null);this.show('')},
  init(){if(!this.on){$('#btnAcc').hidden=true;return}$('#btnAcc').hidden=false;this.s=this.ls('jailr-session');this.show('');$('#btnAcc').onclick=()=>openModal('account');if(this.s)this.sync();
    addEventListener('online',()=>this.sync());document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&this.s)this.sync()})}
};
function accountHtml(){
  const L=`<p class="pnote">Mehr dazu: <a href="${CFG.datenschutz}" target="_blank" rel="noopener">Datenschutz</a> · <a href="${CFG.nutzung}" target="_blank" rel="noopener">Nutzungsbedingungen</a></p>`;
  if(ACC.s)return`<h2>Dein Konto</h2><p class="sub">${esc(ACC.s.mail)}</p><div class="body"><div class="note" id="accState">${esc(ACC.state||'Angemeldet')}</div>
   <p style="color:var(--smoke);line-height:1.6">Gespeichert werden deine Einstellungen, Änderungen pro Track und Sets. Musik, Cover und Pfade bleiben auf deinem Rechner.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-acc="sync">Jetzt abgleichen</button><button class="btn sm" data-acc="export">Meine Daten herunterladen</button></div>
   <details class="mo"><summary>Konto löschen</summary><p style="color:var(--smoke);line-height:1.6">Löscht dein Konto und alle Daten auf dem Server sofort und endgültig. Auf diesem Gerät bleibt alles erhalten.</p><label class="pchk"><input type="checkbox" id="accSure"> Ja, Konto endgültig löschen</label><button class="btn sm" data-acc="delete" style="margin-top:8px">Konto löschen</button></details>${L}</div>
   <div class="foot"><button class="btn ghost" data-acc="logoutwipe" title="Für fremde Rechner: entfernt auch die Daten in diesem Browser">Abmelden und hier löschen</button><button class="btn" data-acc="logout">Abmelden</button><button class="btn primary" data-close>Fertig</button></div>`;
  return`<h2>Anmelden oder Konto erstellen</h2><p class="sub">Du bekommst einen Code per E-Mail. Ein Passwort brauchst du nicht.</p><div class="body">
   <div class="field"><label for="accMail">E-Mail</label><input class="inp" id="accMail" type="email" autocomplete="email" maxlength="200" value="${esc(ACC.mail||'')}"></div>
   <label class="pchk"><input type="checkbox" id="accAge"> Ich bin mindestens 16 und mit den Nutzungsbedingungen einverstanden.</label>
   <div id="accCodeBox" ${ACC.sent?'':'hidden'}><div class="field"><label for="accCode">Code aus der E-Mail</label><input class="inp" id="accCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></div></div>
   <p style="color:var(--smoke);line-height:1.6">Das Konto ist freiwillig. Ohne Konto bleibt alles in diesem Browser gespeichert.</p>${L}</div>
   <div class="foot"><span class="info" id="accState"></span><button class="btn ghost" data-close>Abbrechen</button><button class="btn" data-acc="code">${ACC.sent?'Neuen Code senden':'Code senden'}</button><button class="btn primary" data-acc="verify" ${ACC.sent?'':'hidden'}>Anmelden</button></div>`}
async function accAct(a,btn){btn.disabled=true;try{
  if(a==='code'){const m=$('#accMail').value.trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(m))return toast('Bitte eine gültige E-Mail eingeben.',1);if(!$('#accAge').checked)return toast('Bitte Alter und Nutzungsbedingungen bestätigen.',1);await ACC.code(m);ACC.mail=m;ACC.sent=true;openModal('account');$('#accAge').checked=true;$('#accCode').focus();toast('Code ist unterwegs. Schau auch im Spam-Ordner.')}
  else if(a==='verify'){const c=$('#accCode').value.replace(/\s/g,'');if(!c)return;await ACC.verify(ACC.mail,c);ACC.sent=false;closeModal();ACC.show('');await ACC.sync(true);if(!$('#modalBg').classList.contains('on'))toast('Angemeldet')}
  else if(a==='sync')await ACC.sync(true);else if(a==='export')await backupSave();
  else if(a==='logout'||a==='logoutwipe'){const d=Object.keys(ACC.dirty()).length;if(d)await ACC.sync();if(a==='logoutwipe'&&Object.keys(ACC.dirty()).length)return toast('Es gibt noch nicht abgeglichene Änderungen. Erst online abgleichen.',1);await ACC.logout(a==='logoutwipe');closeModal();toast('Abgemeldet')}
  else if(a==='delete'){if(!$('#accSure').checked)return toast('Bitte erst das Häkchen setzen.',1);await ACC.remove();closeModal();toast('Konto und Serverdaten gelöscht')}
 }catch(e){toast(e.message,1)}finally{btn.disabled=false}}
const HIN=eta=>{if(CFG.werbung===false)return`<span>${eta==null?'':eta<15?'Gleich fertig.':eta<50?'Dauert einen Moment.':'Das dauert etwas.'}</span>`;const t=eta==null?'Läuft auf Kaffee.':eta<15?'Kurz genug für einen Ristretto.':eta<50?'Reicht für einen Espresso.':'Zeit für einen Filterkaffee.';return`<i class="ember"></i><span>${t} <a href="https://hinoko.coffee" target="_blank" rel="noopener sponsored">hinoko®</a> <small>Anzeige, meine Marke</small></span>`};
function hin(eta){for(const e of $$('.hin')){const k=eta==null?'':eta<15?'a':eta<50?'b':'c';e.classList.toggle('glow',eta!=null);if(e.dataset.k!==k){e.dataset.k=k;e.innerHTML=HIN(eta)}}}
const LEGAL=()=>`<a href="${CFG.impressum}" target="_blank" rel="noopener">Impressum</a> · <a href="${CFG.datenschutz}" target="_blank" rel="noopener">Datenschutz</a> · <button class="lnk" data-legal>Rechtliches</button>`;

/* Set Master: der Audio-Kern liegt in src/core/master/setmaster.js, der Worker in src/workers/master.worker.js (eigenes Bündel). */
/* ================= Set Master: finish a recorded set ================= */
const SMS=[
 {k:'analyse',t:'Analysieren',s:'Wir messen, wie laut dein Set ist und wo es übersteuert oder Lücken hat.',d:'Die Aufnahme wird gefiltert wie das menschliche Gehör (K-Weighting) und in 3-Sekunden-Fenstern in LUFS gemessen. Samples am Maximum (±32.767) gelten als Clipping. Fällt der Pegel unter −38 dB, obwohl kurz vorher Musik lief, markieren wir eine Lücke. Leise Breakdowns werden nicht als Lücke erkannt. Mehrere kurze Pausen hintereinander sind meist gewollt und bleiben ausgeschaltet.'},
 {k:'tempo',t:'Tempo erkennen',s:'Für jede Lücke bestimmen wir das Tempo des laufenden Tracks.',d:'Aus den 8 Sekunden davor entsteht eine Kurve aller Einsätze (Kicks, Hats). Wir vergleichen sie mit sich selbst, jeweils um verschiedene Zeitabstände verschoben (Autokorrelation). Wo sie sich nach 1, 2, 3, 4 und 8 Beats am besten deckt, liegt die Beat-Länge.'},
 {k:'fill',t:'Lücken füllen',s:'Lücken werden mit einem Echo im Takt aufgefüllt.',d:'Der letzte Beat vor der Lücke wird ohne Bass (Hochpass 180 Hz) und weicher (Tiefpass 5 kHz) mehrfach versetzt eingefügt: jeweils einen Beat später und leiser (70 %, 50 %, 35 % …). So klingt die Lücke wie ein gewollter Echo-Ausstieg.'},
 {k:'level',t:'Pegel angleichen',s:'Laute und leise Strecken werden sanft angeglichen.',d:'Für jede Sekunde vergleichen wir die Lautheit der umliegenden ±30 Sekunden mit dem Durchschnitt des Sets. Daraus entsteht eine geglättete Lautstärke-Kurve von maximal ±2 dB. Breakdowns bleiben Breakdowns.'},
 {k:'limit',t:'Limiter',s:'Das Set wird auf Zielkurs gebracht, ohne dass es verzerrt.',d:'Das Set wird auf die Ziel-Lautheit angehoben. Die Spitzen misst der Limiter 4-fach hochgerechnet, so werden auch Spitzen zwischen zwei Samples sichtbar (True Peak), die sonst erst beim MP3-Umwandeln verzerren. Er schaut 2 Millisekunden voraus und regelt Spitzen über −1,3 dB kurz ab. Zum Schluss wird mit einem minimalen Rauschen (Dither) auf 16 Bit gerundet, damit leise Stellen sauber bleiben.'},
 {k:'export',t:'Exportieren',s:'Du bekommst die fertige WAV und eine passende Tracklist.',d:'Die CUE-Datei wird übernommen. Alle Zeitmarken werden um den gekürzten Anfang verschoben, der Dateiname wird angepasst.'}];
const SMNOTE='<b>Grenzen:</b> Das ist eine Reparatur deines fertigen Mixes. Lücken werden zu Echo-Ausstiegen, echte Übergänge entstehen nur beim Auflegen. Übersteuerung lässt sich begrenzen, aber nicht rückgängig machen. Tipp: Achte beim nächsten Mal darauf, dass die Pegelanzeigen nicht in den roten Bereich kommen, und tausch die Bässe, statt beide voll laufen zu lassen.';
const num=(x,d=1)=>Number.isFinite(x)?x.toFixed(d).replace('.',',').replace('-','−'):'–';
const SM={on:false,step:'pick',file:null,cue:null,an:null,w:null,wid:0,wait:new Map(),gaps:new Map(),sel:null,prog:null,rep:null,prev:null,pbuf:new Map(),seen:false,
  o:{start:0,fadeIn:false,sweep:false,fadeOut:true,level:true,target:-10,fmt:'rb'},
  base:()=>SM.file?SM.file.name.replace(/\.wav$/i,''):'Set',
  worker(){if(this.w)return this.w;const u=URL.createObjectURL(new Blob([MASTER_WORKER],{type:'text/javascript'}));this.w=new Worker(u);URL.revokeObjectURL(u);
    this.w.onmessage=async e=>{const m=e.data;if(m.k==='p'){this.progress(m.s,m.p);return}if(m.k==='chunk'){try{await this.sink(m.b);this.w.postMessage({k:'ack'})}catch(x){this.sinkErr=x;this.w.postMessage({k:'stop'})}return}const w=this.wait.get(m.id);if(!w)return;this.wait.delete(m.id);m.k==='done'?w[0](m.r):w[1](new Error(m.e))};
    this.w.onerror=e=>{const x=new Error('Die Verarbeitung ist abgestürzt: '+(e.message||'unbekannt'));for(const w of this.wait.values())w[1](x);this.wait.clear();this.w=null};return this.w},
  call(k,o={}){const id=++this.wid;return new Promise((a,b)=>{this.wait.set(id,[a,b]);this.worker().postMessage({k,id,...o})})},
  reset(){this.quiet();if(this.w){this.w.terminate();this.w=null}this.wait.clear();this.file=this.cue=this.an=this.rep=this.prog=null;this.sel=null;this.pbuf.clear();this.gaps.clear();this.step='pick';this.o={...this.o,start:0,fadeIn:false,sweep:false};if(this.url)URL.revokeObjectURL(this.url);this.url=null;this.aud=null},
  async take(files){ // WAV and CUE in any order, also one after the other
    const f=[...files].filter(x=>!/(^|\/)\._/.test(x.name)),wavs=f.filter(x=>/\.wave?$/i.test(x.name)),cues=f.filter(x=>/\.cue$/i.test(x.name));if(!wavs.length&&!cues.length){toast('Bitte eine WAV-Aufnahme wählen, dazu gern die CUE-Datei.',1);return}
    if(this.step==='render'){toast('Erst das Rendern beenden oder abbrechen.',1);return}
    const wav=wavs.length>1?wavs.find(x=>!/ MASTER\.wav$/i.test(x.name)&&cues.some(c=>c.name.replace(/\.cue$/i,'')===x.name.replace(/\.wave?$/i,'')))||wavs.find(x=>!/ MASTER\.wav$/i.test(x.name))||wavs[0]:wavs[0];
    const cf=cues.find(c=>wav&&c.name.replace(/\.cue$/i,'')===wav.name.replace(/\.wave?$/i,''))||cues[0];
    if(wav){this.reset();this.file=wav}
    if(cf){try{this.cue=cueParse(await cueText(cf));this.cue.name=cf.name}catch(e){toast('CUE-Datei nicht lesbar: '+e.message,1)}}
    if(!this.file){toast('Jetzt noch die WAV-Aufnahme wählen.');this.render();return}
    if(!wav){this.render();return}
    this.step='analyse';this.prog={s:'analyse',p:0};this.render();
    try{const an=await this.call('open',{file:this.file});this.an=an;this.o.start=Math.max(0,Math.round((an.first-0.005)*1000)/1000);for(const g of an.gaps)this.gaps.set(g.t,g.on);this.prog=null;this.step='ready';hin(null);this.render()}
    catch(e){this.reset();hin(null);this.render();toast(e.message,1)}},
  progress(s,p){this.prog={s,p};hin(12);const i=SMS.findIndex(x=>x.k===s);$$('#master .smc').forEach((el,k)=>{el.classList.toggle('now',k===i);el.classList.toggle('done',k<i||this.step==='render'&&k===0);const b=el.querySelector('.smbar i');if(b)b.style.width=(k<i?100:k===i?Math.round(p*100):0)+'%'});const t=$('#smProg');if(t)t.textContent=`${SMS[i]?SMS[i].t:''} ${Math.round(p*100)} %`},
  opts(){return{start:this.o.start,fadeIn:this.o.fadeIn,sweep:this.o.sweep,fadeOut:this.o.fadeOut,level:this.o.level,target:this.o.target,gaps:[...this.gaps].filter(x=>x[1]).map(x=>x[0])}},
  async go(){
    const name=this.base()+' MASTER.wav';let h=null,w=null;const parts=[];this.quiet();
    if(xmlApi()){try{h=await pickSaveFile({id:'jailr-master',suggestedName:name,types:[{description:'WAV-Audio',accept:{'audio/wav':['.wav']}}]})}catch(e){if(e.name!=='AbortError')toast('Speichern nicht möglich: '+e.message,1);return}
      if(h.name.toLowerCase()===this.file.name.toLowerCase()){toast('Bitte einen anderen Namen wählen, sonst wird deine Aufnahme überschrieben.',1);return}
      try{w=await openWritable(h)}catch(e){toast('Kein Schreibzugriff auf diese Datei.',1);return}}
    this.handle=h;this.sinkErr=null;this.sink=w?b=>w.write(b):async b=>{parts.push(new Blob([b]))};this.rep=null;this.step='render';this.render();const t0=performance.now();
    try{const r=await this.call('render',{o:this.opts()});this.progress('export',0.5);
      if(w){await w.close();const back=await h.getFile();if(back.size!==r.bytes)throw new Error('Die Datei wurde nicht vollständig geschrieben.')}else{const b=new Blob(parts,{type:'audio/wav'});if(b.size!==r.bytes)throw new Error('Die Datei ist unvollständig.');download(name,b,'audio/wav')}
      r.sec=(performance.now()-t0)/1000;r.name=h?h.name:name;r.o=this.opts();this.rep=r;this.step='done';this.prog=null;hin(null);this.render();$('#smScroll').scrollTop=0}
    catch(e){if(w)try{await w.abort()}catch(x){}const x=this.sinkErr||e;this.step='ready';this.prog=null;hin(null);this.render();toast(x.name==='QuotaExceededError'?'Nicht genug freier Speicherplatz für die fertige Datei.':x.message==='abgebrochen'?'Abgebrochen, es wurde nichts gespeichert.':'Rendern fehlgeschlagen: '+x.message,x.message!=='abgebrochen')}},
  /* ---- listening: original from any point, gap before/after. Never together with the track player ---- */
  quiet(){if(this.aud&&!this.aud.paused)this.aud.pause();if(this.ps){const s=this.ps;this.ps=null;s.onended=null;try{s.stop()}catch(e){}}cancelAnimationFrame(this.raf);this.prev=null;if(this.on)this.marks()},
  playing(){return!!this.ps||!!(this.aud&&!this.aud.paused)},
  async playAt(t){stop();this.quiet();if(!this.aud){this.url=URL.createObjectURL(this.file);this.aud=new Audio();this.aud.preload='metadata';this.aud.src=this.url;this.aud.onended=()=>this.quiet()}
    try{this.aud.currentTime=clamp(t,0,this.an.dur-0.1);await this.aud.play()}catch(e){if(e.name!=='AbortError')toast('Die Aufnahme lässt sich hier nicht abspielen.',1);return}this.prev={k:'orig'};const tick=()=>{if(!this.aud||this.aud.paused)return;drawSm();this.raf=requestAnimationFrame(tick)};this.marks();tick()},
  async getPrev(t,on){const k=t+'|'+on;if(!this.pbuf.has(k)){this.pbuf.set(k,await this.call('preview',{t,on}));if(this.pbuf.size>6)this.pbuf.delete(this.pbuf.keys().next().value)}return this.pbuf.get(k)},
  async playGap(t,on,from=0){stop();this.quiet();const q=this.pq=(this.pq||0)+1;let r;try{r=await this.getPrev(t,on)}catch(e){toast(e.message,1);return}if(q!==this.pq||!this.on)return;const c=getCtx();if(c.state==='suspended')await c.resume();
    const b=c.createBuffer(2,r.L.length,r.fs);b.copyToChannel(r.L,0);b.copyToChannel(r.R,1);const s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0,from);this.ps=s;this.prev={k:'gap',t,on,at:c.currentTime-from};s.onended=()=>{if(this.ps===s)this.quiet()};const tick=()=>{if(this.ps!==s)return;drawGap();this.raf=requestAnimationFrame(tick)};this.marks();tick()},
  marks(){for(const b of $$('#master [data-gp]')){const[t,on]=b.dataset.gp.split('|');const x=this.prev&&this.prev.k==='gap'&&this.prev.t===+t&&this.prev.on===(on==='1');b.classList.toggle('on',!!x);b.setAttribute('aria-pressed',!!x)}const p=$('#smPlay');if(p){const o=this.prev&&this.prev.k==='orig';p.querySelector('svg').innerHTML=o?ICO_STOP:ICO_PLAY;p.setAttribute('aria-label',o?'Stopp':'Aufnahme abspielen')}drawSm();drawGap()},
  render(){renderSm()}
};
/* ---- CUE. rekordbox writes INDEX as HH:MM:SS, the CUE standard is MM:SS:FF ---- */
async function cueText(f){const b=await f.arrayBuffer();if(b.byteLength>2e6)throw new Error('zu groß');try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch(e){return new TextDecoder('windows-1252').decode(b)}}
function cueParse(txt){
  const nl=/\r\n/.test(txt)?'\r\n':'\n',L=txt.replace(/^﻿/,'').split(/\r?\n/),rb=/RECORDED_BY\s+"?rekordbox/i.test(txt),head=[],tr=[];let cur=null;const q=s=>{const m=s.match(/"(.*)"/);return m?m[1]:s.trim().split(/\s+/).slice(1).join(' ')};
  for(const l of L){const t=l.trim();if(/^TRACK\s+\d+/i.test(t)){cur={lines:[],title:'',artist:'',t:NaN};tr.push(cur);continue}
    if(!cur){if(t)head.push(l);continue}if(!t)continue;
    if(/^TITLE\b/i.test(t))cur.title=q(t);else if(/^PERFORMER\b/i.test(t))cur.artist=q(t);const m=t.match(/^INDEX\s+01\s+(\d+):(\d+):(\d+)/i);if(m){const[a,b,c]=m.slice(1).map(Number);cur.t=rb?a*3600+b*60+c:a*60+b+c/75;continue}if(/^INDEX\b/i.test(t))continue;cur.lines.push(l)}
  const ok=tr.filter(x=>Number.isFinite(x.t));if(!ok.length)throw new Error('keine Tracks gefunden');return{head,tr:ok.sort((x,y)=>x.t-y.t),rb,nl}}
const p2=n=>String(Math.floor(n)).padStart(2,'0');
function cueIdx(s,fmt){s=Math.max(0,s);if(fmt==='std'){const f=Math.round(s*75);return`${p2(f/4500)}:${p2(f/75%60)}:${p2(f%75)}`}s=Math.round(s);return`${p2(s/3600)}:${p2(s/60%60)}:${p2(s%60)}`}
function cueShift(c,start,dur){return c.tr.map((x,i)=>({...x,end:i+1<c.tr.length?c.tr[i+1].t:dur+start})).filter(x=>x.end>start+0.5&&x.t<start+dur).map(x=>({...x,t:Math.max(0,x.t-start)}))}
function cueWrite(c,start,dur,file,fmt){const T=cueShift(c,start,dur),out=[];let done=false;for(const l of c.head){if(/^\s*FILE\b/i.test(l)&&!done){done=true;out.push(`FILE "${file}" WAVE`)}else out.push(l)}if(!done)out.push(`FILE "${file}" WAVE`);T.forEach((x,i)=>{out.push(`\tTRACK ${p2(i+1)} AUDIO`,...x.lines.filter(l=>fmt!=='std'||!/^\s*FILE\b/i.test(l)),`\t\tINDEX 01 ${cueIdx(x.t,fmt)}`)});return out.join(c.nl)+c.nl}
function cueList(c,start,dur){const o=[];for(const x of cueShift(c,start,dur)){const n=(x.artist?x.artist+' – ':'')+x.title;if(o.some(y=>y.n===n))continue;o.push({t:x.t,n})}return o.map(x=>`${fmtT(x.t)} ${x.n}`).join('\n')} // every track once, at its first entry
function smTracks(){ // loudness per track; rekordbox logs every master change, so the same title is put together
  if(!SM.cue||!SM.an)return[];const an=SM.an,core=SMCORE(),m=new Map(),T=SM.cue.tr;T.forEach((x,i)=>{const e=i+1<T.length?T[i+1].t:an.dur,k=x.title+'|'+x.artist;if(!m.has(k))m.set(k,{title:x.title,artist:x.artist,e:[],clip:0,dur:0,t:x.t});const o=m.get(k);for(let j=Math.floor(x.t*10);j<Math.min(an.e.length,Math.floor(e*10));j++){o.e.push(an.e[j]);o.clip+=an.clip[j]}o.dur+=Math.max(0,Math.min(e,an.dur)-x.t)});
  const L=[...m.values()].filter(x=>x.dur>=15).map(x=>({...x,lufs:core.integrated(x.e),e:null}));const s=L.map(x=>x.lufs).sort((a,b)=>a-b),med=s[s.length>>1];for(const x of L)x.d=x.lufs-med;return L}
function smHints(){const an=SM.an,o=[];for(const x of smTracks()){if(x.d>=1.5)o.push(`Gain bei „${x.title}“ zu hoch (+${num(x.d)} dB zum Set${x.clip>50?`, ${x.clip} übersteuerte Samples`:''}).`);else if(x.d<=-2.5)o.push(`„${x.title}“ ist ${num(-x.d)} dB leiser als der Rest.`)}
  if(an.clips>200)o.push(`${an.clips.toLocaleString('de-DE')} übersteuerte Samples: Der Master lief in den roten Bereich.`);if(an.lufs>-8)o.push('Die Aufnahme ist schon sehr laut, der Limiter muss stark arbeiten.');return o}
function smClipMin(){const o=[],an=SM.an;for(let i=0;i<an.clip.length;i+=600){let n=0;for(let k=i;k<Math.min(an.clip.length,i+600);k++)n+=an.clip[k];if(n)o.push([i/600,n])}return o}
function smReport(){const an=SM.an,r=SM.rep,g=r.o.gaps,L=[`WAVR – Set Master`,`${SM.file.name} → ${r.name}`,'',`              vorher     nachher`,`Lautheit     ${num(an.lufs,2).padStart(7)}    ${num(r.lufs,2).padStart(7)} LUFS`,`True Peak    ${num(an.tp,2).padStart(7)}    ${num(r.tp,2).padStart(7)} dBTP`,`Clips        ${String(an.clips).padStart(7)}    ${String(r.clips).padStart(7)}`,`Länge        ${fmtT(an.dur).padStart(7)}    ${fmtT(r.dur).padStart(7)}`,'',`Verstärkung ${num(r.G,2)} dB, Ziel ${num(r.o.target)} LUFS, Start bei ${num(r.o.start,2)} s`,''];
  L.push(`Reparierte Lücken: ${g.length}`,...an.gaps.filter(x=>g.includes(x.t)).map(x=>{const e=r.echo.find(y=>Math.abs(y.t-x.t)<0.02);return`  ${fmtT(x.t)} (${num(x.d,2)} s)${e?`, ${num(60/e.B)} BPM`:''}`}));const cm=smClipMin();if(cm.length)L.push('',`Übersteuerung pro Minute (Original)`,...cm.map(([m,n])=>`  ${m}:00  ${n}`));const h=smHints();if(h.length)L.push('','Hinweise',...h.map(x=>'  '+x));return L.join('\n')+'\n'}
/* ---- view ---- */
const smCard=(x,i,live)=>`<div class="step smc" data-sm="${i}"><b><span class="smn">${i+1}</span></b><h3>${x.t}</h3><p>${x.s}</p>${live?`<canvas class="smm" data-mini="${i}" aria-hidden="true"></canvas><div class="smbar"><i></i></div>`:''}<details class="mo"><summary>Details</summary><div class="smd">${x.d}</div></details></div>`;
function renderSm(){
  const el=$('#master');if(!SM.on)return;const an=SM.an,st=SM.step,keep=$('#smScroll')?.scrollTop||0,busy=st==='analyse'||st==='render';
  const pick=`<button class="btn ${SM.file?'sm':'primary lg'}" data-sa="pick" ${st==='render'?'disabled':''}>${SM.file?'Andere Aufnahme':'Aufnahme wählen'}</button>`;
  let h=`<div class="phead"><h2 class="smh">${SM.file?esc(SM.base()):'Set Master'}</h2><span class="pstat">${an?`${fmtT(an.dur)} · ${String(an.fs/1000).replace('.',',')} kHz · ${an.bits} Bit${SM.cue?` · ${SM.cue.tr.length} Einträge in der CUE`:''}`:''}</span><span class="pacts">${SM.file?pick:''}<button class="btn sm ghost icon" data-sa="info" title="So funktioniert Set Master" aria-label="So funktioniert Set Master"><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button></span></div>`;
  if(st==='pick')h+=`<div class="pempty"><p>Mach deine rekordbox-Aufnahme fertig: gleichmäßige Lautstärke, keine Lücken, bereit für SoundCloud & Co. Alles läuft lokal in deinem Browser.</p><div class="row" style="display:flex;gap:10px;flex-wrap:wrap">${pick}</div><p class="pnote">WAV und CUE zusammen markieren oder hierher ziehen. Du findest sie unter Musik/rekordbox/Recording. Die CUE ist optional.${SM.cue&&!SM.file?' CUE ist geladen, es fehlt noch die WAV.':''}</p></div>`;
  if(busy)h+=`<div class="smrun"><span class="spin"></span><span id="smProg">${st==='analyse'?'Analysieren':'Rendern'}</span>${st==='render'?'<button class="btn sm" data-sa="cancel">Abbrechen</button>':''}</div>`;
  if(st==='done'){const r=SM.rep,row=(l,a,b,u)=>`<div><b>${b} <small>${u}</small></b><span>${l}, vorher ${a}</span></div>`;
    h+=`<div class="note ok"><b>Fertig: ${esc(r.name)}</b><br>${SM.handle?'Gespeichert und geprüft.':'Im Download-Ordner.'} ${Math.round(r.sec)} Sekunden gerechnet.</div><div class="sum">${row('Lautheit',num(an.lufs),num(r.lufs),'LUFS')}${row('True Peak',num(an.tp),num(r.tp),'dBTP')}${row('Clips',an.clips.toLocaleString('de-DE'),r.clips,'')}<div><b>${r.o.gaps.length}</b><span>Lücken repariert</span></div></div>
    ${r.tp>-1?'<div class="note warn">Der True Peak liegt über −1,0 dBTP. Bitte eine niedrigere Ziel-Lautheit wählen.</div>':''}
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap">${SM.cue?'<button class="btn" data-sa="cue">CUE speichern</button><button class="btn" data-sa="list">Tracklist kopieren</button>':''}<button class="btn" data-sa="report">Report speichern</button><button class="btn ghost" data-sa="again">Mit anderen Einstellungen</button></div>`}
  if(an&&(st==='ready'||st==='done')){const clipM=smClipMin(),hs=smHints(),T=smTracks();
    if(st==='ready')h+=`<div class="sum"><div><b>${num(an.lufs)} <small>LUFS</small></b><span>Lautheit</span></div><div><b class="${an.tp>0?'badt':''}">${num(an.tp)} <small>dBTP</small></b><span>True Peak</span></div><div><b class="${an.clips>200?'badt':''}">${an.clips.toLocaleString('de-DE')}</b><span>übersteuerte Samples</span></div><div><b>${[...SM.gaps.values()].filter(Boolean).length} <small>von ${an.gaps.length}</small></b><span>Lücken werden gefüllt</span></div></div>`;
    h+=`<div class="smcv"><button class="plbtn" id="smPlay" aria-label="Aufnahme abspielen"><svg viewBox="0 0 24 24">${ICO_PLAY}</svg></button><canvas id="smCv" aria-label="Lautheit über die Zeit. Klick spielt ab dort, Klick auf eine Lücke wählt sie aus."></canvas></div><div class="pnote smleg"><span><i style="background:var(--bone)"></i>Lautheit</span>${SM.rep?'<span><i style="background:var(--ok)"></i>nachher</span>':''}<span><i style="background:var(--err)"></i>Übersteuerung</span><span><i style="background:var(--warn)"></i>Lücke</span><span id="smHov"></span></div>`;
    if(hs.length)h+=`<details class="mo"><summary>${hs.length} ${hs.length===1?'Hinweis':'Hinweise'} für das nächste Mal</summary><ul class="guide">${hs.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`;
    if(T.length||clipM.length)h+=`<details class="mo"><summary>Lautheit pro Track und Übersteuerung</summary>${T.length?`<div class="diff"><table><thead><tr><th>Track</th><th>LUFS</th><th>zum Set</th><th>Clips</th></tr></thead><tbody>${T.map(x=>`<tr><td>${esc(x.title)}</td><td>${num(x.lufs)}</td><td>${x.d>0?'+':''}${num(x.d)}</td><td>${x.clip||''}</td></tr>`).join('')}</tbody></table></div>`:''}${clipM.length?`<p class="pnote">Übersteuerte Samples pro Minute: ${clipM.map(([m,n])=>`${m}:00 <b>${n}</b>`).join(', ')}</p>`:''}</details>`;
    h+=`<h3 class="smt">Lücken</h3>${an.gaps.length?(()=>{const row=g=>{const on=SM.gaps.get(g.t),off=g.t<=SM.o.start;return`<div class="smgr ${SM.sel===g.t?'sel':''} ${on&&!off?'':'off'}" data-gap="${g.t}"><label class="pchk"><input type="checkbox" data-gt="${g.t}" ${on?'checked':''} ${off||st!=='ready'?'disabled':''} aria-label="Lücke bei ${fmtT(g.t)} füllen"> <b>${fmtT(g.t)}</b></label><span class="kn">${num(g.d,2)} s</span><span class="smw">${off?'liegt vor dem Start':g.why}</span><span class="smgb"><button class="btn sm" data-gp="${g.t}|0">Vorher</button><button class="btn sm" data-gp="${g.t}|1">Nachher</button></span>${SM.sel===g.t?'<canvas id="smGap" aria-label="Wellenform rund um die Lücke, Klick spielt ab dort"></canvas>':''}</div>`},A=an.gaps.filter(g=>g.on||SM.gaps.get(g.t)),Z=an.gaps.filter(g=>!A.includes(g));return(A.length?`<div class="smg">${A.map(row).join('')}</div>`:'<p class="pnote">Keine eindeutigen Lücken gefunden.</p>')+(Z.length?`<details class="mo" ${Z.some(g=>g.t===SM.sel)?'open':''}><summary>${Z.length} ${Z.length===1?'Pause, die':'Pausen, die'} vielleicht gewollt ${Z.length===1?'ist':'sind'}</summary><div class="smg">${Z.map(row).join('')}</div></details>`:'')})():'<p class="pnote">Keine Lücken gefunden.</p>'}`;
    if(st==='ready')h+=`<h3 class="smt">Optionen</h3><div class="pform"><div class="pgrid"><label>Start<span class="pin"><input class="inp" id="smStart" value="${smTime(SM.o.start)}" aria-label="Startzeit"><button class="btn sm" data-sa="here" title="Nimmt die Stelle, an der die Aufnahme gerade läuft">Hier starten</button></span></label><label>Ziel-Lautheit<select class="inp" id="smTarget">${[[-14,'−14 LUFS (Spotify, YouTube)'],[-12,'−12 LUFS'],[-10,'−10 LUFS (Standard)'],[-9,'−9 LUFS (sehr laut)']].map(([v,l])=>`<option value="${v}" ${SM.o.target===v?'selected':''}>${l}</option>`).join('')}</select></label></div>
      <div class="pgrid"><label class="pchk"><input type="checkbox" data-so="level" ${SM.o.level?'checked':''}> Pegel angleichen (±2 dB)</label><label class="pchk"><input type="checkbox" data-so="fadeOut" ${SM.o.fadeOut?'checked':''}> Ende ausblenden (6 s)</label><label class="pchk"><input type="checkbox" data-so="fadeIn" ${SM.o.fadeIn?'checked':''}> Einblenden (4 s)</label><label class="pchk"><input type="checkbox" data-so="sweep" ${SM.o.sweep?'checked':''}> Einstieg mit Filter-Sweep (10 s)</label></div>
      ${SM.cue?`<details class="mo"><summary>CUE-Format</summary><div class="pgrid"><label>Zeitangaben<select class="inp" id="smFmt"><option value="rb" ${SM.o.fmt==='rb'?'selected':''}>wie rekordbox (HH:MM:SS)</option><option value="std" ${SM.o.fmt==='std'?'selected':''}>CUE-Standard (MM:SS:FF)</option></select></label></div></details>`:''}
      <div class="pbtns"><button class="btn primary lg" data-sa="go">Rendern</button></div></div>`;
  }
  h+=`<div class="sms">${SMS.map((x,i)=>smCard(x,i,1)).join('')}</div><div class="note">${SMNOTE}</div>`;
  const open=new Set([...$$('#master details[open]')].map(d=>d.querySelector('summary')?.textContent+(d.closest('[data-sm]')?.dataset.sm||'')));
  el.innerHTML=`<div class="pmain" id="smScroll"><div class="pwrap">${h}</div></div>`;for(const d of $$('#master details'))if(open.has(d.querySelector('summary').textContent+(d.closest('[data-sm]')?.dataset.sm||'')))d.open=true;
  if(st==='done')$$('#master .smc').forEach(c=>c.classList.add('done'));else if(st==='ready')$('#master .smc').classList.add('done');if(SM.prog)SM.progress(SM.prog.s,SM.prog.p);
  $('#smScroll').scrollTop=keep;drawSm();drawGap();drawMinis();
}
const smTime=s=>`${Math.floor(s/60)}:${(s%60).toFixed(2).padStart(5,'0').replace('.',',')}`;
function smParse(v){const m=String(v).trim().replace(',','.').match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);return m?(+(m[1]||0))*60+ +m[2]:NaN}
const smGeo=cv=>{const w=cv.clientWidth,h=cv.clientHeight,d=window.devicePixelRatio||1;if(!w)return null;cv.width=w*d;cv.height=h*d;const c=cv.getContext('2d');c.setTransform(d,0,0,d,0,0);return{c,w,h}};
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function drawSm(){
  const cv=$('#smCv'),an=SM.an;if(!cv||!an)return;const g=smGeo(cv);if(!g)return;const{c,w,h}=g,X=t=>t/an.dur*w,T=16,Bm=h-16,Y=l=>Bm-clamp((l+26)/22)*(Bm-T),F='"Space Grotesk",sans-serif';
  c.strokeStyle=css('--line');c.fillStyle=css('--dim');c.font='10.5px '+F;for(const l of[-8,-14,-20]){c.beginPath();c.moveTo(0,Y(l));c.lineTo(w,Y(l));c.stroke();c.fillText(String(l).replace('-','−'),2,Y(l)-3)}
  if(SM.cue){let last=-99,lab=null;for(const x of SM.cue.tr){const p=X(x.t);c.fillStyle=css('--line2');c.fillRect(Math.round(p),T,1,Bm-T);if(x.title!==lab&&p-last>88){c.fillStyle=css('--dim');c.save();c.beginPath();c.rect(p+3,Bm,84,16);c.clip();c.fillText(x.title,p+3,h-4);c.restore();last=p;lab=x.title}}}
  const line=(st,col,off,lw)=>{const n=st.length,step=Math.max(1,Math.floor(n/w/2));c.strokeStyle=col;c.lineWidth=lw;c.beginPath();let first=true;for(let i=29;i<n;i+=step){let m=-70;for(let k=i;k<Math.min(n,i+step);k++)if(st[k]>m)m=st[k];const x=X((i-15)/10+off),y=Y(m);first?c.moveTo(x,y):c.lineTo(x,y);first=false}c.stroke();c.lineWidth=1};
  line(an.st,SM.rep?css('--dim'):css('--bone'),0,1.5);if(SM.rep)line(SM.rep.st,css('--ok'),SM.rep.o.start,1.6);
  if(SM.o.start>0){c.fillStyle='rgba(11,12,14,.72)';c.fillRect(0,T,X(SM.o.start),Bm-T)}
  c.fillStyle=css('--err');const px=an.dur*10/w;for(let x=0;x<w;x++){let n=0;for(let k=Math.floor(x*px);k<Math.floor((x+1)*px);k++)n+=an.clip[k]||0;if(n){const hh=Math.min(9,2+Math.log2(1+n)*1.2);c.fillRect(x,0,1,hh)}}
  for(const x of an.gaps){const p=X(x.t),on=SM.gaps.get(x.t)&&x.t>SM.o.start;c.fillStyle=on?css('--warn'):css('--line2');c.fillRect(p-1,T,2,Bm-T);c.beginPath();c.moveTo(p-6,T-2);c.lineTo(p+6,T-2);c.lineTo(p,T+7);c.fill();if(SM.sel===x.t){c.strokeStyle=css('--bone');c.strokeRect(p-7.5,T-4.5,15,13)}}
  if(SM.prev&&SM.prev.k==='orig'&&SM.aud){c.fillStyle='#fff';c.fillRect(X(SM.aud.currentTime)-.75,T,1.5,Bm-T)}
}
async function drawGap(){const cv=$('#smGap');if(!cv)return;const g=SM.an.gaps.find(x=>x.t===SM.sel);if(!g)return;const on=SM.prev&&SM.prev.k==='gap'&&SM.prev.t===g.t?SM.prev.on:SM.gaps.get(g.t);const k=g.t+'|'+!!on;if(!SM.pbuf.has(k)){if(SM.step!=='render')SM.getPrev(g.t,!!on).then(()=>drawGap()).catch(()=>{});return}
  const r=SM.pbuf.get(k),q=smGeo(cv);if(!q)return;const{c,w,h}=q,n=r.L.length,st=n/w,m=h/2;c.fillStyle='rgba(255,178,36,.16)';c.fillRect(r.at*r.fs/st,0,g.d*r.fs/st,h);c.fillStyle=css('--smoke');for(let x=0;x<w;x++){let p=0;for(let i=Math.floor(x*st),e=Math.min(n,Math.floor((x+1)*st));i<e;i+=4){const a=Math.abs(r.L[i]);if(a>p)p=a}c.fillRect(x,m-p*m,1,Math.max(1,p*h))}
  if(SM.prev&&SM.prev.k==='gap'&&SM.prev.t===g.t){c.fillStyle='#fff';c.fillRect((getCtx().currentTime-SM.prev.at)*r.fs/st-.75,0,1.5,h)}}
function drawMinis(){ // small pictures from the loaded set
  const an=SM.an;for(const cv of $$('#master .smm')){const i=+cv.dataset.mini;cv.hidden=!an;if(!an)continue;const g=smGeo(cv);if(!g)continue;const{c,w,h}=g,poly=(a,f,col)=>{c.strokeStyle=col;c.lineWidth=1.4;c.beginPath();for(let x=0;x<w;x++){const y=f(a[Math.min(a.length-1,Math.floor(x/w*a.length))]);x?c.lineTo(x,y):c.moveTo(x,y)}c.stroke()};
    const gp=an.gaps.find(x=>SM.gaps.get(x.t))||an.gaps[0],e=SM.rep&&SM.rep.echo[0];
    if(i===0)poly(an.st.subarray(30),v=>h-2-clamp((v+26)/22)*(h-4),css('--bone'));
    else if(i===1||i===2){if(!gp){cv.hidden=true;continue}const k=gp.t+'|true',r=SM.pbuf.get(k);if(!r){if(SM.step==='ready')SM.getPrev(gp.t,true).then(()=>drawMinis()).catch(()=>{});continue}
      if(i===1){const a=r.curve,mx=Math.max(...a),mn=Math.min(...a);poly(a,v=>h-3-(v-mn)/(mx-mn||1)*(h-6),css('--cB'));const b=a.indexOf(mx);c.fillStyle=css('--bone');c.beginPath();c.arc(b/a.length*w,3,3,0,7);c.fill();c.fillStyle=css('--smoke');c.font='10.5px "Space Grotesk",sans-serif';const t=num(60/r.B,0)+' BPM';c.fillText(t,clamp(b/a.length*w+8,0,w-52),11)}
      else{const a=Math.floor((r.at-1.5)*r.fs),n=Math.floor((3+gp.d)*r.fs);for(let x=0;x<w;x++){let p=0;for(let j=a+Math.floor(x/w*n),z=a+Math.floor((x+1)/w*n);j<z;j+=3){const v=Math.abs(r.L[j]||0);if(v>p)p=v}const t=(x/w*n)/r.fs-1.5;c.fillStyle=t>=0&&t<gp.d?css('--warn'):css('--smoke');c.fillRect(x,h/2-p*h/2,1,Math.max(1,p*h))}}}
    else if(i===3){const lv=SM.rep?SM.rep.level:SM.lv;if(!lv){if(SM.step==='ready'&&SM.o.level)SM.lvReq();cv.hidden=!lv&&!SM.o.level;continue}c.strokeStyle=css('--line2');c.beginPath();c.moveTo(0,h/2);c.lineTo(w,h/2);c.stroke();poly(lv,v=>h/2-v/2.2*(h/2-2),css('--cD'))}
    else if(i===4){const r=SM.rep;if(!r){const a=an.pk;poly(a,v=>h-2-v*(h-4),css('--smoke'));continue}const n=r.red.length;c.fillStyle=css('--err');for(let k=0;k<n;k++){const d=-20*Math.log10(r.red[k]);c.fillRect(k/n*w,0,Math.max(1,w/n-.6),clamp(d/8)*h)}}
    else if(SM.cue){const T=SM.cue.tr;T.forEach((x,k)=>{const a=x.t/an.dur*w,b=(k+1<T.length?T[k+1].t:an.dur)/an.dur*w;c.fillStyle=k%2?css('--line2'):css('--smoke');c.fillRect(a,h*0.3,Math.max(1,b-a-1),h*0.4)})}else cv.hidden=true}
}
SM.lvReq=async function(){if(this.lvBusy)return;this.lvBusy=1;try{this.lv=(await this.call('plan',{o:{...this.opts(),gaps:[]}})).level;if(this.lv)drawMinis()}catch(e){}finally{this.lvBusy=0}};
function smKey(e){if(e.key===' '&&!/INPUT|SELECT|BUTTON|SUMMARY/.test(e.target.tagName)){e.preventDefault();if(SM.playing())SM.quiet();else if(SM.an)SM.playAt(SM.o.start)}else if(e.key==='Escape'&&SM.playing())SM.quiet()}
function bindSm(){
  const el=$('#master');
  el.addEventListener('click',async e=>{const q=s=>e.target.closest(s);let b;
    if(b=q('[data-gp]')){const[t,on]=b.dataset.gp.split('|');if(b.classList.contains('on')){SM.quiet();return}if(SM.sel!==+t){SM.sel=+t;renderSm()}SM.playGap(+t,on==='1');return}
    if(q('#smPlay')){SM.prev&&SM.prev.k==='orig'?SM.quiet():SM.playAt(SM.lastT??SM.o.start);return}
    if(b=q('#smCv')){const r=b.getBoundingClientRect(),x=e.clientX-r.left,g=SM.an.gaps.map(v=>({v,d:Math.abs(v.t/SM.an.dur*r.width-x)})).filter(v=>v.d<(matchMedia('(pointer:coarse)').matches?16:8)).sort((p,q)=>p.d-q.d)[0];if(g){SM.sel=g.v.t;renderSm();$('.smgr.sel')?.scrollIntoView({block:'nearest',behavior:'smooth'})}else{SM.lastT=x/r.width*SM.an.dur;SM.playAt(SM.lastT)}return}
    if(b=q('#smGap')){const r=b.getBoundingClientRect(),k=SM.pbuf.get(SM.sel+'|'+!!SM.gaps.get(SM.sel));if(k)SM.playGap(SM.sel,!!SM.gaps.get(SM.sel),(e.clientX-r.left)/r.width*k.L.length/k.fs);return}
    if(b=q('[data-sa]')){const a=b.dataset.sa;
      if(a==='pick')$('#inSm').click();else if(a==='info')openModal('smintro');else if(a==='go')SM.go();else if(a==='cancel'){b.disabled=true;SM.worker().postMessage({k:'stop'})}
      else if(a==='again'){SM.step='ready';renderSm()}
      else if(a==='here'){const t=SM.aud&&SM.prev&&SM.prev.k==='orig'?SM.aud.currentTime:SM.lastT;if(t==null){toast('Erst in der Kurve auf die gewünschte Stelle klicken.');return}smSetStart(t)}
      else if(a==='list'){if(await copyText(cueList(SM.cue,SM.rep.o.start,SM.rep.dur)))toast('Tracklist kopiert')}
      else if(a==='report')download(SM.base()+' Report.txt',smReport(),'text/plain;charset=utf-8');
      else if(a==='cue'){const n=SM.rep.name.replace(/\.wav$/i,'')+'.cue',tx=cueWrite(SM.cue,SM.rep.o.start,SM.rep.dur,SM.rep.name,SM.o.fmt);if(SM.handle&&xmlApi()){try{const h=await pickSaveFile({suggestedName:n,startIn:SM.handle,types:[{description:'CUE',accept:{'application/x-cue':['.cue']}}]});await writeFile(h,tx);toast('CUE gespeichert')}catch(x){if(x.name!=='AbortError')download(n,tx,'application/x-cue')}}else download(n,tx,'application/x-cue')}
      return}
    if((b=q('.smgr'))&&!q('label')&&!q('button')){const t=+b.dataset.gap;SM.sel=SM.sel===t?null:t;renderSm()}});
  el.addEventListener('change',e=>{const t=e.target;if(t.dataset.gt){SM.gaps.set(+t.dataset.gt,t.checked);renderSm()}else if(t.dataset.so){SM.o[t.dataset.so]=t.checked;SM.lv=null;renderSm()}else if(t.id==='smTarget')SM.o.target=+t.value;else if(t.id==='smFmt')SM.o.fmt=t.value;else if(t.id==='smStart'){const v=smParse(t.value);if(!Number.isFinite(v)||v>SM.an.dur-30){toast('Bitte eine Zeit wie 1:30 eingeben, mindestens 30 Sekunden vor dem Ende.',1);renderSm()}else smSetStart(v)}});
  el.addEventListener('pointermove',e=>{const cv=e.target.closest&&e.target.closest('#smCv');if(!cv||!SM.an)return;const r=cv.getBoundingClientRect(),t=(e.clientX-r.left)/r.width*SM.an.dur,tr=SM.cue&&[...SM.cue.tr].reverse().find(x=>x.t<=t);const h=$('#smHov');if(h)h.textContent=`${fmtT(t)} · ${num(SM.an.st[Math.min(SM.an.st.length-1,Math.round(t*10)+15)])} LUFS${tr?' · '+tr.title:''}`});
  $('#inSm').addEventListener('change',e=>{const f=[...e.target.files];e.target.value='';if(f.length)SM.take(f)});
}
function smSetStart(v){SM.o.start=Math.max(0,Math.round(v*100)/100);if(v>SM.an.first+1&&!SM.o.fadeIn&&!SM.o.sweep){SM.o.fadeIn=true;toast('Einblenden ist jetzt an, weil du mitten im Set startest.')}SM.lv=null;renderSm()}

/* ================= hear a transition: both tracks beat-matched, bass swap on your cues =================
   The next track starts so that its B (bass swap) meets the H (or F) of the running one. Tempo follows the running track, loudness is matched. */
const MIX={i:null,st:'stop',req:0,nodes:null,all:false,o:{},cache:new Map(),PRE:4,POST:8,
  beatOff(t,x){const g=t.analysis.grid;if(!g||g.q<1.5)return 0;return Math.abs(g.drift)>=DRIFT_T?gridErr(t,x):g.res/1000}, // where the beat really is, not where the grid says
  time(t,b){const x=barT(t.analysis,b);return x+this.beatOff(t,x)+offOf(t)}, // bar → seconds in the decoded file
  key:i=>PLAN.ids[i-1]+'>'+PLAN.ids[i],
  plan(X,Y,o={}){const cx=computeCues(X),cy=computeCues(Y);let E=cx.G,ex='H';if(o.exit==='F'&&cx.X!=null){E=cx.X;ex='F'}
    const sw=cy.B!=null?cy.B:cy.A+16;let L=o.len||clamp(sw-cy.A,8,32);L=Math.max(4,Math.min(L,Math.floor(E-Math.max(0,cx.A)),Math.floor(sw)));
    const x0=Math.max(0,E-L-this.PRE),pre=E-L-x0,x1=E+this.POST,y0=sw-L,xs=this.time(X,E-L),xe=this.time(X,x1),ys=this.time(Y,y0),ye=this.time(Y,sw+this.POST),rate=(ye-ys)/(xe-xs),t0=this.time(X,x0);
    const g=clamp(X.analysis.lufs-Y.analysis.lufs,-9,9);
    return{E,ex,L,sw,x0,pre,y0,rate,t0,xs,xe,ys,dur:xe-t0,tin:xs-t0,tsw:this.time(X,E)-t0,beat:(xe-xs)/((L+this.POST)*4),gain:Math.pow(10,g/20),gdb:g,noB:cy.B==null,bars:L+pre+this.POST}},
  graph(c,m,bx,by,at,from=0,dest=c.destination){ // same graph for listening and for the offline check
    const comp=c.createDynamicsCompressor();comp.threshold.value=-2;comp.knee.value=0;comp.ratio.value=20;comp.attack.value=0.002;comp.release.value=0.08;const mg=c.createGain();mg.gain.value=0.6;mg.connect(comp);comp.connect(dest);
    const ch=()=>{const lo=c.createBiquadFilter(),hi=c.createBiquadFilter(),g=c.createGain();lo.type='lowshelf';lo.frequency.value=190;hi.type='highshelf';hi.frequency.value=5000;lo.connect(hi);hi.connect(g);g.connect(mg);return{lo,hi,g}},X=ch(),Y=ch(),T=t=>Math.max(c.currentTime,at+t-from),KILL=-36;
    const auto=(p,pts)=>{let v=pts[0][1];for(let k=0;k<pts.length;k++){const[t,x]=pts[k];if(t<=from)v=x;if(k&&pts[k-1][0]<from&&t>from){const[a,b]=pts[k-1];v=b+(x-b)*(from-a)/(t-a)}}p.setValueAtTime(v,Math.max(c.currentTime,at));for(const[t,x]of pts)if(t>from)p.linearRampToValueAtTime(x,T(t))};
    const b=m.beat,S=m.tsw,end=m.dur;
    auto(X.lo.gain,[[0,0],[S-b,0],[S,KILL],[end,KILL]]);auto(X.hi.gain,[[0,0],[S,0],[S+16*b,-10],[end,-14]]);auto(X.g.gain,[[0,1],[S,1],[S+8*b,0.8],[end-b,0],[end,0]]);
    auto(Y.lo.gain,[[0,KILL],[S-b,KILL],[S,0],[end,0]]);auto(Y.hi.gain,[[0,-8],[m.tin,-8],[m.tin+Math.min(16,m.L*2)*b,0],[end,0]]);auto(Y.g.gain,[[0,0],[m.tin,0.05*m.gain],[m.tin+8*b,m.gain],[end,m.gain]]);
    const sx=c.createBufferSource(),sy=c.createBufferSource();sx.buffer=bx;sy.buffer=by;sy.playbackRate.value=m.rate;sx.connect(X.lo);sy.connect(Y.lo);
    const run=(s,rel,off,rate)=>{let t=rel-from,o=off;if(t<0){o-=t*rate;t=0}if(o<0){t-=o/rate;o=0}s.start(at+t,o)};run(sx,0,m.t0,1);run(sy,m.tin,m.ys,m.rate);
    const fin=c.createGain();return{sx,sy,X,Y,mg,comp,stop(){for(const s of[sx,sy]){s.onended=null;try{s.stop()}catch(e){}}try{mg.gain.cancelScheduledValues(0);mg.gain.setTargetAtTime(0,c.currentTime,0.01)}catch(e){}setTimeout(()=>{try{comp.disconnect()}catch(e){}},120)}}},
  pos(){return this.nodes?clamp(getCtx().currentTime-this.at+this.from,0,this.m.dur):this.last||0},
  stop(keep){this.req++;if(this.nodes){this.last=this.pos();this.nodes.stop();this.nodes=null}clearTimeout(this.tm);cancelAnimationFrame(this.raf);if(!keep)this.all=false;if(this.st!=='stop'){this.st='stop';this.mark()}},
  async play(i,from=0){
    const X=state.tracks.get(PLAN.ids[i-1]),Y=state.tracks.get(PLAN.ids[i]);if(!X||!Y)return;const all=this.all;stop();this.stop(true);this.all=all;const r=this.req;
    if(this.i!==i){this.i=i;this.pk=this.key(i);this.last=0;this.m=null;this.w=null;this.panel()}
    if(!X.file||!Y.file){toast('Zum Anhören fehlt die Musikdatei. Musikordner oder Stick verbinden.',1);this.all=false;return}
    this.st='load';this.mark();
    try{const c=getCtx();if(c.state==='suspended')await c.resume();
      const todo=[X,Y].filter(t=>!t.analysis).map(t=>t.id);if(todo.length){await analyzeIds(todo);if(r!==this.req)return}if(!X.analysis||!Y.analysis)throw new Error('Dieser Track lässt sich nicht analysieren.');
      this.m=this.plan(X,Y,this.o[this.key(i)]);if(this.m.L<4||!(this.m.rate>0.7&&this.m.rate<1.4))throw new Error('Die Tempi liegen zu weit auseinander zum Mischen.');
      const[bx,by]=await Promise.all([getPreview(X),getPreview(Y)]);if(r!==this.req)return;this.waves(i,X,Y,bx,by);
      this.at=c.currentTime+0.08;this.from=clamp(from,0,this.m.dur-1);this.nodes=this.graph(c,this.m,bx,by,this.at,this.from);this.st='play';this.mark();
      this.tm=setTimeout(()=>{const nx=this.all&&i+1<PLAN.ids.length;this.last=0;this.stop(true);this.last=0;if(nx)this.play(i+1);else{this.all=false;this.draw();this.mark()}},(this.m.dur-this.from)*1000+120);
      if(all&&i+1<PLAN.ids.length){const N=state.tracks.get(PLAN.ids[i+1]);if(N&&N.file)setTimeout(()=>{if(this.st==='play'&&this.i===i)getPreview(N).catch(()=>{})},6000)}
      const tick=()=>{if(!this.nodes)return;this.draw();this.raf=requestAnimationFrame(tick)};tick()}
    catch(e){if(r!==this.req)return;this.st='stop';this.all=false;this.mark();toast(e.message,1)}},
  toggle(i){if(this.i===i&&this.st!=='stop')this.stop();else this.play(i,this.i===i?(this.last&&this.m&&this.last<this.m.dur-2?this.last:0):0)},
  open(i){if(this.i===i){this.stop();this.i=null;renderPlan();return}this.play(i)},
  panel(){renderPlan();$('.pmix')?.scrollIntoView({block:'nearest',behavior:'smooth'})},
  /* three-band picture of exactly the part that is mixed */
  waves(i,X,Y,bx,by){const m=this.m,k=this.key(i)+JSON.stringify(this.o[this.key(i)]||0);if(this.w&&this.w.k===k)return;this.w={k,x:bands3(bx,m.t0,m.dur,1),y:bands3(by,m.ys-m.tin*m.rate,m.dur*m.rate,1)};this.draw()},
  html(i){const X=state.tracks.get(PLAN.ids[i-1]),Y=state.tracks.get(PLAN.ids[i]);if(!X.analysis||!Y.analysis)return`<div class="pmix" data-mix="${i}"><div class="pnote">Wird vorbereitet …</div></div>`;const o=this.o[this.key(i)]||{},m=this.plan(X,Y,o),cx=computeCues(X),pc=(m.rate-1)*100;
    return`<div class="pmix" data-mix="${i}"><div class="pmh"><button class="plbtn" data-mx="toggle" aria-label="Übergang abspielen oder stoppen"><svg viewBox="0 0 24 24">${this.st!=='stop'?ICO_STOP:ICO_PLAY}</svg></button><div class="seg" role="group" aria-label="Ausstieg"><button data-mx="exit:H" class="${m.ex==='H'?'on':''}">Ausstieg H</button><button data-mx="exit:F" class="${m.ex==='F'?'on':''}" ${cx.X==null?'disabled':''}>Früher (F)</button></div><div class="seg" role="group" aria-label="Länge in Takten">${[0,8,16,32].map(n=>`<button data-mx="len:${n}" class="${(o.len||0)===n?'on':''}">${n||'Auto'}</button>`).join('')}</div><button class="lnk" data-mx="close">schließen</button></div>
    <canvas id="mixCv" aria-label="Beide Tracks im Übergang, Klick springt"></canvas>
    <div class="pnote">${m.L} Takte überblenden, Bass Swap ${m.noB?'nach 16 Takten (kein B gefunden)':'auf B'} bei ${m.ex}. ${Math.abs(pc)<0.05?'Tempo passt':`„${esc(Y.title)}“ läuft ${pc>0?'+':'−'}${num(Math.abs(pc))} %`}${Math.abs(m.gdb)>=0.5?`, ${m.gdb>0?'+':'−'}${num(Math.abs(m.gdb))} dB`:''}. ${Math.abs(pc)>6?'<span class="pw">Großer Temposprung, das klingt unnatürlich.</span>':'Die Tonhöhe ändert sich mit, wie ohne Master Tempo.'}</div></div>`},
  mark(){for(const b of $$('#plan [data-hear],#dSet [data-hear]')){const on=+b.dataset.hear===this.i&&this.st!=='stop';b.classList.toggle('on',on);b.querySelector('svg').innerHTML=on?ICO_STOP:ICO_PLAY}const t=$('.pmix [data-mx=toggle] svg');if(t)t.innerHTML=this.st!=='stop'?ICO_STOP:ICO_PLAY;const a=$('#pAllHear');if(a){a.classList.toggle('on',this.all&&this.st!=='stop');a.lastChild.textContent=this.all&&this.st!=='stop'?'Stopp':'Übergänge anhören'}},
  draw(){const cv=$('#mixCv');if(!cv)return;const g=smGeo(cv);if(!g)return;const{c,w,h}=g,m=this.m,W=this.w;if(!m||!W)return;const P=w/m.dur,lane=(h-18)/2,F='"Space Grotesk",sans-serif',now=this.nodes?this.pos():this.last||0;
    for(let b=0;b<=m.bars;b++){const x=(b<m.pre?b:b)*m.beat*4*P*1;c.fillStyle=(b-m.pre-m.L)%8===0?css('--line2'):css('--line');c.fillRect(Math.round(x),0,1,h-16)}
    const one=(d,y0,al)=>{const n=d.n;for(let x=0;x<w;x++){const i=Math.min(n-1,Math.floor(x/w*n)),t=x/w*m.dur,a=al(t);if(a<=0.01)continue;const mid=y0+lane/2,H=lane/2-2,lo=d.lo[i]*(a),mi=d.mi[i]*a,hi=d.hi[i]*a,kl=d.kill(t);c.globalAlpha=t<now?1:.62;c.fillStyle=css3.lo;let k=lo*kl*H;c.fillRect(x,mid-k,1,k*2);c.fillStyle=css3.mi;k=mi*H;c.fillRect(x,mid-k,1,k*2);c.fillStyle=css3.hi;k=hi*H;c.fillRect(x,mid-k,1,k*2)}c.globalAlpha=1},css3={lo:css('--cL'),mi:css('--cF'),hi:css('--bone')};
    const S=m.tsw,b=m.beat;W.x.kill=t=>clamp(1-(t-(S-b))/b,0.05,1);W.y.kill=t=>clamp((t-(S-b))/b,0.05,1);
    one(W.x,0,t=>t<S?1:t<S+8*b?1-.2*(t-S)/(8*b):clamp(.8*(1-(t-S-8*b)/Math.max(.1,m.dur-b-S-8*b))));one(W.y,lane+2,t=>t<m.tin?0:clamp(.05+(t-m.tin)/(8*b)));
    const sx=S*P;c.fillStyle=css('--cB');c.fillRect(sx-1,0,2,h-16);c.font='600 10.5px '+F;c.fillText('Bass Swap',clamp(sx+5,0,w-60),h-4);c.fillStyle=css('--cA');c.fillRect(m.tin*P-.5,lane+2,1.5,lane);c.fillStyle=css('--dim');c.fillText('Einstieg',clamp(m.tin*P+4,0,w-50),h-4);
    c.font='600 11px '+F;for(const[t,y]of[[state.tracks.get(PLAN.ids[this.i-1]),12],[state.tracks.get(PLAN.ids[this.i]),lane+14]])if(t){c.fillStyle='rgba(11,12,14,.7)';c.fillRect(4,y-11,Math.min(w-8,c.measureText(t.title).width+8),15);c.fillStyle=css('--bone');c.fillText(t.title,8,y)}
    if(now>0){c.fillStyle='#fff';c.fillRect(now*P-.75,0,1.5,h-16)}}
};
function bands3(buf,t0,dur,q){const sr=buf.sampleRate,L=buf.getChannelData(0),R=buf.numberOfChannels>1?buf.getChannelData(1):L,n=1100,o={n,lo:new Float32Array(n),mi:new Float32Array(n),hi:new Float32Array(n)},a=1-Math.exp(-2*Math.PI*160/sr),b=1-Math.exp(-2*Math.PI*3000/sr);let l1=0,l2=0,h1=0;const s0=Math.floor(t0*sr),N=Math.floor(dur*sr),st=N/n;
  for(let k=0;k<n;k++){let x=0,y=0,z=0;for(let i=s0+Math.floor(k*st),e=s0+Math.floor((k+1)*st);i<e;i++){const v=i>=0&&i<L.length?(L[i]+R[i])*.5:0;l1+=a*(v-l1);l2+=a*(l1-l2);h1+=b*(v-h1);const A=Math.abs(l2),B=Math.abs(h1-l2),C=Math.abs(v-h1);if(A>x)x=A;if(B>y)y=B;if(C>z)z=C}o.lo[k]=x;o.mi[k]=y;o.hi[k]=z}
  let m=0.05;for(let k=0;k<n;k++)m=Math.max(m,o.lo[k],o.mi[k]);for(const c of['lo','mi','hi'])for(let k=0;k<n;k++)o[c][k]=Math.min(1,o[c][k]/m*(c==='hi'?.8:c==='mi'?.85:1));return o}

/* ================= sound map: tracks that sound alike lie next to each other =================
   Built from the fingerprints of the analysis: timbre of the groove, rhythm inside the beat, how much is kick, break, bass and air. Nothing is learned or sent anywhere. */
const MAP={on:false,col:'key',pts:[],hov:null,sig:'',raf:0,it:0,vc:new WeakMap(),sc:null,path:true,
  vec(t){const a=t.analysis;if(this.vc.has(a))return this.vc.get(a);const B=bRows(a);if(!B)return null;const nb=a.rms.length,Q=[];for(let q=0;q<nb*4;q++)if(!a.kk||a.kk[q]>=55)Q.push(q);const use=Q.length>64?Q:Array.from({length:nb*4},(_,q)=>q),step=Math.max(1,Math.floor(use.length/360)),m=new Float64Array(NBD),g=new Float64Array(SUB*3);let n=0;
    for(let i=0;i<use.length;i+=step){const r=B[use[i]];if(!r)continue;n++;for(let u=0;u<SUB;u++){const o=u*FD;let l=0,d=0,h=0;for(let j=0;j<NBD;j++){const v=r[o+j];m[j]+=v/SUB;if(j<8)l+=v/8;else if(j<22)d+=v/14;else h+=v/10}g[u]+=l;g[SUB+u]+=d;g[2*SUB+u]+=h}}
    if(!n)return null;const v=[];let mean=0;for(let j=0;j<NBD;j++){m[j]/=n;mean+=m[j]/NBD}for(let j=0;j<NBD;j++)v.push([m[j]-mean,1/Math.sqrt(NBD)*1.25]);
    for(let b=0;b<3;b++){let s=0;for(let u=0;u<SUB;u++){g[b*SUB+u]/=n;s+=g[b*SUB+u]/SUB}for(let u=0;u<SUB;u++)v.push([g[b*SUB+u]-s,1/Math.sqrt(SUB*3)*1.15])}
    const st=structure(a),kick=st.kb.reduce((x,y)=>x+y,0)/nb,top=pct(a.rms,.8);let dyn=0;for(const x of a.rms)dyn+=Math.min(18,Math.max(0,top-x))/nb;
    v.push([kick,.35],[dyn,.35],[t.bpm||150,.4]);for(const x of a.parts||[])v.push([x,.22]);this.vc.set(a,v);return v},
  space(ids){ // weighted z-scores over the tracks shown
    const T=ids.map(id=>state.tracks.get(id)).filter(t=>t&&t.analysis),V=T.map(t=>this.vec(t)).map((v,i)=>v?{t:T[i],v}:null).filter(Boolean);if(V.length<4)return[];const D=V[0].v.length;
    for(let d=0;d<D;d++){let m=0,s=0;for(const x of V)m+=x.v[d][0]/V.length;for(const x of V)s+=(x.v[d][0]-m)**2/V.length;s=Math.sqrt(s)||1;for(const x of V){x.z=x.z||new Float64Array(D);x.z[d]=clamp((x.v[d][0]-m)/s,-2.6,2.6)*x.v[d][1]}}
    return V},
  dist(a,b){let s=0;for(let i=0;i<a.length;i++)s+=(a[i]-b[i])**2;return Math.sqrt(s)},
  similar(t,n=5){const k=t.id+'|'+n+'|'+state.cur+'|'+[...state.tracks.values()].filter(x=>x.analysis).length;if(this.sc&&this.sc.k===k)return this.sc.r;const r=this.similar0(t,n);this.sc={k,r};return r},
  similar0(t,n){const ids=(state.cur>=0?state.playlists[state.cur].ids:state.order).concat(t.id),V=this.space([...new Set(ids)].length>3&&[...new Set(ids)].filter(i=>state.tracks.get(i)?.analysis).length>=6?[...new Set(ids)]:state.order),me=V.find(x=>x.t===t);if(!me)return[];const all=V.filter(x=>x!==me).map(x=>({t:x.t,d:this.dist(me.z,x.z)})).sort((a,b)=>a.d-b.d),md=all.length?all[all.length>>1].d:1;return all.slice(0,n).map(x=>({t:x.t,p:Math.round(100*clamp(1-0.5*x.d/md))}))},
  build(){ // PCA start, then t-SNE step by step, so you can watch the map find itself
    const ids=state.view,sig=ids.filter(i=>state.tracks.get(i)?.analysis).join();if(sig===this.sig&&this.pts.length)return;this.sig=sig;const V=this.space(ids);this.pts=[];this.it=0;if(!V.length)return;const n=V.length,D=V[0].z.length,old=new Map((this.prev||[]).map(p=>[p.t.id,p]));
    const pc=()=>{let w=Float64Array.from({length:D},(_,i)=>Math.sin(i*12.9898)*.5);return w},dirs=[];for(let k=0;k<2;k++){let w=pc().map((x,i)=>x+(k?Math.cos(i*3.1):0));for(let it=0;it<30;it++){const o=new Float64Array(D);for(const x of V){let d=0;for(let i=0;i<D;i++)d+=x.z[i]*w[i];for(let i=0;i<D;i++)o[i]+=d*x.z[i]}for(const p of dirs){let d=0;for(let i=0;i<D;i++)d+=o[i]*p[i];for(let i=0;i<D;i++)o[i]-=d*p[i]}let s=0;for(const v of o)s+=v*v;s=Math.sqrt(s)||1;w=o.map(v=>v/s)}dirs.push(w)}
    this.pts=V.map(x=>{let a=0,b=0;for(let i=0;i<D;i++){a+=x.z[i]*dirs[0][i];b+=x.z[i]*dirs[1][i]}const o=old.get(x.t.id);return{t:x.t,z:x.z,x:o?o.x:a*.05,y:o?o.y:b*.05,vx:0,vy:0,gx:1,gy:1}});
    const P=new Float64Array(n*n),perp=Math.min(14,Math.max(3,(n-1)/3)),H=Math.log(perp);for(let i=0;i<n;i++){const d=V.map((x,j)=>j===i?Infinity:this.dist(V[i].z,x.z)**2);let lo=0,hi=Infinity,b=1;for(let k=0;k<40;k++){let s=0,e=0;for(let j=0;j<n;j++)if(j!==i){const p=Math.exp(-d[j]*b);s+=p;e+=d[j]*p}const h=s>0?Math.log(s)+b*e/s:0;if(Math.abs(h-H)<1e-4)break;if(h>H){lo=b;b=hi===Infinity?b*2:(b+hi)/2}else{hi=b;b=(lo+b)/2}}let s=0;for(let j=0;j<n;j++)if(j!==i){P[i*n+j]=Math.exp(-d[j]*b);s+=P[i*n+j]}for(let j=0;j<n;j++)P[i*n+j]/=s||1}
    this.P=new Float64Array(n*n);for(let i=0;i<n;i++)for(let j=0;j<n;j++)this.P[i*n+j]=Math.max(1e-12,(P[i*n+j]+P[j*n+i])/(2*n));this.prev=this.pts;this.max=n>300?260:420;this.run()},
  step(){const p=this.pts,n=p.length,P=this.P,ex=this.it<90?4:1,mom=this.it<120?.5:.8,eta=Math.max(8,n/4);let Z=0;const q=this.q&&this.q.length===n*n?this.q:(this.q=new Float64Array(n*n));for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const dx=p[i].x-p[j].x,dy=p[i].y-p[j].y,v=1/(1+dx*dx+dy*dy);q[i*n+j]=q[j*n+i]=v;Z+=2*v}
    for(let i=0;i<n;i++){let a=0,b=0;for(let j=0;j<n;j++)if(j!==i){const v=q[i*n+j],f=4*(ex*P[i*n+j]-v/Z)*v;a+=f*(p[i].x-p[j].x);b+=f*(p[i].y-p[j].y)}const r=p[i];r.gx=Math.sign(a)===Math.sign(r.vx)?Math.max(.05,r.gx*.8):r.gx+.2;r.gy=Math.sign(b)===Math.sign(r.vy)?Math.max(.05,r.gy*.8):r.gy+.2;r.vx=mom*r.vx-eta*r.gx*a;r.vy=mom*r.vy-eta*r.gy*b}
    let mx=0,my=0;for(const r of p){r.x+=r.vx;r.y+=r.vy;mx+=r.x/n;my+=r.y/n}for(const r of p){r.x-=mx;r.y-=my}this.it++},
  run(){cancelAnimationFrame(this.raf);const go=()=>{if(!this.on||!$('#mapCv'))return;const t=performance.now();while(this.it<this.max&&performance.now()-t<9)this.step();this.draw();if(this.it<this.max)this.raf=requestAnimationFrame(go)};go()},
  settle(){while(this.it<this.max)this.step()},
  scr(w,h){const p=this.pts;let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const r of p){x0=Math.min(x0,r.x);x1=Math.max(x1,r.x);y0=Math.min(y0,r.y);y1=Math.max(y1,r.y)}const s=Math.min((w-110)/Math.max(.001,x1-x0),(h-70)/Math.max(.001,y1-y0)),sx=isM()?(w-60)/Math.max(.001,x1-x0):Math.min(s*1.7,(w-130)/Math.max(.001,x1-x0)),sy=(h-70)/Math.max(.001,y1-y0);for(const r of p){r.sx=w/2+(r.x-(x0+x1)/2)*sx;r.sy=h/2+(r.y-(y0+y1)/2)*sy}},
  color(t){if(this.col==='key')return t.key?`hsl(${(t.key.n-1)*30} ${t.key.l==='A'?62:74}% ${t.key.l==='A'?56:68}%)`:css('--dim');if(this.col==='e')return['#5B8CFF','#45C2D8','#7BD65A','#FFB224','#F0443A'][clamp(stars(t),1,5)-1];const b=state.view.map(i=>state.tracks.get(i)?.bpm||0).filter(Boolean),lo=Math.min(...b),hi=Math.max(...b);return`hsl(${220-220*clamp((t.bpm-lo)/Math.max(1,hi-lo))} 75% 62%)`},
  draw(){const cv=$('#mapCv');if(!cv)return;const g=smGeo(cv);if(!g)return;const{c,w,h}=g;this.scr(w,h);const F='"Space Grotesk",sans-serif',foc=this.pts.find(p=>p.t.id===state.focus),near=foc?this.similar(foc.t,5).map(x=>this.pts.find(p=>p.t===x.t)).filter(Boolean):[];
    // soft clouds
    for(const p of this.pts){const r=34,gr=c.createRadialGradient(p.sx,p.sy,0,p.sx,p.sy,r);const col=this.color(p.t);gr.addColorStop(0,col.startsWith('hsl')?col.replace(')',' / .16)'):col+'29');gr.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=gr;c.fillRect(p.sx-r,p.sy-r,r*2,r*2)}
    const set=PLAN.ids.map(id=>this.pts.find(p=>p.t.id===id)).filter(Boolean);if(set.length>1&&this.path){c.strokeStyle=css('--bone');c.globalAlpha=.5;c.lineWidth=1.5;c.beginPath();set.forEach((p,i)=>i?c.lineTo(p.sx,p.sy):c.moveTo(p.sx,p.sy));c.stroke();c.globalAlpha=1}
    if(foc){c.strokeStyle=css('--bone');for(const n of near){c.globalAlpha=.55;c.beginPath();c.moveTo(foc.sx,foc.sy);c.lineTo(n.sx,n.sy);c.stroke()}c.globalAlpha=1}
    for(const p of this.pts){const s=stars(p.t),r=4+s*1.1,on=foc&&(p===foc||near.includes(p));c.globalAlpha=foc&&!on?.5:1;c.fillStyle=this.color(p.t);c.beginPath();c.arc(p.sx,p.sy,r,0,7);c.fill();if(PB.id===p.t.id&&PB.st!=='stop'){c.strokeStyle=css('--ok');c.lineWidth=2.5;c.beginPath();c.arc(p.sx,p.sy,r+5,0,7);c.stroke()}else if(p===foc||p===this.hov){c.strokeStyle=css('--bone');c.lineWidth=2;c.beginPath();c.arc(p.sx,p.sy,r+3,0,7);c.stroke()}c.lineWidth=1}c.globalAlpha=1;
    const used=[],lab=(p,strong)=>{c.font=(strong?'600 12px ':'11px ')+F;const tx=p.t.title.length>26?p.t.title.slice(0,25)+'…':p.t.title,tw=c.measureText(tx).width;let x=p.sx+12,y=p.sy+4;if(x+tw>w-4)x=p.sx-12-tw;const b=[x-2,y-11,x+tw+2,y+4];if(!strong&&used.some(u=>b[0]<u[2]&&b[2]>u[0]&&b[1]<u[3]&&b[3]>u[1]))return;used.push(b);if(strong){c.fillStyle='rgba(11,12,14,.82)';c.fillRect(b[0]-2,b[1]-1,b[2]-b[0]+4,b[3]-b[1]+3)}c.fillStyle=strong?css('--bone'):css('--smoke');c.fillText(tx,x,y)};
    if(this.hov)lab(this.hov,1);if(foc)lab(foc,1);for(const n of near)lab(n,1);if(this.pts.length<=60||!foc)for(const p of this.pts)if(this.pts.length<=160)lab(p,0)},
  hit(e){const cv=$('#mapCv'),r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,m=matchMedia('(pointer:coarse)').matches?26:16;let b=null,bd=m;for(const p of this.pts){const d=Math.hypot(p.sx-x,p.sy-y);if(d<bd){bd=d;b=p}}return b},
  html(){const n=state.view.filter(id=>state.tracks.get(id)?.analysis).length,open=state.view.filter(id=>{const t=state.tracks.get(id);return t&&!t.analysis&&t.file&&t.tempos.length}).length;
    return`<div class="mapw"><div class="maph"><div class="seg" role="group" aria-label="Farbe">${[['key','Key'],['e','Energie'],['bpm','Tempo']].map(([k,l])=>`<button data-mc="${k}" class="${this.col===k?'on':''}">${l}</button>`).join('')}</div>${PLAN.ids.length>1?`<button class="pchip ${this.path?'on':''}" data-mc="path">Set-Pfad</button>`:''}<span class="pnote">${n<4?'Mindestens vier analysierte Tracks nötig.':`${n} Tracks. Was nah beieinander liegt, klingt ähnlich. Klick spielt.`}${open?` ${open} noch nicht analysiert. <button class="lnk" data-mc="analyze">Analysieren</button>`:''}</span></div><canvas id="mapCv" aria-label="Klang-Karte"></canvas></div>`},
  show(v){this.on=v;state.map=v;renderBar();renderMain();if(v){this.sig='';this.build()}},
  render(){const m=$('#main');if(!$('#mapCv')||m.dataset.mh!==state.view.length+'|'+this.col+'|'+state.view.filter(i=>state.tracks.get(i)?.analysis).length){m.innerHTML=this.html();m.dataset.mh=state.view.length+'|'+this.col+'|'+state.view.filter(i=>state.tracks.get(i)?.analysis).length}this.build();this.draw()}
};

/* ================= share a set or playlist =================
   No server: everything sits behind the # of the link (browsers never send that part) or in a small file. Titles, artists, BPM, key, energy, length, order and optionally cues – no music, paths or comments. */
const SHARE={cur:null,LIM:7000,MAX:500,CK:['A','B','D','X','F','G'],
  b64(u){let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')},
  unb64(s){const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))},
  async pipe(u,T,cap){const r=new Blob([u]).stream().pipeThrough(T).getReader(),out=[];let n=0;for(;;){const{done,value}=await r.read();if(done)break;n+=value.length;if(n>cap){r.cancel();throw new Error('zu groß')}out.push(value)}const o=new Uint8Array(n);let p=0;for(const x of out){o.set(x,p);p+=x.length}return o},
  build(ids,name,cues){return{app:'WAVR Set',v:1,n:name,t:ids.map(id=>state.tracks.get(id)).filter(Boolean).map(t=>{
    const r=[t.title,t.artist,Math.round((t.bpm||0)*100)/100,t.cam||'',stars0(t)||0,Math.round(t.dur||0)];
    if(cues&&t.analysis&&cuesOn(t)){const ms=x=>x==null?null:Math.round(x*1000),c=this.cues(t);r.push([...this.CK.map(k=>ms(c[k])),ms(c.L0),c.LB])}return r})}},
  cues(t){ // what the sender really plays with: own rekordbox cues where they sit on a beat and fit together, otherwise the suggestion
    const ct=cueTimes(t),a=t.analysis,o=k=>{const x=ownAt(t,k);return x!=null&&Math.abs(barT(a,nearestPos(a,x,0.25))-x)<=0.03?x:null},c={A:o('A')??ct.A,B:o('B')??ct.B,L0:ct.L0,LB:ct.c.LB};
    for(const[p,q]of[['D','X'],['F','G']]){const x=o(p)??ct[p],y=o(q)??ct[q],ok=x!=null&&y!=null&&x<y&&y-x<90;c[p]=ok?x:ct[p];c[q]=ok?y:ct[q]}
    if(!(c.A<c.F))c.A=ct.A;if(c.B!=null&&!(c.A<c.B))c.B=ct.B!=null&&c.A<ct.B?ct.B:null;return c},
  async pack(d){const u=new TextEncoder().encode(JSON.stringify(d));return typeof CompressionStream==='function'?'1'+this.b64(await this.pipe(u,new CompressionStream('deflate-raw'),4e6)):'0'+this.b64(u)},
  async unpack(s){if(!/^[01][A-Za-z0-9_-]+$/.test(s)||s.length>400000)throw new Error('ungültig');let u=this.unb64(s.slice(1));if(s[0]==='1'){if(typeof DecompressionStream!=='function')throw new Error('Browser zu alt');u=await this.pipe(u,new DecompressionStream('deflate-raw'),1e6)}return this.check(JSON.parse(new TextDecoder().decode(u)))},
  check(d){ // links come from strangers: only plain, bounded values survive
    if(!d||!['WAVR Set','JAILR Set'].includes(d.app)||d.v!==1||!Array.isArray(d.t)||!d.t.length||d.t.length>this.MAX)throw new Error('Kein geteiltes Set');
    const str=(x,n)=>typeof x==='string'?x.replace(/[\u0000-\u001f‪-‮⁦-⁩]/g,' ').trim().slice(0,n):'',num=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b?x:0;
    return{n:str(d.n,80)||'Geteiltes Set',t:d.t.filter(Array.isArray).map(r=>{const c=Array.isArray(r[6])&&r[6].length===8&&r[6].slice(0,7).every(x=>x===null||Number.isFinite(x)&&x>=0&&x<36e5)&&[4,8,16].includes(r[6][7])?r[6]:null;
      return{title:str(r[0],200),artist:str(r[1],200),bpm:num(r[2],0,400),cam:/^([1-9]|1[0-2])[AB]$/.test(r[3])?r[3]:'',e:Math.round(num(r[4],0,5)),dur:Math.round(num(r[5],0,36000)),c}}).filter(x=>x.title)}},
  norm:x=>nfc(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(),
  match(){ // same title + artist, or same title and length; each own track is used once
    const s=this.cur;if(!s)return;const T=[...state.tracks.values()],by=new Map(),used=new Set(),N=this.norm;for(const t of T){const k=N(t.title);if(!by.has(k))by.set(k,[]);by.get(k).push(t)}
    for(const r of s.t){r.id=null;let c=(by.get(N(r.title))||[]).filter(t=>!used.has(t.id)&&(N(t.artist)===N(r.artist)||r.dur&&t.dur&&Math.abs(t.dur-r.dur)<=2));
      if(!c.length&&r.artist){const full=N(r.artist+' '+r.title);c=T.filter(t=>!used.has(t.id)&&r.dur&&Math.abs((t.dur||0)-r.dur)<=2&&(N(t.title)===full||N(t.artist+' '+t.title)===full))}
      c.sort((x,y)=>Math.abs((x.dur||0)-r.dur)-Math.abs((y.dur||0)-r.dur));if(c[0]){r.id=c[0].id;used.add(c[0].id);r.same=r.dur>0&&Math.abs((c[0].dur||0)-r.dur)<=1&&Math.abs((c[0].bpm||0)-r.bpm)<=0.06}}},
  toManual(t,c){ // times → own grid; every marker must land on a beat, otherwise it is another version
    const a=t.analysis,m={},pos=x=>{if(x==null)return null;const b=nearestPos(a,x/1000,0.25);return Math.abs(barT(a,b)-x/1000)<=0.06?b:NaN};
    this.CK.forEach((k,i)=>{m[k]=pos(c[i])});m.L=pos(c[6]);if([m.A,m.F,m.G,m.L].some(x=>x==null||Number.isNaN(x))||!(m.A<m.F&&m.F<m.G))return null;if(Number.isNaN(m.B)||m.B!=null&&!(m.A<m.B))m.B=null;if(!(m.D<m.X)||m.D==null||m.X==null)m.D=m.X=null;return{...m,LB:c[7],cue:true,ph:a.phase||null}},
  async applyCues(){
    const rows=this.cur.t.filter(r=>r.id&&r.c&&r.same),free=rows.filter(r=>{const m=state.tracks.get(r.id).manual||{};return!MK.some(k=>m[k]!=null)&&!m.ok}),todo=free.filter(r=>!state.tracks.get(r.id).analysis&&state.tracks.get(r.id).file).map(r=>r.id);
    if(todo.length)await analyzeIds(todo);
    const P=new Map();let off=0,noA=0;for(const r of free){const t=state.tracks.get(r.id);if(!t.analysis){noA++;continue}const m=this.toManual(t,r.c);if(m)P.set(t.id,m);else off++}
    if(P.size)setMany([...P.keys()],t=>P.get(t.id));
    return{n:P.size,off,noA,own:rows.length-free.length,other:this.cur.t.filter(r=>r.id&&r.c&&!r.same).length}},
  async open(text){let d;try{const m=String(text).match(/#set=([01][A-Za-z0-9_-]+)/);d=m?await this.unpack(m[1]):this.check(JSON.parse(text))}catch(e){toast('Das ist kein gültiges geteiltes Set.',1);return false}
    this.cur=d;this.seen=state.tracks.size?1:0;this.match();openModal('shared');return true},
  async init(){const go=async()=>{if(!location.hash.startsWith('#set='))return false;const h=location.hash;history.replaceState(null,'',location.pathname+location.search);return this.open(h)};addEventListener('hashchange',go);return go()}
};
const shareIds=()=>setScope()?[...PLAN.ids]:state.sel.size>1?state.view.filter(id=>state.sel.has(id)):listIds();
const shareName=()=>setScope()?planName():state.sel.size>1?'Auswahl':state.cur>=0?state.playlists[state.cur].name:noPl();
function sharedHtml(){const s=SHARE.cur,hit=s.t.filter(r=>r.id).length,lib=state.tracks.size>0,nc=s.t.filter(r=>r.c).length;let sum=0;for(const r of s.t)sum+=r.dur;
  return`<h2>${esc(s.n)}</h2><p class="sub">Geteiltes Set, ${s.t.length} Tracks${lib?`. ${hit} davon in deiner Library.`:'.'}</p><div class="body">
  ${lib?'':'<div class="note">Lade deine Library oder deinen Stick, dann siehst du, welche Tracks du schon hast.</div>'}
  <div class="diff shr"><table><tbody>${s.t.map((r,i)=>`<tr class="${lib&&!r.id?'miss':''}"><td>${i+1}</td><td><b>${esc(r.title)}</b><br><span class="kn">${esc(r.artist)}</span></td><td>${r.cam?`<span class="kc" style="--h:${(parseInt(r.cam)-1)*30}">${r.cam}</span>`:''}</td><td>${r.bpm?Math.round(r.bpm):''}</td><td><span class="meter" data-s="${r.e}"><i></i><i></i><i></i><i></i><i></i></span></td><td>${!lib?'':r.id?'<span class="st ok">da</span>':'<span class="st">fehlt</span>'}</td></tr>`).join('')}</tbody></table></div>
  ${lib&&hit&&nc?`<label class="pchk" style="margin-top:12px"><input type="checkbox" id="shCues"> Cues übernehmen, wo es dieselbe Version ist (${s.t.filter(r=>r.id&&r.c&&r.same).length} Tracks)</label>`:''}
  </div><div class="foot"><button class="btn ghost" data-close>Schließen</button>${lib?(hit<s.t.length?'<button class="btn" data-sh="miss">Fehlende kopieren</button>':''):'<button class="btn" data-sh="lib">Library laden</button>'}<button class="btn primary" data-sh="use" ${hit?'':'disabled'}>Im Set-Planer öffnen</button></div>`}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch(e){const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.appendChild(a);a.select();let ok=false;try{ok=document.execCommand('copy')}catch(x){}a.remove();return ok}}
async function renderShare(){const c=$('#shWith').checked,d=SHARE.build(shareIds(),$('#shName').value.trim()||shareName(),c),p=await SHARE.pack(d);if(!$('#shLink'))return;const link=(/^https?:$/.test(location.protocol)?location.origin+location.pathname:CFG.home)+'#set='+p,long=link.length>SHARE.LIM;modalCtx={...(modalCtx||{}),d,link:long?'':link};$('#shLink').value=long?'Für einen Link zu lang, bitte als Datei teilen.':link;$('#shCopy').disabled=long;$('#shInfo').textContent=long?'Ohne Cues wird der Link kürzer.':'';const n=$('#shNative');if(n)n.hidden=long||!canShare()}
async function shareAct(a){
  if(a==='copy'){if(await copyText(modalCtx.link))toast('Link kopiert');else toast('Kopieren nicht möglich, bitte von Hand markieren.',1)}
  else if(a==='native'){try{await share({title:modalCtx.d.n,url:modalCtx.link})}catch(e){}}
  else if(a==='file')download(safeName(modalCtx.d.n)+'.jailr.json',JSON.stringify(modalCtx.d),'application/json');
  else if(a==='lib'){closeModal();$('#inXml').click()}
  else if(a==='miss'){const m=SHARE.cur.t.filter(r=>!r.id).map(r=>(r.artist?r.artist+' - ':'')+r.title);if(await copyText(m.join('\n')))toast(`${m.length} fehlende Titel kopiert`)}
  else if(a==='use'){const wc=$('#shCues')&&$('#shCues').checked,s=SHARE.cur,ids=s.t.map(r=>r.id).filter(Boolean);closeModal();setView('plan');planDo(()=>{PLAN.ids=ids;PLAN.lock.clear();PLAN.intro=PLAN.outro='';PLAN.sel=null;PLAN.name=s.n});
    if(wc){const r=await SHARE.applyCues(),x=[];if(r.own)x.push(`${r.own} mit eigenen Änderungen bleiben`);if(r.other)x.push(`${r.other} andere Version`);if(r.off)x.push(`${r.off} passen nicht aufs Grid`);if(r.noA)x.push(`${r.noA} ohne Musikdatei`);toast(`Cues für ${r.n} Tracks übernommen${x.length?'. '+x.join(', '):''}`,0,r.n>0)}}
  else if(a==='paste'){const v=$('#shIn').value.trim();if(v)SHARE.open(v)}
  else if(a==='pick')$('#shFile').click()}

/* ================= problem list (CSV) ================= */
function exportCsv(){
  const rows=[['Titel','Artist','Status','Problem','Was tun']];
  for(const id of sortedIds(listIds())){const t=state.tracks.get(id),s=statusOf(t);
    for(const h of hints(t))rows.push([t.title,t.artist,s==='err'||s==='nofile'?'Fehler':s==='open'?'Offen':'Prüfen',h.l+(h.why?': '+h.why:''),h.fix])}
  if(rows.length===1){toast('Keine Probleme in dieser Playlist 🎉');return}
  const csv='﻿'+rows.map(r=>r.map(v=>{const s=String(v??'');return /[";\n]|^[=+\-@]/.test(s)?'"'+s.replace(/"/g,'""').replace(/^([=+\-@])/,"'$1")+'"':s}).join(';')).join('\r\n');
  download(`Problemliste_${safeName(state.cur>=0?state.playlists[state.cur].name:noPl())}_${today()}.csv`,csv,'text/csv;charset=utf-8');toast(`${rows.length-1} Einträge in der Problemliste`);
}

/* ================= controller (MIDI, ADR-006): mapping as data, learn mode, actions in the app ================= */
const CT={map:null,dec:null,io:null,ports:[],last:null,learn:null,hit:null,raf:0,led:null,leds:null,ledT:0},CT_PADS=MK.slice(0,8),CT_ACT=new Map(ACTIONS.map(a=>[a.id,a]));
function ctlLoad(){let m=null;try{m=okMapping(JSON.parse(localStorage.getItem('jailr-ctrl')||'null'))}catch(e){}CT.map=m||CTL_PRESETS.flx4.make();CT.dec=makeDecoder(CT.map)}
function ctlSave(){CT.dec=makeDecoder(CT.map);CT.leds=null;CT.led=null;try{localStorage.setItem('jailr-ctrl',JSON.stringify(CT.map))}catch(e){}}
ctlLoad();
initDecks({art:t=>{const h=artTag(t,"psart");pumpArt();return h},state,getCtx,decodeFile,cueTimes,toast,esc,offOf,TH,CUE,LBL,MK,HLC,energyOf:stars,today:()=>new Date().toISOString().slice(0,10),setCue:(t,k,pos)=>setManual(t,markerPatch(t,k,nearestPos(t.analysis,pos,0.25))),openSetMaster:files=>{setView('master');SM.take(files)},plName:()=>{const pl=state.cur>=0?state.playlists[state.cur]:null;return pl?pl.name:noPl()}});window.DECKS=DECKS;
async function ctlConnect(quiet){if(CT.io)return true;if(!canMidi()){if(!quiet)toast('Dieser Browser kann kein MIDI. Nimm Chrome am Rechner oder auf Android.',1);return false}
  try{CT.io=await openMidi(ctlMsg,p=>{CT.ports=p;CT.led=null;ctlRender()});CT.ledT=setInterval(ctlLeds,80);try{localStorage.setItem('jailr-ctrl-on','1')}catch(e){}
    if(!quiet)toast(CT.ports.length?'Controller verbunden: '+CT.ports.join(', '):'MIDI ist an. Noch kein Controller eingesteckt.');ctlRender();return true}
  catch(e){if(!quiet)toast('MIDI ist nicht erlaubt. In Chrome links neben der Adresse auf das Schloss tippen und MIDI erlauben.',1);try{localStorage.removeItem('jailr-ctrl-on')}catch(x){}ctlRender();return false}}
// LED-Rückmeldung: Zustand der Decks (Play, Cue, Sync, Kopfhörer, belegte Pads) alle 80 ms, gesendet wird nur, was sich ändert.
function ctlLeds(){if(!CT.io)return;const tg=CT.leds||(CT.leds=ledTargets(CT.map)),nx=deckLeds();for(const b of ledDiff(tg,CT.led,nx))CT.io.send(b);CT.led=nx}
const ctlOpen=()=>!!$('#ctlBody')&&$('#modalBg').classList.contains('on');
function ctlMsg(d,dev){const m=parseMidi(d);if(!m)return;const k=msgKey(m);
  if(CT.learn){const L=CT.learn;if(performance.now()<L.from||k===L.skip)return;L.msgs.push(m);if(!L.t)L.t=setTimeout(ctlLearnDone,CT_ACT.get(L.a).k==='btn'?150:700);CT.last={k,dev};ctlRender();return}
  const ev=CT.dec.feed(m);CT.last={k,dev,a:ev.map(e=>e.a)};
  if(ctlOpen()){for(const e of ev)if(e.v!==false&&e.v!==0){const nx=ctlConfirm(CT.map,e.a,e.ctl.m);if(nx!==CT.map){CT.map=nx;ctlSave()}CT.hit=e.a}ctlRender();return}
  for(const e of ev)ctlAct(e)}
function ctlLearnDone(){const L=CT.learn;if(!L)return;const got=guessControl(L.msgs,CT_ACT.get(L.a).k);L.t=0;L.msgs=[];
  if(!got){ctlRender();return} // nothing usable yet (e.g. only the jog touch): keep waiting
  CT.map=ctlLearn(CT.map,L.a,got);ctlSave();CT.hit=L.a;
  const nx=L.wiz?ACTIONS[ACTIONS.findIndex(x=>x.id===L.a)+1]:null;CT.learn=nx?{a:nx.id,msgs:[],t:0,wiz:true,from:performance.now()+400,skip:got.m}:null;ctlRender()}
function ctlStart(a,wiz){if(CT.learn&&CT.learn.t)clearTimeout(CT.learn.t);CT.learn=a?{a,msgs:[],t:0,wiz,from:performance.now(),skip:null}:null;ctlRender()}
function ctlBrowse(n){const v=state.view;if(!v.length||PLAN.on||SM.on||EXP.on)return;let i=v.indexOf(state.focus);i=clamp((i<0?-1:i)+Math.sign(n)*Math.min(4,Math.abs(n)||1),0,v.length-1);const id=v[i];
  state.sel=new Set([id]);state.anchor=id;state.focus=id;scrollToId(id);updateSel();renderDetail()}
function ctlAct(e){if($('#modalBg').classList.contains('on')||!state.source)return;if(deckAction(e))return;
  if(e.a==='browse'){ctlBrowse(e.v);return}
  if(e.ctl.k!=='btn'||e.v!==true)return;const act=e.a.split('.').pop();
  if(act==='play'){togglePlay();return}
  if(PLAN.on||SM.on)return;
  if(act==='push'||act==='load'){const t=state.tracks.get(state.focus);if(!t)return;const ct=t.analysis?cueTimes(t):null;play(ct?ct.A:0,null,t.id);return}
  if(act==='cue'){jump('A');return}
  const h=/^hc([1-8])$/.exec(act);if(h)jump(CT_PADS[+h[1]-1])}
function ctlRender(){if(CT.raf)return;CT.raf=requestAnimationFrame(()=>{CT.raf=0;const b=$('#ctlBody');if(!b)return;b.innerHTML=ctlHtml();const r=CT.learn&&CT.learn.wiz&&b.querySelector('tr.lrn');if(r)r.scrollIntoView({block:'nearest'})})}
function ctlHtml(){const mp=new Map(CT.map.ctl.map(c=>[c.a,c])),n=CT.map.ctl.filter(c=>c.ok).length,L=CT.learn;
  const stat=!canMidi()?`<div class="note warn">Dieser Browser kann kein MIDI. Safari auf iPad und iPhone hat es nicht, dort kommt der Controller mit der App-Version. Bis dahin: Chrome am Rechner oder auf Android.</div>`
    :!CT.io?`<div class="ctlrow"><button class="btn primary" data-c="conn">Controller verbinden</button><span class="pnote">Controller per USB anstecken, dann tippen. Chrome fragt einmal nach der Erlaubnis für MIDI.</span></div>`
    :`<div class="ctlrow"><span class="dot ${CT.ports.length?'on':''}"></span><b>${CT.ports.length?esc(CT.ports.join(', ')):'Kein Controller eingesteckt'}</b></div>`;
  const groups=[...new Set(ACTIONS.map(a=>a.group))];
  return`${stat}
  <div class="field"><label>Vorlage<small>Die FLX4-Vorlage ist ein Entwurf nach Pioneers MIDI-Liste. Jeder Knopf, den du drückst, wird grün. Was nicht passt: anlernen. Für jeden anderen Controller „Leer“ nehmen und alles anlernen.</small></label><select id="ctlPre">${Object.entries(CTL_PRESETS).map(([id,x])=>`<option value="${id}" ${CT.map.base===id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
  <div class="ctlrow"><b>${n} von ${ACTIONS.length} geprüft</b>${L?`<button class="btn sm" data-c="skip">Überspringen</button><button class="btn sm ghost" data-c="stop">Anlernen beenden</button>`:`<button class="btn sm" data-c="wiz" ${CT.io?'':'disabled'}>Alles der Reihe nach anlernen</button>`}</div>
  ${L?`<div class="note ctllearn">Jetzt bewegen: <b>${esc(CT_ACT.get(L.a).group)} · ${esc(CT_ACT.get(L.a).name)}</b>${CT_ACT.get(L.a).k==='btn'?' (einmal drücken)':' (ein Stück drehen oder schieben)'}</div>`:''}
  <p class="pnote">Zuletzt: ${CT.last?`${keyText(CT.last.k)}${CT.last.a&&CT.last.a.length?' → '+CT.last.a.map(a=>esc(CT_ACT.get(a).group+' · '+CT_ACT.get(a).name)).join(', '):CT.learn?'':' → nicht belegt'}`:'noch nichts'}</p>
  <p class="pnote">Was schon geht: Browser drehen wählt den Track, Laden oder Browser drücken hört ihn ab A vor, Play startet und stoppt, Cue springt auf A, die Pads 1–8 auf die Hot Cues A–H. Mixer, Jog und Tempo kommen mit dem Deck-Modus.</p>
  ${groups.map(g=>`<h3>${esc(g)}</h3><table class="ctl">${ACTIONS.filter(a=>a.group===g).map(a=>{const c=mp.get(a.id);return`<tr class="${L&&L.a===a.id?'lrn':''} ${CT.hit===a.id?'hit':''}" data-a="${a.id}"><td>${esc(a.name)}</td><td class="m">${c?keyText(c.m):'–'}</td><td>${c?c.ok?'<span class="ok">geprüft</span>':'<span class="drf">Entwurf</span>':'<span class="drf">frei</span>'}</td><td><button class="lnk" data-learn="${a.id}" ${CT.io?'':'disabled'}>Anlernen</button></td></tr>`}).join('')}</table>`).join('')}`}
try{if(localStorage.getItem('jailr-ctrl-on')==='1')setTimeout(()=>ctlConnect(true),0)}catch(e){}

/* ================= modals ================= */
let lastFocus=null;
function diffHtml(cx){
  const cu=cx.plans.filter(p=>p.cues),sk=cx.plans.filter(p=>!p.cues),un=sk.filter(p=>p.cueReason&&p.cueReason!=='Cues aus');let nNew=0,nRep=0,nKeep=0;
  for(const p of cu)for(const r of p.rows){if(r.act==='neu')nNew++;else if(r.act==='ersetzt')nRep++;else if(r.act==='bleibt')nKeep++}
  const fmt=x=>x==null?'–':fmtT(x),old=cx.plans.reduce((n,p)=>n+p.t.marks.length,0);
  const rows=cx.plans.map(p=>{const rt=p.ratingNew!=null?`${p.ratingOld}★→${p.ratingNew}★`:'–',cm=p.changed&&S.writeComment?esc(withTag(p.t.comments,commentTag(p.t))):'–';
    return p.cues?`<tr><td>${esc(p.t.title)}</td>${p.rows.map(r=>`<td><span class="${r.act==='neu'?'neu':r.act==='ersetzt'||r.act==='entfernt'?'ers':'blb'}" ${r.act==='übersprungen'?`title="${esc(r.why||'')}"`:''}>${LBL[r.k]} ${r.act==='bleibt'?'bleibt '+fmt(r.old):r.act==='übersprungen'?'übersprungen':r.act==='keine'?'–':r.act==='entfernt'?'entfernt':r.act==='ersetzt'&&r.old!=null?fmt(r.old)+'→'+fmt(r.nw):fmt(r.nw)}</span></td>`).join('')}<td>${rt}</td><td>${cm}</td></tr>`
    :`<tr><td>${esc(p.t.title)}</td><td colspan="7">${hasMeta(p.t)?'<span class="ers">Infos geändert</span>, ':''}<span class="${p.cueReason==='Cues aus'?'blb':'skip'}">${esc(p.cueReason||p.reason)}</span></td><td>${rt}</td><td>${cm}</td></tr>`}).join('');
  return`<div class="sum"><div><b>${cu.length}</b><span>Tracks mit Cues</span></div><div><b>${nNew}</b><span>neue Cues</span></div><div><b>${nRep}</b><span>ersetzte Cues</span></div><div><b>${old}</b><span>eigene Cues bleiben</span></div></div>${cx.plans.some(p=>p.grid)?`<div class="note">${cx.plans.filter(p=>p.grid).length} Beatgrids werden korrigiert.</div>`:''}
    ${cx.excluded&&cx.excluded.length?`<div class="note err"><b>${cx.excluded.length} Tracks</b> stehen nicht in deiner Collection und kommen nicht in die XML, sonst würde rekordbox sie doppelt anlegen: ${esc(cx.excluded.slice(0,4).map(p=>p.t.title).join(', '))}${cx.excluded.length>4?' …':''}</div>`:''}
    ${un.length?`<div class="note warn">${un.length} Tracks bekommen keine neuen Cues (unsicher und nicht bestätigt, oder Prüfung nicht bestanden). Sie bleiben mit ihrem bisherigen Stand in der Playlist.</div>`:''}
    ${!cu.length&&cx.plans.some(p=>p.t.analysis)?'<div class="note">Cues sind für diese Tracks aus. Exportiert werden nur Energie, Kommentar und Reihenfolge. Einschalten kannst du sie über den Schalter „Cues“ über der Liste oder pro Track.</div>':''}
    <details class="mo"><summary>Alle Änderungen ansehen</summary><div class="diff"><table><thead><tr><th>Track</th><th>A</th><th>B</th><th>D</th><th>F</th><th>G</th><th>H</th><th>Loop</th><th>Rating</th><th>Kommentar</th></tr></thead><tbody>${rows}</tbody></table></div></details>`}
function renderXmlDiff(){
  if(!$('#xDiff'))return;const cx=exportCtx();$('#xDiff').innerHTML=diffHtml(cx);
  const nm=cx.plans.filter(p=>hasMeta(p.t)).length,ok=cx.plans.some(p=>p.changed)||nm;$('#xGo').disabled=!ok||(state.source==='usb'&&!state.lib&&!state.forceStick);$('#xInfo').textContent=ok?(nm?`${nm} Tracks mit geänderten Infos`:''):'Nichts zu exportieren';
}
let tourDj='rb';
const TOUR=[
 {t:'Laden',b:()=>`<ol class="guide"><li><b>Collection:</b> rekordbox → <b>Datei → Collection im xml-Format exportieren</b>, hier öffnen. Eine einzelne Wiedergabeliste als XML geht auch. Kein m3u8 oder txt: Darin fehlen Beatgrid und Cues.</li><li><b>Musik:</b> Musikordner oder Stick verbinden. ${dirApi()?'Dein Browser fragt nur nach Lesezugriff.':'In Chrome oder Edge geht das ohne die Frage „Dateien hochladen?“.'}</li></ol>
  <p>Nur der Stick? Geht auch, egal ob du den Stick, PIONEER oder Contents anklickst. Für den Rückweg nach rekordbox lädst du einmal die Collection dazu, dann entstehen keine Duplikate.</p>
  <div class="note">Neue Songs? Einfach noch einmal exportieren und laden. Was du hier bearbeitet hast, bleibt erhalten. Nichts verlässt deinen Rechner, deine eigenen Cues bleiben.</div>`},
 {t:'Analysieren und Hinweise',b:`<p>Playlist wählen, <b>Analysieren</b> (oder <kbd>Enter</kbd>). Danach steht bei jedem Track, was zu tun ist:</p>
  <ol class="guide"><li><b>Fertig</b>: nichts mehr.</li><li><b>Quantize prüfen</b>: Das Beatgrid liegt daneben, läuft weg oder Takt 1 stimmt nicht. <b>Klick anhören</b>, dann <b>Grid korrigieren</b>.</li><li><b>Cues bestätigen / prüfen</b>: kurz anhören, dann „Passt so“.</li><li><b>Qualität</b> und <b>Lautheit prüfen</b>: schlechte Datei oder stark abweichender Pegel.</li></ol><p>Der Filter <b>Prüfen</b> zeigt nur diese Tracks.</p>`},
 {t:'Cues',b:`<div class="cuemap"><span class="on" style="background:var(--cA)">A<small>Start</small></span><span class="on" style="background:var(--cB)">B<small>Bass Swap</small></span><span>C</span><span class="on" style="background:var(--cD)">D<small>Trans. 1</small></span><span>E</span><span class="on" style="background:var(--cX)">F<small>Ende 1</small></span><span class="on" style="background:var(--cF)">G<small>Trans. 2</small></span><span class="on" style="background:var(--cG)">H<small>Ende 2</small></span></div>
  <p><b>A</b> Start, <b>B</b> spätestens drin sein (Bass Swap), <b>D → F</b> erste Transition über 16 Takte, <b>G → H</b> zweite.</p>
  <p>Zwei Wege: Tracks einzeln in ihrer Playlist vorbereiten. Oder erst das Set bauen und dort <b>Cues setzen</b> drücken, dann siehst du bei jedem Track, was davor und danach kommt.</p><ol class="guide"><li>Einschalten: Schalter <b>Cues</b> oben für die ganze Playlist oder „+ Cues“ am Track.</li><li><b>Leertaste</b> spielt und stoppt. <kbd>A</kbd> <kbd>B</kbd> <kbd>D</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>H</kbd> <kbd>L</kbd> springen zum Marker.</li><li>Setzen: Pad auf die Welle ziehen, auch freie. Oder den Track laufen lassen und <kbd>Shift</kbd> mit dem Buchstaben drücken.</li><li>Weiter: „Ab C weiter +16“ setzt den nächsten Cue 16 Takte später, <kbd>N</kbd> wiederholt das.</li><li>Anpassen: Marker ziehen, <kbd>←</kbd> <kbd>→</kbd> oder die Knöpfe. <kbd>⌘Z</kbd> macht rückgängig.</li><li>Der <b>Emergency Loop</b> liegt hinter H, damit er als Active Loop erst am Ende greift.</li><li><b>Karte</b> oben in der Leiste zeigt deine Playlist nach Klang: Was nah beieinander liegt, klingt ähnlich.</li></ol>`},
 {t:'Set planen',b:`<ol class="guide"><li>Im Modus <b>Prep</b> oben auf <b>Set-Planer</b>. Playlist, Dauer und Kurve wählen, <b>Set vorschlagen</b>.</li><li>Zwischen den Tracks steht, warum es passt, z. B. „8A → 9A · +2 BPM · Energie +1“.</li><li>Ziehen sortiert um, das Schloss fixiert. Ein Klick auf einen Track zeigt, was danach, davor oder stattdessen passt.</li><li>Das <b>▶</b> zwischen zwei Tracks spielt den fertigen Übergang: im Takt, mit Bass Swap auf B und Ausstieg auf H. <b>Übergänge anhören</b> spielt alle nacheinander.</li><li><b>Teilen</b> macht aus dem Set einen Link. Wer ihn öffnet, sieht die Tracks und welche davon in der eigenen Library liegen. Musik wird nicht geteilt.</li><li>Alles Weitere (Intro, Outro, Toleranz, Boost) steckt unter <b>Mehr Optionen</b>.</li></ol>`},
 {t:'Set Master',b:`<p>Modus <b>Master</b>: macht eine rekordbox-Aufnahme fertig zum Hochladen.</p><ol class="guide"><li><b>Aufnahme wählen:</b> WAV und CUE zusammen. Sie liegen unter Musik/rekordbox/Recording.</li><li><b>Ansehen:</b> Lautheit über die Zeit, übersteuerte Stellen, Lücken. Jede Lücke kannst du vorher und nachher anhören und einzeln abschalten.</li><li><b>Rendern:</b> Start, Ziel-Lautheit und Übergang wählen. Du bekommst WAV, CUE, Tracklist und einen Report.</li></ol><div class="note">Das ist eine Reparatur im fertigen Stereo-Mix: Echo-Füllung statt echtem Übergang. Clipping lässt sich nur begrenzen, nicht rückgängig machen.</div>`},
 {t:'Exportieren',b:()=>`<div class="seg"><button data-dj="rb" class="${tourDj==='rb'?'on':''}">rekordbox</button><button data-dj="se" class="${tourDj==='se'?'on':''}">Serato</button></div>`+(tourDj==='rb'?`
  <ol class="guide"><li><b>Export → rekordbox XML</b>. ${xmlApi()?'Beim ersten Mal Speicherort wählen, danach wird dieselbe Datei überschrieben.':'Die alte „WAVR.xml“ vorher löschen. In Chrome und Edge geht das automatisch.'}</li>
  <li>Einmal in rekordbox: <b>Voreinstellungen → Erweitert → Datenbank → rekordbox xml</b> → die Datei wählen. Und unter <b>Betrachten → Layout</b> „rekordbox xml“ anhaken.</li>
  <li>Links <b>rekordbox xml → ↻</b>, Tracks markieren, Rechtsklick → <b>In Sammlung importieren</b>.</li><li>Rechtsklick auf die Playlist → <b>Wiedergabeliste importieren</b>. Nicht über Datei → Importieren.</li><li><b>Active Loops:</b> nach dem Export auf den Stick hier <b>Export → Active Loops auf dem Stick</b>.</li></ol>`:`
  <ol class="guide"><li><b>Export → Serato</b>, Playlists wählen, bei Bedarf <b>„Mit Cues“</b>.</li><li>Stick oder Platte wählen. Crates und Cues werden direkt geschrieben.</li><li>Serato öffnen: A liegt auf Cue 1, G und H auf 7 und 8, dazu der Loop.</li></ol><div class="note">Cues gehen nur in MP3-Dateien.</div>`)}
];
function fileBox(){
  if(!xmlApi())return`<div class="note warn">Dieser Browser kann keine feste Datei überschreiben. Die XML landet als <b>WAVR.xml</b> im Download-Ordner. Damit rekordbox sie findet: <b>alte „WAVR.xml“ vorher löschen</b> oder die neue Datei („WAVR (1).xml“) so umbenennen und die alte ersetzen. Mit Chrome oder Edge geht das automatisch.</div>`;
  return`<div class="note" id="xFile">${XMLF.handle?`Überschreibt <b>${esc(XMLF.handle.name)}</b>. <button class="lnk" data-act="xmlOther">Andere Datei wählen</button>`:'Du wählst gleich einmal den Speicherort. Danach wird immer diese Datei überschrieben.'}</div>`}
/* Mein Cue-Stil: ein paar Fragen statt vieler Regeln. Wird zum eigenen Rezept „Mein Cue-Stil“ und zur Liste der Cues, die du nicht willst. */
function styleHtml(){const y=okStyle(S.style),sel=(id,v,opts)=>`<select id="${id}">${opts.map(([k,t])=>`<option value="${k}" ${v===k?'selected':''}>${t}</option>`).join('')}</select>`,sw=(id,on)=>`<label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''}><span></span></label>`;
  const bars=f=>COUPLE_BARS.map(n=>[String(n),`${n} Takte vor ${f}`]),act=S.style&&(S.recipe===STYLE_ID||!Object.keys(styleRecipe(y).rule).length);
  return`<h3>Mein Cue-Stil${act?' <span class="rst rule">aktiv</span>':S.style?' <span class="rst" title="Gerade gilt ein anderes Standard-Rezept">nicht aktiv</span>':''}</h3><p class="sub">Gilt für alle Tracks ohne eigene Regeln. Einzelne Tracks änderst du weiter im Anpassen-Bereich.</p>
    <div class="field"><label>A – Start<small>Wo soll der Track für dich anfangen?</small></label>${sel('yA',y.a,[['auto','Automatik'],['kick','Groove-Start (Kick setzt ein)'],['first','Erster Downbeat'],...bars('B')])}</div>
    <div class="field"><label>B – Bass Swap</label>${sel('yB',y.b,[['auto','Automatik'],['drop1','Erster Drop'],['off','Keinen B setzen']])}</div>
    <div class="field"><label>G – Mix-Out beginnt<small>H (Energieabfall) sucht die App, G hängt davor.</small></label>${sel('yG',y.g,[['auto','Automatik'],...bars('H')])}</div>
    <div class="field"><label>D und F – erste Transition</label>${sw('yTr',y.tr)}</div>
    <div class="field"><label>C und E – Highlight-Loops auf den Drops</label>${sw('yHl',y.hl)}</div>`}
function setStyle(y){y=okStyle(y);const{rule,skip}=styleRecipe(y),own=(S.recipes||[]).filter(x=>x.id!==STYLE_ID);S.style=y;S.skip=skip;
  if(Object.keys(rule).length){S.recipes=[...own,{id:STYLE_ID,name:'Mein Cue-Stil',rule}];S.recipe=STYLE_ID}else{S.recipes=own;if(S.recipe===STYLE_ID)S.recipe='auto'}}
let modalCtx=null;
function openModal(kind,ctx){
  modalCtx=ctx;lastFocus=document.activeElement;const m=$('#modal');let h='';const pl=state.cur>=0?state.playlists[state.cur]:null;
  const sw=(id,on)=>`<label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''}><span></span></label>`;
  if(kind==='settings'){
    h=`<h2>Einstellungen</h2><div class="body">
    ${styleHtml()}
    <div class="field"><label>Standard-Rezept für Cues<small>Gilt für alle Tracks ohne eigene Regeln. Ob ein Track Cues bekommt, entscheidest du weiter pro Track.</small></label><select id="sRcp">${Object.entries(allRecipes(S.recipes)).map(([id,x])=>`<option value="${id}" ${S.recipe===id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
    ${(S.recipes||[]).length?`<div class="field"><label>Deine Rezepte</label><div class="rlist">${S.recipes.map(x=>`<span class="rst">${esc(x.name)} <button class="lnk" data-rdel="${esc(x.id)}" aria-label="Rezept ${esc(x.name)} löschen">löschen</button></span>`).join(' ')}</div></div>`:''}
    <div class="field"><label>Wo soll der Mix-Out liegen?<small>Outro: am letzten Energieabfall. Breakdown: am deutlichsten Break, wenn du früher rausmischst.</small></label><select id="sTgt"><option value="outro" ${S.mixTarget!=='break'?'selected':''}>Outro (letzter Abfall)</option><option value="break" ${S.mixTarget==='break'?'selected':''}>Haupt-Breakdown</option></select></div>
    <div class="field"><label>Mix-Out-Fenster G → H<small>H sitzt am Ende der letzten Energiephase.</small></label><select id="sMix">${[4,8,16,32].map(v=>`<option ${S.mixBars===v?'selected':''} value="${v}">${v*4} Beats (${v} Takte)</option>`).join('')}</select></div>
    <div class="field"><label>Vorhandene Hot Cues überschreiben<small>Aus: Deine Cues bleiben, WAVR füllt nur freie Felder. An: WAVR ersetzt deine Hot Cues auf allen Feldern A–H, für die es einen eigenen Cue hat.</small></label>${sw('sOver',S.overwrite)}</div>
    <div class="field"><label>Energie als Rating (1–5 ★) schreiben</label>${sw('sRate',S.writeRating)}</div>
    <div class="field"><label>Energie und Lautheit in den Kommentar<small>Zum Beispiel „Energie 4/5 · Gain +3 dB“. Dein eigener Kommentar bleibt davor stehen.</small></label>${sw('sCom',S.writeComment)}</div>
    <details class="mo"><summary>Erweitert</summary>
    <div class="field"><label>Emergency Loop schreiben<small>Memory-Loop am Ende des Tracks für den Notfall. Aus: die App schreibt keinen und entfernt ihren alten beim nächsten Export. Deine eigenen Memory Cues bleiben.</small></label>${sw('sWLoop',S.writeLoop)}</div>
    <div class="field"><label>Emergency Loop: maximale Länge<small>Die App nimmt die längste Länge, die sauber loopt (16, 8 oder 4 Beats).</small></label><select id="sLoop">${[16,8,4].map(v=>`<option ${S.loopMax===v?'selected':''} value="${v}">${v} Beats</option>`).join('')}</select></div>
    <div class="field"><label>Empfindlichkeit für den Energieabfall<small>Fein: auch sanfte Outros zählen. Deutlich: nur klare Abfälle.</small></label><select id="sSens"><option value="1.5" ${S.sens<2.5?'selected':''}>Fein</option><option value="3" ${S.sens>=2.5&&S.sens<4.5?'selected':''}>Normal</option><option value="6" ${S.sens>=4.5?'selected':''}>Deutlich</option></select></div>
    <div class="field"><label>Nach dem Verschieben weiterspielen<small>Läuft der Track, springt die Wiedergabe beim Loslassen zum neuen Marker.</small></label>${sw('sDrop',S.playOnDrop)}</div>
    <div class="field"><label>Energie-Skala<small>Fest: gleicher Maßstab für alle Tracks (empfohlen fürs Rating). Relativ: 1–5 gleichmäßig verteilt in der aktuellen Playlist.</small></label><select id="sMode"><option value="abs" ${S.energyMode==='abs'?'selected':''}>Fest</option><option value="rel" ${S.energyMode==='rel'?'selected':''}>Relativ zur Playlist</option></select></div>
    <div class="field"><label>Unsichere Tracks nur nach Bestätigung exportieren<small>Empfohlen. Betrifft Tracks mit Sicherheit „niedrig“.</small></label>${sw('sConf',S.requireConfirm)}</div>
    <div class="field"><label>Maximale Tracklänge<small>Längere Dateien (Mixe) werden übersprungen, damit der Browser nicht abstürzt.</small></label><select id="sMax">${[10,20,30].map(v=>`<option ${S.maxMin===v?'selected':''} value="${v}">${v} Minuten</option>`).join('')}</select></div>
    </details>
    <h3>Controller</h3><p class="pnote">DDJ-FLX4 oder jeden anderen MIDI-Controller verbinden und anlernen. Chrome am Rechner oder auf Android.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-ctl>Controller einrichten</button></div>
    <h3>Sicherung</h3><p class="pnote">Deine Einstellungen, Änderungen pro Track und Sets als Datei. Nützlich beim Wechsel von Browser, Rechner oder Adresse.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-bk="save">Sicherung speichern</button><button class="btn sm" data-bk="load">Sicherung laden</button><input type="file" id="inBk" accept=".json,application/json" hidden></div>
    </div><div class="foot"><button class="btn primary" data-close>Fertig</button></div>`;
  }else if(kind==='smintro'){h=`<div class="tour"><div class="kick">Set Master</div><h2>So wird deine Aufnahme fertig</h2><div class="body"><p>Hier wird deine Set-Aufnahme fertig gemacht: gleichmäßige Lautstärke, keine Lücken in den Übergängen, bereit für SoundCloud & Co. Alles läuft lokal in deinem Browser, deine Datei verlässt nie deinen Rechner.</p><div class="sms in">${SMS.map((x,i)=>smCard(x,i,0)).join('')}</div><div class="note">${SMNOTE}</div></div><div class="foot"><label class="pchk"><input type="checkbox" id="smNo"> Nicht mehr anzeigen</label><button class="btn primary" data-close>Los geht's</button></div></div>`;
  }else if(kind==='ctrl'){h=`<h2>Controller</h2><p class="sub">MIDI-Controller als Fernbedienung für WAVR. Die Belegung bleibt in diesem Browser.</p><div class="body"><div id="ctlBody">${ctlHtml()}</div></div><div class="foot"><button class="btn primary" data-close>Fertig</button></div>`;
  }else if(kind==='shared'){h=sharedHtml();
  }else if(kind==='share'){const n=shareIds().length;h=`<h2>Teilen</h2><p class="sub">${n} Tracks${setScope()?' aus deinem Set':state.sel.size>1?' aus deiner Auswahl':''}, in dieser Reihenfolge.</p><div class="body">
    <div class="field"><label for="shName">Name</label><input class="inp" id="shName" maxlength="80" value="${esc(shareName())}"></div>
    <label class="pchk"><input type="checkbox" id="shWith" checked> Meine Cues mitgeben (nur Tracks mit eingeschalteten Cues)</label>
    <div class="shl"><input class="inp" id="shLink" readonly aria-label="Link"><button class="btn primary" id="shCopy" data-sh="copy">Link kopieren</button></div><p class="pnote" id="shInfo"></p>
    <div class="note">Geteilt werden Titel, Artist, BPM, Key, Energie und Reihenfolge. Musik, Dateipfade und Kommentare nicht. Wer den Link hat, kann das Set sehen. Er enthält alles selbst, auf keinem Server liegt etwas.</div></div>
    <div class="foot"><button class="btn ghost" data-close>Schließen</button><button class="btn" id="shNative" data-sh="native" hidden>Senden …</button><button class="btn" data-sh="file">Als Datei</button></div>`;
  }else if(kind==='shareopen'){h=`<h2>Geteiltes Set öffnen</h2><div class="body"><div class="shl"><input class="inp" id="shIn" placeholder="Link einfügen" aria-label="Link einfügen"><button class="btn primary" data-sh="paste">Öffnen</button></div><input type="file" id="shFile" accept=".json,application/json" hidden></div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn" data-sh="pick">Datei wählen</button></div>`;
  }else if(kind==='account'){h=accountHtml();
  }else if(kind==='accmerge'){h=`<h2>Zwei Stände gefunden</h2><p class="sub">Bei ${ctx.n} Einträgen unterscheiden sich dieses Gerät und dein Konto.</p><div class="body"><p style="color:var(--smoke);line-height:1.6">Welcher Stand soll gelten? Alles, was nur auf einer Seite existiert, bleibt in jedem Fall erhalten.</p></div><div class="foot"><button class="btn ghost" data-mg="x">Abbrechen</button><button class="btn" data-mg="dev">Dieses Gerät</button><button class="btn primary" data-mg="acc">Mein Konto</button></div>`;
  }else if(kind==='legal'){h=`<h2>Rechtliches</h2><div class="body"><p><a href="${CFG.impressum}" target="_blank" rel="noopener">Impressum</a> · <a href="${CFG.datenschutz}" target="_blank" rel="noopener">Datenschutz</a> · <a href="${CFG.nutzung}" target="_blank" rel="noopener">Nutzungsbedingungen</a></p>
    <h3>Marken</h3><p style="color:var(--smoke);line-height:1.6">WAVR ist ein unabhängiges Werkzeug. Es steht in keiner Verbindung zu AlphaTheta, Pioneer DJ oder Serato und wird von ihnen weder angeboten noch unterstützt. rekordbox, Pioneer DJ und Serato sind Marken ihrer jeweiligen Inhaber und werden nur genannt, um die Kompatibilität zu beschreiben.</p>
    <h3>Nutzung auf eigene Verantwortung</h3><p style="color:var(--smoke);line-height:1.6">Sichere deine Library, bevor du Dateien importierst oder schreiben lässt. Verwende nur Musik, die du nutzen darfst.</p>
    <h3>Deine Daten</h3><p style="color:var(--smoke);line-height:1.6">WAVR läuft komplett auf deinem Gerät. Musik, Library und Cues verlassen es nicht${ACC.on?', außer du meldest dich freiwillig beim Konto an (nur Einstellungen, Cues und Sets, nie Musik)':''}. Keine Tracker, keine Werbung von Dritten.</p>
    <h3>Fremde Bestandteile</h3><p style="color:var(--smoke);line-height:1.6">Space Grotesk, © 2020 The Space Grotesk Project Authors, lizenziert unter der SIL Open Font License 1.1 (openfontlicense.org).</p>
    <p style="color:var(--smoke);line-height:1.6">Ein fester Wert zum Öffnen der OneLibrary stammt aus pyrekordbox, © 2022–2025 Dylan Jones, MIT-Lizenz: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</p>
    <p style="color:var(--smoke);line-height:1.6">Alle Dateiformate (rekordbox, Serato, SQLite, SQLCipher) sind eigene Umsetzungen nach öffentlicher Dokumentation, ohne fremden Code.</p>
    <p class="pnote">WAVR ${APP_V} · Analyse v${ALG_V}</p></div><div class="foot"><button class="btn primary" data-close>Schließen</button></div>`;
  }else if(kind==='xml'){
    const usb=state.source==='usb',needLib=usb&&!state.lib;
    h=`<h2>Nach rekordbox exportieren</h2><div class="body">
    ${needLib?`<div class="note err"><b>Erst deine Collection-XML laden.</b> Du arbeitest vom Stick. Ohne deine Collection würde rekordbox jeden Track <b>doppelt</b> anlegen, weil die Pfade auf den Stick zeigen.<br><br>rekordbox → Datei → Collection im xml-Format exportieren, dann hier laden. Die App ordnet die Tracks selbst zu.<div class="row" style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm primary" data-act="loadLib">Collection-XML laden</button></div>
      <label style="display:flex;gap:8px;margin-top:12px;align-items:flex-start"><input type="checkbox" id="xForce" ${state.forceStick?'checked':''}> <span>Trotzdem mit Stick-Pfaden exportieren (nur für einen Rechner, auf dem die Tracks nicht in der Library sind)</span></label></div>`:''}
    <div id="xForceBox" ${needLib&&!state.forceStick?'hidden':''}>
    <div class="opts">
      <label><input type="radio" name="xmode" value="new" checked> Neue Playlist <input class="inp" id="xName" value="${esc((pl?pl.name:noPl())+' Edited')}" aria-label="Name der neuen Playlist"></label>
      ${pl?`<label><input type="radio" name="xmode" value="over"> „${esc(pl.name)}“ überschreiben</label>`:''}</div>
    <div id="xOverNote" class="note warn" hidden>Legt rekordbox beim Import eine zweite gleichnamige Playlist an, die alte löschen. Vorher Library sichern.</div>
    <div id="xScope" ${state.view.length===listIds().length?'hidden':''}><div class="opts"><label><input type="radio" name="xscope" value="all" checked> Ganze Playlist<span class="c">${listIds().length} Tracks</span></label><label><input type="radio" name="xscope" value="view"> Nur aktuelle Ansicht<span class="c">${state.view.length} Tracks</span></label></div></div>
    ${needLib?`<div class="field"><label>Pfad zum Stick<small>Mac: /Volumes/Name · Windows: z.B. D:</small></label><input class="inp" id="xRoot" value="/Volumes/${esc(state.volName)}"></div>`:''}
    ${fileBox()}<div id="xDiff"></div></div>
    </div><div class="foot"><span class="info" id="xInfo"></span><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" id="xGo" data-act="doXml">${xmlApi()?'Prüfen & speichern':'Prüfen & herunterladen'}</button></div>`;
  }else if(kind==='planxml'){const cx=planCx();
    const needLib=state.source==='usb'&&!state.lib;
    h=`<h2>Set als rekordbox-Playlist</h2><p class="sub">„${esc(cx.name)}“ mit ${cx.ids.length} Tracks in genau dieser Reihenfolge.</p><div class="body">
    ${needLib?`<div class="note err"><b>Erst deine Collection-XML laden</b>, sonst legt rekordbox die Tracks doppelt an. <div style="margin-top:8px"><button class="btn sm primary" data-act="loadLib">Collection-XML laden</button></div></div>`:''}
    <h3>Wohin?</h3><div class="opts"><label><input type="radio" name="setfile" value="own" ${S.setFile==='fix'?'':'checked'}> <span>Eigene Datei für dieses Set<small class="osm">„${esc(setFile(cx.name))}“. Überschreibt nichts, was du schon exportiert hast.</small></span></label><label><input type="radio" name="setfile" value="fix" ${S.setFile==='fix'?'checked':''}> <span>Meine feste Datei „${esc(XMLF.handle?XMLF.handle.name:XMLF.name)}“<small class="osm">Wird überschrieben. Dafür musst du in rekordbox nichts umstellen.</small></span></label></div>
    <div id="setFix" ${S.setFile==='fix'?'':'hidden'}>${fileBox()}</div>${diffHtml(cx)}
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="doPlanXml" ${cx.plans.length&&!needLib?'':'disabled'}>${xmlApi()?'Prüfen & speichern':'Prüfen & herunterladen'}</button></div>`;
  }else if(kind==='activeintro'){
    h=`<h2>Emergency Loops scharf schalten</h2><p class="sub">Ein Active Loop rastet von selbst ein, sobald der Track dort ankommt. Deshalb liegt er hinter H, möglichst spät.</p><div class="body">
    <h3>Auf dem Stick (USB)</h3><ol class="guide"><li>XML exportieren, in rekordbox importieren und die Playlist wie gewohnt auf den Stick exportieren.</li><li>Dann hier den Stick wählen. Die App findet die Emergency Loops und setzt bei jedem die Markierung „Active“.</li></ol>
    <div class="note">Geändert wird nur diese eine Markierung in den Analyse-Dateien. Jede Datei wird vorher gesichert (Ordner „WAVR/Active-Loop-Sicherung“), geschrieben und zurückgelesen. Eigene Active Loops bleiben.</div>
    <h3>In der rekordbox-Sammlung (Laptop mit FLX4)</h3><div class="note warn">Das XML-Format von rekordbox kann „Active“ nicht übertragen. In der Sammlung schaltest du ihn pro Track einmal selbst: Track laden, in der <b>Memory-Liste</b> den Emergency Loop suchen und auf sein <b>orangefarbenes Loop-Symbol</b> klicken, bis es rot ist. Importierst du den Track später neu aus der XML, ist die Markierung wieder weg. Am FLX4 schaltet <b>Shift + 4 Beat</b> Active Loops an und aus.</div>
    </div><div class="foot"><button class="btn ghost" data-act="actOff" style="margin-right:auto" ${dirApi()?'':'disabled'}>Wieder ausschalten</button><button class="btn ghost" data-close>Schließen</button><button class="btn primary" data-act="actOn" ${dirApi()?'':'disabled'}>Stick wählen</button></div>`;
  }else if(kind==='stickintro'){
    h=`<h2>Cues direkt auf den Stick <span class="tag" style="font-size:12px;vertical-align:middle">Beta</span></h2><p class="sub">Für CDJs und XDJs ohne Laptop: Deine vorbereiteten Cues kommen ohne Umweg über rekordbox auf den Stick.</p><div class="body">
    <ol class="guide"><li>Den Stick wie gewohnt einmal mit rekordbox exportiert haben.</li><li>Hier „Stick wählen“ und den <b>Stick selbst</b> auswählen. Du siehst vorher genau, was sich bei welchem Track ändert.</li><li>Erst nach deinem Okay wird geschrieben.</li></ol>
    <div class="note">Geändert werden nur die Cue-Listen in den Analyse-Dateien. Deine eigenen Cues bleiben, wie beim XML-Export. Jede Datei wird vorher gesichert (Ordner „WAVR/Stick-Sicherung“ auf dem Stick), geschrieben und zurückgelesen. Geht etwas schief, kommt das Original zurück.</div>
    <div class="note warn"><b>Beta:</b> Das Format ist nicht offiziell dokumentiert. Bitte vor dem ersten Gig an deinem Player prüfen, ob die Cues richtig ankommen. Öffnest du den Stick danach in rekordbox, können dort die alten Cues stehen, bis du neu exportierst. Ob Player, die die neuere „Device Library Plus“ lesen (z. B. CDJ-3000X), die Cues von hier übernehmen, ist noch nicht geprüft.</div>
    </div><div class="foot"><button class="btn ghost" data-act="stkRestore" style="margin-right:auto" ${dirApi()?'':'disabled'}>Sicherung zurückspielen</button><button class="btn ghost" data-close>Schließen</button><button class="btn primary" data-act="stkPick" ${dirApi()?'':'disabled'}>Stick wählen</button></div>`;
  }else if(kind==='stickcues'){const{R}=ctx;
    h=`<h2>Cues auf den Stick schreiben</h2><p class="sub">${R.total} Tracks auf dem Stick gelesen.</p><div class="body">
    <div class="sum"><div><b>${R.jobs.length}</b><span>bekommen Cues</span></div><div><b>${R.same}</b><span>schon aktuell</span></div><div><b>${R.skip.length}</b><span>übersprungen</span></div><div><b>${R.unknown}</b><span>nicht in WAVR</span></div></div>
    ${R.err.length?`<div class="note err">${esc(R.err.slice(0,3).join('; '))}</div>`:''}${!R.jobs.length&&!R.same?'<div class="note warn">Nichts zu schreiben. Sind die Tracks analysiert und die Cues eingeschaltet (Schalter „Cues“)?</div>':''}
    ${R.jobs.length?`<div class="diff"><table><thead><tr><th>Track</th><th>neu</th><th>ersetzt</th><th>bleibt</th></tr></thead><tbody>${R.jobs.map(j=>`<tr><td>${esc(j.title)}</td><td>${j.add.filter(x=>!j.repl.includes(x)).join(' ')||'–'} + Loop</td><td>${j.repl.join(' ')||'–'}</td><td>${j.keep.join(' ')||'–'}</td></tr>`).join('')}</tbody></table></div>`:''}
    ${R.skip.length?`<details><summary>${R.skip.length} übersprungen</summary><ul class="pnote">${R.skip.slice(0,50).map(([n,w])=>`<li>${esc(n)}: ${esc(w)}</li>`).join('')}</ul></details>`:''}
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="stkGo" ${R.jobs.length?'':'disabled'}>${R.jobs.length} Tracks schreiben</button></div>`;
  }else if(kind==='stickset'){const{P}=ctx,miss=P.missing.length;
    h=`<h2>Set auf den Stick</h2><p class="sub">Neue Playlist „${esc(P.name)}“ in der export.pdb, neben ${P.lists} vorhandenen.</p><div class="body">
    <div class="sum"><div><b>${P.ids.length}</b><span>Tracks in der Playlist</span></div><div><b>${miss}</b><span>nicht auf dem Stick</span></div></div>
    ${!P.ids.length?'<div class="note warn">Kein Track des Sets liegt auf diesem Stick. Erst die Tracks mit rekordbox auf den Stick exportieren.</div>':''}
    ${miss?`<details${P.ids.length?'':' open'}><summary>${miss} Track${miss>1?'s fehlen':' fehlt'} in der Playlist</summary><ul class="pnote">${P.missing.slice(0,50).map(n=>`<li>${esc(n)}</li>`).join('')}</ul></details>`:''}
    ${P.one&&!P.one.err?`<div class="note">Auf diesem Stick liegt auch die neue Library (OneLibrary, für CDJ-3000X und neuere). Die Playlist kommt in beide${P.one.ids.length!==P.ids.length?`, in der OneLibrary mit ${P.one.ids.length} Tracks (${P.one.missing} dort nicht gefunden)`:''}.</div>`:''}
    ${P.one&&P.one.err?`<div class="note warn">Die neue Library auf dem Stick (OneLibrary, für CDJ-3000X und neuere) lässt sich nicht beschreiben: ${esc(P.one.err)}. Die Playlist kommt nur in die export.pdb, der CDJ-3000X sieht sie dann nicht.</div>`:''}
    <div class="note">Beta. Vorher wird ${P.one&&!P.one.err?'jede Library-Datei':'die export.pdb'} gesichert, danach zurückgelesen und geprüft. Geht etwas schief, kommt das Original zurück. Vorhandene Playlists und Tracks bleiben, wie sie sind. Noch nicht am echten Player geprüft. Exportiert rekordbox später wieder auf den Stick, kann die Playlist verschwinden.</div>
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="stkSetGo" ${P.ids.length?'':'disabled'}>Playlist schreiben</button></div>`;
  }else if(kind==='stickrestore'){const{B}=ctx,b=B[0];
    h=`<h2>Sicherung zurückspielen</h2><p class="sub">${B.length?`${B.length} Sicherung${B.length>1?'en':''} auf dem Stick. Zurückgespielt wird die neueste.`:'Auf diesem Stick liegt keine Sicherung von WAVR.'}</p><div class="body">
    ${b?`<div class="note">Stand <b>${esc(b[0])}</b>: ${b[1].length} Datei${b[1].length>1?'en':''}. ${b[1].some(f=>/\.(pdb|db)$/i.test(f[0]))?'Damit sind die Playlists wieder wie vorher. ':''}${b[1].some(f=>/USBANLZ/i.test(f[0]))?'Damit stehen in diesen Tracks wieder die Cues von vorher. ':''}Andere Dateien bleiben, wie sie sind.</div>`:''}
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="stkRestoreGo" ${b?'':'disabled'}>Zurückspielen</button></div>`;
  }else if(kind==='active'){const{R,on,root}=ctx;
    h=`<h2>${on?'Active Loops setzen':'Active Loops ausschalten'}</h2><p class="sub">${R.total} Tracks auf dem Stick gelesen.</p><div class="body">
    <div class="sum"><div><b>${R.jobs.length}</b><span>werden geändert</span></div><div><b>${R.already}</b><span>schon ${on?'aktiv':'aus'}</span></div><div><b>${R.other.length}</b><span>eigener Active Loop bleibt</span></div><div><b>${R.none}</b><span>ohne Emergency Loop</span></div></div>
    ${R.err.length?`<div class="note err">${esc(R.err.slice(0,3).join('; '))}</div>`:''}${!R.jobs.length&&!R.already?'<div class="note warn">Kein Emergency Loop auf dem Stick gefunden. Erst die XML in rekordbox importieren und die Playlist auf den Stick exportieren.</div>':''}${root?'':'<div class="note warn">Du hast nur PIONEER gewählt, dann kann die App keine Sicherung auf den Stick legen. Besser den Stick selbst wählen.</div>'}
    ${R.jobs.length?`<div class="diff"><table><tbody>${R.jobs.map(j=>`<tr><td>${esc(j.t.title)}</td><td>${esc(j.t.artist)}</td><td>Loop ab ${fmtT(j.at)}</td></tr>`).join('')}</tbody></table></div>`:''}
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="actGo" ${R.jobs.length&&root?'':'disabled'}>${R.jobs.length} ändern</button></div>`;
  }else if(kind==='libwarn'){const inf=state.libInfo||{};
    h=`<h2>Das sieht nicht nach deiner Collection aus</h2><p class="sub">${inf.own?'Diese XML hat WAVR selbst exportiert.':`${inf.stick} von ${inf.files} Tracks zeigen auf ein Laufwerk unter /Volumes.`}</p><div class="body">
    <div class="note warn">Importierst du damit nach rekordbox, kann es deine Tracks <b>doppelt</b> anlegen. rekordbox erkennt Tracks nur am exakten Pfad.</div>
    <p style="color:var(--smoke);line-height:1.6">So bekommst du die richtige Datei: rekordbox → <b>Datei → Collection im xml-Format exportieren</b>. Liegt deine Library wirklich auf einer externen Platte, kannst du weitermachen.</p>
    </div><div class="foot"><button class="btn ghost" data-close>${ctx?.attach?'Abbrechen':'Trotzdem weiter'}</button><button class="btn primary" data-act="loadLib">Andere XML laden</button></div>`;
  }else if(kind==='needsrc'){const W={plan:['Set-Planer','Aus deinen Tracks ein Set bauen: Reihenfolge nach Energie und Tonart, jeden Übergang vorab anhören.'],decks:['Performance','Deine Tracks auf zwei Decks auflegen, mit Touch oder Controller.'],export:['Export','Cues, Sets und Playlists nach rekordbox, auf den Stick oder zu Serato bringen.']}[ctx.v]||['WAVR',''];
    h=`<h2>${W[0]}: erst Tracks laden</h2><p class="sub">${W[1]} Dafür braucht WAVR deine Musik. Woher kommt sie?</p><div class="body">${choices(matchMedia('(pointer:coarse)').matches)}<p class="pnote" style="margin-top:12px">Danach geht es direkt hier weiter.</p></div><div class="foot"><button class="btn ghost" data-close>Später</button></div>`;
  }else if(kind==='needdir'){const c=ctx.what==='Contents';
    h=`<h2>${c?'Noch die Musik verbinden':'Noch die Playlists verbinden'}</h2><p class="sub">Der Browser darf nur in Ordner schauen, die du auswählst. Aus „${esc(ctx.h.name)}“ kommt er nicht heraus.</p><div class="body">
    <p style="color:var(--smoke);line-height:1.6">${c?'Playlists, Beatgrids und Cues sind geladen. Es fehlt der Ordner <b>Contents</b> mit der Musik.':'Die Musik ist verbunden. Es fehlt der Ordner <b>PIONEER</b> mit Playlists und Beatgrids (oder deine Collection-XML).'}</p>
    <div class="note">Am einfachsten: einmal den <b>Stick selbst</b> wählen (oberste Ebene). Die App merkt ihn sich, danach reicht jeder Ordner.</div>
    </div><div class="foot"><button class="btn ghost" data-close>Später</button>${c?'':'<button class="btn" data-act="loadLib">Collection-XML laden</button>'}<button class="btn primary" data-act="pickMore">Stick oder ${c?'Contents':'PIONEER'} wählen</button></div>`;
  }else if(kind==='tour'){
    const i=clamp(ctx?.i||0,0,TOUR.length-1),st=TOUR[i];TOUR.cur=i;
    h=`<div class="tour"><div class="kick">Tutorial · Schritt ${i+1} von ${TOUR.length}</div><h2>${st.t}</h2><div class="dots">${TOUR.map((_,k)=>`<i class="${k<=i?'on':''}"></i>`).join('')}</div>
    <div class="body slide">${typeof st.b==='function'?st.b():st.b}</div>
    <div class="foot"><label>Jederzeit oben über „Tutorial“ wieder aufrufbar</label>
    ${i?`<button class="btn ghost" data-tour="${i-1}">Zurück</button>`:'<button class="btn ghost" data-tdemo>Erst die Demo ansehen</button>'}${i<TOUR.length-1?`<button class="btn primary" data-tour="${i+1}">Weiter</button>`:`<button class="btn primary" data-close>Los geht's</button>`}</div></div>`;
  }else if(kind==='install'){const w=instWay();
    const W={chrome:['Chrome','Rechts in der Adresszeile auf das Symbol <b>Installieren</b> klicken. Fehlt es: Menü <b>⋮</b> → <b>Streamen, speichern und teilen</b> → <b>Seite als App installieren</b>.'],edge:['Edge','Menü <b>…</b> → <b>Apps</b> → <b>Diese Website als App installieren</b>.'],safari:['Safari am Mac','Menü <b>Ablage</b> → <b>Zum Dock hinzufügen</b>. Musikordner und USB-Stick kann WAVR in Safari nur eingeschränkt öffnen, nimm am Mac besser Chrome.'],ios:['iPhone und iPad','In Safari auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b>. Ganze Ordner und Sticks gehen dort nicht.'],android:['Android','In Chrome Menü <b>⋮</b> → <b>App installieren</b> oder <b>Zum Startbildschirm</b>.']};
    h=`<h2>WAVR als App</h2><p class="sub">Eigenes Fenster, eigenes Symbol, startet auch offline. Kein App Store nötig.</p><div class="body">
    ${w==='file'?'<div class="note warn">Du hast WAVR als Datei geöffnet. Installieren geht nur über die Internet-Adresse.</div>':W[w]?`<h3>${W[w][0]}</h3><p class="instp">${W[w][1]}</p>`:'<div class="note">Dieser Browser kann WAVR nicht als App installieren. Am Rechner klappt es am besten mit Chrome.</div>'}
    <details class="mo"${W[w]?'':' open'}><summary>Andere Geräte und Browser</summary>${Object.keys(W).filter(k=>k!==w).map(k=>`<h3>${W[k][0]}</h3><p class="instp">${W[k][1]}</p>`).join('')}</details>
    <div class="note">Cues, Sets und Einstellungen liegen pro Browser. Installiere die App in dem Browser, in dem du WAVR schon benutzt, dann ist alles da.</div></div>
    <div class="foot"><button class="btn primary" data-close>Verstanden</button></div>`;
  }else if(kind==='guide'){const f=ctx&&ctx.file,rep=f&&!f.fresh;
    const once=`<ol class="guide"><li><b>Voreinstellungen → Betrachten → Layout</b>: „rekordbox xml“ anhaken.</li><li><b>Voreinstellungen → Erweitert → Datenbank → rekordbox xml</b>: bei „Importierte Bibliothek“ <b>${f?esc(f.name):ctx&&ctx.own?esc(ctx.own):'WAVR.xml'}</b> wählen.${ctx&&ctx.own?' Bei einem neuen Set stellst du hier auf dessen Datei um.':''}</li></ol>`;
    const each=`<ol class="guide"><li>Links im Baum auf <b>rekordbox xml</b>, dann <b>↻</b> klicken. Ohne ↻ liest rekordbox die alte Datei.</li><li>${ctx&&ctx.mode==='over'?'Deine Playlist':'Ordner <b>WAVR</b> aufklappen, Playlist'} „${esc(ctx?ctx.name:'…')}“ öffnen, alle Tracks markieren (⌘A), Rechtsklick → <b>In Sammlung importieren</b>.</li><li>Rechtsklick auf die <b>Playlist selbst</b> → <b>Wiedergabeliste importieren</b>.</li></ol>`;
    h=`<h2>${ctx?'Gespeichert':'So kommt es nach rekordbox'}</h2><p class="sub">${ctx?`„${esc(ctx.name)}“, ${ctx.total} Tracks, ${ctx.n} mit Cues.${f?` Datei: ${esc(f.name)}, geprüft.`:''}`:''}</p><div class="body">
    ${ctx&&!f&&!ctx.own?`<div class="note warn">Im Download-Ordner liegt „WAVR.xml“ oder „WAVR (1).xml“. Die alte löschen und die neue genau <b>WAVR.xml</b> nennen.</div>`:''}
    ${rep?`<h3>In rekordbox</h3>${each}<details class="mo"><summary>Noch nicht eingerichtet?</summary>${once}</details>`:`<h3>Einmal einrichten</h3>${once}<h3>Jedes Mal</h3>${each}`}
    <div class="note">Nicht über <b>Datei → Importieren</b> gehen, dort nimmt rekordbox keine XML an.${ctx&&ctx.m3u?' Brauchst du nur die Reihenfolge ohne Cues, nimm dafür die <button class="lnk" data-act="m3u">.m3u8-Datei</button>.':''} Vorher die Library sichern (Datei → Library → Sichern): Der Import ersetzt die Cues dieser Tracks durch die aus der Datei, deine eigenen sind darin enthalten.</div>
    ${ctx?`<details class="mo"><summary>Emergency Loop scharf schalten</summary><div style="color:var(--smoke);line-height:1.6">Playlist auf den Stick exportieren, dann hier <b>Export → Active Loops auf dem Stick</b>. In der Sammlung: Loop-Symbol in der Memory-Liste anklicken, bis es rot ist.</div></details>`:`
    <details class="mo"><summary>Was die Hinweise bedeuten</summary><div style="display:grid;grid-template-columns:auto 1fr;gap:6px 12px;color:var(--smoke);font-size:13px;line-height:1.5"><b>Fertig</b><span>Nichts zu tun.</span><b>Quantize prüfen</b><span>Das Beatgrid sitzt nicht genau, läuft weg oder Takt 1 stimmt nicht. Klick anhören, korrigieren.</span><b>Cues bestätigen</b><span>Unsicher. Wird erst nach deinem OK geschrieben.</span><b>Cues prüfen</b><span>Kurz anhören.</span><b>Qualität prüfen</b><span>Niedrige Bitrate, übersteuert oder Datei nicht eindeutig.</span><b>Lautheit prüfen</b><span>Weicht 3 dB oder mehr vom Schnitt ab.</span></div></details>
    <details class="mo"><summary>Energie 1–5</summary><div style="color:var(--smoke);font-size:13px;line-height:1.6">Tempo 30 %, Dichte 25 %, Drive 20 %, Bass 15 %, Höhen 10 %. Lautstärke zählt nicht. Klick auf die Balken setzt deinen Wert.</div></details>
    <details class="mo"><summary>Tasten</summary><div style="display:grid;grid-template-columns:auto 1fr;gap:6px 12px;color:var(--smoke);font-size:13px">
    <span><kbd>Leertaste</kbd></span><span>Abspielen, Stopp</span><span><kbd>↑</kbd> <kbd>↓</kbd></span><span>Track wechseln</span><span><kbd>Enter</kbd></span><span>Analysieren</span><span><kbd>A</kbd> <kbd>B</kbd> <kbd>D</kbd> <kbd>E</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>H</kbd> <kbd>L</kbd></span><span>Marker anhören und anpassen</span><span><kbd>Shift</kbd> <kbd>A</kbd>–<kbd>H</kbd></span><span>Cue an der Abspielposition setzen</span><span><kbd>N</kbd></span><span>Nächsten Cue setzen, gleicher Abstand wie zuletzt</span><span><kbd>Entf</kbd></span><span>Gewählten Cue entfernen (B, C, D, E, F)</span><span><kbd>←</kbd> <kbd>→</kbd></span><span>Marker 1 Takt (Shift 8 Takte, Alt 1 Beat)</span><span><kbd>C</kbd></span><span>Cues an und bestätigt</span><span><kbd>1</kbd>–<kbd>5</kbd></span><span>Energie setzen, bei mehreren markierten Tracks für alle</span><span><kbd>Shift</kbd> ↑↓ / <kbd>⌘A</kbd></span><span>Mehrere markieren, dann erscheint die Leiste für die Auswahl</span><span><kbd>K</kbd></span><span>Klick an, aus</span><span><kbd>R</kbd></span><span>Marker automatisch</span><span><kbd>⌘Z</kbd> <kbd>⇧⌘Z</kbd></span><span>Rückgängig, Wiederholen</span><span><kbd>/</kbd> oder <kbd>⌘F</kbd></span><span>Suche</span><span><kbd>⌘,</kbd></span><span>Einstellungen</span><span><kbd>⌘1</kbd>–<kbd>⌘5</kbd></span><span>Tracks, Set-Planer, Performance, Export, Master (in der installierten App)</span></div></details>`}
    </div><div class="foot"><button class="btn primary" data-close>${ctx?'Fertig':'Schließen'}</button></div>`;
  }else if(kind==='bulk'){const{op,ids,n}=ctx,ts=ids.map(id=>state.tracks.get(id)).filter(Boolean);
    h=`<h2>${BULK_L[op](n)}: ${ts.length} Tracks</h2><p class="sub">${BULK_W[op]} Rückgängig mit ⌘Z.</p><div class="body"><ol class="bulkl">${ts.slice(0,40).map(t=>`<li translate="no">${esc(t.artist?t.artist+' – ':'')}${esc(t.title)}</li>`).join('')}${ts.length>40?`<li>und ${ts.length-40} weitere</li>`:''}</ol></div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="bulkGo">Für ${ts.length} übernehmen</button></div>`;
  }else if(kind==='edit'){const t=ctx;
    h=`<h2>Infos bearbeiten</h2><p class="sub">Änderungen gehen beim Export nach rekordbox und Serato mit. Deine Audiodatei bleibt unverändert.</p><div class="body">
    ${META.map(([k,l])=>`<div class="field"><label for="me_${k}">${l}${t.orig&&t.orig[k]!==t[k]?`<small>Original: ${esc(t.orig[k])||'leer'}</small>`:''}</label><input class="inp" id="me_${k}" value="${esc(k==='keyRaw'&&t.cam||t[k])}" ${k==='keyRaw'?'placeholder="z.B. 8A oder Am"':''}></div>`).join('')}
    </div><div class="foot">${hasMeta(t)?'<button class="btn ghost" data-act="metaReset" style="margin-right:auto">Original wiederherstellen</button>':''}<button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="metaSave">Speichern</button></div>`;
  }else if(kind==='serato'){
    h=`<h2>Nach Serato exportieren</h2><p class="sub">Wandelt Playlists in Serato-Crates um (ZIP mit _Serato_-Ordner).</p><div class="body">
    <div class="opts plsel">${state.playlists.map((p,i)=>`<label><input type="checkbox" value="${i}" ${i===(ctx&&ctx.only!=null?ctx.only:state.cur)?'checked':''}> ${esc([...p.folder,p.name].join(' / '))}<span class="c">${p.ids.length}</span></label>`).join('')}</div>
    <h3>Crate-Name</h3><div class="opts"><label><input type="radio" name="smode" value="over" checked> Gleicher Name – überschreibt gleichnamige Crates</label><label><input type="radio" name="smode" value="new"> Neue Crate mit Zusatz <input class="inp" id="sSuffix" value=" Edited" aria-label="Namenszusatz"></label></div>
    <div class="field"><label>Aktuelle Sortierung übernehmen</label>${sw('srtSort',!(ctx&&ctx.only!=null))}</div>
    <div class="field"><label>Serato-Datenbank mitschreiben<small>Für einen frischen Stick sinnvoll. Ersetzt eine vorhandene „database V2“.</small></label>${sw('srtDb',true)}</div>
    <h3>Cues für Serato</h3><div class="opts">
      <label><input type="radio" name="scue" value="none" checked> Ohne Cues – nur Crates als ZIP</label>
      <label><input type="radio" name="scue" value="copy" ${hasDirectoryPicker()?'':'disabled'}> Mit Cues, als Kopie<span class="c">Originale bleiben unverändert · Ordner „_WAVR Serato“</span></label>
      <label><input type="radio" name="scue" value="inplace" ${hasDirectoryPicker()?'':'disabled'}> Mit Cues, in die Originaldateien<span class="c">nur Serato-Daten werden ergänzt</span></label></div>
    <div class="note" id="scueNote">${hasDirectoryPicker()?'Mit Cues: Du wählst den Stick, die App schreibt Crates und Cues direkt darauf. Übertragen werden A/G/H, Emergency Loop und deine vorhandenen rekordbox-Hot-Cues (nur MP3). Vorhandene Serato-Cues bleiben, außer „überschreiben“ ist an.':'Cues schreiben geht nur in Chrome oder Edge am Desktop.'}</div>
    <div class="note warn" id="scueWarn" hidden>Originaldateien werden verändert (nur der Serato-Tag, der Ton bleibt identisch). Vorher ein Backup des Sticks machen. rekordbox und CDJs spielen die Dateien weiter normal.</div>
    </div><div class="foot"><button class="btn ghost" data-close>Abbrechen</button><button class="btn primary" data-act="doSerato" id="sGo">ZIP herunterladen</button></div>`;
  }
  m.innerHTML=h;m.onchange=null;m.oninput=null;m.onclick=null;m.classList.remove('wide');$('#modalBg').classList.add('on');m.scrollTop=0;
  if(kind==='settings'){const on=(id,fn)=>$('#'+id).addEventListener('change',e=>{fn(e.target);saveS();relCache=null;renderMain();renderBar();renderDetail()});
    on('sMix',e=>S.mixBars=+e.value);on('sLoop',e=>S.loopMax=+e.value);on('sSens',e=>S.sens=+e.value);on('sTgt',e=>S.mixTarget=e.value);on('sRcp',e=>S.recipe=e.value);for(const[id,k,b]of[['yA','a'],['yB','b'],['yG','g'],['yTr','tr',1],['yHl','hl',1]])on(id,e=>{setStyle({...okStyle(S.style),[k]:b?e.checked:e.value});openModal('settings')});on('sDrop',e=>S.playOnDrop=e.checked);on('sMode',e=>S.energyMode=e.value);on('sConf',e=>S.requireConfirm=e.checked);
    on('sOver',e=>S.overwrite=e.checked);on('sRate',e=>S.writeRating=e.checked);on('sCom',e=>S.writeComment=e.checked);on('sWLoop',e=>S.writeLoop=e.checked);on('sMax',e=>S.maxMin=+e.value)}
  if(kind==='tour'){m.onclick=e=>{if(e.target.closest('[data-tdemo]')){closeModal();loadDemo();return}const b=e.target.closest('[data-tour]');if(b){openModal('tour',{i:+b.dataset.tour});return}const d=e.target.closest('[data-dj]');if(d){tourDj=d.dataset.dj;openModal('tour',{i:TOUR.cur})}};
  }else{m.onclick=null}
  if(kind==='serato')m.onchange=(e=>{if(e.target.name==='scue'){$('#scueWarn').hidden=e.target.value!=='inplace';$('#sGo').textContent=e.target.value==='none'?'ZIP herunterladen':'Stick wählen & schreiben'}});
  if(kind==='planxml')m.onchange=e=>{if(e.target.name==='setfile'){S.setFile=e.target.value;saveS();$('#setFix').hidden=S.setFile!=='fix'}};
  if(kind==='xml'){renderXmlDiff();m.onchange=e=>{if(e.target.id==='xForce'){state.forceStick=e.target.checked;$('#xForceBox').hidden=!state.forceStick}if(e.target.name==='xmode'){$('#xOverNote').hidden=e.target.value!=='over';$('#xScope').hidden=e.target.value==='over'||state.view.length===listIds().length}if(['xmode','xscope'].includes(e.target.name)||['xRoot','xForce'].includes(e.target.id))renderXmlDiff()};m.oninput=e=>{if(e.target.id==='xName'){$('input[name=xmode][value=new]').checked=true;$('#xOverNote').hidden=true;$('#xScope').hidden=state.view.length===listIds().length}}}
  if(kind==='settings')m.onclick=e=>{if(rdelClick(e))return;if(e.target.closest('[data-ctl]')){openModal('ctrl');return}const b=e.target.closest('[data-bk]');if(!b)return;if(b.dataset.bk==='save')backupSave();else{const f=$('#inBk');f.onchange=()=>{if(f.files[0])backupLoad(f.files[0])};f.click()}};
  if(kind==='share'||kind==='shared'||kind==='shareopen')m.onclick=e=>{const b=e.target.closest('[data-sh]');if(b)shareAct(b.dataset.sh)};
  if(kind==='smintro'){try{$('#smNo').checked=localStorage.getItem('jailr-smintro')==='1'}catch(e){}$('#smNo').onchange=e=>{try{e.target.checked?localStorage.setItem('jailr-smintro','1'):localStorage.removeItem('jailr-smintro')}catch(x){}}}
  if(kind==='share'){m.oninput=()=>renderShare();renderShare()}
  if(kind==='shareopen')$('#shFile').onchange=async e=>{const f=e.target.files[0];if(f&&f.size<3e6)SHARE.open(await f.text())};
  if(kind==='ctrl'){m.onclick=e=>{const c=e.target.closest('[data-c]'),l=e.target.closest('[data-learn]');if(l){ctlStart(l.dataset.learn,false);return}if(!c)return;const k=c.dataset.c;
    if(k==='conn')ctlConnect(false);if(k==='wiz')ctlStart(ACTIONS[0].id,true);if(k==='stop')ctlStart(null);if(k==='skip'){const i=ACTIONS.findIndex(x=>x.id===CT.learn.a),nx=ACTIONS[i+1];ctlStart(nx&&nx.id,true)}};
    m.onchange=e=>{if(e.target.id==='ctlPre'){CT.map=CTL_PRESETS[e.target.value].make();ctlSave();CT.hit=null;ctlRender();toast('Vorlage geladen: '+CTL_PRESETS[e.target.value].name)}}}
  if(kind==='account')m.onclick=e=>{const b=e.target.closest('[data-acc]');if(b)accAct(b.dataset.acc,b)};
  if(kind==='accmerge')m.onclick=e=>{const b=e.target.closest('[data-mg]');if(!b)return;const r=b.dataset.mg;ctx.done=1;closeModal();ctx.res(r==='x'?null:r==='dev')};
  if(kind==='needsrc')m.onclick=e=>{const a=e.target.closest('[data-act]');if(!a)return;const v=ctx.v,k=a.dataset.act;closeModal();WANT=v;if(k==='xml')$('#inXml').click();else if(k==='dir')pickMusic();else if(k==='demo')loadDemo()};
  if(kind==='needdir')m.onclick=e=>{const a=e.target.closest('[data-act=pickMore]');if(a){closeModal();pickDir(ctx.h)}};
  const f=m.querySelector('input,select,button.primary');if(f)f.focus();
}
function rdelClick(e){const d=e.target.closest('[data-rdel]');if(!d)return false;const x=(S.recipes||[]).find(r=>r.id===d.dataset.rdel);if(!x)return true;S.recipes=S.recipes.filter(r=>r!==x);if(S.recipe===x.id)S.recipe='auto';saveS();relCache=null;openModal('settings');renderMain();renderDetail();toast(`Rezept „${x.name}“ gelöscht. Tracks, die es schon haben, behalten ihre Regeln.`);return true}
function closeModal(){WANT=null;if(CT.learn)ctlStart(null);if(modalCtx&&modalCtx.res&&!modalCtx.done){const r=modalCtx.res;modalCtx.done=1;r(null)}$('#modalBg').classList.remove('on');if(lastFocus&&lastFocus.focus)lastFocus.focus()}

/* ================= events ================= */
async function readXmlFile(f){if(/\.(m3u8?|txt|csv)$/i.test(f.name)){toast('Diese Datei enthält nur die Titelliste. WAVR braucht die XML aus rekordbox, nur darin stehen Beatgrid und Cues.',1);return}
  try{loadXml(await f.text(),f.name)}catch(e){toast(e.message,1)}}
$('#inXml').addEventListener('change',e=>{const f=e.target.files[0];if(f)readXmlFile(f);e.target.value=''});
$('#inDir').addEventListener('change',async e=>{const fs=[...e.target.files];e.target.value='';await handleFiles(fs)});
$('#btnShared').onclick=()=>openModal('shareopen');
$('#srcRe').addEventListener('click',e=>{const re=e.target.closest('[data-re]');if(re)reconnect(+re.dataset.re)});
$('#need').addEventListener('click',e=>{const re=e.target.closest('[data-re]');if(re){reconnect(+re.dataset.re);return}if(e.target.closest('[data-src="music"]'))pickMusic()});
$('#pillLib').onclick=()=>$('#inXml').click();$('#pillMusic').onclick=pickMusic;
$('#btnSide').onclick=()=>{if(isDrawer())document.body.classList.toggle('showside');else document.body.classList.toggle('noside');setTimeout(()=>{drawTL();renderRows()},50)};
$('#scrim').onclick=()=>document.body.classList.remove('showside');
$('#curPl').onclick=()=>{if(isDrawer())document.body.classList.add('showside')};
$('#dClose').onclick=()=>{state.focus=null;renderDetail();updateSel();renderPlayer()};
function pickMusic(){if(matchMedia('(pointer:coarse)').matches)$('#inFiles').click();else if(dirApi())pickDir();else $('#inDir').click()}
$('#inFiles').addEventListener('change',async e=>{const fs=[...e.target.files];e.target.value='';await handleFiles(fs)});
$('#btnSettings').onclick=()=>openModal('settings');$('#btnHelp').onclick=()=>openModal('guide');$('#btnTour').onclick=()=>openModal('tour',{i:0});$('#btnCancel').onclick=()=>{state.cancel=true};
window.addEventListener('dragenter',()=>{$('#drop').textContent=SM.on?'WAV-Aufnahme und CUE hier ablegen':'XML, Musikordner oder USB-Stick hier ablegen'});
$('#btnAnalyze').onclick=()=>analyzeIds(PLAN.on?poolIds():state.sel.size>1?[...state.sel]:state.view);
document.addEventListener('click',e=>{if(e.target.closest('[data-legal],#btnLegal')){openModal('legal');document.body.classList.remove('showside')}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-menu]'),id=b&&b.dataset.menu;if(b&&!b.disabled){const m=$('#'+id),on=!m.classList.contains('open');$$('.menu.open').forEach(x=>x.classList.remove('open'));m.classList.toggle('open',on);return}if(!e.target.closest('.menu.keep'))$$('.menu.open').forEach(x=>x.classList.remove('open'))});
$('#expv').addEventListener('click',e=>{const sc=e.target.closest('[data-scope]');if(sc&&!sc.disabled){if(sc.dataset.scope==='pl'&&EXP.scope==='pl'){if(isDrawer())document.body.classList.add('showside');else{document.body.classList.remove('noside');const f=$('#side [data-pl],#side [data-smart]');if(f)f.focus()}return}EXP.scope=sc.dataset.scope;renderExp();return}const b=e.target.closest('[data-x]');if(b)doExport(b.dataset.x)});
$('#btnSet').onclick=()=>setFromList();
$('#prepSw').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)setView(b.dataset.view)});
/* Ab 1101 px eine Navigation in der Reihenfolge der Arbeit (Tracks, Set-Planer, Performance, Export, Master). Darunter bleiben die Reiter in der Kopfzeile. */
{const wide=matchMedia('(min-width:1101px)'),put=()=>{const p=$('#prepSw');if(wide.matches)$('#rail').prepend(p);else $('.logo').after(p)};put();wide.addEventListener('change',put)}
$('#modalBg').addEventListener('click',e=>{if(e.target.id==='modalBg'||e.target.closest('[data-close]'))closeModal();const a=e.target.closest('[data-act]');if(a){if(a.dataset.act==='bulkGo'){const c=modalCtx;closeModal();bulkRun(c.op,c.ids,c.k,c.n);return}if(a.dataset.act==='doXml')exportXml();if(a.dataset.act==='actOn'||a.dataset.act==='actOff'){closeModal();activeLoops(a.dataset.act==='actOn')}if(a.dataset.act==='actGo')activeWrite(modalCtx);if(a.dataset.act==='stkPick'){closeModal();stickCues()}if(a.dataset.act==='stkRestore'){closeModal();stickCues('restore')}if(a.dataset.act==='stkGo')stickWrite(modalCtx);if(a.dataset.act==='stkSetGo')stickSetWrite(modalCtx);if(a.dataset.act==='stkRestoreGo'){const c=modalCtx;closeModal();scanMsg(true,'Sicherung wird zurückgespielt…');STK.restore(c.root,c.B[0][1]).then(r=>{scanMsg(false);toast(`${r.ok} Dateien zurückgespielt${r.err.length?`, ${r.err.length} Fehler: ${r.err[0]}`:''}.`,r.err.length>0)})}if(a.dataset.act==='loadLib'){closeModal();$('#inXml').click()}if(a.dataset.act==='xmlOther'){XMLF.handle=null;IDB.put('handles','xml',null);$('#xFile').outerHTML=fileBox()}if(a.dataset.act==='gotoPlan'){closeModal();setView('plan')}if(a.dataset.act==='m3u'&&modalCtx)download(safeName(modalCtx.name)+'.m3u8',modalCtx.m3u,'audio/x-mpegurl');if(a.dataset.act==='doPlanXml')exportXml(planCx(),S.setFile==='fix'?null:setFile(planName()));if(a.dataset.act==='doSerato')exportSerato();if(a.dataset.act==='metaSave'||a.dataset.act==='metaReset')saveMeta(a.dataset.act==='metaReset')}});
function saveMeta(reset){const t=state.tracks.get(state.focus);if(!t)return;applyMeta(t);let meta=null;
  if(!reset){meta={};for(const[k]of META){const v=$('#me_'+k).value.trim();if(v===String(t.orig[k]??''))continue;if(k==='keyRaw'&&v&&keyIx(parseKey(v))&&keyIx(parseKey(v))===keyIx(parseKey(t.orig[k])))continue;meta[k]=v}if(!Object.keys(meta).length)meta=null}
  if(meta&&meta.keyRaw&&!parseKey(meta.keyRaw)){toast('Key nicht erkannt – z.B. 8A, Am oder F#m',1);return}
  setManual(t,{meta});applyMeta(t);closeModal();renderAll();toast(reset?'Original wiederhergestellt':'Infos gespeichert – gehen beim nächsten Export mit')}

let rowsRaf=0;$('#main').addEventListener('scroll',()=>{if(!rowsRaf)rowsRaf=requestAnimationFrame(()=>{rowsRaf=0;renderRows()})},{passive:true});
$('#main').addEventListener('click',e=>{
  const a=e.target.closest('[data-act]');if(a){if(a.dataset.act==='xml')$('#inXml').click();if(a.dataset.act==='demo')loadDemo();if(a.dataset.act==='dir')pickMusic();if(a.dataset.act==='help')openModal('guide');if(a.dataset.act==='tour')openModal('tour',{i:0});if(a.dataset.act==='master')setView('master');return}
  const re=e.target.closest('[data-re]');if(re){reconnect(+re.dataset.re);return}
  const th=e.target.closest('th[data-sort]');if(th){const k=th.dataset.sort,i=state.sort.findIndex(s=>s.k===k);
    if(e.shiftKey){if(i>=0)state.sort[i].d*=-1;else state.sort.push({k,d:k==='energy'?-1:1})}else{if(i===0&&state.sort.length===1)state.sort[0].d*=-1;else state.sort=[{k,d:1}]}
    state.sort=state.sort.filter((s,j,arr)=>!(s.k==='idx'&&arr.length>1));renderBar();renderMain();return}
  const pbt=e.target.closest('[data-play]');if(pbt){const id=pbt.dataset.play;if(state.focus!==id){state.focus=id;state.sel=new Set([id]);state.anchor=id;renderDetail();updateSel()}playId(id);renderRows();return}
  const cs=!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&e.target.closest('[data-cset]');if(cs){openCues(cs.dataset.cset,e.target.closest('[data-ck]')?.dataset.ck);return} // mit ⇧/⌘ bleibt es Mehrfachauswahl
  const ctg=e.target.closest('[data-cue]');if(ctg){const t=state.tracks.get(ctg.dataset.cue);setManual(t,{cue:true});if(state.focus!==t.id){stop();state.focus=t.id;state.sel=new Set([t.id]);state.anchor=t.id;updateSel();renderDetail()}toast('Cues an: '+t.title,0,1);return}
  const tr=e.target.closest('tbody tr.r');if(!tr)return;const id=tr.dataset.id;
  if(e.shiftKey&&state.anchor){const i0=state.view.indexOf(state.anchor),i1=state.view.indexOf(id);state.sel=new Set(state.view.slice(Math.min(i0,i1),Math.max(i0,i1)+1))}
  else if(e.metaKey||e.ctrlKey){state.sel.has(id)?state.sel.delete(id):state.sel.add(id);state.anchor=id}else{state.sel=new Set([id]);state.anchor=id}
  if(state.focus!==id){stop();state.focus=id;renderDetail()}updateSel()});
$('#main').addEventListener('dblclick',e=>{const tr=e.target.closest('tbody tr.r');if(!tr||e.target.closest('[data-cset]'))return;const t=state.tracks.get(tr.dataset.id);if(t.analysis)jump('A');else analyzeIds([t.id])});
$('#side').addEventListener('click',e=>{const re=e.target.closest('[data-re]');if(re){reconnect(+re.dataset.re);return}const sb=e.target.closest('[data-src]');if(sb){document.body.classList.remove('showside');sb.dataset.src==='lib'?$('#inXml').click():sb.dataset.src==='tour'?openModal('tour',{i:0}):sb.dataset.src==='shared'?openModal('shareopen'):pickMusic();return}const f=e.target.closest('[data-folder]');if(f){const k=f.dataset.folder;state.collapsed.has(k)?state.collapsed.delete(k):state.collapsed.add(k);renderSide();return}
  const sd=e.target.closest('[data-smartdel]');if(sd){e.stopPropagation();LIB.delSmart(+sd.dataset.smartdel);return}
  const sm=e.target.closest('[data-smart]');if(sm){if(PLAN.on||SM.on)setView('prep');state.smart=+sm.dataset.smart;state.cur=-1;state.sel.clear();state.focus=null;stop();document.body.classList.remove('showside');$('#main').scrollTop=0;renderAll();return}
  const p=e.target.closest('[data-pl]');if(!p)return;if(PLAN.on||SM.on)setView('prep');state.smart=-1;state.cur=+p.dataset.pl;if(state.cur===SETL)setListView();state.sel.clear();state.focus=null;stop();document.body.classList.remove('showside');$('#main').scrollTop=0;renderAll()});
$('#side').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click()}});
$('#q').addEventListener('input',e=>{state.q=e.target.value;renderMain();qUi()});
$('#filt').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;state.filter=b.dataset.f;state.warnK='';renderBar();renderMain()});
$('#warnK').addEventListener('click',e=>{const b=e.target.closest('[data-wk]');if(!b)return;state.warnK=state.warnK===b.dataset.wk?'':b.dataset.wk;renderBar();renderMain()});
$('#sorts').addEventListener('click',e=>{const d=e.target.closest('[data-dir]'),r=e.target.closest('[data-rm]');if(d)state.sort[+d.dataset.dir].d*=-1;else if(r){state.sort.splice(+r.dataset.rm,1);if(!state.sort.length)state.sort=[{k:'idx',d:1}]}else return;renderBar();renderMain()});
$('#sorts').addEventListener('change',e=>{if(e.target.id!=='addSort')return;const v=e.target.value;if(!v)return;
  {state.sort=state.sort.filter(s=>s.k!=='idx');state.sort.push({k:v,d:v==='energy'?-1:1})}renderBar();renderMain()});
$('#mapSw').addEventListener('click',e=>{const b=e.target.closest('[data-map]');if(b)MAP.show(b.dataset.map==='1')});
$('#main').addEventListener('pointermove',e=>{if(!MAP.on||e.target.id!=='mapCv'||e.pointerType!=='mouse')return;const h=MAP.hit(e);if(h!==MAP.hov){MAP.hov=h;e.target.style.cursor=h?'pointer':'default';MAP.draw()}});
$('#main').addEventListener('click',e=>{if(!MAP.on)return;const mc=e.target.closest('[data-mc]');if(mc){const v=mc.dataset.mc;if(v==='analyze')analyzeIds(state.view);else if(v==='path'){MAP.path=!MAP.path;mc.classList.toggle('on',MAP.path);MAP.draw()}else{MAP.col=v;delete $('#main').dataset.mh;MAP.render()}return}if(e.target.id==='mapCv'){const h=MAP.hit(e);if(!h){state.focus=null;state.sel.clear();stop();renderDetail();MAP.draw();return}const same=state.focus===h.t.id;state.focus=h.t.id;state.sel=new Set([h.t.id]);state.anchor=h.t.id;renderDetail();updateSel();if(h.t.file){if(same&&PB.id===h.t.id&&PB.st!=='stop')stop();else playId(h.t.id)}}});
new ResizeObserver(()=>{if(MAP.on)MAP.draw()}).observe($('#main'));
$('#presets').addEventListener('click',e=>{const b=e.target.closest('[data-ps]');if(!b)return;state.sort=PRESETS[b.dataset.ps].map(x=>({...x}));renderBar();renderMain()});
const setCols=()=>{document.body.classList.toggle('allcols',!!S.allCols);$('#vmCols').checked=!!S.allCols};setCols();$('#vmCols').addEventListener('change',e=>{S.allCols=e.target.checked;saveS();setCols()});
let dragI=null;
$('#sorts').addEventListener('dragstart',e=>{const c=e.target.closest('.chip');if(!c)return;dragI=+c.dataset.i;c.classList.add('drag');e.dataTransfer.effectAllowed='move'});
$('#sorts').addEventListener('dragover',e=>{const c=e.target.closest('.chip');if(c&&dragI!==null){e.preventDefault();$$('.chip').forEach(x=>x.classList.toggle('over',x===c))}});
$('#sorts').addEventListener('drop',e=>{const c=e.target.closest('.chip');if(!c||dragI===null)return;e.preventDefault();e.stopPropagation();const[s]=state.sort.splice(dragI,1);state.sort.splice(+c.dataset.i,0,s);dragI=null;renderBar();renderMain()});
$('#sorts').addEventListener('dragend',()=>{dragI=null;$$('.chip').forEach(x=>x.classList.remove('drag','over'))});
$('#btnPlay').onclick=()=>{if(state.focus)playId(state.focus)};$('#plBtn').onclick=togglePlay;
$('.plbar').addEventListener('click',e=>{const t=state.tracks.get(PB.id||'');if(!t)return;const r=e.currentTarget.getBoundingClientRect();play((e.clientX-r.left)/r.width*(t.analysis?t.analysis.dur:t.dur||1),null,t.id)});
$('#cueBar').addEventListener('click',e=>{if(!e.target.closest('#cueAll'))return;const ids=(state.sel.size>1?[...state.sel]:listIds()).filter(id=>state.tracks.get(id)?.analysis),on=ids.every(id=>cuesOn(state.tracks.get(id)));setMany([...new Set(ids)],{cue:!on},on?`Cues für ${ids.length} Tracks aus`:`Cues für ${ids.length} Tracks an`)});
$('#dAdj').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const t=state.tracks.get(state.focus);if(!t)return;if(b.dataset.mv)moveMarker(TL.sel,+b.dataset.mv);else if(b.dataset.hb){setManual(t,{[TL.sel+'B']:+b.dataset.hb===HL_LEN?null:+b.dataset.hb,ok:true,...(t.manual?.cue==null?{cue:true}:{})});previewMarker(t,TL.sel)}else if(b.dataset.hx)removeCue(t,TL.sel);else if(b.dataset.nx)placeNext(+b.dataset.nx);else if(b.dataset.nt){TL.want=b.dataset.nt;renderDetail()}else if(b.dataset.adj==='here')placeHere(TL.sel);else if(b.dataset.lb){setManual(t,{LB:+b.dataset.lb,ok:true,...(t.manual?.cue==null?{cue:true}:{})});previewMarker(t,'L')}else if(b.dataset.set){const[k,v]=b.dataset.set.split(':');setMarker(k,+v)}else if(b.dataset.adj==='undo')undo();else if(b.dataset.adj==='redo')redo();else if(b.dataset.adj==='reset')resetMarkers(t);
  else if(!t.analysis)return;else if(b.dataset.ra)ruleAnchor(t,TL.sel,b.dataset.ra);else if(b.dataset.ro){const c=computeCues(t),r=c.rule?.[TL.sel];setRule(t,TL.sel,{a:r?r.a:RDEF[TL.sel],o:+b.dataset.ro})}
  else if(b.dataset.rx==='attach')setManual(t,{[TL.sel]:null});else if(b.dataset.rx==='drop')setRule(t,TL.sel,null);else if(b.dataset.rx==='new')setRule(t,TL.sel,{a:RDEF[TL.sel],o:0});
  else if(b.dataset.am){const r=computeCues(t).rule?.[TL.sel];if(r)moveAnchor(t,r.a,b.dataset.am)}else if(b.dataset.cp!=null){const many=$('#cpMany')?.checked;setCouple(many?[...state.sel]:[t.id],cpOf(TL.sel),+b.dataset.cp)}else if(b.dataset.rcp){const many=$('#rcpMany')?.checked;applyRecipe(many?[...state.sel]:[t.id],b.dataset.rcp)}else if(b.dataset.rsave==='ask'){TL.rsave=true;renderDetail();$('#rcpName')?.focus()}else if(b.dataset.rsave)saveRecipe(t)});
function resetMarkers(t){setManual(t,{A:null,B:null,H1:null,D:null,H2:null,X:null,F:null,G:null,L:null,LB:null,H1B:null,H2B:null,rule:null,anc:null,off:null});toast('Marker wieder automatisch',0,1)}
$('#dAdj').addEventListener('toggle',e=>{if(e.target.classList.contains('adjmore'))TL.rules=e.target.open},true);
$('#dSet').onclick=e=>{const h=e.target.closest('[data-hear]'),g=e.target.closest('[data-go]');if(h){const i=+h.dataset.hear;if(MIX.i===i&&MIX.st!=='stop')MIX.stop();else{MIX.all=false;MIX.play(i,0)}}else if(g){stop();state.focus=g.dataset.go;state.sel=new Set([state.focus]);state.anchor=state.focus;updateSel();scrollToId(state.focus);renderDetail()}};
$('#dJumps').onclick=e=>{if(TL.dropped){TL.dropped=false;return}const b=e.target.closest('[data-jump]');if(b)jump(b.dataset.jump)};
$('#dFacts').onclick=e=>{const t0=state.tracks.get(state.focus),gb=e.target.closest('[data-gn]');if(gb&&t0){const v=gb.dataset.gn;setGain([t0.id],v==='fit'?gainFit(t0):v==='reset'?null:(gainSet(t0)||0)+(+v));return}const b=e.target.closest('[data-e]');if(!b)return;const t=state.tracks.get(state.focus);if(!t)return;const v=+b.dataset.e;setManual(t,{E:v||null});toast(v?`Energie für „${t.title}“ auf ${v}/5 gesetzt`:'Energie wieder automatisch')};
$('#dActs').onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;const t=state.tracks.get(state.focus);if(!t)return;const a=b.dataset.act;
  if(a==='edit'){openModal('edit',t);return}
  if(a==='confirm')setManual(t,{ok:true,cue:true});if(a==='unconfirm')setManual(t,{ok:null});if(a==='cues')setManual(t,{cue:!cuesOn(t)});if(a==='adj'){TL.edit=!TL.edit;renderDetail()}if(a==='click'){CLICK.on=!CLICK.on;renderDetail();toast(CLICK.on?'Klick an: hörst du ihn neben dem Kick, stimmt das Grid nicht.':'Klick aus')}if(a==='gridOff'){t._gb=null;setManual(t,{grid:null})}if(a==='unack')setManual(t,{ack:null});if(a==='reanalyze')analyzeIds([t.id],true)};
$('#dFoot').addEventListener('click',e=>{const sm=e.target.closest('[data-sim]');if(sm){stop();state.focus=sm.dataset.sim;state.sel=new Set([state.focus]);renderDetail();updateSel();if(!MAP.on)scrollToId(state.focus);return}const t=state.tracks.get(state.focus);if(!t)return;const k=e.target.closest('[data-ack]'),b=e.target.closest('[data-act]');if(k){setManual(t,{ack:{...(t.manual&&t.manual.ack),[k.dataset.ack]:1}});toast('Als geprüft markiert',0,1);return}if(!b)return;const a=b.dataset.act;if(a==='confirm')setManual(t,{ok:true,cue:true});if(a==='gridOn'){t._gb=null;setManual(t,{grid:true});toast('Grid-Korrektur geht beim nächsten Export mit',0,1)}if(a==='clickplay'){CLICK.on=true;const ct=cueTimes(t);play(ct.A,null,t.id)}});
$('#dFoot').addEventListener('toggle',e=>{if(e.target.classList.contains('dm'))TL.more=e.target.open},true);
{const cur=()=>state.tracks.get(state.focus),many=t=>state.sel.size>1&&state.sel.has(t.id)?[...state.sel]:null;
 const addTags=inp=>{const t=cur();if(!t)return;const nw=cleanTags(inp.value);inp.value='';if(!nw.length)return;const ids=many(t);
   if(ids)setMany(ids,x=>({tags:cleanTags([...(x.manual?.tags||[]),...nw])}),`Tag ${nw.map(x=>'#'+x).join(' ')} für ${ids.length} Tracks`);
   else{setManual(t,{tags:cleanTags([...(t.manual?.tags||[]),...nw])});LIB.ver++;setTimeout(()=>$('#dTag')?.focus(),0)}};
 $('#dFoot').addEventListener('click',e=>{const t=cur();if(!t)return;
   const c=e.target.closest('[data-col]');if(c){const v=+c.dataset.col,col=v<0||t.manual?.col===v?null:v,ids=many(t);ids?setMany(ids,{col},col==null?`Farbe bei ${ids.length} Tracks entfernt`:`${ids.length} Tracks ${COLORS[col].name}`):setManual(t,{col});return}
   const u=e.target.closest('[data-untag]');if(u){const x=u.dataset.untag;setManual(t,{tags:(t.manual?.tags||[]).filter(y=>y!==x)});return}});
 $('#dFoot').addEventListener('keydown',e=>{if(e.target.id==='dTag'&&(e.key==='Enter'||e.key===',')){e.preventDefault();addTags(e.target)}});
 $('#dFoot').addEventListener('change',e=>{const t=cur();if(!t)return;if(e.target.id==='dTag')addTags(e.target);else if(e.target.id==='dNote'){const v=e.target.value.trim();if(v!==(t.manual?.note||''))setManual(t,{note:v?v.slice(0,1000):null})}})}
$('#qSave').onclick=()=>LIB.saveSmart();
$('#qDup').onclick=()=>{state.smart=-1;state.cur=-1;state.q='ist:doppelt';$('#q').value=state.q;renderAll()};
const cv=$('#tl');
const HIT=()=>matchMedia('(pointer:coarse)').matches?22:10;let tlDown=null;
const KS=['G','F','X','H2','D','H1','B','A','L'];
/* pointer handling shared by the overview (bars, magnetic to phrase starts) and the zoom view (beats) */
function bindMarkers(cv,G){ // G() → {t,a,c,w,x(pos),pos(x,e)}
  const hitAt=(g,mx,my)=>{const hs=KS.filter(k=>g.c[k]!=null).map(k=>({k,d:Math.abs(g.x(g.c[k])-mx)+(my<24?-6:0)+(TL.sel===k?-3:0)})).filter(o=>o.d<HIT()).sort((p,q)=>p.d-q.d);return hs[0]};
  let pre=null,c0=null,moved=false;
  cv.addEventListener('pointerdown',e=>{if(e.button)return;const g=G();if(!g||!g.a)return;const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top,hit=hitAt(g,mx,my);
    if(hit){if(TL.sel!==hit.k)TL.want=null;TL.edit=true;TL.drag=hit.k;c0=g.c;TL.dx=g.x(g.c[hit.k])-mx;TL.zc=g.mid;if(TL.sel!==hit.k&&cv.id==='tl'){TL.sel=hit.k;TL.resel=true}else TL.sel=hit.k;pre=cloneM(g.t.manual);moved=false;cv.setPointerCapture(e.pointerId);e.preventDefault();drawTL()}
    else tlDown={x:mx,y:e.clientY,t:Date.now()}});
  cv.addEventListener('touchstart',e=>{if(TL.drag)e.preventDefault()},{passive:false});
  cv.addEventListener('pointermove',e=>{const g=G();if(!g||!g.a)return;const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,tip=$('#tlTip');
    if(TL.drag){const k=TL.drag,b=g.pos(mx+(TL.dx||0),e,k);if(g.c[k]!==b){g.t.manual=cloneM(pre);t_set(g.t,markerPatch(g.t,k,b,c0));moved=true}
      const ph=g.c.bnd.includes(b);tip.style.display='block';tip.style.left=Math.min(r.width-170,Math.max(4,mx+24))+'px';tip.textContent=`${LBL[k]} · ${posTxt(b)} · ${fmtT(barT(g.a,b))}${ph?' · Phrasenstart':''}`;return}
    if(e.pointerType==='mouse'){const my=e.clientY-r.top;cv.style.cursor=hitAt(g,mx,my)?'ew-resize':'crosshair';
      if(cv.id==='tl'){TL.hover=g.pos(mx,e);tip.style.display='block';tip.style.left=Math.min(r.width-120,mx+28)+'px';tip.textContent=`${posTxt(TL.hover)} · ${fmtT(barT(g.a,TL.hover))}`;drawTL()}}});
  const end=e=>{const g=G();$('#tlTip').style.display='none';
    if(TL.drag){const k=TL.drag;TL.drag=null;TL.zc=null;if(g&&moved){pushHist([{id:g.t.id,m:pre}]);IDB.put('manual',mKey(g.t),g.t.manual);refreshTrack(g.t);previewMarker(g.t,k);tlDown=null;return}
      if(g){renderDetail();if(e.type==='pointerup')jump(k)}tlDown=null;return}
    if(tlDown&&g&&g.a&&e.type==='pointerup'){const mx=e.clientX-cv.getBoundingClientRect().left;if(Math.abs(mx-tlDown.x)<6&&Math.abs(e.clientY-tlDown.y)<10)play(cv.id==='tl'&&mx<=3?0:barT(g.a,g.pos(mx,e)),null,g.t.id)}tlDown=null};
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
  cv.addEventListener('dblclick',e=>{const g=G();if(!g||!g.a||!TL.edit||TL.sel==='L')return;const r=cv.getBoundingClientRect(),mx=e.clientX-r.left;if(!hitAt(g,mx,e.clientY-r.top))placeCue(g.t,TL.sel,g.pos(mx,e,TL.sel))});
  cv.addEventListener('pointerleave',()=>{if(!TL.drag&&TL.hover>=0){TL.hover=-1;$('#tlTip').style.display='none';drawTL()}})}
bindPlan();bindSm();
const tlG=()=>{const g=tlGeom();if(!g.a)return null;const c=computeCues(g.t);return{t:g.t,a:g.a,c,mid:c[TL.sel],x:b=>g.x(barT(g.a,b)),pos:(mx,e,k)=>{const sec=clamp(g.s(mx),0,g.dur);if(e.altKey)return nearestPos(g.a,sec,0.25);let b=nearestPos(g.a,sec,1);if(k&&!e.shiftKey){let bd=9,bb=b;for(const x of c.bnd){const d=Math.abs(g.x(barT(g.a,x))-mx);if(d<bd){bd=d;bb=x}}b=bb}return clamp(b,0,k==='L'?g.a.rms.length-1:g.a.rms.length)}}};bindMarkers(cv,tlG);
const zmG=()=>{const g=zGeom();if(!g)return null;return{t:g.t,a:g.a,c:g.c,mid:g.mid,x:g.x,pos:(mx,e,k)=>clamp(Math.round(g.b(mx)*4)/4,0,k==='L'?g.a.rms.length-1:g.a.rms.length)}};
function bindZoom(){const z=$('#tlz');if(z)bindMarkers(z,zmG)}
/* Pad auf die Welle ziehen: setzt den Cue dort, auch bei noch freien Pads. Große Welle rastet auf Takte und Phrasen, der Zoom auf Beats. */
{const J=$('#dJumps');let P=null;
 const over=e=>{for(const[id,G]of[['#tlz',zmG],['#tl',tlG]]){const el=$(id);if(!el||!el.offsetParent)continue;const r=el.getBoundingClientRect();if(e.clientX<r.left-12||e.clientX>r.right+12||e.clientY<r.top-4||e.clientY>r.bottom+4)continue;const g=G();if(g&&g.a)return{g,r,big:id==='#tl',b:g.pos(clamp(e.clientX-r.left,0,r.width),e,P.k)}}return null};
 const done=()=>{if(P?.el)P.el.remove();P=null;TL.ghost=null;document.body.classList.remove('padding-cue');$('#tlTip').style.display='none'};
 J.addEventListener('pointerdown',e=>{TL.dropped=false;const b=e.target.closest('[data-jump]');if(!b||e.button||b.dataset.jump==='L')return;P={k:b.dataset.jump,x:e.clientX,y:e.clientY,id:state.focus,el:null}});
 J.addEventListener('pointermove',e=>{if(!P)return;
   if(!P.el){if(Math.hypot(e.clientX-P.x,e.clientY-P.y)<7)return;P.el=document.createElement('div');P.el.className='padghost';P.el.style.setProperty('--c',CUE[P.k].col);P.el.textContent=LBL[P.k];document.body.append(P.el);document.body.classList.add('padding-cue');try{J.setPointerCapture(e.pointerId)}catch(x){}}
   const o=over(e);P.el.style.transform=`translate(${e.clientX}px,${e.clientY}px)`;P.el.classList.toggle('in',!!o);TL.ghost=o?{k:P.k,b:o.b}:null;const tip=$('#tlTip');
   if(o){tip.style.display='block';tip.style.left=Math.min(o.r.width-170,Math.max(4,e.clientX-o.r.left+24))+'px';tip.textContent=`${LBL[P.k]} · ${posTxt(o.b)} · ${fmtT(barT(o.g.a,o.b))}${o.g.c.bnd.includes(o.b)?' · Phrasenstart':''}`}else tip.style.display='none';drawTL()});
 J.addEventListener('pointerup',e=>{if(!P)return;const k=P.k,drag=!!P.el,o=drag&&P.id===state.focus?over(e):null;done();if(!drag)return;TL.dropped=true;setTimeout(()=>TL.dropped=false,60);drawTL();if(o)placeCue(o.g.t,k,o.b)});
 J.addEventListener('pointercancel',()=>{done();drawTL()})}
function t_set(t,p){t.manual=Object.assign({},t.manual||{},p);cleanM(t);drawTL()}
window.addEventListener('resize',()=>{if(SM.on){drawSm();drawGap();drawMinis()}drawTL();renderRows();if(PLAN.on)drawCurve()});
document.addEventListener('keydown',e=>{
  if($('#modalBg').classList.contains('on')){if(e.key==='Escape')closeModal();if(e.key==='Tab'){const f=$$('#modal input,#modal select,#modal button').filter(x=>!x.disabled&&x.offsetParent);if(f.length){const i=f.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}else if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus()}}}return}
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey){ // wie in Mac-Apps
    if(e.key===','){e.preventDefault();openModal('settings');return}
    if(e.key.toLowerCase()==='f'&&state.source&&!$('#bar').hidden){e.preventDefault();$('#q').focus();$('#q').select();return}
    if(/^[1-5]$/.test(e.key)&&appMode()){e.preventDefault();$(`[data-nav="${e.key}"]`).click();return} // im Browser wechselt das den Tab
  }
  if(e.target.matches('input,select,textarea')){if(e.key==='Escape')e.target.blur();return}
  if(decksOn()||EXP.on)return; // im Deck-Modus startet Leertaste nicht die Vorschau
  if(!state.source)return;const v=state.view;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(PLAN.on)e.shiftKey?planStep(PLAN.redo,PLAN.hist):planStep(PLAN.hist,PLAN.redo);else e.shiftKey?redo():undo();return}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return}
  if(e.key===' '&&!SM.on&&!e.metaKey&&!e.ctrlKey&&!e.altKey){if(e.target.closest&&e.target.closest('button,[role=button],[tabindex]')&&e.target.matches(':focus-visible')&&!e.target.closest('tr,canvas,.pi'))return;e.preventDefault();togglePlay();return}
  if(SM.on){smKey(e);return}
  if(PLAN.on){planKey(e);return}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){e.preventDefault();state.sel=new Set(v);updateSel();return}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();let i=v.indexOf(state.focus);i=e.key==='ArrowDown'?Math.min(v.length-1,i+1):Math.max(0,i-1);if(i<0)i=0;const id=v[i];if(!id)return;
    if(e.shiftKey)state.sel.add(id);else{state.sel=new Set([id]);state.anchor=id}stop();state.focus=id;scrollToId(id);updateSel();renderDetail();return}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){if(!state.focus)return;e.preventDefault();moveMarker(TL.sel,(e.key==='ArrowRight'?1:-1)*(e.shiftKey?8:e.altKey?0.25:1));return}
  if(e.key==='Enter'){if(e.target.closest('button'))return;analyzeIds(state.sel.size?[...state.sel]:v);return}
  if(e.metaKey||e.ctrlKey||e.altKey)return;const k=e.key.toUpperCase();
  if(e.shiftKey&&/^[A-H]$/.test(k)){placeHere(PADS['ABCDEFGH'.indexOf(k)]);return}
  if(k==='N'){placeNext(TL.step);return}
  if((e.key==='Delete'||e.key==='Backspace')&&TL.edit&&state.focus){e.preventDefault();removeCue(state.tracks.get(state.focus),TL.sel);return}
  if(KEY2CUE[k]){jump(KEY2CUE[k]);return}
  if(/^[1-5]$/.test(e.key)){const ids=state.sel.size>1?selIds():state.focus?[state.focus]:[];if(!ids.length)return;const v=+e.key;if(ids.length>1)bulkRun('E',ids,null,v);else{const t=state.tracks.get(ids[0]);if(t?.analysis){setManual(t,{E:v});toast(`Energie für „${t.title}“ auf ${v}/5 gesetzt`,0,1)}}return}
  if(k==='C'){const t=state.tracks.get(state.focus);if(t&&t.analysis){setManual(t,{ok:true,cue:true});toast('Cues an und bestätigt: '+t.title,0,1)}return}
  if(k==='K'){CLICK.on=!CLICK.on;renderDetail();toast(CLICK.on?'Klick an':'Klick aus');return}
  if(k==='R'){const t=state.tracks.get(state.focus);if(t&&t.manual)resetMarkers(t);return}
  if(e.key==='/'){e.preventDefault();$('#q').focus();return}if(e.key==='?'){openModal('guide');return}if(e.key==='Escape'){state.sel.clear();if(state.focus){state.focus=null;renderDetail();renderPlayer()}updateSel()}});
let dragDepth=0;
window.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){dragDepth++;$('#drop').classList.add('on')}});
window.addEventListener('dragleave',()=>{dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)$('#drop').classList.remove('on')});
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
window.addEventListener('drop',async e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();dragDepth=0;$('#drop').classList.remove('on');
  if(SM.on){await SM.take(await readDropEntries([...e.dataTransfer.items]));return}
  const it0=[...e.dataTransfer.items];if(it0.length===1&&it0[0].getAsFileSystemHandle&&dirApi()){const ent=it0[0].webkitGetAsEntry&&it0[0].webkitGetAsEntry();if(ent&&ent.isDirectory){try{const h=await it0[0].getAsFileSystemHandle();if(h&&h.kind==='directory'){await openDir(h);return}}catch(x){}}}
  await handleFiles(await readDropEntries([...e.dataTransfer.items]))});
window.addEventListener('error',e=>{toast('Unerwarteter Fehler: '+(e.message||'unbekannt')+' – Seite ggf. neu laden. Deine Daten bleiben unverändert.',1)});
window.addEventListener('unhandledrejection',e=>{toast('Unerwarteter Fehler: '+((e.reason&&e.reason.message)||e.reason)+' – Deine Daten bleiben unverändert.',1)});
window.addEventListener('beforeunload',e=>{if(state.busy||SM.step==='render'){e.preventDefault();e.returnValue=''}});
renderAll();
/* ---- Als App installieren (PWA): eigenes Fenster, Dock-Symbol, offline. Kein App Store. ---- */
$('#btnInst').onclick=$('#btnInstTop').onclick=instGo;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();INST.ev=e;instUi()});
addEventListener('appinstalled',()=>{INST.ev=null;INST.done=true;instUi();toast('Installiert. WAVR liegt jetzt bei deinen Programmen und startet auch offline.')});
/* ---- Version und Update-Hinweis: die Seite selbst darf nichts laden (CSP), deshalb fragt der Service Worker nach. ---- */
const BUILD=$('meta[name="wavr-build"]')?.content||'';
$('#verTxt').textContent=BUILD?'Version '+BUILD:'';
if('serviceWorker'in navigator&&isSecureContext){const sw=navigator.serviceWorker;let last=0,told='';
  if(location.protocol==='https:')sw.register('sw.js',{scope:'./'}).catch(()=>{});
  const ask=()=>{if(Date.now()-last<6e5||!sw.controller)return;last=Date.now();sw.controller.postMessage({q:'neu',build:BUILD})};
  sw.addEventListener('message',e=>{const n=e.data&&e.data.neu;if(!n||n===BUILD||n===told)return;told=n;$('#btnUpd').hidden=false});
  $('#btnUpd').onclick=()=>location.reload();
  setTimeout(ask,8000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)ask()})}
const isShare=location.hash.startsWith('#set=');SHARE.init();ACC.init();Promise.all([XMLF.init(),DIRS.init()]).then(()=>{if(!state.source&&DIRS.list.length)renderMain()});
// Kein Tutorial von selbst: die Startseite erklärt die drei Wege, die Tour gibt es per Knopf.
