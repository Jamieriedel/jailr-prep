// Cue-Erkennung: Struktur (Phrasen, Abschnitte, Kick), A/B/D/F/G/H, Emergency Loop. Kein DOM.
// Liest die Einstellungen aus ./settings.js und die Korrekturen von Jamie aus t.manual.
import { DIM, FD, NBD, SUB } from '../analysis/dsp.js';
import { HLC, HL_LEN, LBL, MK, T1 } from '../constants.js';
import { S } from '../settings.js';
import { clamp, med, pct, r1 } from '../util.js';
import { ANCHORS, effectiveRule, findAnchors, okSkip, resolveCues, ruleErrText } from './anchors.js';

/* ================= cue logic ================= */
export function barI(a,b){const d=a.db;if(b<d.length)return d[Math.max(0,b)];const bar=d[d.length-1]-d[d.length-2];return d[d.length-1]+(b-d.length+1)*bar}
export function barT(a,b){const i=Math.floor(b),f=b-i,t0=barI(a,i);return f?t0+(barI(a,i+1)-t0)*f:t0}
/* ================= track structure: phrases, sections, kick ================= */
export const structCache=new WeakMap();
export function structure(a){
  const hit=structCache.get(a);if(hit)return hit;
  const nb=a.rms.length,B=bRows(a),kk=a.kk;
  const ref={rms:pct(a.rms,0.8),low:pct(a.low,0.8),mid:pct(a.mid,0.8),hi:pct(a.hi,0.8)};
  // per beat / per bar: kick presence 0..1
  const kq=new Float32Array(nb*4);for(let q=0;q<nb*4;q++)kq[q]=kk?clamp((kk[q]-25)/35):1;
  const kb=new Float32Array(nb);for(let b=0;b<nb;b++){let x=0;for(let i=0;i<4;i++)x+=kq[b*4+i];kb[b]=x/4}
  // per bar spectral profile (32 bands, dB)
  const prof=[];for(let b=0;b<nb;b++){const v=new Float32Array(NBD);if(B)for(let q=0;q<4;q++)for(let u=0;u<SUB;u++)for(let j=0;j<NBD;j++)v[j]+=B[b*4+q][u*FD+j]/(4*SUB);prof.push(v)}
  const top=new Float32Array(NBD);for(let j=0;j<NBD;j++)top[j]=pct(prof.map(v=>v[j]),0.9);
  for(const v of prof)for(let j=0;j<NBD;j++)v[j]=Math.max(v[j],top[j]-24)-top[j]; // 0 = loudest this band gets, −24 = gone
  const medProf=(x,y)=>{x=Math.max(0,x);y=Math.min(nb,y);const o=new Float32Array(NBD);if(y<=x)return null;for(let j=0;j<NBD;j++){const t=[];for(let b=x;b<y;b++)t.push(prof[b][j]);o[j]=med(t)}return o};
  const medK=(x,y)=>{x=Math.max(0,x);y=Math.min(nb,y);if(y<=x)return 0;const t=[];for(let b=x;b<y;b++)t.push(kb[b]);return med(t)};
  const nv=W=>{const o=new Float32Array(nb+1);for(let b=1;b<nb;b++){const p=medProf(b-W,b),n=medProf(b,b+W);if(!p||!n)continue;let d=0;for(let j=0;j<NBD;j++)d+=Math.abs(n[j]-p[j]);o[b]=d/NBD+5*Math.abs(medK(b,b+W)-medK(b-W,b))}return o};
  const n8=nv(8),n4=nv(4),raw=new Float32Array(nb+1);for(let b=1;b<nb;b++)raw[b]=0.6*n8[b]+0.4*n4[b];
  const sc=Math.max(1.5,pct([...raw],0.93)),sco=new Float32Array(nb+1),fill=new Float32Array(nb+1),trans=new Float32Array(nb+1);
  // kick switches on or off for good (not just a fill)
  const full=b=>kb[b]>=0.75||(kb[b]>=0.3&&a.low[b]>=ref.low-3&&a.rms[b]>=ref.rms-2.5);
  const isOn=b=>kb[b]>=0.55&&a.low[b]>=ref.low-7;
  for(let b=2;b<nb-1;b++){const on=isOn(b);if(on===isOn(b-1))continue;let p=0,n=0,pc=0,nc=0;for(let i=1;i<=4;i++){if(b-i>=0){pc++;p+=isOn(b-i)!==on}if(b+i-1<nb){nc++;n+=isOn(b+i-1)===on}}if(p/pc>=0.75&&n/nc>=0.66)trans[b]=1}
  for(let b=1;b<nb;b++){
    const r0=a.rms[b],rm=a.rms[b-1],r2=b>1?a.rms[b-2]:r0,l2=b*4;
    const kLast=Math.min((kq[l2-1]+kq[l2-2])/2,kb[b-1]); // kick missing in the second half of the previous bar …
    fill[b]=kb[b]>0.7?clamp((0.8-kLast)/0.5):0;          // … and back on the downbeat: classic fill → phrase start
    fill[b]=Math.max(fill[b],clamp((r0-rm-2)/4)*clamp((r2-rm-2)/4+0.3));
    sco[b]=Math.min(1.6,raw[b]/sc)+0.55*fill[b]+0.9*trans[b]}
  // phrase segmentation: dynamic programming, musical section lengths are free, odd ones cost
  const lc=l=>l%8===0?0:l%4===0?0.3:l%2===0?0.75:1.05;
  const best=new Float64Array(nb+1).fill(-1e9),from=new Int32Array(nb+1).fill(-1);best[0]=0;
  for(let e=1;e<=nb;e++)for(let x=Math.max(0,e-72);x<e;x++){const l=e-x;if(l<4&&e<nb&&x>0)continue;
    const c=x===0?lc(l)*0.6:e===nb?lc(l)*0.25:lc(l);const v=best[x]+(e<nb?sco[e]-0.5:0)-c;if(v>best[e]){best[e]=v;from[e]=x}}
  const bnd=[];for(let e=nb;e>0;e=from[e])bnd.unshift(from[e]);bnd.push(nb);
  // sections
  const E=b=>{const p=prof[b];let m=0,h=0,l=0;for(let j=0;j<NBD;j++){if(j<8)l+=p[j];else if(j<22)m+=p[j];else h+=p[j]}return{l:l/8,m:m/14,h:h/10}};
  const en=[];for(let b=0;b<nb;b++){const e=E(b);en.push(clamp(1+(0.35*e.l+0.4*e.m+0.25*e.h)/14)*0.6+0.4*kb[b])}
  const seg=[];for(let i=0;i+1<bnd.length;i++){const s0=bnd[i],e0=bnd[i+1];const x=[];for(let b=s0;b<e0;b++)x.push(en[b]);seg.push({s:s0,e:e0,k:medK(s0,e0),en:med(x),p:medProf(s0,e0)})}
  const hiE=pct(seg.filter(x=>x.k>0.6).map(x=>x.en),0.75)||pct(seg.map(x=>x.en),0.8);
  for(const x of seg)x.t=x.k>0.6&&x.en>=hiE-0.12?'main':x.k>0.6?'groove':'break';
  const first=seg.findIndex(x=>x.t==='main'),last=seg.length-1-[...seg].reverse().findIndex(x=>x.t==='main');
  seg.forEach((x,i)=>{if(first>=0){if(i<first)x.t='intro';else if(i>last)x.t='outro';else if(x.t==='break'&&i+1<seg.length&&seg[i+1].t==='main'&&i>0&&seg[i-1].t==='break')x.t='build'}});
  const out={nb,ref,kq,kb,prof,raw,sco,fill,bnd,seg,en,medProf,medK,hiE,sc,isOn,full};structCache.set(a,out);return out;
}
export const cueCache=new WeakMap();
export const beatNo=x=>Math.round(x*4)/4; // marker positions are bars, quarter steps = beats
export function beatD(x,y){ // spectral distance of two beats in dB (32 bands, 8 sub-frames); bands that are silent in both do not count
  let s=0,n=0;for(let q=0;q<SUB;q++){const o=q*FD;let m=-128;for(let j=0;j<NBD;j++){if(x[o+j]>m)m=x[o+j];if(y[o+j]>m)m=y[o+j]}const fl=m-42;
    for(let j=0;j<NBD;j++){const u=Math.max(fl,x[o+j]),v=Math.max(fl,y[o+j]);if(u===fl&&v===fl)continue;s+=Math.min(14,Math.abs(u-v));n++}}return n?s/n:0}
