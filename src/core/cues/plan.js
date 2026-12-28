// Cue-Zeiten für den Export, Belegung der Slots, Prüfung vor dem Schreiben. Kein DOM.
import { CUE, HLC, HOT, LBL, PAIR } from '../constants.js';
import { barT, beatT, computeCues } from './cues.js';
import { gridFix } from './quantize.js';
import { S } from '../settings.js';
import { clamp } from '../util.js';

export function cueTimes(t){const c=computeCues(t);if(!c)return null;const a=t.analysis,cap=x=>clamp(gridFix(t,x),0,a.dur-0.05);const at=b=>b==null?null:cap(barT(a,b));return{A:at(c.A),B:at(c.B),D:at(c.D),X:at(c.X),H1:at(c.H1),H2:at(c.H2),H1e:c.H1==null||!c.HB.H1?null:cap(beatT(a,c.H1*4+c.HB.H1)),H2e:c.H2==null||!c.HB.H2?null:cap(beatT(a,c.H2*4+c.HB.H2)),F:cap(barT(a,c.F)),G:cap(barT(a,c.G)),L0:cap(barT(a,c.L)),L1:cap(beatT(a,c.L*4+c.LB)),c}}
/** Ist der Cue ein Loop? C und E sind Highlight-Loops, außer die Länge steht auf „Aus“ (0), dann sind sie normale Hot Cues. */
export const isHl=(ct,k)=>HLC.includes(k)&&ct[k+'e']!=null;
const c0=t=>computeCues(t);
export function isOurLoop(n){n=n||'';return n.startsWith(CUE.L.name)||n.startsWith('Exit Loop')}
// Ladepunkt: rekordbox und die Player (FLX4, CDJ) laden einen Track auf den ersten Memory Cue. Schreiben wir nur den Emergency Loop
// als Memory Cue, springt der Track beim Laden ans Ende. Deshalb kommt ein eigener Memory Cue auf den Start (Position von Hot Cue A).
export const LOAD_NAME='Load Start';
export const isOurLoad=n=>(n||'').startsWith(LOAD_NAME);
/** Position (s) des Lade-Memory-Cues oder null. marks = vorhandene Cues, ct = cueTimes, rows = Zeilen aus dem Export-Plan. */
export function loadAt(marks,ct,rows){
  if(!ct)return null;const r=(rows||[]).find(x=>x.k==='A'),own=marks.find(m=>m.num===0);
  const a=r&&r.nw!=null?r.nw:own?own.start:ct.A;if(!Number.isFinite(a)||a<0||!(a<ct.L0-0.01))return null;
  if(marks.some(m=>m.num===-1&&!isOurLoop(m.name)&&!isOurLoad(m.name)&&m.start<=a+0.001))return null; // eigener Memory Cue liegt schon davor: rekordbox lädt dort
  return a}
export function slotState(t,k){if(k!=='L'){const c=t.analysis&&computeCues(t);if(c&&c[k]==null)return t.marks.some(m=>m.num===CUE[k].num)?'kept':'none'}if(k==='L')return t.marks.some(m=>m.num===-1&&isOurLoop(m.name))?'repl':'set';const ex=t.marks.find(m=>m.num===CUE[k].num);return ex?(S.overwrite?'repl':'kept'):'set'}
export const ownAt=(t,k)=>{if(slotState(t,k)!=='kept')return null;const m=t.marks.find(m=>m.num===CUE[k].num);return m?m.start:null};
export function blocked(t,ct,k){ // why a cue is not written although its own slot is free; pairs only make sense together and in order
  const pk=PAIR[k];if(pk&&(slotState(t,k)==='kept'||slotState(t,pk)==='kept'))return`${LBL[k]<LBL[pk]?LBL[k]+' oder '+LBL[pk]:LBL[pk]+' oder '+LBL[k]} ist schon mit deinem eigenen Cue belegt`;
  const oa=ownAt(t,'A');if(oa!=null&&ct&&ct[k]!=null&&k!=='A'&&oa>=ct[k==='X'?'D':k==='G'?'F':k]-0.01)return'dein Cue A liegt dahinter';return''}
export function needsConfirm(t){const c=computeCues(t);return!!c&&c.conf==='low'&&!c.ok&&S.requireConfirm}
export function validate(t){
  const a=t.analysis;if(!a)return['nicht analysiert'];const ct=cueTimes(t),d=a.dur,e=[];
  const ok=x=>Number.isFinite(x)&&x>=0&&x<=d;
  for(const k of HOT)if(ct[k]!=null&&!ok(ct[k]))e.push(`${LBL[k]} liegt außerhalb des Tracks`);
  if(ct.B!=null&&!(ct.A<ct.B))e.push('B liegt nicht nach A');if(ct.D!=null&&ct.X!=null&&!(ct.D<ct.X))e.push('F liegt nicht nach D');if(ct.D!=null&&ct.D<ct.A)e.push('D liegt vor A');
  for(const k of HLC)if(ct[k]!=null&&!isHl(ct,k)){if(!ok(ct[k]))e.push(`${LBL[k]} liegt außerhalb des Tracks`)}else if(ct[k]!=null&&(!ok(ct[k])||!(ct[k+'e']>ct[k])||barT(a,c0(t)[k]+c0(t).HB[k]/4)>d+0.01))e.push(`Highlight ${LBL[k]} endet nach dem Track`);
  if(S.writeLoop){ // Emergency Loop nur prüfen, wenn er auch geschrieben wird (Einstellung, seit 20.12.2026 standardmäßig aus)
    if(!ok(ct.L0)||!ok(ct.L1))e.push('Emergency Loop endet nach dem Track');
    if(!(ct.L1>ct.L0))e.push('Emergency Loop hat keine Länge');}
  if(!(ct.A<=ct.F))e.push('G liegt vor A');if(!(ct.F<ct.G))e.push('H liegt nicht nach G');
  return e;
}
export const cuesOn=t=>{const m=t.manual||{};return m.cue!=null?!!m.cue:true}; // Cues sind nach der Analyse an (seit 21.12.2026); aus nur, wenn jemand sie pro Track abschaltet. Unsichere Tracks hält needsConfirm/validate weiter zurück.
