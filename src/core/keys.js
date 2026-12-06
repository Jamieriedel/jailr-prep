// Tonarten: rekordbox/Open Key/Notenname -> Camelot. Kein DOM.

export const KEY2CAM={'Abm':'1A','G#m':'1A','Ebm':'2A','D#m':'2A','Bbm':'3A','A#m':'3A','Fm':'4A','Cm':'5A','Gm':'6A','Dm':'7A','Am':'8A','Em':'9A','Bm':'10A','F#m':'11A','Gbm':'11A','Dbm':'12A','C#m':'12A',
'B':'1B','Cb':'1B','F#':'2B','Gb':'2B','Db':'3B','C#':'3B','Ab':'4B','G#':'4B','Eb':'5B','D#':'5B','Bb':'6B','A#':'6B','F':'7B','C':'8B','G':'9B','D':'10B','A':'11B','E':'12B'};
export const CAM2KEY={'1A':'Abm','2A':'Ebm','3A':'Bbm','4A':'Fm','5A':'Cm','6A':'Gm','7A':'Dm','8A':'Am','9A':'Em','10A':'Bm','11A':'F#m','12A':'Dbm','1B':'B','2B':'F#','3B':'Db','4B':'Ab','5B':'Eb','6B':'Bb','7B':'F','8B':'C','9B':'G','10B':'D','11B':'A','12B':'E'};
export function parseKey(raw){
  if(!raw)return null;let s=String(raw).trim().replace('♯','#').replace('♭','b');
  let m=s.match(/^(\d{1,2})\s*([AB])$/i);if(m){const n=+m[1];if(n>=1&&n<=12)return{n,l:m[2].toUpperCase()}}
  m=s.match(/^(\d{1,2})\s*([dm])$/i);if(m){const o=+m[1];if(o>=1&&o<=12)return{n:((o+6)%12)+1,l:m[2].toLowerCase()==='d'?'B':'A'}}
  s=s.replace(/\s*(minor|min)$/i,'m').replace(/\s*(major|maj)$/i,'');s=s.charAt(0).toUpperCase()+s.slice(1);
  const c=KEY2CAM[s];return c?{n:parseInt(c),l:c.slice(-1)}:null;
}
