// rekordbox-USB-Export lesen: export.pdb und ANLZ (DAT/EXT). Kein DOM.
// Nach der offenen Formatbeschreibung von Deep Symmetry, eigene Implementierung.

export const RB={
  str(dv,o){const b=dv.getUint8(o);
    if(b&1){const n=(b>>1)-1;let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(dv.getUint8(o+1+i));return s}
    const len=dv.getUint16(o+1,true)-4,st=o+4;if(len<0||st+len>dv.byteLength)return'';
    if(b===0x90){let s='';for(let i=0;i+1<len;i+=2)s+=String.fromCharCode(dv.getUint16(st+i,true));return s}
    return new TextDecoder('utf-8').decode(new Uint8Array(dv.buffer,dv.byteOffset+st,len))},
  rows(dv,type){
    const lp=dv.getUint32(4,true),nt=dv.getUint32(8,true);if(lp<512||lp>65536||nt>64)throw new Error('export.pdb unbekanntes Format');
    let t=null;for(let i=0;i<nt;i++){const o=0x1c+i*16;if(dv.getUint32(o,true)===type){t={first:dv.getUint32(o+8,true),last:dv.getUint32(o+12,true)};break}}
    if(!t)return[];const out=[];let p=t.first;const seen=new Set();
    while(!seen.has(p)&&seen.size<200000){seen.add(p);const ps=p*lp;if(ps+lp>dv.byteLength)break;
      if(dv.getUint32(ps+8,true)===type&&!(dv.getUint8(ps+0x1b)&0x40)){
        // Zahl der Zeilen-Offsets: untere 13 Bit ab 0x18 (bei mehr als 255 Zeilen stimmt das einzelne Byte nicht, und 0x22 ist eins zu klein)
        const n=dv.getUint16(ps+0x18,true)&0x1fff;const groups=n?Math.floor((n-1)/16)+1:0;
        for(let g=0;g<groups;g++){const base=ps+lp-g*0x24;const pres=dv.getUint16(base-4,true);
          for(let r=0;r<16&&g*16+r<n;r++){if((pres>>r)&1){const ofs=dv.getUint16(base-6-2*r,true);if(0x28+ofs<lp)out.push(ps+0x28+ofs)}}}}
      if(p===t.last)break;p=dv.getUint32(ps+12,true)}
    return out},
  parse(buf){
    const dv=new DataView(buf);const S_=o=>{try{return RB.str(dv,o)}catch(e){return''}};
    const named=(type,idOfs,nameOf)=>{const m=new Map();for(const o of RB.rows(dv,type)){try{m.set(dv.getUint32(o+idOfs,true),nameOf(o))}catch(e){}}return m};
    const artists=named(2,4,o=>{const st=dv.getUint16(o,true);return S_(o+(st===0x64?dv.getUint16(o+0x0a,true):dv.getUint8(o+9)))});
    const albums=named(3,12,o=>{const st=dv.getUint16(o,true);return S_(o+(st===0x84?dv.getUint16(o+0x16,true):dv.getUint8(o+0x15)))});
    const genres=named(1,0,o=>S_(o+4)),keys=named(5,0,o=>S_(o+8)),arts=named(13,0,o=>S_(o+4));
    const tracks=[];
    for(const o of RB.rows(dv,0)){try{const u4=x=>dv.getUint32(o+x,true),u2=x=>dv.getUint16(o+x,true),s=i=>S_(o+u2(0x5e+2*i));
      tracks.push({art:arts.get(u4(0x1c))||'',id:u4(0x48),sr:u4(0x08),size:u4(0x10),key:keys.get(u4(0x20))||'',bitrate:u4(0x30),bpm:u4(0x38)/100,genre:genres.get(u4(0x3c))||'',album:albums.get(u4(0x40))||'',
        artist:artists.get(u4(0x44))||'',dur:u2(0x54),rating:dv.getUint8(o+0x59),anlz:s(14),comment:s(16),title:s(17),file:s(19),path:s(20)})}catch(e){}}
    const tree=RB.rows(dv,7).map(o=>({parent:dv.getUint32(o,true),sort:dv.getUint32(o+8,true),id:dv.getUint32(o+12,true),folder:dv.getUint32(o+16,true)!==0,name:S_(o+20)}));
    const entries=RB.rows(dv,8).map(o=>({idx:dv.getUint32(o,true),track:dv.getUint32(o+4,true),pl:dv.getUint32(o+8,true)}));
    return{tracks,tree,entries}},
  anlz(buf){
    const dv=new DataView(buf);const id=o=>String.fromCharCode(dv.getUint8(o),dv.getUint8(o+1),dv.getUint8(o+2),dv.getUint8(o+3));
    if(dv.byteLength<28||id(0)!=='PMAI')return{beats:[],cob:[],co2:[],pv:[]};
    let p=dv.getUint32(4);const beats=[],cob=[],co2=[],pv=[];let guard=0;
    while(p+12<=dv.byteLength&&guard++<1000){const tag=id(p),lh=dv.getUint32(p+4),lt=dv.getUint32(p+8);if(lt<12||p+lt>dv.byteLength)break;
      if(tag==='PWAV'){const n=dv.getUint32(p+12);const o=p+lh;const out=[];for(let i=0;i<n&&o+i<p+lt;i++)out.push(dv.getUint8(o+i)&0x1f);for(let i=0;i<out.length;i+=4)pv.push(Math.max(...out.slice(i,i+4)))}
      else if(tag==='PQTZ'){const n=dv.getUint32(p+20);for(let i=0;i<n;i++){const b=p+24+i*8;if(b+8>p+lt)break;beats.push({n:dv.getUint16(b),bpm:dv.getUint16(b+2)/100,t:dv.getUint32(b+4)/1000})}}
      else if(tag==='PCOB'){const hot=dv.getUint32(p+12)===1;let q=p+lh;
        while(q+40<=p+lt&&id(q)==='PCPT'){const ql=dv.getUint32(q+8)||56;const st=dv.getUint32(q+16),hc=dv.getUint32(q+12),ty=dv.getUint8(q+28),tm=dv.getUint32(q+32),lt2=dv.getUint32(q+36);
          if(ty===1||ty===2)cob.push({num:hot?hc-1:-1,type:ty===2?4:0,start:tm/1000,end:ty===2&&lt2!==0xffffffff?lt2/1000:null,name:''});q+=ql}}
      else if(tag==='PCO2'){let q=p+lh;
        while(q+28<=p+lt&&id(q)==='PCP2'){const ql=dv.getUint32(q+8)||0x90;const hc=dv.getUint32(q+12),ty=dv.getUint8(q+16),tm=dv.getUint32(q+20),lt2=dv.getUint32(q+24);
          co2.push({num:hc?hc-1:-1,type:ty===2?4:0,start:tm/1000,end:ty===2&&lt2!==0xffffffff?lt2/1000:null,name:''});q+=ql}}
      p+=lt}
    return{beats,cob,co2,pv}}
};
