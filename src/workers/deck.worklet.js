// Audio-Thread des Deck-Modus (AudioWorklet): zwei Decks sample-genau, dazu der Aufnahme-Abgriff.
// Wird wie die Worker als eigenes Bündel gebaut (virtual:deck-worklet) und über die Plattform-Schicht geladen.
import { DeckVoice } from '../core/play/engine.js';

class Decks extends AudioWorkletProcessor {
  constructor() {
    super();
    this.v = [new DeckVoice(), new DeckVoice()]; this.k = 0;
    this.port.onmessage = (e) => this.msg(e.data);
  }
  msg(m) {
    const v = this.v[m.d], f = (s) => s * sampleRate;
    if (m.t === 'load') v.load(m.ch);
    else if (m.t === 'unload') v.unload();
    else if (m.t === 'on') v.setOn(m.on);
    else if (m.t === 'jump') v.jump(f(m.p));
    else if (m.t === 'jumpRel') v.jump(v.pos + f(m.s));
    else if (m.t === 'jumpPhase') v.jumpPhase(f(m.at), f(m.t0), f(m.beat));
    else if (m.t === 'rate') v.rate = m.r;
    else if (m.t === 'bend') v.bend = m.b;
    else if (m.t === 'keylock') v.keylock = m.on;
    else if (m.t === 'slip') { v.slip = m.on; v.shadow = v.pos; }
    else if (m.t === 'loop') v.setLoop(m.l ? [f(m.l[0]), f(m.l[1])] : null);
  }
  process(_, out) {
    for (let d = 0; d < 2; d++) { const o = out[d]; this.v[d].render(o[0], o[1] || o[0], o[0].length); }
    if (++this.k % 6 === 0 || this.v.some((v) => v.ended && !v.told)) {
      for (const v of this.v) if (v.ended) v.told = true;
      this.port.postMessage({ t: 'pos', at: currentTime, p: this.v.map((v) => v.heard() / sampleRate), on: this.v.map((v) => v.on), loop: this.v.map((v) => !!v.loop) });
      for (const v of this.v) if (!v.ended) v.told = false;
    }
    return true;
  }
}
registerProcessor('jailr-decks', Decks);

// Aufnahme: Stereo rein, 16 Bit verschachtelt in Blöcken an die App (spart Speicher gegenüber Float32).
class Rec extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.buf = new Int16Array(16384 * 2); this.n = 0; this.port.onmessage = (e) => { this.on = e.data.on; if (!this.on) this.flush(); }; }
  flush() { if (this.n) { const c = this.buf.slice(0, this.n); this.port.postMessage(c, [c.buffer]); this.n = 0; } }
  process(inp) {
    const i = inp[0]; if (!this.on || !i || !i.length) return true;
    const L = i[0], R = i[1] || i[0];
    for (let k = 0; k < L.length; k++) {
      this.buf[this.n++] = Math.max(-32768, Math.min(32767, Math.round(L[k] * 32767)));
      this.buf[this.n++] = Math.max(-32768, Math.min(32767, Math.round(R[k] * 32767)));
      if (this.n >= this.buf.length) this.flush();
    }
    return true;
  }
}
registerProcessor('jailr-rec', Rec);
