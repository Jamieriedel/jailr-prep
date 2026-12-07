// Abspiel-Engine eines Decks, sample-genau. Läuft im Audio-Thread (AudioWorklet), hier ohne DOM und in Node testbar.
// Positionen in Frames der dekodierten Datei. Tempo als Faktor (1 = Original).
// Keylock: WSOLA (Overlap-Add mit Suche nach der passenden Stelle), eigener Code. Ohne Keylock: Varispeed mit linearer Interpolation.
// Jeder Sprung, Start und Stopp wird kurz aus- und eingeblendet (kein Knacken).

export const WS_N = 2048, WS_HA = WS_N / 2, WS_SEEK = 384, WS_CMP = 384;
const FADE = 96; // Samples für Ein-/Ausblenden (~2 ms)
const HANN = new Float32Array(WS_N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WS_N));

export class DeckVoice {
  constructor() {
    this.ch = null; this.len = 0; this.pos = 0; this.rate = 1; this.bend = 0; this.on = false; this.keylock = false;
    this.loop = null; this.slip = false; this.shadow = 0; this.g = 0; this.pend = null; this.ended = false;
    this.acc = [new Float32Array(WS_N), new Float32Array(WS_N)]; this.fifo = [new Float32Array(WS_HA), new Float32Array(WS_HA)];
    this.fi = WS_HA; this.prev = 0; this.fresh = true;
  }
  load(ch) { this.ch = ch.length > 1 ? ch : [ch[0], ch[0]]; this.len = ch[0].length; this.pos = 0; this.on = false; this.g = 0; this.loop = null; this.pend = null; this.ended = false; this.reset(); }
  unload() { this.ch = null; this.len = 0; this.on = false; this.g = 0; }
  reset() { this.acc[0].fill(0); this.acc[1].fill(0); this.fi = WS_HA; this.fresh = true; }
  get speed() { return this.rate * (1 + this.bend); }
  get stretching() { const r = this.speed; return this.keylock && r > 0.5 && r < 1.6 && Math.abs(r - 1) > 1e-4; }
  /** Hörbare Position (Keylock läuft der Ausgabe um etwa einen Block voraus). */
  heard() { return this.stretching && !this.fresh ? this.pos - (WS_HA + (WS_HA - this.fi)) * this.speed : this.pos; }
  setOn(on) { if (on && this.ch) { this.ended = false; if (this.pos >= this.len - 1) this.pos = 0; } this.on = on && !!this.ch; }
  jump(p) { this.pend = Math.max(0, Math.min(this.len - 1, p)); }
  /** Sprung, der die Phase im Beat behält (Quantize): t0 = ein Beat-Anfang vor der Position, beat = Beat-Länge (Frames). */
  jumpPhase(at, t0, beat) { const ph = (((this.pos - t0) / beat) % 1 + 1) % 1; this.jump(at + ph * beat); }
  setLoop(l) {
    if (l && this.slip && !this.loop) this.shadow = this.pos;
    if (!l && this.loop && this.slip) this.jump(this.shadow);
    this.loop = l && l[1] > l[0] ? l : null;
    if (this.loop && this.pos > this.loop[1]) this.jump(this.loop[0]);
  }
  read(c, i) { // Sample i (ganzzahlig) aus Kanal c, im Loop umgebrochen, außerhalb 0
    const L = this.loop; if (L && i >= L[1]) i = L[0] + ((i - L[0]) % (L[1] - L[0]));
    return i >= 0 && i < this.len ? this.ch[c][i] : 0;
  }
  hop() { // WSOLA: einen Block von WS_HA Samples erzeugen
    const r = this.speed, nom = Math.round(this.pos);
    let best = 0;
    if (!this.fresh) {
      const tgt = this.prev + WS_HA; let bv = -Infinity;
      const score = (d) => { let s = 0, e = 1e-9; for (let k = 0; k < WS_CMP; k += 4) { const a = this.read(0, tgt + k), b = this.read(0, nom + d + k); s += a * b; e += b * b; } return s / Math.sqrt(e); };
      for (let d = -WS_SEEK; d <= WS_SEEK; d += 8) { const v = score(d); if (v > bv) { bv = v; best = d; } }
      const c = best; for (let d = c - 7; d <= c + 7; d++) { const v = score(d); if (v > bv) { bv = v; best = d; } }
    }
    const st = nom + best;
    for (let c = 0; c < 2; c++) {
      const a = this.acc[c];
      for (let i = 0; i < WS_N; i++) a[i] += HANN[i] * this.read(c, st + i);
      this.fifo[c].set(a.subarray(0, WS_HA)); a.copyWithin(0, WS_HA); a.fill(0, WS_HA);
    }
    this.fi = 0; this.prev = st; this.fresh = false;
    this.pos += WS_HA * r; if (this.slip) this.shadow += WS_HA * r;
    this.wrap();
  }
  wrap() { const L = this.loop; if (L && this.pos >= L[1]) { this.pos -= L[1] - L[0]; this.prev -= L[1] - L[0]; } }
  /** n Samples in L und R schreiben. */
  render(Lo, Ro, n) {
    for (let i = 0; i < n; i++) {
      if (!this.ch) { Lo[i] = Ro[i] = 0; continue; }
      const want = this.on && this.pend == null ? 1 : 0;
      if (this.g !== want) this.g = want > this.g ? Math.min(1, this.g + 1 / FADE) : Math.max(0, this.g - 1 / FADE);
      if (this.g === 0 && this.pend != null) { this.pos = this.pend; this.pend = null; this.reset(); }
      if (this.g === 0 && !this.on) { Lo[i] = Ro[i] = 0; continue; }
      let l, r;
      if (this.stretching) {
        if (this.fi >= WS_HA) this.hop();
        l = this.fifo[0][this.fi]; r = this.fifo[1][this.fi]; this.fi++;
      } else {
        if (!this.fresh) this.reset();
        const p = this.pos, i0 = Math.floor(p), f = p - i0;
        l = this.read(0, i0) * (1 - f) + this.read(0, i0 + 1) * f; r = this.read(1, i0) * (1 - f) + this.read(1, i0 + 1) * f;
        const s = this.speed; this.pos += s; if (this.slip) this.shadow += s; if (this.pos < 0) this.pos = 0;
        this.wrap();
      }
      Lo[i] = l * this.g; Ro[i] = r * this.g;
      if (this.pos >= this.len) { this.on = false; this.g = 0; this.ended = true; this.pos = this.len - 1; }
    }
  }
}