export function barD(B,x,y){let s=0;for(let i=0;i<4;i++){if(!B[x*4+i]||!B[y*4+i])return 14;s+=beatD(B[x*4+i],B[y*4+i])}return s/4}
export const uniqCache=new WeakMap();
export function uniq(a,b){ // how unlike its neighbourhood is this bar? small = steady groove, large = fill, vocal shot, one-off effect
  let m=uniqCache.get(a);if(!m){m=new Map();uniqCache.set(a,m)}if(m.has(b))return m.get(b);const B=bRows(a),nb=a.rms.length;let best=14;
  if(B)for(const k of[1,-1,2,-2,4,-4,8,-8])if(b+k>=0&&b+k<nb)best=Math.min(best,barD(B,b,b+k));m.set(b,best);return best}
/* A: first downbeat of the sustained full kick (not a fade-in or a filtered pre-kick), on a phrase start */
export function findA(st){
  const{nb,kb,bnd,sco,isOn}=st,run=(b,n)=>{let x=0,c=0;for(let i=0;i<n&&b+i<nb;i++){x+=isOn(b+i);c++}return c?x/c:0};
  let k=0;while(k<nb&&!(isOn(k)&&run(k,4)>=0.75&&run(k,8)>=0.75))k++;
  if(k>=nb){k=0;while(k<nb&&!(kb[k]>=0.5&&kb[Math.min(nb-1,k+1)]>=0.5))k++;if(k>=nb)return{bar:0,kick:-1,al:0,vote:0}}
  // phrase phase of the following sections (mod 8), strongest boundaries vote
  const v=new Float32Array(8);let tot=0,cnt=0;for(const b of bnd)if(b>k&&b<=k+72&&b<nb){v[b%8]+=sco[b];tot+=sco[b];cnt++}
  let p=0;for(let i=1;i<8;i++)if(v[i]>v[p])p=i;const share=tot?v[p]/tot:0;
  let bar=k,al=0;
  if(tot>1.5&&share>=0.6&&((k-p)%8+8)%8!==0){const d=((p-k)%8+8)%8; // the groove starts inside a phrase
    if(d<=2)al=d;else if(d>=6&&k-(8-d)>=0&&kb[k-(8-d)]>=0.4)al=d-8;else if(share>=0.75&&cnt>=3&&run(k+d,4)>=0.75)al=d;bar=k+al}
  return{bar,kick:k,al,vote:share,phase:p}}
