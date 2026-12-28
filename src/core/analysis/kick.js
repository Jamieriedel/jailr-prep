// Kick-Erkennung pro Beat und Phase von Takt 1. Kein DOM.
import { clamp, pct } from '../util.js';
import { fftMag } from './dsp.js';

/* Kick per beat (0–100): does a kick start on this beat? Broadband attack compared with the track's own kick template, plus low-end level. */
export function kickBeats(L,R,sr,db,nb,off,rms,body){
  const N=512,NB=16,n=L.length,re=new Float32Array(N),im=new Float32Array(N),w=new Float32Array(N);for(let i=0;i<N;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);
  const ed=[];for(let i=0;i<=NB;i++)ed.push(Math.max(i+1,Math.round(40*Math.pow(9000/40,i/NB)*N/sr)));
  const spec=c=>{const o=c-N/2;for(let i=0;i<N;i++){const j=o+i;re[i]=j>=0&&j<n?(L[j]+R[j])*0.5*w[i]:0;im[i]=0}fftMag(re,im);const v=new Float32Array(NB);for(let b=0;b<NB;b++){let e=0;const a=ed[b],z=Math.max(a+1,ed[b+1]);for(let k=a;k<z;k++)e+=re[k]*re[k]+im[k]*im[k];v[b]=10*Math.log10(e/(z-a)+1e-7)}return v};
  const tot=nb*4,V=[],low=new Float32Array(tot);
  // low end (40–130 Hz) per beat start: two-pole low-pass energy over the first 35 % of the beat
  const aL=1-Math.exp(-2*Math.PI*120/sr);let l1=0,l2=0;const lp=new Float32Array(n);for(let i=0;i<n;i++){const x=(L[i]+R[i])*0.5;l1+=aL*(x-l1);l2+=aL*(l1-l2);lp[i]=l2}
  const bt=q=>{const b=q>>2,f=(q&3)/4;return db[b]+(db[b+1]-db[b])*f+off};
  for(let q=0;q<tot;q++){const T=bt(q),c=Math.round(T*sr),len=Math.round((bt(q+1>=tot?q:q+1)-T||0.38)*0.35*sr);
    let e=0;for(let i=0;i<len;i++){const j=c+i;if(j>=0&&j<n)e+=lp[j]*lp[j]}low[q]=10*Math.log10(e/Math.max(1,len)+1e-9);
    const pre=spec(c-Math.round(0.016*sr));let post=null;for(const d of[0.004,0.010,0.016]){const s=spec(c+Math.round(d*sr));if(!post)post=s;else for(let b=0;b<NB;b++)post[b]=Math.max(post[b],s[b])}
    const v=new Float32Array(NB);for(let b=0;b<NB;b++)v[b]=Math.max(0,Math.min(30,post[b]-pre[b]));V.push(v)}
  const bodyQ=[];for(let q=0;q<tot;q++)if(body[q>>2])bodyQ.push(q);if(!bodyQ.length)return new Uint8Array(tot);
  const lRef=pct(bodyQ.map(q=>low[q]),0.6),tpl=new Float32Array(NB);for(let b=0;b<NB;b++)tpl[b]=pct(bodyQ.map(q=>V[q][b]),0.6);
  let tt=0;for(let b=0;b<NB;b++)tt+=tpl[b]*tpl[b];const out=new Uint8Array(tot);
  for(let q=0;q<tot;q++){let vt=0;for(let b=0;b<NB;b++)vt+=Math.min(V[q][b],1.3*tpl[b])*tpl[b];const p=tt>1?clamp(vt/tt):0,l=clamp((low[q]-(lRef-12))/9);out[q]=Math.round(100*Math.min(1,Math.sqrt(p*l)*1.02))}
  return out}
export function kickPhase(kk){ // 0–3: beat on which kicks return/stop; only reported when it is unmistakable
  const n=kk.length,k=i=>clamp((kk[i]-25)/35),m=(a,b)=>{let x=0;for(let i=a;i<b;i++)x+=k(i);return x/(b-a)},on=[0,0,0,0],of=[0,0,0,0];
  for(let q=8;q<n-8;q++){if(k(q)>0.6&&m(q-3,q)<0.15&&m(q,q+8)>0.85)on[q&3]++;if(k(q)<0.2&&k(q-1)>0.6&&m(q-8,q)>0.85&&m(q,q+3)<0.15)of[q&3]++}
  const t=on.map((x,i)=>x+of[i]),tot=t.reduce((a,b)=>a+b,0);for(let i=1;i<4;i++)if(on[i]>=3&&of[i]>=2&&t[i]>=0.8*tot)return i;return 0}
