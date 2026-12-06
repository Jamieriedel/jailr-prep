// rekordbox-Beatgrid: Beats, Downbeats, Messung von Versatz und Drift. Kein DOM.
import { clamp, med } from '../util.js';
import { fftMag } from './dsp.js';

export function gridBeats(t,dur){ // every beat of the rekordbox grid: [time, position in bar 1–4] (rekordbox time base)
  const T=t.tempos;if(!T.length)return[];const beats=[];const f=T[0],bl0=60/f.bpm;
  let x=f.t-bl0,n=((f.beat+2)%4)+1;const pre=[];while(x>=-0.02){pre.push([Math.max(0,x),n]);x-=bl0;n=((n+2)%4)+1}beats.push(...pre.reverse());
  for(let i=0;i<T.length;i++){const s=T[i],e=i+1<T.length?T[i+1].t:dur,bl=60/s.bpm;let tt=s.t,nb=s.beat;while(tt<e-bl*0.5||(i+1>=T.length&&tt<e-1e-4)){beats.push([tt,nb]);tt+=bl;nb=nb%4+1}}
  return beats}
export function downbeats(t,dur){
  const beats=gridBeats(t,dur),T=t.tempos;
  const db=beats.filter(b=>b[1]===1).map(b=>b[0]);if(!db.length)return null;const bar=240/T[T.length-1].bpm;if(db[db.length-1]+bar<=dur+0.05)db.push(db[db.length-1]+bar);return db}
/* MP3 files carry encoder delay. rekordbox counts it, the browser decoder cuts it off – the decoded audio starts 1105 or 2257 samples (25 / 51 ms) early
   against the rekordbox grid. gridCheck measures the onsets around every grid beat: the delay comes out as one of those fixed steps, what is left is the error of the grid itself. */
export const GBIAS=0.4;
export function gridCheck(L,R,sr,beats,fileSr){
  const DELAYS=[0,-1105,-2257].map(n=>n/(fileSr>=32000?fileSr:44100)*1000);
  const N=256,HOP=32,n=L.length,ms=HOP/sr*1000,W=Math.round(88/ms),K=2*W+1;if(beats.length<48)return{off:0,res:0,drift:0,q:0,loc:[]};
  const re=new Float32Array(N),im=new Float32Array(N),w=new Float32Array(N);for(let i=0;i<N;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
  const nb=beats.length,step=nb>420?2:1,rows=[],m=new Float32Array(N/2),pr=new Float32Array(N/2);
  for(let b=4;b<nb-4;b+=step){const c=Math.round(beats[b][0]*sr),row=new Float32Array(K);
    for(let k=-1;k<K;k++){const o=c+(k-W)*HOP-N/2;for(let i=0;i<N;i++){const j=o+i;re[i]=j>=0&&j<n?(L[j]+R[j])*0.5*w[i]:0;im[i]=0}fftMag(re,im);let fl=0;
      for(let f=1;f<N/2;f++){const v=Math.log1p(60*Math.sqrt(re[f]*re[f]+im[f]*im[f]));if(k>=0){const d=v-pr[f];if(d>0)fl+=d}pr[f]=v}if(k>=0)row[k]=fl}
    rows.push({t:beats[b][0],row})}
  const peak=(acc,lo,hi)=>{let i=lo;for(let k=lo;k<=hi;k++)if(acc[k]>acc[i])i=k;let d=0;if(i>0&&i<K-1){const y0=acc[i-1],y1=acc[i],y2=acc[i+1],q=y0-2*y1+y2;if(q<0)d=clamp((y0-y2)/(2*q),-0.5,0.5)}let mean=0;for(let k=0;k<K;k++)mean+=acc[k];return{ms:(i-W+d)*ms+3,q:acc[i]/(mean/K+1e-9)}};
  const sum=(x,y)=>{const a=new Float64Array(K);for(let r=x;r<y&&r<rows.length;r++)for(let k=0;k<K;k++)a[k]+=rows[r].row[k];return a};
  const all=sum(0,rows.length);
  // a correct grid lands on one of the delay steps; only look around them, anything further away is another instrument
  const at=k=>(k-W)*ms+3-GBIAS,near=k=>Math.min(...DELAYS.map(d=>Math.abs(at(k)-d)));let gi=-1,mx=0;for(let k=1;k<K-1;k++){if(all[k]>mx)mx=all[k];if(near(k)<15&&(gi<0||all[k]*(near(k)<5?1.08:1)>all[gi]*(near(gi)<5?1.08:1)))gi=k}
  const g=peak(all,Math.max(0,gi-3),Math.min(K-1,gi+3));if(all[gi]<0.8*mx)g.q=Math.min(g.q,1.3); // a clearly stronger onset elsewhere: not trustworthy
  let off=DELAYS[0];for(const d of DELAYS)if(Math.abs(g.ms-GBIAS-d)<Math.abs(g.ms-GBIAS-off))off=d;
  const res=g.ms-GBIAS-off;
  // local error along the track → drift, wrong BPM
  const loc=[],win=Math.round(48/step),hop=Math.round(24/step);for(let x=0;x+win<=rows.length;x+=hop){const p=peak(sum(x,x+win),Math.max(0,gi-Math.round(34/ms)),Math.min(K-1,gi+Math.round(34/ms)));if(p.q>1.7)loc.push({t:rows[x+(win>>1)].t,e:p.ms-GBIAS-off,q:p.q})}
  let drift=0,slope=0,spread=0;if(loc.length>=5){const sl=[];for(let i=0;i<loc.length;i++)for(let j=i+3;j<loc.length;j++)sl.push((loc[j].e-loc[i].e)/(loc[j].t-loc[i].t));slope=sl.length?med(sl):0;drift=slope*(loc[loc.length-1].t-loc[0].t);const me=med(loc.map(x=>x.e-slope*x.t));spread=med(loc.map(x=>Math.abs(x.e-slope*x.t-me)))}
  const r2=x=>Math.round(x*10)/10;return{off:off/1000,res:r2(res),drift:r2(drift),spread:r2(spread),slope,q:Math.round(g.q*100)/100,loc:loc.map(x=>[r2(x.t),r2(x.e)])}}