/* H: where the last full-energy section ends. Candidates are section starts; the mix-out window in front must be an unbroken groove. */
export function findH(a,st,bA){
  const{nb,kb,bnd,seg,medProf,medK}=st,W=S.mixBars,avg=p=>{let x=0;for(let j=0;j<p.length;j++)x+=p[j];return x/p.length};
  const rich=(x,y)=>{const p=medProf(x,y);return p?avg(p):-24};
  let tail=nb;while(tail>8&&(a.rms[tail-1]<st.ref.rms-12||kb[tail-1]<0.25))tail--; // last bar that still has music with a kick
  let mus=nb;while(mus>tail&&a.rms[mus-1]<st.ref.rms-20)mus--; // music after the kick has stopped = beatless outro
  {const p=bnd.filter(x=>x<tail-3).pop()||bA,al=p+Math.round((tail-p)/4)*4;if(Math.abs(al-tail)===1&&al<=nb&&al>p)tail=al}
  const cands=[],mainR=pct(seg.filter(x=>x.k>0.6&&x.e-x.s>=4).map(x=>avg(x.p)),0.6);
  const low=a.low,rms=a.rms,ref=st.ref;
  for(const b of[...new Set([...bnd.filter(x=>x>0&&x<tail),tail])]){
    if(b-W<bA||b<Math.max(16,nb*0.25))continue;
    // window quality: kick on every bar except an optional fill right before H
    let bad=0;for(let i=b-W;i<b;i++)if(!st.full(i)&&i<b-1)bad++;if(!st.full(b-W)||bad>Math.max(W>=8?1:0,Math.floor(W/16)))continue;
    {const wl=[],wr=[];let hole=0;for(let i=b-W;i<b;i++){wl.push(low[i]);wr.push(rms[i]);if(i<b-1&&(low[i]<ref.low-6||rms[i]<ref.rms-5))hole++}if(med(wl)<ref.low-3.5||med(wr)<ref.rms-3.5||hole>Math.max(1,Math.floor(W/12)))continue} // full low end, no hole: never inside a break
    const si=seg.findIndex(x=>x.s<b&&x.e>=b),prev=seg[si],before=prev?Math.max(rich(b-8,b),prev.e===b&&prev.e-prev.s<=24?avg(prev.p):-24):rich(b-8,b);
    const a8=b<mus?rich(b,Math.min(nb,b+8)):-24,kL=medK(b-8,b)-(b<tail?medK(b,Math.min(nb,b+4)):0);
    let fut=-24;for(const x of seg)if(x.s>=b&&x.e-x.s>=4&&x.k>=0.6)fut=Math.max(fut,avg(x.p)); // richest groove still to come
    const left=Math.max(tail,mus)-b,d=before-Math.max(a8,fut),dk=before-a8,i=bnd.indexOf(b),l0=i>0?b-bnd[i-1]:b-(bnd.filter(x=>x<b).pop()||0);
    const al=l0%8===0?1:l0%4===0?0.6:0.15;
    const type=left<4?'end':kL>0.5&&fut>before-1.2?'break':'outro';
    cands.push({b,type,d,dk,kL,left,al,before,fut,score:0})}
  const thr=0.8*S.sens/3;
  for(const c of cands){const v=Math.min(4,c.type==='break'?c.dk:c.d),late=c.b/Math.max(1,tail);
    if(c.type==='end')c.score=1.1;
    else if(c.type==='break')c.score=(late>=0.6?0.3:0.1)+0.1*v;
    else c.score=v>=thr?1.5+0.5*v+(c.kL>0.5?1:0)+0.5*late:v>=thr*0.5?0.8+0.3*v+0.4*late:0.15+0.15*late;
    if(c.type!=='end'){if(c.left>56)c.score=Math.min(c.score-1.6,0.2);else if(c.left>48)c.score-=0.4}
    if(c.type!=='end')c.score-=0.5*Math.max(0,mainR-c.before-1.2);if(c.type==='outro'&&v>=2.4*thr/0.8&&c.left<=40)c.score=Math.max(c.score,1.5);c.score+=0.35*c.al+(c.type!=='break'&&c.left>=8&&c.left<=40?0.25:0)}
  cands.sort((x,y)=>y.score-x.score);
  return{cands,tail,thr}}
