// Analyse eines dekodierten Tracks (PCM). Läuft im Worker, im Browser und in Node. Kein DOM, kein AudioContext.
import { clamp, r1, pct, sleep } from '../util.js';
import { ALG_V, DEFAULTS, AErr } from '../constants.js';
import { lufs, beatSpec } from './dsp.js';
import { gridBeats, downbeats, gridCheck } from './grid.js';
import { kickBeats, kickPhase } from './kick.js';

/** @param {{maxMin?:number}} [opt] Einstellungen, die die Analyse braucht (früher global S). */
export async function analyzePcm(t,buf,opt={}){
  const maxMin=opt.maxMin??DEFAULTS.maxMin;
  const sr=buf.sampleRate;
  if(buf.duration>maxMin*60)throw new AErr('toolong',`Länger als ${maxMin} Minuten`);
  const nc=Math.min(2,buf.numberOfChannels),chs=[];for(let c=0;c<nc;c++)chs.push(buf.getChannelData(c));
  const L=chs[0],R=chs[1]||chs[0],n=L.length,dur=n/sr;if(dur<20)throw new AErr('decode','Datei zu kurz oder leer');
  const loud=lufs(chs,sr);await sleep(0);
  let pk=0,clip=0;for(const ch of chs)for(let i=0;i<ch.length;i++){const v=Math.abs(ch[i]);if(v>pk)pk=v;if(v>=0.995)clip++}
  const HOP=256,nh=Math.floor(n/HOP);const eA=new Float32Array(nh),eL=new Float32Array(nh),eM=new Float32Array(nh),eH=new Float32Array(nh);
  const aLo=1-Math.exp(-2*Math.PI*150/sr),aHi=1-Math.exp(-2*Math.PI*4000/sr);let l1=0,l2=0,h1=0,h2=0;
  for(let k=0,i=0;k<nh;k++){let sa=0,sl=0,sm=0,shh=0;for(let j=0;j<HOP;j++,i++){const x=(L[i]+R[i])*0.5;l1+=aLo*(x-l1);l2+=aLo*(l1-l2);h1+=aHi*(x-h1);h2+=aHi*(h1-h2);const m=h2-l2,h=x-h2;sa+=x*x;sl+=l2*l2;sm+=m*m;shh+=h*h}eA[k]=sa/HOP;eL[k]=sl/HOP;eM[k]=sm/HOP;eH[k]=shh/HOP}
  let db=downbeats(t,dur);if(!db||db.length<9)throw new AErr('grid');
  const gb=gridBeats(t,dur),gc=gridCheck(L,R,sr,gb,t.srate);await sleep(0);
  const off=gc.off+(gc.q>=1.5?clamp(gc.res,-14,14)/1000:0); // analysis follows the real onsets, playback (a.off) follows rekordbox
  // is beat 1 of the grid really the downbeat? kicks that come back after a fill tell
  let phase=0;{const nb0=db.length-1,r0=[];for(let b=0;b<nb0;b++){const h0=Math.max(0,Math.floor((db[b]+off)*sr/HOP)),hx=Math.max(h0+1,Math.min(nh,Math.floor((db[b+1]+off)*sr/HOP)));let x=0;for(let k=h0;k<hx;k++)x+=eA[k];r0.push(10*Math.log10(x/(hx-h0)+1e-12))}
    const rb0=pct(r0,0.8);phase=kickPhase(kickBeats(L,R,sr,db,nb0,off,r0,r0.map(v=>v>=rb0-6)));
    if(phase){const nd=gb.filter(x=>x[1]===phase+1).map(x=>x[0]);const bar=240/t.tempos[t.tempos.length-1].bpm;if(nd.length>8){if(nd[nd.length-1]+bar<=dur+0.05)nd.push(nd[nd.length-1]+bar);db=nd}else phase=0}}
  await sleep(0);
  const nb=db.length-1,dB=v=>r1(10*Math.log10(v+1e-12));const rms=[],low=[],mid=[],hi=[];
  for(let b=0;b<nb;b++){const h0=Math.max(0,Math.floor((db[b]+off)*sr/HOP)),hx=Math.max(h0+1,Math.min(nh,Math.floor((db[b+1]+off)*sr/HOP)));let a=0,l=0,m=0,h=0,c=0;for(let k=h0;k<hx;k++){a+=eA[k];l+=eL[k];m+=eM[k];h+=eH[k];c++}c=c||1;rms.push(dB(a/c));low.push(dB(l/c));mid.push(dB(m/c));hi.push(dB(h/c))}
  const bf=beatSpec(L,R,sr,db,nb,off);await sleep(0);
  const rB=pct(rms,0.8),body=rms.map(v=>v>=rB-6);const kk=kickBeats(L,R,sr,db,nb,off,rms,body);await sleep(0);let on=0,beatsBody=0,eHb=0,eAb=0;
  const HC=4,nc4=Math.floor(nh/HC),h4=new Float32Array(nc4),a4=new Float32Array(nc4);for(let k=0;k<nc4;k++){let x=0,y=0;for(let j=0;j<HC;j++){x+=eH[k*HC+j];y+=eA[k*HC+j]}h4[k]=x/HC;a4[k]=y/HC} // onset density stays on the coarse 46 ms raster the energy scale was calibrated on
  for(let b=0;b<nb;b++){if(!body[b])continue;beatsBody+=4;const h0=Math.max(0,Math.floor((db[b]+off)*sr/HOP/HC)),hx=Math.min(nc4-1,Math.floor((db[b+1]+off)*sr/HOP/HC));let prev=-200,prev2=-200;
    for(let k=h0;k<hx;k++){eHb+=h4[k];eAb+=a4[k];const v=10*Math.log10(h4[k]+1e-12);if(v-prev>4&&v-prev2>3)on++;prev2=prev;prev=v}}
  const opb=beatsBody?on/beatsBody:0,hiRatio=10*Math.log10((eHb+1e-12)/(eAb+1e-12)),bpm=t.bpm||t.tempos[0].bpm;
  const full=rms.filter(v=>v>=rB-4).length/Math.max(1,nb),bassRel=pct(low,0.8)-rB;
  const sT=clamp((bpm-120)/55),sD=clamp((opb-0.4)/2.2),sA=clamp((full-0.4)/0.5),sB=clamp((bassRel+7)/6),sH=clamp((hiRatio+30)/22);
  const score=Math.round(100*(0.3*sT+0.25*sD+0.2*sA+0.15*sB+0.1*sH));
  return{v:ALG_V,dur:r1(dur),db:db.map(x=>Math.round(x*1000)/1000),rms,low,mid,hi,bf,kk,off:gc.off,grid:gc,phase,lufs:r1(loud),peak:r1(20*Math.log10(pk+1e-9)),clip:Math.round(clip/(n*nc)*1e5)/1e5,
    opb:Math.round(opb*100)/100,hiRatio:r1(hiRatio),score,parts:[sT,sD,sA,sB,sH].map(x=>Math.round(x*100)),full:Math.round(full*100),bassRel:r1(bassRel)};
}
