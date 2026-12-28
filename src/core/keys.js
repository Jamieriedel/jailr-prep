// Tonarten: rekordbox/Open Key/Notenname -> Camelot. Kein DOM.

export const KEY2CAM={'Abm':'1A','G#m':'1A','Ebm':'2A','D#m':'2A','Bbm':'3A','A#m':'3A','Fm':'4A','Cm':'5A','Gm':'6A','Dm':'7A','Am':'8A','Em':'9A','Bm':'10A','F#m':'11A','Gbm':'11A','Dbm':'12A','C#m':'12A',
'B':'1B','Cb':'1B','F#':'2B','Gb':'2B','Db':'3B','C#':'3B','Ab':'4B','G#':'4B','Eb':'5B','D#':'5B','Bb':'6B','A#':'6B','F':'7B','C':'8B','G':'9B','D':'10B','A':'11B','E':'12B'};
export const CAM2KEY={'1A':'Abm','2A':'Ebm','3A':'Bbm','4A':'Fm','5A':'Cm','6A':'Gm','7A':'Dm','8A':'Am','9A':'Em','10A':'Bm','11A':'F#m','12A':'Dbm','1B':'B','2B':'F#','3B':'Db','4B':'Ab','5B':'Eb','6B':'Bb','7B':'F','8B':'C','9B':'G','10B':'D','11B':'A','12B':'E'};
// Deutsche Namen gelten nur zusammen mit „Dur“/„Moll“ (sonst ist B das englische B): H = B, B = Bb, Cis = C#, Es = Eb …
const DE={h:'B',b:'Bb',his:'C',es:'Eb',as:'Ab',ces:'B',fes:'E',eis:'F'};
const DISH={'E#':'F','B#':'C','Fb':'E','Cb':'B'}; // gleiche Taste, andere Schreibweise
const camOf=c=>c?{n:parseInt(c),l:c.slice(-1)}:null;
/** Jede übliche Schreibweise → {n:1–12,l:'A'|'B'}: Camelot (8A, 08a), Open Key (1m), Am, A minor, A min., A-Moll, F♯m, auch zusammen („Am / 8A“). null, wenn unbekannt. */
export function parseKey(raw){
  if(!raw)return null;const s=String(raw).trim().replace(/♯/g,'#').replace(/♭/g,'b');
  let m=s.match(/^0?(\d{1,2})\s*([AB])$/i);if(m){const n=+m[1];if(n>=1&&n<=12)return{n,l:m[2].toUpperCase()}}
  m=s.match(/^0?(\d{1,2})\s*([dm])$/i);if(m){const o=+m[1];if(o>=1&&o<=12)return{n:((o+6)%12)+1,l:m[2].toLowerCase()==='d'?'B':'A'}}
  m=s.match(/^([a-h](?:is|es|s)?)[\s-]*(dur|moll)$/i);
  if(m){const w=m[1].toLowerCase(),mi=m[2].toLowerCase()==='moll'?'m':'';let n=DE[w];if(!n&&w.length===1)n=w.toUpperCase();if(!n&&w.endsWith('is'))n=w[0].toUpperCase()+'#';if(!n&&w.endsWith('es'))n=w[0].toUpperCase()+'b';return camOf(KEY2CAM[n+mi])}
  m=s.match(/^([a-g])([#b]?)[\s-]*(m|min\.?|minor|moll|maj\.?|major|dur)?$/i);
  if(m){const w=(m[3]||'').toLowerCase(),mi=/^m(in\.?|inor|oll)?$/.test(w)?'m':'',n=m[1].toUpperCase()+m[2].toLowerCase();return camOf(KEY2CAM[(DISH[n]||n)+mi])}
  const parts=s.split(/[\s/|,;()\[\]]+|\s-\s/).filter(x=>x&&x!=='-');if(parts.length>1){const c=parts.find(x=>/^0?\d{1,2}[AB]$/i.test(x))||parts.find(x=>/^0?\d{1,2}[dm]$/i.test(x));if(c)return parseKey(c);const r=parts.map(parseKey);if(r.every(Boolean)&&r.every(x=>x.n===r[0].n&&x.l===r[0].l))return r[0]}
  return null;
}