/* B: latest point to be fully in – the bass swap. First full section after A (low end and kick running), on a phrase, before the first break. */
export function findB(a,st,bA,lim){
  const{nb,bnd,seg,sco,full,medProf}=st,avg=p=>{let x=0;for(let j=0;j<p.length;j++)x+=p[j];return x/p.length},rich=(x,y)=>{const p=medProf(x,y);return p?avg(p):-24};
  let brk=nb;for(let b=bA+4;b<nb-2;b++){let n=0;for(let i=0;i<4&&b+i<nb;i++)n+=!full(b+i);if(n>=3){brk=b;break}}
  const end=Math.min(lim,bA+64),cands=[],opts=new Set([...bnd,bA+8,bA+16,bA+24,bA+32]);
  for(const b of opts){const d=b-bA;if(d<8||b>end||b+8>nb)continue;
    let f=0;const lo=[];for(let i=b;i<b+8;i++){f+=full(i);lo.push(a.low[i])}if(f<6||!full(b)||med(lo)<st.ref.low-3)continue; // there must be bass to swap to
    const after=b>=brk;if(after&&brk-bA>=16)continue; // long enough groove before the break: be in before it
    const rise=clamp((rich(b,b+8)-rich(b-8,b))/6),main=seg.some(x=>x.s===b&&x.t==='main'),isB=bnd.includes(b);
    let sc=rise+0.5*Math.min(1.5,sco[b]||0)+({8:0.35,16:0.9,24:0.6,32:0.8,40:0.3,48:0.1,56:-0.8,64:-1.2}[d]||0)+(main&&rise>0.15?0.5:0)+(isB?0.3:0);
    if(d%8)sc-=0.6;if(!after&&brk-b<8)sc-=0.7;cands.push({b,score:sc,rise})}
  cands.sort((x,y)=>y.score-x.score);return cands}
