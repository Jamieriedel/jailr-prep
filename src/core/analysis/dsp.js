// Filter, Lautheit (LUFS), FFT und Fingerabdruck pro Beat. Kein DOM.

export function biq(type,fc,Q,G,sr){const w=2*Math.PI*fc/sr,cs=Math.cos(w),al=Math.sin(w)/(2*Q);let b0,b1,b2,a0,a1,a2;
  if(type==='shelf'){const A=Math.pow(10,G/40),sA=2*Math.sqrt(A)*al;b0=A*((A+1)+(A-1)*cs+sA);b1=-2*A*((A-1)+(A+1)*cs);b2=A*((A+1)+(A-1)*cs-sA);a0=(A+1)-(A-1)*cs+sA;a1=2*((A-1)-(A+1)*cs);a2=(A+1)-(A-1)*cs-sA}
  else{b0=(1+cs)/2;b1=-(1+cs);b2=(1+cs)/2;a0=1+al;a1=-2*cs;a2=1-al}
  return{b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:a1/a0,a2:a2/a0}}
export function filt(inp,out,c){let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<inp.length;i++){const x=inp[i];const y=c.b0*x+c.b1*x1+c.b2*x2-c.a1*y1-c.a2*y2;x2=x1;x1=x;y2=y1;y1=y;out[i]=y}return out}
export function lufs(chs,sr){
  const sh=biq('shelf',1500,Math.SQRT1_2,4,sr),hp=biq('hp',38,0.5,0,sr);const step=Math.round(sr*0.1),nSteps=Math.floor(chs[0].length/step),sums=new Float64Array(nSteps);
  for(const ch of chs){const y=filt(ch,new Float32Array(ch.length),sh);filt(y,y,hp);for(let s=0;s<nSteps;s++){let a=0;const o=s*step;for(let i=0;i<step;i++){const v=y[o+i];a+=v*v}sums[s]+=a}}
  const z=[];for(let s=0;s+4<=nSteps;s++)z.push((sums[s]+sums[s+1]+sums[s+2]+sums[s+3])/(4*step));
  const L=v=>-0.691+10*Math.log10(v+1e-20);const g1=z.filter(v=>L(v)>-70);if(!g1.length)return -70;
  const thr=L(g1.reduce((a,b)=>a+b,0)/g1.length)-10;const g2=g1.filter(v=>L(v)>thr);return L(g2.reduce((a,b)=>a+b,0)/g2.length)}
export const FFTN=1024,NBD=32,KICKB=8,SUB=8,FD=NBD+12,DIM=SUB*FD,CHB=(()=>{const m=new Int8Array(FFTN/2).fill(-1);for(let k=5;k<FFTN/2;k++){const f=k*22050/FFTN;if(f<110||f>4200)continue;m[k]=((Math.round(12*Math.log2(f/440))%12)+12)%12}return m})(),BANDS=(()=>{const e=[];for(let i=0;i<=NBD;i++)e.push(Math.max(i+1,Math.round(40*Math.pow(8000/40,i/NBD)*FFTN/22050)));return e})();
export const HANN=(()=>{const w=new Float32Array(FFTN);for(let i=0;i<FFTN;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/FFTN);return w})();
export const FFTT=new Map();
export function fftMag(re,im){const n=re.length;let T=FFTT.get(n);if(!T){const rev=new Uint16Array(n),cs=new Float32Array(n/2),sn=new Float32Array(n/2);for(let i=0;i<n;i++){let x=i,r=0;for(let m=1;m<n;m<<=1){r=(r<<1)|(x&1);x>>=1}rev[i]=r}for(let i=0;i<n/2;i++){cs[i]=Math.cos(-2*Math.PI*i/n);sn[i]=Math.sin(-2*Math.PI*i/n)}T={rev,cs,sn};FFTT.set(n,T)}
  const{rev,cs,sn}=T;for(let i=0;i<n;i++){const j=rev[i];if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let len=2;len<=n;len<<=1){const h=len>>1,st=n/len;for(let i=0;i<n;i+=len)for(let k=0,w=0;k<h;k++,w+=st){const u=i+k,v=u+h,tr=re[v]*cs[w]-im[v]*sn[w],ti=re[v]*sn[w]+im[v]*cs[w];re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti}}}
export function beatSpec(L,R,sr,db,nb,off){ // per beat: 8 sub-frames x (32 log bands + 12 chroma) (dB, Int8) – fingerprint for loop seams
  const re=new Float32Array(FFTN),im=new Float32Array(FFTN),out=new Int8Array(nb*4*DIM),n=L.length;let w=0;
  for(let b=0;b<nb;b++){const T0=db[b],T1=db[b+1];for(let q=0;q<4*SUB;q++){const o=Math.floor((T0+(T1-T0)*q/(4*SUB)+off)*sr);
    for(let i=0;i<FFTN;i++){const k=o+i;re[i]=k>=0&&k<n?(L[k]+R[k])*0.5*HANN[i]:0;im[i]=0}fftMag(re,im);
    const q8=v=>Math.max(-128,Math.min(127,Math.round(10*Math.log10(v+1e-10))));
    for(let bd=0;bd<NBD;bd++){let e=0;const a=BANDS[bd],z=Math.max(a+1,BANDS[bd+1]);for(let k=a;k<z;k++)e+=re[k]*re[k]+im[k]*im[k];out[w++]=q8(e/(z-a))}
    const ch=new Float64Array(12);for(let k=0;k<FFTN/2;k++)if(CHB[k]>=0)ch[CHB[k]]+=re[k]*re[k]+im[k]*im[k];for(let c=0;c<12;c++)out[w++]=q8(ch[c])}}
  return out}