/** 16-Bit-WAV aus Int16-Blöcken (verschachtelt L/R). Für die Aufnahme des Mixes. */
export function wavFromChunks(chunks, sr) {
  const frames = chunks.reduce((n, c) => n + c.length / 2, 0), bytes = frames * 4, b = new ArrayBuffer(44 + bytes), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, bytes, true);
  let o = 44; for (const c of chunks) { new Int16Array(b, o, c.length).set(c); o += c.length * 2; }
  return new Uint8Array(b);
}
/** CUE-Datei für eine Aufnahme: welcher Track ab wann lief. */
export function cueSheet(file, list) {
  const t = (s) => { const f = Math.round(s * 75), m = Math.floor(f / 4500), se = Math.floor((f % 4500) / 75), fr = f % 75, p = (x) => String(x).padStart(2, '0'); return `${p(m)}:${p(se)}:${p(fr)}`; };
  const q = (s) => String(s || '').replace(/"/g, "'");
  return `PERFORMER "JAILR"\nTITLE "${q(file.replace(/\.wav$/i, ''))}"\nFILE "${q(file)}" WAVE\n` + list.map((x, i) => `  TRACK ${String(i + 1).padStart(2, '0')} AUDIO\n    TITLE "${q(x.title)}"\n    PERFORMER "${q(x.artist)}"\n    INDEX 01 ${t(x.at)}\n`).join('');
}