/* D/F: first transition, 16 bars. F is a section end in the body of the track, D → F an unbroken full groove; late enough that the track was really played, early enough to leave room for G/H. */
export function findT1(a,st,bB,bA,bF){
  const{nb,bnd,seg,sco,full,kb,medProf,medK}=st,avg=p=>{let x=0;for(let j=0;j<p.length;j++)x+=p[j];return x/p.length},rich=(x,y)=>{const p=medProf(x,y);return p?avg(p):-24};
  const mainR=pct(seg.filter(x=>x.k>0.6&&x.e-x.s>=4).map(x=>avg(x.p)),0.6),from=bB??bA+8,cands=[],span=Math.max(1,bF-bA);
  for(const b of bnd){const d=b-T1;if(d<from||b>bF-8||b>=nb-4)continue;
    let bad=0,hole=0;const lo=[],lv=[];for(let i=d;i<b;i++){if(!full(i)&&i<b-1)bad++;if(i<b-1&&(a.low[i]<st.ref.low-6||a.rms[i]<st.ref.rms-5))hole++;lo.push(a.low[i]);lv.push(a.rms[i])}
    if(!full(d)||!full(d+1)||bad>2||hole>1||med(lo)<st.ref.low-3||med(lv)<st.ref.rms-3)continue;
    const before=rich(b-8,b),dk=before-rich(b,Math.min(nb,b+8)),kL=medK(b-8,b)-medK(b,Math.min(nb,b+4)),p=(b-bA)/span,dB=bnd.includes(d);
    const pos=1.3*Math.exp(-Math.pow((p-0.6)/0.22,2));
    let sc=pos+(kL>0.5?0.9:0)+0.18*clamp(dk,0,5)+0.35*Math.min(1.5,sco[b]||0)+(dB?0.45:0)-0.25*Math.max(0,mainR-before-1.2)-0.2*bad;
    if((b-bA)%8)sc-=0.3;if(d<from+8)sc-=0.5;if(vocalIn(a,st,d))sc-=0.35;cands.push({b,score:sc,dk,kL,bad,p})}
  cands.sort((x,y)=>y.score-x.score);return cands}
