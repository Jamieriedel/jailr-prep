// Synthetische Klick-Tracks: bekanntes BPM, bekannter Downbeat, klare Abschnitte (Intro, Groove, Break, Drop, Outro).
// Keine echte Musik. Deterministisch: gleicher Aufruf, gleiche Bytes.

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard-Aufbau in Takten. Summe = Länge des Tracks. */
export const DEFAULT_SECTIONS = [
  { bars: 16, kick: 1, hat: 1, bass: 0, clap: 0, pad: 0 }, // Intro
  { bars: 16, kick: 1, hat: 1, bass: 1, clap: 1, pad: 0 }, // Groove
  { bars: 8, kick: 0, hat: 0.4, bass: 0, clap: 0, pad: 1 }, // Breakdown
  { bars: 16, kick: 1, hat: 1, bass: 1, clap: 1, pad: 1 }, // Drop
  { bars: 8, kick: 1, hat: 1, bass: 0, clap: 0, pad: 0 }, // Outro
];

/**
 * Rendert einen Klick-Track als Float32Array (mono).
 * @param {{bpm:number, sr?:number, firstBeat?:number, sections?:typeof DEFAULT_SECTIONS, seed?:number, root?:number, tail?:number}} o
 *   firstBeat: Zeit des ersten Downbeats im Audio (Sekunden). tail: Stille am Ende.
 */
export function renderClickTrack(o) {
  const sr = o.sr || 44100, bpm = o.bpm, first = o.firstBeat ?? 0.05, sections = o.sections || DEFAULT_SECTIONS, tail = o.tail ?? 0.5;
  const root = o.root || 55; // A1
  const beat = 60 / bpm, bars = sections.reduce((n, s) => n + s.bars, 0);
  const dur = first + bars * 4 * beat + tail;
  const n = Math.ceil(dur * sr), out = new Float32Array(n), rnd = rng(o.seed || 1);
  const add = (t0, len, fn) => { const i0 = Math.max(0, Math.round(t0 * sr)), i1 = Math.min(n, i0 + Math.round(len * sr)); for (let i = i0; i < i1; i++) out[i] += fn((i - i0) / sr); };
  // Instrumente
  const kick = (t) => { let ph = 0; add(t, 0.3, (x) => { const f = 50 + 110 * Math.exp(-x * 30); ph += (2 * Math.PI * f) / sr; return 0.9 * Math.sin(ph) * Math.exp(-x * 9) + (x < 0.002 ? 0.4 * (1 - x / 0.002) : 0); }); };
  const hat = (t, g) => { let prev = 0; add(t, 0.05, (x) => { const w = rnd() * 2 - 1, h = w - prev; prev = w; return 0.18 * g * h * Math.exp(-x * 90); }); };
  const clap = (t) => { add(t, 0.12, (x) => (rnd() * 2 - 1) * 0.3 * Math.exp(-x * 35)); };
  const bass = (t, len) => { add(t, len, (x) => 0.35 * Math.sin(2 * Math.PI * root * x) * Math.min(1, x / 0.005) * Math.exp(-x * 4)); };
  const pad = (t, len) => { const fs = [root * 4, root * 4 * 1.189, root * 4 * 1.498]; add(t, len, (x) => { let v = 0; for (const f of fs) v += Math.sin(2 * Math.PI * f * x); return 0.06 * v * Math.min(1, x / 0.3, (len - x) / 0.3); }); };
  let bar = 0;
  for (const s of sections) {
    for (let b = 0; b < s.bars; b++, bar++) {
      const t0 = first + bar * 4 * beat;
      if (s.pad && b % 2 === 0) pad(t0, 8 * beat);
      for (let q = 0; q < 4; q++) {
        const tb = t0 + q * beat;
        if (s.kick) kick(tb);
        if (s.hat) hat(tb + beat / 2, s.hat);
        if (s.clap && (q === 1 || q === 3)) clap(tb);
        if (s.bass) bass(tb + beat / 2, beat * 0.45);
      }
    }
  }
  // sanft begrenzen
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 0.9);
  return { pcm: out, sr, dur, bars, beat, firstBeat: first };
}

/** 16-Bit-PCM-WAV (mono oder stereo, stereo = gleiche Daten auf beiden Kanälen). */
export function wavBytes(pcm, sr, channels = 1) {
  const n = pcm.length, data = n * 2 * channels, buf = Buffer.alloc(44 + data);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + data, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2 * channels, 28); buf.writeUInt16LE(2 * channels, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(data, 40);
  let o = 44;
  for (let i = 0; i < n; i++) { const v = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))); for (let c = 0; c < channels; c++) { buf.writeInt16LE(v, o); o += 2; } }
  return buf;
}
