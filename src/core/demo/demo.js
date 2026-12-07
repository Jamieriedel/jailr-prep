// Demo-Library: kleine elektronische Tracks, im Gerät erzeugt. Keine fremde Musik, kein Netz, deterministisch.
// Jeder Track hat ein Beatgrid in der Collection-XML und echte Abschnitte (Intro, Groove, Break, Drop, Outro),
// damit Analyse, Cues, Energie und Set-Planer etwas zu tun haben. Kein DOM.

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Grundton der Bassline (Hz, 40–80) und Tonart wie in rekordbox (Moll)
const KEYS = { Am: 55, Em: 41.2, Bm: 61.74, Dm: 73.42, Gm: 49, Cm: 65.41, 'F#m': 46.25, Fm: 43.65 };

// i: Intro, g: Groove, b: Break, d: Drop, o: Outro. Zahl = Takte.
export const DEMO_TRACKS = [
  { id: 'd1', title: 'Nachtbus', bpm: 122, key: 'Am', drive: 0.55, form: 'i16 g16 b8 d24 o16', genre: 'Deep House' },
  { id: 'd2', title: 'Kantine', bpm: 124, key: 'Em', drive: 0.65, form: 'i16 g16 b16 d16 o16', genre: 'House' },
  { id: 'd3', title: 'Hallenbad', bpm: 125, key: 'Dm', drive: 0.7, form: 'i8 g24 b8 d24 o16', genre: 'Tech House' },
  { id: 'd4', title: 'Treppenhaus', bpm: 126, key: 'Bm', drive: 0.8, form: 'i16 g16 b16 d24 b8 d16 o16', genre: 'Techno' },
  { id: 'd5', title: 'Lagerhalle', bpm: 128, key: 'Gm', drive: 0.9, form: 'i16 g16 b8 d32 o16', genre: 'Techno' },
  { id: 'd6', title: 'Morgengrau', bpm: 130, key: 'Cm', drive: 1, form: 'i8 g16 b16 d32 o8', genre: 'Peak Time' },
];
export const DEMO_ARTIST = 'JAILR Demo';
export const DEMO_DIR = '/JAILR Demo';
export const DEMO_PLAYLISTS = [
  { name: 'Demo-Set', tracks: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'] },
  { name: 'Warm-up', tracks: ['d1', 'd2', 'd3'] },
  { name: 'Peak Time', tracks: ['d5', 'd6', 'd4'] },
];
export const DEMO_SR = 22050;
export const DEMO_FIRST = 0.1; // erster Downbeat in Sekunden

const SECT = {
  i: { kick: 1, hat: 0.6, oh: 0, clap: 0, bass: 0, pad: 0, lead: 0 },
  g: { kick: 1, hat: 1, oh: 1, clap: 1, bass: 1, pad: 0, lead: 0 },
  b: { kick: 0, hat: 0.3, oh: 0, clap: 0, bass: 0, pad: 1, lead: 0, rise: 1 },
  d: { kick: 1, hat: 1, oh: 1, clap: 1, bass: 1, pad: 1, lead: 1 },
  o: { kick: 1, hat: 0.8, oh: 0.5, clap: 0, bass: 0, pad: 0, lead: 0 },
};
export const parseForm = (f) => f.split(/\s+/).map((x) => ({ ...SECT[x[0]], t: x[0], bars: +x.slice(1) }));

/** Rendert einen Demo-Track als Float32Array (mono). */
export function renderDemo(spec, sr = DEMO_SR) {
  const sec = parseForm(spec.form), beat = 60 / spec.bpm, bars = sec.reduce((n, s) => n + s.bars, 0), first = DEMO_FIRST;
  const dur = first + bars * 4 * beat + 1, n = Math.ceil(dur * sr), out = new Float32Array(n), rnd = rng([...spec.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const root = KEYS[spec.key] || 55, g = spec.drive;
  const add = (t0, len, fn) => { const i0 = Math.max(0, Math.round(t0 * sr)), i1 = Math.min(n, i0 + Math.round(len * sr)); for (let i = i0; i < i1; i++) out[i] += fn((i - i0) / sr, i); };
  const kick = (t) => { let ph = 0; add(t, 0.35, (x) => { const f = 48 + 120 * Math.exp(-x * 28); ph += (2 * Math.PI * f) / sr; return 0.95 * Math.sin(ph) * Math.exp(-x * 7); }); };
  const hat = (t, v, len = 0.04) => { let p = 0; add(t, len, (x) => { const w = rnd() * 2 - 1, h = w - p; p = w; return 0.12 * v * h * Math.exp(-x * (len > 0.1 ? 18 : 80)); }); };
  const clap = (t) => add(t, 0.16, (x) => (rnd() * 2 - 1) * 0.28 * g * (Math.exp(-x * 30) + 0.4 * Math.exp(-Math.abs(x - 0.012) * 200)));
  const note = (st) => root * Math.pow(2, st / 12);
  const bass = (t, len, st) => { const f = note(st); add(t, len, (x) => 0.38 * Math.tanh(2.2 * Math.sin(2 * Math.PI * f * x)) * Math.min(1, x / 0.004, (len - x) / 0.01)); };
  const pad = (t, len) => { const fs = [note(24), note(27), note(31), note(36)]; add(t, len, (x) => { let v = 0; for (const f of fs) v += Math.sin(2 * Math.PI * f * x + Math.sin(2 * Math.PI * 0.3 * x)); return 0.035 * v * Math.min(1, x / 0.6, (len - x) / 0.6); }); };
  const lead = (t, len, st) => { const f = note(st + 36); add(t, len, (x) => { let v = 0; for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * x) / h; return 0.05 * g * v * Math.exp(-x * 6); }); };
  const rise = (t, len) => add(t, len, (x) => (rnd() * 2 - 1) * 0.12 * Math.pow(x / len, 2));
  const BASS = [0, 0, 7, 0, 10, 0, 7, 3], LEAD = [0, 3, 7, 10, 7, 3, 12, 10];
  let bar = 0;
  for (const s of sec) {
    for (let b = 0; b < s.bars; b++, bar++) {
      const t0 = first + bar * 4 * beat;
      if (s.pad && b % 4 === 0) pad(t0, Math.min(16, (s.bars - b) * 4) * beat);
      if (s.rise && b === s.bars - 4) rise(t0, 16 * beat);
      for (let q = 0; q < 4; q++) {
        const tb = t0 + q * beat;
        if (s.kick) kick(tb);
        if (s.hat) for (let k = 0; k < 4; k++) if (k !== 0 || s.hat >= 1) hat(tb + (k * beat) / 4, s.hat * (k === 2 ? 1 : 0.55));
        if (s.oh) hat(tb + beat / 2, 0.8 * s.oh, 0.18);
        if (s.clap && (q === 1 || q === 3)) clap(tb);
        if (s.bass) bass(tb + beat / 2, beat * 0.4, BASS[(b * 4 + q) % 8]);
        if (s.lead && (q === 0 || q === 2) && b % 2 === 0) lead(tb + beat * 0.75, beat * 0.6, LEAD[(b + q) % 8]);
      }
    }
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 0.85);
  return { pcm: out, sr, dur, bars, beat };
}

/** 16-Bit-PCM-WAV, mono. */
export function demoWav(pcm, sr) {
  const n = pcm.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), s = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), true);
  return new Uint8Array(buf);
}

