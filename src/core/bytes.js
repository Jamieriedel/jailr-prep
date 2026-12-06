// @ts-check
// Kleine Helfer für Bytes: zusammenfügen, Big-Endian, UTF-16BE, ASCII, Base64. Kein DOM.

export const enc16=s=>{const b=new Uint8Array(s.length*2);for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);b[2*i]=c>>8;b[2*i+1]=c&255}return b};
export const cat=arrs=>{const n=arrs.reduce((a,b)=>a+b.length,0),o=new Uint8Array(n);let p=0;for(const a of arrs){o.set(a,p);p+=a.length}return o};
export const u32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v>>>0);return b};
export const b64e=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
export const b64d=s=>{s=s.replace(/[^A-Za-z0-9+/]/g,'');if(s.length%4===1)s+='A==';else while(s.length%4)s+='=';const b=atob(s),o=new Uint8Array(b.length);for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o};
export const asc=s=>new TextEncoder().encode(s);
export const be32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,Math.max(0,Math.round(v))>>>0);return b};
