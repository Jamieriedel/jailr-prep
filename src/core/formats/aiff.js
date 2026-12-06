// AIFF/AIFC selbst dekodieren, wenn der Browser es nicht kann. Kein DOM.
import { AErr } from '../constants.js';

export function parseAiff(ab){
  const dv=new DataView(ab);const id=s=>String.fromCharCode(dv.getUint8(s),dv.getUint8(s+1),dv.getUint8(s+2),dv.getUint8(s+3));
  if(id(0)!=='FORM')throw new AErr('decode');const form=id(8);let p=12,ch=0,frames=0,bits=0,sr=0,comp='NONE',data=-1;
  while(p+8<=dv.byteLength){const cid=id(p),sz=dv.getUint32(p+4),b=p+8;
    if(cid==='COMM'){ch=dv.getUint16(b);frames=dv.getUint32(b+2);bits=dv.getUint16(b+6);const e=dv.getUint16(b+8)&0x7fff;const hi=dv.getUint32(b+10),lo=dv.getUint32(b+14);sr=(hi*4294967296+lo)*Math.pow(2,e-16383-63);if(form==='AIFC'&&sz>=22)comp=id(b+18)}
    else if(cid==='SSND')data=b+8+dv.getUint32(b);p=b+sz+(sz&1)}
  if(data<0||!ch||!(sr>0))throw new AErr('decode');
  const le=comp==='sowt',fl=/^fl32$/i.test(comp),bps=fl?4:Math.ceil(bits/8);frames=Math.min(frames,Math.floor((dv.byteLength-data)/(bps*ch)));
  const out=[];for(let c=0;c<ch;c++)out.push(new Float32Array(frames));let o=data;
  for(let i=0;i<frames;i++)for(let c=0;c<ch;c++){let v;
    if(fl)v=dv.getFloat32(o,le);else if(bps===2)v=dv.getInt16(o,le)/32768;
    else if(bps===3){const b0=dv.getUint8(o),b1=dv.getUint8(o+1),b2=dv.getUint8(o+2);let x=le?(b2<<16|b1<<8|b0):(b0<<16|b1<<8|b2);if(x&0x800000)x-=0x1000000;v=x/8388608}
    else if(bps===4)v=dv.getInt32(o,le)/2147483648;else v=dv.getInt8(o)/128;out[c][i]=v;o+=bps}
  return{ch:out,sr:Math.round(sr),frames};
}