export function computeCues(t){
  const a=t.analysis;if(!a)return null;const sig=JSON.stringify([S.mixBars,S.loopMax,S.sens,S.phrase,S.mixTarget,S.recipe,S.recipes,S.skip,t.manual]);const cc=cueCache.get(t);if(cc&&cc.sig===sig&&cc.a===a)return cc.c;
  const nb=a.rms.length,flags=[],info=[];let conf=2;const low=c=>{conf=Math.min(conf,c)};
  const st=structure(a),rB=st.ref.rms;
  const fa=findA(st);let bA=fa.bar;
  if(fa.kick<0){flags.push('Kein durchgehender Kick gefunden – A liegt auf dem Trackanfang');low(0)}
  else{if(bA>0&&!fa.al)info.push(`Kick setzt auf Takt ${bA+1} ein, dort liegt A`);
    if(fa.al>0){info.push(`Kick ab Takt ${fa.kick+1}, Phrase beginnt auf Takt ${bA+1} – A liegt auf der Phrase`);if(fa.al>2)low(1)}
    else if(fa.al<0){info.push(`Kick setzt ${-fa.al} Takt(e) nach dem Phrasenbeginn voll ein`)}}
  const phase=((bA%8)+8)%8;
  {const ln=st.seg.filter(x=>x.s>=bA&&x.e<nb).map(x=>x.e-x.s);if(ln.length>=4&&ln.filter(l=>l%4).length/ln.length>0.45){flags.push('Abschnitte passen nicht ins Taktraster – Beatgrid bzw. Takt 1 in rekordbox prüfen');low(0)}}
  // downbeat check: do the big changes fall on beat 1 of the grid?
  if(a.phase)info.push(`Cues sitzen auf dem echten Downbeat, das Grid liegt ${a.phase} Beat${a.phase>1?'s':''} daneben`);
  if(fa.kick>=0&&fa.vote<0.5&&!st.bnd.includes(bA)){info.push('Phrasenlage am Anfang nicht eindeutig');low(1)}
  const fh=findH(a,st,bA);let cand=fh.cands;
  if(S.mixTarget==='break'){const br=cand.filter(c=>c.type==='break');if(br.length)cand=[br.sort((x,y)=>(y.dk+y.al*2)-(x.dk+x.al*2))[0],...cand.filter(c=>c!==br[0])]}
  let bG,drop=0,hT='';
  if(!cand.length){bG=fh.tail;const g=Math.max(bA,bG-S.mixBars);flags.push('Kein klares Mix-Out-Fenster gefunden');low(0);bG=Math.max(g+1,bG)}
  else{const c=cand[0];bG=c.b;if(c.score<0.9&&S.mixTarget!=='break'){flags.push('Kein eindeutiger Mix-Out-Punkt – H bitte selbst prüfen');low(0)}drop=c.type==='break'?c.dk:c.d;hT=c.type;
    if(c.type==='end'){info.push('Kein Outro: volle Energie bis zum Ende, H liegt am Trackende')}
    else if(c.type==='outro'&&drop<fh.thr*0.5&&c.score>=0.9){flags.push('Kein klarer Energieabfall – H bitte selbst prüfen');low(0)}
    else if(c.type==='outro'&&drop<fh.thr){info.push(`Energieabfall nur schwach (${drop.toFixed(1)} dB)`);low(1)}
    else if(c.type==='break')info.push('H liegt am Breakdown, danach kommt der Track zurück');
    if(c.al<0.5){info.push('Abschnitt vor H hat eine ungerade Länge – H kurz anhören');low(1)}
    const c2=cand[1];if(c2&&c2.score>c.score-0.1&&Math.abs(c2.b-c.b)>=8&&c.score<2){info.push('Mehrere mögliche Mix-Out-Punkte');low(1)}}
  let bF=bG-S.mixBars;if(bF<bA){bF=bA;flags.push('Track kürzer als das Mix-Out-Fenster – G liegt auf A');low(0)}
  for(const[nm,b]of[['G',bF],['H',bG]])if(b>0&&b<nb){const v=vocalIn(a,st,b);if(v){info.push(`Bei ${nm} setzt ein Vocal oder Lead ein – kurz anhören`);low(1)}}
  let bL,LBt,lErr;{const r=pickLoop(a,st,Math.max(bA,bG-8),fh.tail,bG);
    if(r.err<99&&r.bar<bG)info.push(hT==='end'?'Kein Outro: der Loop liegt auf den letzten Takten vor H':'Hinter H gibt es keinen sauberen Loop, er liegt davor – als Active Loop rastet er vor dem Mix-Ende ein');bL=r.bar;LBt=r.len;lErr=r.err;
    if(r.err>LOOP_T){info.push(r.err>=99?'Kein sauberer Loop gefunden – bitte anhören':`Loop nicht ganz sauber (Abweichung ${r.err.toFixed(1)} dB) – bitte anhören`);low(r.err>LOOP_T+1.2?0:1);if(r.err>LOOP_T+1.2)flags.push('Emergency Loop unsicher')}}
  const cB=findB(a,st,bA,Math.min(bF-8,nb-8)),bB=cB.length?cB[0].b:null;if(bB==null)info.push('Keine klare Stelle für den Bass Swap (B) gefunden');
  const cD=findT1(a,st,bB,bA,bF),bX=cD.length&&cD[0].score>=0.7?cD[0].b:null;if(bX==null)info.push('Keine gute erste Transition (D/F) gefunden, der Track bietet keine 16 Takte am Stück');else if(cD[0].kL<=0.5&&cD[0].dk<0.8){info.push('Erste Transition (D/F) ohne klaren Energieabfall – kurz anhören');low(1)}
  const m0=t.manual||{},dPh=((m0.ph||0)-(a.phase||0))/4,m=dPh?{...m0,...Object.fromEntries(MK.filter(k=>m0[k]!=null).map(k=>[k,Math.max(0,m0[k]+dPh)])),...(m0.anc?{anc:Object.fromEntries(Object.entries(m0.anc).map(([k,v])=>[k,Math.max(0,v+dPh)]))}:{})}:m0;
  const auto={A:bA,B:bB,H1:null,D:bX!=null?bX-T1:null,H2:null,X:bX,F:bF,G:bG,L:bL},anchors=findAnchors({nb,seg:st.seg,auto,tail:fh.tail,anc:m.anc});
  const er=effectiveRule(m,S.recipe,S.recipes),rs=resolveCues({base:auto,m:{...m,rule:er.rule},anchors,nb,mixBars:S.mixBars}),v=rs.val;
  for(const k of okSkip([...okSkip(S.skip),...okSkip(m.off)]))if(m[k]==null)v[k]=null; // Mein Cue-Stil und pro Track entfernte Cues. Von Hand gesetzt gewinnt
  for(const e of rs.errs)info.push(ruleErrText(e,k=>LBL[k],id=>(anchors.find(x=>x.id===id)||ANCHORS.find(x=>x.id===id)||{name:LBL[id]||id}).name));
  if(rs.src.L!=='auto'){const r=loopAt(a,st,v.L,m.LB);LBt=r.len;lErr=r.err}else if(m.LB){LBt=m.LB;lErr=loopErr(a,st,bL,m.LB).err}
  const c={p0:bA,phase,flags,info,drop,LB:LBt,lErr,conf:['low','mid','high'][conf],auto:{A:bA,F:bF,G:bG,L:bL},A:v.A,F:v.F,G:v.G,L:v.L,
    B:v.B,D:v.D,X:v.X,H1:v.H1,H2:v.H2,HB:Object.fromEntries(HLC.map(k=>[k,m[k+'B']??HL_LEN])),src:rs.src,ruleErr:rs.errs,anchors,rule:er.rule,ruleFrom:er.from,bCands:cB.slice(0,3),dCands:cD.slice(0,4),
    manual:[...MK,'LB','H1B','H2B','rule','anc','off'].some(k=>m[k]!=null),ok:!!m.ok,hType:hT,seg:st.seg,bnd:st.bnd,hCands:fh.cands.slice(0,6).map(x=>({b:x.b,type:x.type,d:r1(x.type==='break'?x.dk:x.d),score:Math.round(x.score*100)/100}))};
  cueCache.set(t,{sig,a,c});return c;
}
export function vocalIn(a,st,b){ // something new and tonal enters in the mid band on this bar that was not there in the 4 bars before
  const{prof,nb}=st;if(b<4||b+2>nb)return false;let up=0;for(let j=12;j<22;j++){const p=[];for(let i=b-4;i<b;i++)p.push(prof[i][j]);const n=(prof[b][j]+prof[Math.min(nb-1,b+1)][j])/2;up+=Math.max(0,n-Math.max(...p))}return up/10>3.2}