const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const demoFile = (t) => `${t.title}.wav`;
const loc = (t) => 'file://localhost' + (DEMO_DIR + '/' + demoFile(t)).split('/').map(encodeURIComponent).join('/');

/** Collection-XML im rekordbox-Format für die Demo. sizes/durs: pro Track-ID. */
export function demoXml(sizes, durs) {
  const tr = DEMO_TRACKS.map((t) => `    <TRACK TrackID="${t.id.slice(1)}" Name="${esc(t.title)}" Artist="${DEMO_ARTIST}" Composer="" Album="Demo" Grouping="" Genre="${esc(t.genre)}" Kind="WAV File" Size="${sizes[t.id] || 0}" TotalTime="${Math.floor(durs[t.id] || 0)}" DiscNumber="0" TrackNumber="0" Year="2026" AverageBpm="${t.bpm.toFixed(2)}" DateAdded="2026-12-07" BitRate="352" SampleRate="${DEMO_SR}" Comments="" PlayCount="0" Rating="0" Location="${esc(loc(t))}" Remixer="" Tonality="${t.key}" Label="" Mix="">\n      <TEMPO Inizio="${DEMO_FIRST.toFixed(3)}" Bpm="${t.bpm.toFixed(2)}" Metro="4/4" Battito="1"/>\n    </TRACK>\n`).join('');
  const pl = DEMO_PLAYLISTS.map((p) => `      <NODE Name="${esc(p.name)}" Type="1" KeyType="0" Entries="${p.tracks.length}">\n${p.tracks.map((id) => `        <TRACK Key="${id.slice(1)}"/>\n`).join('')}      </NODE>\n`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0">\n  <PRODUCT Name="JAILR Demo" Version="1" Company="JAILR"/>\n  <COLLECTION Entries="${DEMO_TRACKS.length}">\n${tr}  </COLLECTION>\n  <PLAYLISTS>\n    <NODE Type="0" Name="ROOT" Count="1">\n      <NODE Type="0" Name="JAILR Demo" Count="${DEMO_PLAYLISTS.length}">\n${pl}      </NODE>\n    </NODE>\n  </PLAYLISTS>\n</DJ_PLAYLISTS>\n`;
}
