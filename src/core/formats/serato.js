// Serato-Formate: Crates, „database V2“ und Cues als ID3-GEOB „Serato Markers2“ in MP3s. Kein DOM.
// Eigene Implementierung nach öffentlichen Beschreibungen und eigenen Messungen. Der Ton einer MP3 bleibt bitgenau, nur das ID3-Tag ändert sich.
import { enc16, cat, u32, b64e, b64d, asc, be32 } from '../bytes.js';
import { CAM2KEY } from '../keys.js';
import { HOT, HLC, CUE } from '../constants.js';
import { S } from '../settings.js';
import { cueTimes, slotState, blocked, isHl, isOurLoop, validate, needsConfirm, cuesOn } from '../cues/plan.js';

export function tag(name,payload){const p=payload instanceof Uint8Array?payload:enc16(String(payload));const b=new Uint8Array(8+p.length);for(let i=0;i<4;i++)b[i]=name.charCodeAt(i);new DataView(b.buffer).setUint32(4,p.length);b.set(p,8);return b}
export function seratoLoc(path){let m=path.match(/^\/Volumes\/([^/]+)\/(.*)$/);if(m)return{vol:m[1],rel:m[2]};m=path.match(/^([A-Za-z]):\/(.*)$/);if(m)return{vol:m[1].toUpperCase()+'-Laufwerk',rel:m[2]};return{vol:'Systemlaufwerk',rel:path.replace(/^\//,'')}}
export function crateBytes(rels){return cat([tag('vrsn','1.0/Serato ScratchLive Crate'),tag('osrt',cat([tag('tvcn','song'),tag('brev',new Uint8Array([0]))])),...['song','artist','bpm','key'].map(c=>tag('ovct',cat([tag('tvcn',c),tag('tvcw','0')]))),...rels.map(r=>tag('otrk',tag('ptrk',r)))])}
/** @param {(t:any)=>string} pathOf Pfad des Tracks, wie Serato ihn sieht (rekordbox-Pfad oder Stick-Pfad) */
export function dbBytes(tracks,pathOf){const parts=[tag('vrsn','2.0/Serato Scratch LIVE Database')];const now=Math.floor(Date.now()/1000);
  for(const t of tracks){const L=seratoLoc(pathOf(t)),f=[tag('ttyp',(t.fname.split('.').pop()||'').toLowerCase()),tag('pfil',L.rel),tag('tsng',t.title)];
    if(t.artist)f.push(tag('tart',t.artist));if(t.album)f.push(tag('talb',t.album));if(t.genre)f.push(tag('tgen',t.genre));if(t.bpm)f.push(tag('tbpm',t.bpm.toFixed(2)));if(t.key)f.push(tag('tkey',CAM2KEY[t.cam]||t.keyRaw));
    if(t.dur)f.push(tag('tlen',`${String(Math.floor(t.dur/60)).padStart(2,'0')}:${String(Math.floor(t.dur%60)).padStart(2,'0')}.00`));f.push(tag('tadd',String(now)),tag('uadd',u32(now)),tag('bmis',new Uint8Array([0])));parts.push(tag('otrk',cat(f)))}
  return cat(parts)}
export const SER_COL={A:[0x00,0xCC,0x00],B:[0x88,0x00,0xCC],D:[0x00,0xCC,0xCC],X:[0x00,0x88,0xCC],F:[0xCC,0x88,0x00],G:[0xCC,0x00,0x00],H1:[0xCC,0x00,0x88],H2:[0xCC,0xCC,0x00],O:[0xCC,0x00,0x00]};
export function readM2(data){ // data = GEOB payload after the descriptor → entries [{name,data}]
  if(!data||data.length<3||data[0]!==1||data[1]!==1)return[];let end=data.indexOf(0,2);if(end<0)end=data.length;
  const p=b64d(new TextDecoder().decode(data.subarray(2,end)));if(p[0]!==1||p[1]!==1)return[];const out=[];let i=2;
  while(i<p.length){let j=i;while(j<p.length&&p[j])j++;const name=new TextDecoder().decode(p.subarray(i,j));if(!name)break;const len=new DataView(p.buffer,p.byteOffset+j+1,4).getUint32(0);out.push({name,data:p.slice(j+5,j+5+len)});i=j+5+len}
  return out;
}
export function buildM2(entries){
  const parts=[new Uint8Array([1,1])];for(const e of entries){parts.push(asc(e.name),new Uint8Array([0]),be32(e.data.length),e.data)}parts.push(new Uint8Array([0]));
  const b=b64e(cat(parts)).match(/.{1,72}/g).join('\n');const body=cat([new Uint8Array([1,1]),asc(b),new Uint8Array([0])]);
  const out=new Uint8Array(Math.max(470,body.length));out.set(body);return out;
}
export const cueEntry=(idx,ms,rgb,name)=>({name:'CUE',data:cat([new Uint8Array([0,idx]),be32(ms),new Uint8Array([0,...rgb,0,0]),asc(name),new Uint8Array([0])])});
export const loopEntry=(idx,s,e,name)=>({name:'LOOP',data:cat([new Uint8Array([0,idx]),be32(s),be32(e),new Uint8Array([0xff,0xff,0xff,0xff,0x00,0x27,0xaa,0xe1,0,0]),asc(name),new Uint8Array([0])])});
export function seratoEntries(t,existing){
  const ct=t.analysis&&cuesOn(t)&&!validate(t).length&&!needsConfirm(t)?cueTimes(t):null;
  const keep=[],cues=new Map(),loops=new Map();
  for(const e of existing){if(e.name==='CUE')cues.set(e.data[1],e);else if(e.name==='LOOP')loops.set(e.data[1],e);else keep.push(e)}
  // rekordbox hot cues → Serato (only where Serato slot is empty)
  for(const m of t.marks)if(m.type===0&&m.num>=0&&m.num<8&&!cues.has(m.num))cues.set(m.num,cueEntry(m.num,m.start*1000,SER_COL.O,m.name||''));
  let wrote=0;
  if(ct){for(const k of HOT){const idx=CUE[k].num,ss=slotState(t,k);if(ss==='kept'||ss==='none'||blocked(t,ct,k))continue;if(cues.has(idx)&&!S.overwrite&&!t.marks.some(m=>m.num===idx))continue;cues.set(idx,cueEntry(idx,ct[k]*1000,SER_COL[k],CUE[k].name));wrote++}
    let li=[...loops.entries()].find(([,e])=>isOurLoop(new TextDecoder().decode(e.data.subarray(20))));li=li?li[0]:0;while(loops.has(li)&&!isOurLoop(new TextDecoder().decode(loops.get(li).data.subarray(20))))li++;
    if(!S.writeLoop){if(li<8&&loops.has(li)&&isOurLoop(new TextDecoder().decode(loops.get(li).data.subarray(20))))loops.delete(li)} // Loop aus: eigenen alten Emergency Loop entfernen, fremde Loops bleiben
    else if(li<8){loops.set(li,loopEntry(li,ct.L0*1000,ct.L1*1000,`${CUE.L.name} ${ct.c.LB} Beats`));wrote++}
    // highlight loops C/E: Serato keeps loops apart from hot cues, so they become saved loops next to the emergency loop
    const lname=e=>new TextDecoder().decode(e.data.subarray(20));
    for(const k of HLC){if(ct[k]==null||slotState(t,k)==='kept'||blocked(t,ct,k))continue;
      const idx=CUE[k].num,mine=cues.has(idx)&&new TextDecoder().decode(cues.get(idx).data).includes(CUE[k].name);
      if(!isHl(ct,k)){ // ohne Loop: normaler Hot Cue auf Platz C bzw. E, der eigene alte Loop verschwindet
        for(const[j,e]of[...loops])if(lname(e).startsWith(CUE[k].name))loops.delete(j);
        if(cues.has(idx)&&!mine&&!S.overwrite&&!t.marks.some(m=>m.num===idx))continue;cues.set(idx,cueEntry(idx,ct[k]*1000,SER_COL[k],CUE[k].name));wrote++;continue}
      if(mine)cues.delete(idx);
      let j=[...loops.entries()].find(([,e])=>lname(e).startsWith(CUE[k].name));j=j?j[0]:0;while(j<8&&loops.has(j)&&!lname(loops.get(j)).startsWith(CUE[k].name))j++;
      if(j<8){loops.set(j,loopEntry(j,ct[k]*1000,ct[k+'e']*1000,`${CUE[k].name} ${ct.c.HB[k]} Beats`));wrote++}}}
  const col=keep.find(e=>e.name==='COLOR')||{name:'COLOR',data:new Uint8Array([0,0xff,0xff,0xff])};
  const rest=keep.filter(e=>e.name!=='COLOR');
  return{entries:[col,...[...cues.keys()].sort((a,b)=>a-b).map(k=>cues.get(k)),...[...loops.keys()].sort((a,b)=>a-b).map(k=>loops.get(k)),...rest],wrote,count:cues.size+loops.size};
}
export const ss32=(u,o)=>(u[o]&0x7f)<<21|(u[o+1]&0x7f)<<14|(u[o+2]&0x7f)<<7|(u[o+3]&0x7f);
export const toSS=v=>new Uint8Array([(v>>>21)&0x7f,(v>>>14)&0x7f,(v>>>7)&0x7f,v&0x7f]);
export function isM2Frame(u,body,len){const s=new TextDecoder('latin1').decode(u.subarray(body,Math.min(body+80,body+len)));return s.includes('Serato Markers2')}
export function m2Payload(u,body,len){let p=body+1;const end=body+len;for(let n=0;n<3;n++){while(p<end&&u[p])p++;p++}return u.subarray(p,end)}
export function writeSeratoMp3(buf,t){
  const u=new Uint8Array(buf);let ver=3,frames=[],audio=0,existing=[];
  if(u[0]===0x49&&u[1]===0x44&&u[2]===0x33){ver=u[3];const fl=u[5],size=ss32(u,6);audio=10+size+((fl&0x10)?10:0);
    if(ver!==3&&ver!==4)throw new Error(`ID3v2.${ver} nicht unterstützt`);if(fl&0x80)throw new Error('ID3-Tag mit Unsynchronisation nicht unterstützt');
    let p=10;if(fl&0x40)p+=ver===4?ss32(u,10):4+new DataView(buf,10,4).getUint32(0);
    while(p+10<=10+size){const id=String.fromCharCode(u[p],u[p+1],u[p+2],u[p+3]);if(!/^[A-Z0-9]{4}$/.test(id))break;
      const fs=ver===4?ss32(u,p+4):new DataView(buf,p+4,4).getUint32(0);if(fs<=0||p+10+fs>10+size)break;
      if(id==='GEOB'&&isM2Frame(u,p+10,fs))existing=readM2(m2Payload(u,p+10,fs));else frames.push(u.subarray(p,p+10+fs));p+=10+fs}}
  else if(!(u[0]===0xff&&(u[1]&0xe0)===0xe0))throw new Error('Keine gültige MP3-Datei');
  const r=seratoEntries(t,existing);
  const body=cat([new Uint8Array([0]),asc('application/octet-stream'),new Uint8Array([0,0]),asc('Serato Markers2'),new Uint8Array([0]),buildM2(r.entries)]);
  const fh=cat([asc('GEOB'),ver===4?toSS(body.length):be32(body.length),new Uint8Array([0,0])]);
  const tagBody=cat([...frames,fh,body,new Uint8Array(1024)]);
  const out=cat([asc('ID3'),new Uint8Array([ver,0,0]),toSS(tagBody.length),tagBody,u.subarray(audio)]);
  return{bytes:out,wrote:r.wrote,count:r.count};
}