/* Emergency loop: seamless means (1) the beats before the loop end sound like the beats before the loop start, (2) what follows the loop end is what the loop starts with,
   (3) every bar is steady groove (no fill, no vocal fragment), (4) kick on every beat, (5) constant level. Error in dB of spectral distance. */
export const LOOP_T=1.8,LOOP_LENS=[16,8,4];
export function beatT(a,q){const b=Math.floor(q/4),f=(q-b*4)/4,t0=barI(a,b);return f?t0+(barI(a,b+1)-t0)*f:t0}
export const rowsCache=new WeakMap();export function bRows(a){if(!a.bf||!ArrayBuffer.isView(a.bf))return null;let r=rowsCache.get(a);if(!r){r=[];for(let i=0;i*DIM<a.bf.length;i++)r.push(a.bf.subarray(i*DIM,(i+1)*DIM));rowsCache.set(a,r)}return r}
export function loopErr(a,st,bar,L){
  const B=bRows(a),s=Math.round(bar*4),e=s+L;if(!B||s<4||e>st.nb*4)return{err:99};
  let pre=0,post=0,np=0;for(let i=1;i<=4;i++)pre+=beatD(B[s-i],B[e-i]);pre/=4;
  for(let i=0;i<4&&e+i<B.length;i++){post+=beatD(B[s+i],B[e+i]);np++}post=np>=2?post/np:9; // loop must not touch the very end of the file
  let u=0;for(let b=Math.floor(s/4);b<Math.ceil(e/4);b++)u=Math.max(u,uniq(a,b));
  let kMin=1;for(let q=s;q<e;q++)kMin=Math.min(kMin,st.kq[q]);
  let lo=99,hi=-99;for(let b=Math.floor(s/4);b<Math.ceil(e/4);b++){lo=Math.min(lo,a.rms[b]);hi=Math.max(hi,a.rms[b])}
  const seam=Math.max(pre,0.5*(pre+Math.min(post,6)));
  let err=Math.max(seam,0.9*u)+0.25*Math.max(0,hi-lo-1.2)+(hi<st.ref.rms-8?1.5:0)+(kMin<0.3?3*(0.3-kMin)/0.3:0);
  return{err:Math.round(err*100)/100,pre,post,u,kMin}}
