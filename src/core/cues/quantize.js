// Quantize-Prüfung: was am rekordbox-Grid nicht stimmt, Korrektur für den Export. Kein DOM.
import { gridBeats } from '../analysis/grid.js';
import { med } from '../util.js';

/* ================= beatgrid / quantize check ================= */
export const GRID_T=6,DRIFT_T=10;
export function gridState(t){ // what is wrong with the rekordbox grid of this track? null = not analysed, [] = fine
  const a=t.analysis;if(!a||!a.grid)return null;const g=a.grid,out=[];
  const dr=Math.abs(g.drift)>=DRIFT_T&&g.loc.length>=6&&g.spread<6;
  if(g.q<1.5&&!dr){out.push({k:'unk',l:'Grid nicht messbar',why:'Keine klaren Anschläge auf den Beats gefunden. Mit dem Klick anhören.'});return out}
  if(a.phase)out.push({k:'bar',l:`Takt 1 liegt ${a.phase} Beat${a.phase>1?'s':''} daneben`,why:'Kick-Einsätze und Breaks fallen nicht auf Beat 1 des Grids.'});
  if(dr)out.push({k:'drift',l:`Grid läuft um ${Math.round(Math.abs(g.drift))} ms weg`,why:'Am Ende des Tracks sitzt das Grid anders als am Anfang.'});
  else if(Math.abs(g.res)>=GRID_T&&g.spread<4)out.push({k:'shift',l:`Grid liegt ${Math.round(Math.abs(g.res))} ms zu ${g.res<0?'spät':'früh'}`,why:'Über den ganzen Track gemessen. rekordbox liegt sonst meist auf ±2 ms genau.'});
  return out}
export const gridOn=t=>!!(t.manual&&t.manual.grid&&t.analysis&&t.analysis.grid&&(gridState(t)||[]).some(x=>x.k!=='unk'));
export function gridErr(t,x){const g=t.analysis.grid;if(Math.abs(g.drift)<DRIFT_T||g.loc.length<3)return Math.abs(g.res)>=GRID_T||Math.abs(g.drift)>=DRIFT_T?g.res/1000:0; // seconds the real beat lies after the grid beat
  const L=g.loc,n=L.length,sm=i=>med([L[Math.max(0,i-1)][1],L[i][1],L[Math.min(n-1,i+1)][1]]);if(x<=L[0][0])return sm(0)/1000;if(x>=L[n-1][0])return sm(n-1)/1000;let i=0;while(L[i+1][0]<x)i++;const f=(x-L[i][0])/(L[i+1][0]-L[i][0]);return(sm(i)+(sm(i+1)-sm(i))*f)/1000}
export const gridFix=(t,x)=>gridOn(t)?x+gridErr(t,x):x;
export function fixedTempos(t){ // corrected TEMPO entries for the export
  const a=t.analysis,g=a.grid,ph=a.phase||0,bar=b=>((b-1-ph+8)%4)+1;
  if(Math.abs(g.drift)<DRIFT_T)return t.tempos.map(x=>{let tt=x.t+gridErr(t,x.t);if(tt<0){tt+=60/x.bpm;return{t:tt,bpm:x.bpm,beat:bar(x.beat%4+1)}}return{t:tt,bpm:x.bpm,beat:bar(x.beat)}});
  const B=gridBeats(t,a.dur),out=[];for(let i=0;i<B.length;i+=32){const j=Math.min(B.length-1,i+32);if(j-i<8)break;const t0=B[i][0]+gridErr(t,B[i][0]),t1=B[j][0]+gridErr(t,B[j][0]);out.push({t:Math.max(0,t0),bpm:60*(j-i)/(t1-t0),beat:bar(B[i][1])})}return out.length?out:t.tempos}
