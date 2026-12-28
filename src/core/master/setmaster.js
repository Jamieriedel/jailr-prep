// Set Master: Audio-Kern. Liest die Aufnahme in Blöcken (nie das ganze Set im Speicher), misst Lautheit (EBU R128) und True Peak,
// findet Lücken, füllt sie mit Echo im Takt, gleicht den Pegel an, limitiert und schreibt 16-Bit-WAV. Kein DOM.
// Läuft im Worker (src/workers/master.worker.js), im Browser (nur integrated() für die Tabelle) und in Node (Unit-Tests).
// SMCORE() gibt die Funktionen zurück; alles liegt in dieser einen Funktion, sie braucht nichts von außen.
export function SMCORE(){
  const clamp=(x,a,b)=>x<a?a:x>b?b:x,dB=x=>10*Math.log10(x+1e-12),BLK=10; // seconds per block
  /* ---- WAV ---- */
  async function open(file){
    const u32=async o=>new DataView(await file.slice(o,o+8).arrayBuffer());
    const h=new DataView(await file.slice(0,12).arrayBuffer());if(h.byteLength<12)throw new Error('Die Datei ist leer oder unvollständig.');const id=(v,o)=>String.fromCharCode(v.getUint8(o),v.getUint8(o+1),v.getUint8(o+2),v.getUint8(o+3));
    if(!['RIFF','RF64'].includes(id(h,0))||id(h,8)!=='WAVE')throw new Error('Das ist keine WAV-Datei. Bitte die Aufnahme aus rekordbox wählen.');
    let o=12,f=null,d=null,guard=0,ds64=0;while(o+8<=file.size&&guard++<64){const v=await u32(o),c=id(v,0);let n=v.getUint32(4,true);
      if(c==='ds64'){const x=new DataView(await file.slice(o+8,o+32).arrayBuffer());ds64=Number(x.getBigUint64(8,true))}
      if(c==='fmt '){const x=new DataView(await file.slice(o+8,o+8+Math.min(n,40)).arrayBuffer());let t=x.getUint16(0,true);if(t===0xFFFE&&x.byteLength>=26)t=x.getUint16(24,true);f={type:t,ch:x.getUint16(2,true),fs:x.getUint32(4,true),bits:x.getUint16(14,true)}}
      if(c==='data'){if(n===0xFFFFFFFF&&ds64)n=ds64;d={off:o+8,len:n===0||n===0xFFFFFFFF||o+8+n>file.size?file.size-o-8:n};break}
      o+=8+n+(n&1)}
    if(!f||!d)throw new Error('Die WAV-Datei ist beschädigt (kein Audio gefunden).');
    const ok=f.type===1&&(f.bits===16||f.bits===24)||f.type===3&&f.bits===32;if(!ok)throw new Error(`WAV-Format nicht unterstützt (${f.bits} Bit). Bitte 16 oder 24 Bit PCM verwenden.`);
    if(f.ch<1||f.ch>2)throw new Error('Nur Mono- oder Stereo-Aufnahmen werden unterstützt.');if(![44100,48000].includes(f.fs))throw new Error(`Abtastrate ${f.fs} Hz wird nicht unterstützt (44,1 oder 48 kHz).`);
    const bs=f.ch*f.bits/8,frames=Math.floor(d.len/bs);if(frames<f.fs*5)throw new Error('Die Aufnahme ist kürzer als 5 Sekunden.');if(frames>f.fs*4*3600)throw new Error('Die Aufnahme ist länger als 4 Stunden.');
    const full=f.bits===16?32767/32768:f.bits===24?8388607/8388608:0.99999;
    return{file,fs:f.fs,bits:f.bits,ch:f.ch,frames,full,async read(s,n){s=Math.max(0,s);n=Math.max(0,Math.min(n,frames-s));const L=new Float32Array(n),R=new Float32Array(n);if(!n)return{L,R,n};const b=await file.slice(d.off+s*bs,d.off+(s+n)*bs).arrayBuffer();if(b.byteLength<n*bs)throw new Error('Die Aufnahme ließ sich nicht vollständig lesen.');
      const two=f.ch===2;if(f.bits===16){const x=new Int16Array(b);if(two)for(let i=0;i<n;i++){L[i]=x[2*i]/32768;R[i]=x[2*i+1]/32768}else for(let i=0;i<n;i++)L[i]=R[i]=x[i]/32768}
      else if(f.bits===32){const x=new Float32Array(b);for(let i=0;i<n;i++){L[i]=x[i*f.ch];R[i]=x[i*f.ch+(two?1:0)]}}
      else{const x=new Uint8Array(b),g=p=>((x[p]|x[p+1]<<8|x[p+2]<<16)<<8>>8)/8388608;for(let i=0;i<n;i++){L[i]=g(i*bs);R[i]=two?g(i*bs+3):L[i]}}
      return{L,R,n}}}}
  /* ---- loudness (ITU-R BS.1770 / EBU R128) ---- */
  function kcoef(fs){let K=Math.tan(Math.PI*1681.974450955533/fs),Q=0.7071752369554196,Vh=Math.pow(10,3.999843853973347/20),Vb=Math.pow(Vh,0.4996667741545416),a0=1+K/Q+K*K;
    const s=[(Vh+Vb*K/Q+K*K)/a0,2*(K*K-Vh)/a0,(Vh-Vb*K/Q+K*K)/a0,2*(K*K-1)/a0,(1-K/Q+K*K)/a0];K=Math.tan(Math.PI*38.13547087602444/fs);Q=0.5003270373238773;a0=1+K/Q+K*K;return{s,h:[1,-2,1,2*(K*K-1)/a0,(1-K/Q+K*K)/a0]}}
  class Loud{ // K-weighted energy per 100 ms
    constructor(fs){this.c=kcoef(fs);this.h=fs/10;this.z=new Float64Array(8);this.acc=0;this.k=0;this.e=[]}
    push(L,R,n){const{s,h}=this.c,z=this.z,[b0,b1,b2,a1,a2]=s,[c0,c1,c2,d1,d2]=h;let[l0,l1,l2,l3,r0,r1,r2,r3]=z,acc=this.acc,k=this.k;
      for(let i=0;i<n;i++){let x=L[i],y=b0*x+l0;l0=b1*x-a1*y+l1;l1=b2*x-a2*y;let w=c0*y+l2;l2=c1*y-d1*w+l3;l3=c2*y-d2*w;acc+=w*w;x=R[i];y=b0*x+r0;r0=b1*x-a1*y+r1;r1=b2*x-a2*y;w=c0*y+r2;r2=c1*y-d1*w+r3;r3=c2*y-d2*w;acc+=w*w;
        if(++k===this.h){this.e.push(acc/this.h);acc=0;k=0}}
      z[0]=l0;z[1]=l1;z[2]=l2;z[3]=l3;z[4]=r0;z[5]=r1;z[6]=r2;z[7]=r3;this.acc=acc;this.k=k}}
  function integrated(e,from=0,to=e.length){const g=[];for(let i=from;i+4<=to;i++){const x=(e[i]+e[i+1]+e[i+2]+e[i+3])/4;if(-0.691+dB(x)>-70)g.push(x)}if(!g.length)return-70;let m=0;for(const x of g)m+=x;m/=g.length;const t=-0.691+dB(m)-10;let s=0,n=0;for(const x of g)if(-0.691+dB(x)>t){s+=x;n++}return n?-0.691+dB(s/n):-70}
  function shortTerm(e){const n=e.length,o=new Float32Array(n);let s=0;for(let i=0;i<n;i++){s+=e[i];if(i>=30)s-=e[i-30];o[i]=i<29?-70:-0.691+dB(Math.max(0,s)/30)}return o} // value at the end of its 3 s window
  /* ---- 4× true peak ---- */
  const TAPS=16;const FIR=(()=>{const o=[];for(let p=1;p<4;p++){const c=new Float32Array(TAPS);let sum=0;for(let i=0;i<TAPS;i++){const x=i-7-p/4,w=0.5+0.5*Math.cos(Math.PI*x/8.2);c[i]=(x===0?1:Math.sin(Math.PI*x)/(Math.PI*x))*w;sum+=c[i]}for(let i=0;i<TAPS;i++)c[i]/=sum;o.push(c)}return o})();
  function mids(X,n,out,thr){ // out[j] = largest |value| between X[j+7] and X[j+8], only where it can matter
    const[c1,c2,c3]=FIR;for(let j=0;j<n;j++){const a=X[j+7],b=X[j+8];const m0=Math.max(a<0?-a:a,b<0?-b:b);if(m0<thr){if(m0>out[j])out[j]=m0;continue}let s1=0,s2=0,s3=0;for(let i=0;i<16;i++){const x=X[j+i];s1+=x*c1[i];s2+=x*c2[i];s3+=x*c3[i]}if(s1<0)s1=-s1;if(s2<0)s2=-s2;if(s3<0)s3=-s3;let m=m0>s1?m0:s1;if(s2>m)m=s2;if(s3>m)m=s3;if(m>out[j])out[j]=m}}
  class Peak{constructor(){this.hl=new Float32Array(15);this.hr=new Float32Array(15);this.max=0}
    push(L,R,n){const a=new Float32Array(n+15),o=new Float32Array(n);a.set(this.hl);a.set(L.subarray(0,n),15);mids(a,n,o,this.max*0.6);this.hl=a.slice(n);const b=new Float32Array(n+15);b.set(this.hr);b.set(R.subarray(0,n),15);mids(b,n,o,this.max*0.6);this.hr=b.slice(n);for(let i=0;i<n;i++)if(o[i]>this.max)this.max=o[i]}
    get db(){return 20*Math.log10(this.max+1e-9)}}
  /* ---- 1 analysis ---- */
  async function analyse(src,onP){
    const fs=src.fs,T=src.frames,h10=fs/100,h1=fs/10,n10=Math.floor(T/h10),n1=Math.floor(T/h1),rms=new Float32Array(n10),zero=new Uint8Array(n10),pk=new Float32Array(n1+1),clip=new Uint16Array(n1+1),ld=new Loud(fs),tp=new Peak();let clips=0,first=-1;const B=fs*BLK;
    for(let s=0;s<T;s+=B){const{L,R,n}=await src.read(s,B);ld.push(L,R,n);tp.push(L,R,n);let sq=0,mx=0,k=0,q=Math.floor(s/h10);
      for(let i=0;i<n;i++){const a=L[i],b=R[i],A=a<0?-a:a,C=b<0?-b:b,m=A>C?A:C;sq+=a*a+b*b;if(m>mx)mx=m;if(first<0&&m>0.001)first=s+i;if(m>=src.full){clips++;const u=((s+i)/h1)|0;if(clip[u]<65535)clip[u]++}
        if(++k===h10){if(q<n10){rms[q]=dB(sq/(2*h10));zero[q]=mx===0?1:0;const u=(q/10)|0;if(mx>pk[u])pk[u]=mx}q++;sq=0;mx=0;k=0}}
      onP&&onP(Math.min(1,(s+n)/T))}
    const e=Float64Array.from(ld.e),st=shortTerm(e);let gated=integrated(e),smax=-70;for(const x of st)if(x>smax)smax=x;
    return{fs,frames:T,dur:T/fs,bits:src.bits,e,st,rms,zero,pk,clip,clips,first:Math.max(0,first)/fs,lufs:gated,stMax:smax,tp:tp.db,gaps:findGaps(rms,zero)}}
  function findGaps(rms,zero){ // in 10 ms frames
    const n=rms.length,low=[];let i=0;const mean=(a,b)=>{a=Math.max(0,a);b=Math.min(n,b);if(b<=a)return-99;let s=0;for(let k=a;k<b;k++)s+=Math.pow(10,rms[k]/10);return dB(s/(b-a))};
    while(i<n){if(rms[i]<-38){let j=i,z=0;while(j<n&&rms[j]<-38){z+=zero[j];j++}const L=low[low.length-1];if(L&&i-L.j<=3){L.j=j;L.z+=z}else low.push({i,j,z});i=j}else i++}
    const out=[];low.forEach((g,k)=>{const d=g.j-g.i;if(d<15&&g.z<3)return;const pre=mean(g.i-100,g.i),post=mean(g.j,g.j+100),dig=g.z>=3;if(g.i<50||g.j>n-60||mean(g.j,g.j+200)<-35)return; // start, end, nothing follows
      if(!dig&&(d<15||pre<-23))return;
      const near=low.some((o,m)=>m!==k&&o.j-o.i>=9&&Math.min(Math.abs(o.i-g.j),Math.abs(g.i-o.j))<200);
      out.push({t:g.i/100,d:d/100,pre,post,digital:dig,on:dig||!near&&(pre>-16||d>=40),why:dig?'Aussetzer: das Signal ist komplett weg':near?'Mehrere Pausen kurz hintereinander, vielleicht gewollt':pre>-16||d>=40?'Plötzlich still, obwohl gerade noch Musik lief':'Leise Stelle, vielleicht gewollt'})});
    return out}
  /* ---- 2 tempo before a gap ---- */
  function beatLen(L,R,n,fs){const hop=Math.round(fs/200),N=Math.floor(n/hop),env=new Float64Array(N);let p=0,hp=0,px=0;for(let k=0;k<N;k++){let s=0;for(let i=k*hop;i<(k+1)*hop;i++){const x=(L[i]+R[i])*0.5;hp=0.97*(hp+x-px);px=x;s+=0.35*x*x+hp*hp}const v=Math.log(1e-7+s/hop);env[k]=Math.max(0,v-p);p=k?v:v;if(!k)env[k]=0}
    let m=0;for(const x of env)m+=x;m/=N||1;for(let k=0;k<N;k++)env[k]-=m;const ac=l=>{let s=0;for(let k=0;k+l<N;k++)s+=env[k]*env[k+l];return s/(N-l||1)};const a0=ac(0)||1,sr=fs/hop,lo=Math.floor(0.33*sr),hi=Math.ceil(0.56*sr),cur=[];let best=-1,bl=0;
    // a real beat repeats after 1, 2, 3, 4 and 8 beats; a dotted rhythm only after some of them
    const mx=Math.min(N-hop,Math.ceil(8*hi)+12),AC=new Float64Array(mx+2);for(let l=lo-2;l<=mx;l++)AC[l]=ac(l)/a0;const at=x=>{const i=Math.floor(x),f=x-i;return i+1<=mx?AC[i]*(1-f)+AC[i+1]*f:0};
    const sc=l=>{let v=0,w=0;for(const[k,g]of[[1,1],[2,1],[3,0.8],[4,1.2],[8,0.8]])if(k*l+1<=mx&&k*l<N*0.62){v+=g*at(k*l);w+=g}return v/(w||1)};
    for(let l=lo;l<=hi;l++)cur.push(sc(l));for(let l=lo;l<=hi;l+=0.05){const v=sc(l)*(l/sr<0.45?1.04:1);if(v>best){best=v;bl=l}}
    let B=bl/sr;
    return{B:clamp(B,0.33,0.56),q:Math.max(0,best),curve:cur}}
  /* ---- 3 echo fill ---- */
  function biq(type,f,Q,fs){const w=2*Math.PI*f/fs,c=Math.cos(w),a=Math.sin(w)/(2*Q),a0=1+a,k=type==='hp'?(1+c)/2:(1-c)/2;return[k/a0,(type==='hp'?-2*k:2*k)/a0,k/a0,-2*c/a0,(1-a)/a0]}
  function filt(x,c){let z0=0,z1=0;const[b0,b1,b2,a1,a2]=c;for(let i=0;i<x.length;i++){const v=x[i],y=b0*v+z0;z0=b1*v-a1*y+z1;z1=b2*v-a2*y;x[i]=y}}
  const EG=[0.7,0.5,0.35,0.24,0.16,0.1];
  async function echo(src,g){const fs=src.fs,s0=Math.round(g.t*fs),pre=Math.min(s0,8*fs),r=await src.read(s0-pre,pre),bt=beatLen(r.L,r.R,r.n,fs),bn=Math.min(Math.round(bt.B*fs),pre),tail=Math.round(0.06*fs),len=Math.round((g.d+0.6)*fs),gapN=Math.round(g.d*fs),fd=Math.round(0.006*fs),o={s:s0,L:new Float32Array(len),R:new Float32Array(len),B:bt.B,q:bt.q,curve:bt.curve};
    for(const c of['L','R']){const x=new Float32Array(bn+tail);x.set(r[c].subarray(r.n-bn));for(let i=0;i<fd;i++){x[i]*=i/fd;x[bn-1-i]*=i/fd}
      filt(x,biq('hp',180,0.5411961,fs));filt(x,biq('hp',180,1.3065630,fs));filt(x,biq('lp',5000,Math.SQRT1_2,fs));
      EG.forEach((gn,k)=>{const at=Math.round(k*bt.B*fs);for(let i=0;i<x.length&&at+i<len;i++)o[c][at+i]+=gn*x[i]});
      for(let i=gapN;i<len;i++)o[c][i]*=1-(i-gapN)/(len-gapN)}
    return o}
  /* ---- 4 level curve, one value per second ---- */
  function levels(st,from,to){const S=Math.max(1,Math.floor((to-from)/10)),v=new Float64Array(S).fill(NaN);for(let k=0;k<S;k++){const c=from+k*10;let s=0,n=0;for(let i=Math.max(from+29,c-300);i<=Math.min(to-1,c+300);i++)if(st[i]>-16){s+=st[i];n++}if(n)v[k]=s/n}
    const ok=[...v].filter(x=>!Number.isNaN(x)).sort((a,b)=>a-b),med=ok.length?ok[ok.length>>1]:0,g=new Float64Array(S);for(let k=0;k<S;k++)g[k]=Number.isNaN(v[k])?0:clamp(med-v[k],-2,2);
    const o=new Float32Array(S);for(let k=0;k<S;k++){let s=0,n=0;for(let i=Math.max(0,k-10);i<=Math.min(S-1,k+10);i++){s+=g[i];n++}o[k]=s/n}return{g:o,med}}
  /* ---- 5 look-ahead limiter on the 4× peak ---- */
  class Lim{
    constructor(fs,limit,att=0.002,rel=0.06){this.lim=limit;this.W=Math.max(8,Math.round(att*fs));this.c=1-Math.exp(-1/(rel*fs));this.hl=new Float32Array(15);this.hr=new Float32Array(15);this.pm=0;this.env=1;this.N=8192;this.mask=8191;this.xl=new Float32Array(8192);this.xr=new Float32Array(8192);this.eb=new Float32Array(8192).fill(1);this.sum=this.W;this.dqv=new Float32Array(8192);this.dqi=new Float64Array(8192);this.dh=0;this.dt=0;this.t=0;this.delay=8+this.W-1;this.minG=1;this.red=0}
    process(L,R,n,oL,oR){ // writes n samples, delayed by this.delay
      const a=new Float32Array(n+15),b=new Float32Array(n+15),m=new Float32Array(n),W=this.W,M=this.mask,lim=this.lim;a.set(this.hl);a.set(L.subarray(0,n),15);b.set(this.hr);b.set(R.subarray(0,n),15);const thr=lim*0.5;mids(a,n,m,thr);mids(b,n,m,thr);this.hl=a.slice(n);this.hr=b.slice(n);
      let{pm,env,sum,dh,dt,t,c,minG}=this;const{xl,xr,eb,dqv,dqi}=this;
      for(let j=0;j<n;j++){const s=t+j;xl[s&M]=L[j];xr[s&M]=R[j];const p=pm>m[j]?pm:m[j];pm=m[j];const rq=p>lim?lim/p:1,A=s-8; // m[j] is the pair (A, A+1), pm the pair before
        while(dt>dh&&dqv[(dt-1)&M]>=rq)dt--;dqv[dt&M]=rq;dqi[dt&M]=A;dt++;const k=A-W+1;while(dqi[dh&M]<k)dh++;const hold=dqv[dh&M];env=hold<env?hold:env+(hold-env)*c;
        sum+=env-eb[(k-W)&M];eb[k&M]=env;let g=sum/W;if(g>1)g=1;if(g<minG)minG=g;oL[j]=k>=0?xl[k&M]*g:0;oR[j]=k>=0?xr[k&M]*g:0}
      if((t>>20)!==((t+n)>>20)){const k=t+n-1-8-W+1;sum=0;for(let i=0;i<W;i++)sum+=eb[(k-i)&M]}
      this.pm=pm;this.env=env;this.sum=sum;this.dh=dh;this.dt=dt;this.t=t+n;this.minG=minG}}
  /* ---- full chain: source → echo → entry → level → gain → end fade ---- */
  function chain(src,o,ech,lv,gain){const fs=src.fs,s0=Math.round(o.start*fs),N=src.frames-s0,swN=10*fs,fiN=4*fs,endAt=N-Math.round(0.4*fs),foN=6*fs;let z=new Float64Array(8),cw=-1,A1=0,A2=0,A3=0;
    return{N,s0,async block(p,n){const r=await src.read(s0+p,n),{L,R}=r;n=r.n;
      for(const e of ech){const a=e.s-(s0+p);for(let i=Math.max(0,-a),end=Math.min(e.L.length,n-a);i<end;i++){L[a+i]+=e.L[i];R[a+i]+=e.R[i]}}
      if(o.sweep&&p<swN)for(let i=0;i<n&&p+i<swN;i++){const t=(p+i)/swN;if(((p+i)&31)===0||cw<0){const f=120*Math.pow(20000/120,t),g=Math.tan(Math.PI*Math.min(f,fs*0.45)/fs);A1=1/(1+g*(g+Math.SQRT2));A2=g*A1;A3=g*A2;cw=1}
        for(let ch=0;ch<2;ch++){const X=ch?R:L;let x=X[i];const dry=x;for(let k=0;k<2;k++){const q=ch*4+k*2,v3=x-z[q+1],v1=A1*z[q]+A2*v3,v2=z[q+1]+A2*z[q]+A3*v3;z[q]=2*v1-z[q];z[q+1]=2*v2-z[q+1];x=v2}const w=t>0.9?(t-0.9)*10:0;X[i]=x*(1-w)+dry*w}}
      if(o.fadeIn&&p<fiN)for(let i=0;i<n&&p+i<fiN;i++){const g=Math.sin(Math.PI/2*(p+i)/fiN);L[i]*=g;R[i]*=g}
      else if(p===0){const k=Math.round(0.005*fs);for(let i=0;i<k&&i<n;i++){L[i]*=i/k;R[i]*=i/k}}
      const S=lv?lv.g.length:0;for(let i=0;i<n;){const x=(p+i)/fs;let m=Math.min(n-i,64),g=gain;if(S){const k=Math.min(S-1,Math.floor(x)),k2=Math.min(S-1,k+1),f=x-Math.floor(x);g*=Math.pow(10,(lv.g[k]+(lv.g[k2]-lv.g[k])*f)/20)}for(let e=i+m;i<e;i++){L[i]*=g;R[i]*=g}}
      if(o.fadeOut&&p+n>endAt-foN)for(let i=Math.max(0,endAt-foN-p);i<n;i++){const t=(p+i-(endAt-foN))/foN,g=t>=1?0:Math.cos(Math.PI/2*t);L[i]*=g;R[i]*=g}
      return{L,R,n}}}}
  const LIMIT=0.86;
  async function prepare(src,an,o,onP){ // echoes, level curve, gain
    const ech=[];const gs=an.gaps.filter(g=>o.gaps.includes(g.t)&&g.t>o.start);for(const[i,g]of gs.entries()){onP&&onP('tempo',i/Math.max(1,gs.length));ech.push(await echo(src,g));onP&&onP('fill',(i+1)/gs.length)}
    onP&&onP('level',0);const f=Math.round(o.start*10),lv=o.level?levels(an.st,f,an.st.length):null,e=an.e.slice(f);if(lv)for(let i=0;i<e.length;i++){const x=i/10,k=Math.min(lv.g.length-1,Math.floor(x)),k2=Math.min(lv.g.length-1,k+1);e[i]*=Math.pow(10,(lv.g[k]+(lv.g[k2]-lv.g[k])*(x-Math.floor(x)))/10)}
    const base=integrated(e);let G=o.target-base; // limiter takes some loudness away: measure that on samples of the set and add it back
    const fs=src.fs,segs=[];{const n=Math.max(1,Math.floor(e.length/50)),c=[];for(let i=0;i+1<n;i++){let s=0;for(let k=0;k<50;k++)s+=e[i*50+k];c.push([s,i])}const med=c.map(x=>x[0]).sort((a,b)=>a-b)[c.length>>1]||0,loud=c.filter(x=>x[0]>med*0.5).map(x=>x[1]),st=Math.max(1,Math.floor(loud.length/18));for(let i=0;i<loud.length;i+=st)segs.push(loud[i]*5)}
    const raw=[];const ch0=chain(src,{...o,sweep:false,fadeIn:false,fadeOut:false},ech,lv,1);for(const s of segs)raw.push(await ch0.block(s*fs,5*fs));
    for(let it=0;it<6&&raw.length;it++){let a=0,b=0;for(const r of raw){const g=Math.pow(10,G/20),L=r.L.map(x=>x*g),R=r.R.map(x=>x*g),lm=new Lim(fs,LIMIT),oL=new Float32Array(r.n),oR=new Float32Array(r.n);lm.process(L,R,r.n,oL,oR);const k1=new Loud(fs),k2=new Loud(fs);k1.push(L,R,r.n);k2.push(oL,oR,r.n);for(let i=5;i<k1.e.length;i++){a+=k1.e[i];b+=k2.e[i]}}
      const out=base+G+(dB(b)-dB(a)),d=o.target-out;G=clamp(G+d,-24,18);if(Math.abs(d)<0.03)break}
    onP&&onP('level',1);return{ech,lv,G,base}}
  function dither(){let s=0x9E3779B9|0;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;const a=(s>>>0)/4294967296;s^=s<<13;s^=s>>>17;s^=s<<5;return a-(s>>>0)/4294967296}}
  function header(fs,frames){const b=new ArrayBuffer(44),v=new DataView(b),w=(o,s)=>{for(let i=0;i<4;i++)v.setUint8(o+i,s.charCodeAt(i))},n=frames*4;w(0,'RIFF');v.setUint32(4,36+n,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,fs,true);v.setUint32(28,fs*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n,true);return b}
  async function render(src,an,o,onP,emit,stopped){
    const pr=await prepare(src,an,o,onP),fs=src.fs,c=chain(src,o,pr.ech,pr.lv,Math.pow(10,pr.G/20)),lm=new Lim(fs,LIMIT),B=fs*BLK,ld=new Loud(fs),tp=new Peak(),rnd=dither(),red=[];await emit(header(fs,c.N));let skip=lm.delay,done=0,clips=0;
    for(let p=0;done<c.N;p+=B){if(stopped())throw new Error('abgebrochen');let x;if(p<c.N)x=await c.block(p,Math.min(B,c.N-p));else x={L:new Float32Array(lm.delay),R:new Float32Array(lm.delay),n:lm.delay};
      const n=x.n,oL=new Float32Array(n),oR=new Float32Array(n);lm.minG=1;lm.process(x.L,x.R,n,oL,oR);red.push(lm.minG);const a=Math.min(skip,n);skip-=a;const m=Math.min(n-a,c.N-done);if(m<=0)continue;const out=new Int16Array(m*2),fl=new Float32Array(m),fr=new Float32Array(m);
      for(let i=0;i<m;i++){let l=Math.round(oL[a+i]*32768+rnd()),r=Math.round(oR[a+i]*32768+rnd());if(l>32767)l=32767;else if(l<-32768)l=-32768;if(r>32767)r=32767;else if(r<-32768)r=-32768;out[2*i]=l;out[2*i+1]=r;fl[i]=l/32768;fr[i]=r/32768;if(l>=32767||l<=-32768||r>=32767||r<=-32768)clips++}
      ld.push(fl,fr,m);tp.push(fl,fr,m);done+=m;await emit(out.buffer);onP('limit',done/c.N)}
    const e=Float64Array.from(ld.e);return{lufs:integrated(e),tp:tp.db,clips,frames:c.N,dur:c.N/fs,st:shortTerm(e),red,G:pr.G,base:pr.base,level:pr.lv?pr.lv.g:null,echo:pr.ech.map(x=>({t:x.s/fs,B:x.B,q:x.q,curve:x.curve})),bytes:44+c.N*4}}
  async function preview(src,an,t,on){const g=an.gaps.find(x=>x.t===t),fs=src.fs,s=Math.max(0,Math.round((t-10)*fs)),r=await src.read(s,Math.round((20+g.d)*fs));let e=null;if(on){e=await echo(src,g);const a=e.s-s;for(let i=0;i<e.L.length&&a+i<r.n;i++){r.L[a+i]+=e.L[i];r.R[a+i]+=e.R[i]}}let m=1;for(let i=0;i<r.n;i++)m=Math.max(m,Math.abs(r.L[i]),Math.abs(r.R[i]));if(m>1)for(let i=0;i<r.n;i++){r.L[i]/=m;r.R[i]/=m}return{fs,L:r.L,R:r.R,at:t-s/fs,B:e&&e.B,curve:e&&e.curve}}
  return{open,analyse,findGaps,beatLen,echo,levels,integrated,shortTerm,Loud,Peak,Lim,prepare,render,preview,header}}