export function loopAt(a,st,bar,fix){if(fix)return{len:fix,err:loopErr(a,st,bar,fix).err};let best=null;for(const L of LOOP_LENS){if(L>S.loopMax)continue;const e=loopErr(a,st,bar,L).err;if(e<=LOOP_T)return{len:L,err:e};if(!best||e<best.err)best={len:L,err:e}}return best||{len:4,err:99}}
/* The emergency loop is meant as Active Loop: it engages by itself when playback reaches it. So it has to sit behind H and as late as possible –
   a loop inside the mix-out window would trap the track while it is still being mixed. */
export function pickLoop(a,st,from,to,hBar){
  if(!bRows(a))return{bar:Math.max(0,Math.min(from,st.nb-2)),len:Math.min(16,S.loopMax),err:99};
  const C=[];for(let b=Math.max(1,Math.floor(from));b<to;b++)for(const L of LOOP_LENS){if(L>S.loopMax||b+L/4>to)continue;const r=loopErr(a,st,b,L);
    const i=st.bnd.filter(x=>x<=b).pop()||0,onPh=(b-i)%4===0?0:(b-i)%2===0?0.12:0.3;C.push({bar:b,len:L,err:r.err,late:b>=hBar,rank:0.6*r.err+onPh+0.05*(to-b-L/4)+(b+L/4>to-1?0.5:0)})}
  for(const[late,T]of[[true,LOOP_T],[true,LOOP_T+0.7],[false,LOOP_T]])for(const L of LOOP_LENS){const ok=C.filter(c=>c.len===L&&c.late===late&&c.err<=T).sort((x,y)=>x.rank-y.rank);if(ok.length)return ok[0]}
  return C.sort((x,y)=>(x.err+(x.late?0:0.8))-(y.err+(y.late?0:0.8)))[0]||{bar:Math.max(1,Math.min(from,st.nb-2)),len:4,err:99}}
