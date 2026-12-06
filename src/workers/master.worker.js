// Einstieg des Set-Master-Workers (eigenes esbuild-Bündel, als Text in die App gelegt, wie der Analyse-Worker).
// Nachrichten rein, Fortschritt und WAV-Stücke raus, mit Gegendruck (der Worker wartet auf 'ack', bevor er weiterrendert).
import { SMCORE } from '../core/master/setmaster.js';

function SMWORKER(){const C=SMCORE();let src=null,an=null,ack=null,halt=false;
  onmessage=async ev=>{const m=ev.data;if(m.k==='ack'){if(ack){const a=ack;ack=null;a()}return}if(m.k==='stop'){halt=true;if(ack){const a=ack;ack=null;a()}return}
    try{if(m.k==='open'){src=null;an=null;src=await C.open(m.file);an=await C.analyse(src,p=>postMessage({k:'p',s:'analyse',p}));postMessage({k:'done',id:m.id,r:an})}
      else if(m.k==='preview'){const r=await C.preview(src,an,m.t,m.on);postMessage({k:'done',id:m.id,r},[r.L.buffer,r.R.buffer])}
      else if(m.k==='plan'){const r=await C.prepare(src,an,m.o);postMessage({k:'done',id:m.id,r:{G:r.G,base:r.base,level:r.lv?r.lv.g:null,med:r.lv?r.lv.med:0}})}
      else if(m.k==='render'){halt=false;const r=await C.render(src,an,m.o,(s,p)=>postMessage({k:'p',s,p}),async b=>{postMessage({k:'chunk',b},[b]);await new Promise(res=>{ack=res;if(halt)res()})},()=>halt);postMessage({k:'done',id:m.id,r})}}
    catch(e){postMessage({k:'err',id:m.id,e:e.message||String(e)})}}}
SMWORKER();
