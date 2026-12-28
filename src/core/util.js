// Kleine reine Hilfsfunktionen. Kein DOM.

export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const fmtT=s=>{if(!isFinite(s))return'–';s=Math.max(0,s);const m=Math.floor(s/60),r=Math.floor(s%60);return m+':'+String(r).padStart(2,'0')};
export const r1=x=>Math.round(x*10)/10;
export const pct=(arr,p)=>{const a=arr.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return 0;return a[Math.min(a.length-1,Math.floor(p*(a.length-1)))]};
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const nfc=s=>String(s||'').normalize('NFC');
export const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
export const safeName=s=>String(s).replace(/[\/\\:*?"<>|%\x00-\x1f]/g,'-').replace(/^\.+/,'').slice(0,120)||'Playlist';
export const med=arr=>{const a=[...arr].sort((x,y)=>x-y);const n=a.length;return n?(n&1?a[n>>1]:(a[n/2-1]+a[n/2])/2):0};
