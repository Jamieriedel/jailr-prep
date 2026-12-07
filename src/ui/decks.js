// @ts-nocheck
// Deck-Modus: zwei Decks im Stil moderner Club-Player, eigenes Design (keine Grafiken oder Layouts von Pioneer, Regel 5).
// Oben die mitlaufenden Waveforms beider Decks übereinander, darunter je Deck Anzeige, Übersicht, Pads, Transport,
// in der Mitte ein kleiner Mixer, unten der Browser. Rechnen in src/core/play/deck.js, Audio über Web Audio.
// Die App gibt ihre Helfer über initDecks() herein, dieses Modul greift nicht selbst auf state & Co. zu.
import { beatPos, beatTime, snapBeat, bpmAt, jumpBeats, loopBeats, syncRate, alignPhase, tempoPct, deckClock, waveBands } from '../core/play/deck.js';

let A = null; // Helfer der App
const JUMPS = [1, 2, 4, 8, 16, 32], RANGES = [0.06, 0.08, 0.16, 0.5], ZOOMS = [4, 8, 16, 32];
const COL = { lo: [61, 125, 255], mi: [255, 154, 31], hi: [240, 240, 236] };
const DK = { on: false, zoom: 8, jump: 4, sel: null, xf: 0.5, raf: 0, ui: false };
const mkDeck = (n) => ({ n, id: null, t: null, a: null, ct: null, buf: null, wave: null, ov: null, off: 0, clk: deckClock(), src: null, rate: 1, range: 0.08,
  tempo: 0.5, cue: 0, hold: false, loop: null, sync: false, vol: 1, trim: 0.5, eq: { hi: 0.5, mid: 0.5, low: 0.5 }, filt: 0.5, nodes: null, loading: false, bend: 0, bendT: 0 });
const D = [mkDeck(1), mkDeck(2)];
export const DECKS = D; // für Tests (window.DECKS)

export function initDecks(deps) { A = deps; }
export const decksOn = () => DK.on;
const $ = (s, r = document) => r.querySelector(s);
const now = () => A.getCtx().currentTime;
const playing = (d) => d.clk.on;

/* ---------- Audio ---------- */
function nodes(d) {
  if (d.nodes) return d.nodes;
  const c = A.getCtx(), mk = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
  const n = { trim: c.createGain(), lo: mk('lowshelf', 90), mid: mk('peaking', 1000, 0.7), hi: mk('highshelf', 9000), lp: mk('lowpass', 22000, 0.9), hp: mk('highpass', 10, 0.9), fader: c.createGain(), xf: c.createGain() };
  n.trim.connect(n.lo); n.lo.connect(n.mid); n.mid.connect(n.hi); n.hi.connect(n.lp); n.lp.connect(n.hp); n.hp.connect(n.fader); n.fader.connect(n.xf); n.xf.connect(c.destination);
  d.nodes = n; mixApply(d); return n;
}
const eqDb = (v) => (v <= 0.5 ? (v - 0.5) * 2 * 30 : (v - 0.5) * 2 * 6); // links −30 dB (fast weg), rechts +6 dB
function mixApply(d) {
  const n = d.nodes; if (!n) return;
  const t = now(), set = (p, v) => p.setTargetAtTime(v, t, 0.012);
  set(n.trim.gain, Math.pow(10, ((d.trim - 0.5) * 2 * 12) / 20));
  set(n.lo.gain, eqDb(d.eq.low)); set(n.mid.gain, eqDb(d.eq.mid)); set(n.hi.gain, eqDb(d.eq.hi));
  const f = d.filt; // Mitte aus, links Tiefpass, rechts Hochpass
  set(n.lp.frequency, f < 0.48 ? 200 * Math.pow(100, f / 0.48) : 22000);
  set(n.hp.frequency, f > 0.52 ? 10 * Math.pow(400, (f - 0.52) / 0.48) : 10);
  set(n.fader.gain, Math.pow(d.vol, 1.6));
  const x = DK.xf, g = d.n === 1 ? (x <= 0.5 ? 1 : Math.cos((x - 0.5) * Math.PI)) : (x >= 0.5 ? 1 : Math.cos((0.5 - x) * Math.PI));
  set(n.xf.gain, g);
}
/** Position in rekordbox-Zeit, mit Loop. */
function pos(d) {
  let p = d.clk.pos(now());
  if (d.loop && playing(d)) { const [s, e] = d.loop; if (p > e) p = s + ((p - s) % (e - s)); }
  return Math.max(0, d.a ? Math.min(p, d.a.dur) : p);
}
function kill(d) { const s = d.src; d.src = null; if (!s) return; s.onended = null; try { s.stop(); } catch (e) {} }
function startSrc(d) {
  const c = A.getCtx(); if (c.state === 'suspended') c.resume();
  const p = pos(d); kill(d);
  const s = c.createBufferSource(); s.buffer = d.buf; s.playbackRate.value = d.rate * (1 + d.bend);
  if (d.loop) { s.loop = true; s.loopStart = Math.max(0, d.loop[0] + d.off); s.loopEnd = Math.min(d.buf.duration, d.loop[1] + d.off); }
  s.connect(nodes(d).trim);
  s.start(0, Math.min(Math.max(0, p + d.off), d.buf.duration - 0.01));
  s.onended = () => { if (d.src === s) { d.clk.stop(now()); d.src = null; draw(true); } };
  d.src = s; d.clk.seek(now(), p); d.clk.rate = d.rate * (1 + d.bend); d.clk.on = true;
}
function pause(d) { if (!playing(d)) return; const p = pos(d); kill(d); d.clk.on = false; d.clk.at = p; }
function play(d) { if (!d.buf || playing(d)) return; startSrc(d); }
function seek(d, p) { p = Math.max(0, Math.min(p, d.a ? d.a.dur - 0.05 : p)); if (playing(d)) { d.clk.at = p; d.clk.t0 = now(); startSrc(d); } else { d.clk.at = p; } }
function setRate(d, r) {
  d.rate = r; const p = pos(d), rr = r * (1 + d.bend);
  d.clk.at = p; d.clk.t0 = now(); d.clk.rate = rr;
  if (d.src) d.src.playbackRate.setTargetAtTime(rr, now(), 0.005);
}

/* ---------- Aktionen (Touch, Maus, Controller) ---------- */
const other = (d) => D[2 - d.n];
const bpm = (d) => (d.a ? bpmAt(d.a, pos(d)) : d.t?.bpm || 0);
function syncTo(d, align = true) {
  const m = other(d);
  if (!d.a || !m.a) { if (align) A.toast('Sync braucht zwei geladene, analysierte Tracks.'); d.sync = false; return; }
  setRate(d, syncRate(bpm(m) * m.rate, bpm(d), d.range));
  if (align && playing(m) && playing(d)) seek(d, alignPhase(m.a, pos(m), d.a, pos(d)));
}
export async function loadDeck(n, id) {
  const d = D[n - 1], t = A.state.tracks.get(id);
  if (!t) return;
  if (playing(d)) { A.toast(`Deck ${n} läuft. Erst stoppen, dann laden.`); return; }
  if (!t.file) { A.toast('Keine Audiodatei verbunden', 1); return; }
  d.loading = true; d.t = t; d.id = id; render();
  try {
    const buf = await A.decodeFile(t.file, 0);
    if (d.id !== id) return;
    d.buf = buf; d.a = t.analysis || null; d.off = A.offOf(t); d.ct = d.a ? A.cueTimes(t) : null;
    d.wave = waveBands(buf.getChannelData(0), buf.sampleRate, 150);
    d.ov = null; d.loop = null; d.sync = false; d.hold = false; d.bend = 0;
    d.cue = d.ct ? d.ct.A ?? 0 : 0; d.clk = deckClock(); d.clk.at = d.cue; setRate(d, 1 + (d.tempo - 0.5) * 2 * d.range);
    nodes(d);
  } catch (e) { A.toast(e.message || 'Laden fehlgeschlagen', 1); d.t = d.id = null; }
  d.loading = false; render();
}
function cueDown(d) {
  if (!d.buf) return;
  if (playing(d) && !d.hold) { pause(d); seek(d, d.cue); return; }
  if (Math.abs(pos(d) - d.cue) < 0.03) { d.hold = true; play(d); return; }
  d.cue = d.a ? snapBeat(d.a, pos(d)) : pos(d); seek(d, d.cue);
}
function cueUp(d) { if (d.hold) { d.hold = false; pause(d); seek(d, d.cue); } }
function playBtn(d) { if (!d.buf) return; if (d.hold) { d.hold = false; return; } playing(d) ? pause(d) : play(d); }
function pad(d, k) {
  if (!d.ct) { A.toast(d.buf ? 'Ohne Analyse keine Hot Cues. Den Track erst analysieren.' : 'Erst einen Track laden.'); return; }
  const at = d.ct[k];
  if (at == null) { A.toast(`Pad ${A.LBL[k]} ist frei. Hot Cues setzt du in der Track-Ansicht.`); return; }
  d.loop = A.HLC.includes(k) && d.ct[k + 'e'] != null ? [at, d.ct[k + 'e']] : null;
  d.clk.at = at; d.clk.t0 = now();
  startSrc(d);
}
function jump(d, n) { if (d.a) { const p = jumpBeats(d.a, pos(d), n); if (d.loop) d.loop = d.loop.map((x) => x + (p - pos(d))); seek(d, p); } }
const loopLen = (d) => (d.loop && d.a ? Math.round(beatPos(d.a, d.loop[1]) - beatPos(d.a, d.loop[0])) : 0);
function loop(d, n) {
  if (!d.a) { A.toast('Loops brauchen das Beatgrid aus der Analyse.'); return; }
  const p = pos(d);
  d.loop = !n || loopLen(d) === n ? null : loopBeats(d.a, p, n);
  if (playing(d)) { d.clk.at = p; d.clk.t0 = now(); startSrc(d); }
}
function tempoSet(d, v) { d.tempo = v; if (!d.sync) setRate(d, 1 + (v - 0.5) * 2 * d.range); }
function jog(d, steps) {
  if (!d.buf) return;
  if (!playing(d)) { seek(d, pos(d) + steps * 0.012); return; } // stehend: suchen
  d.bend = Math.max(-0.3, Math.min(0.3, steps * 0.01)); setRate(d, d.rate);
  clearTimeout(d.bendT); d.bendT = setTimeout(() => { d.bend = 0; setRate(d, d.rate); }, 90);
}

/** Controller-Aktion im Deck-Modus. true = erledigt. */
export function deckAction(e) {
  if (!DK.on) return false;
  const m = /^d([12])\.(.+)$/.exec(e.a), press = e.ctl.k === 'btn' && e.v === true, rel = e.ctl.k === 'btn' && e.v === false;
  if (e.a === 'xf') { DK.xf = e.v; D.forEach(mixApply); return true; }
  if (e.a === 'browse') { browse(e.v); return true; }
  if (e.a === 'browse.push') { if (press && DK.sel) loadDeck(playing(D[0]) && !playing(D[1]) ? 2 : 1, DK.sel); return true; }
  if (!m) return false;
  const d = D[+m[1] - 1], act = m[2];
  if (act === 'cue') { press ? cueDown(d) : rel && cueUp(d); return true; }
  if (act === 'jogtouch') { d.jogTouch = e.v === true; return true; }
  if (act === 'jog') { jog(d, e.v); return true; }
  if (act === 'tempo') { tempoSet(d, 1 - e.v); return true; } // Fader oben = langsamer, wie am Club-Player
  if (act === 'vol') { d.vol = e.v; mixApply(d); return true; }
  if (act === 'trim') { d.trim = e.v; mixApply(d); return true; }
  if (act === 'filter') { d.filt = e.v; mixApply(d); return true; }
  if (act === 'hi' || act === 'mid' || act === 'low') { d.eq[act] = e.v; mixApply(d); return true; }
  if (!press) return true;
  if (act === 'play') playBtn(d);
  else if (act === 'sync') { d.sync = !d.sync; if (d.sync) syncTo(d); }
  else if (act === 'load') { if (DK.sel) loadDeck(d.n, DK.sel); }
  else { const h = /^hc([1-8])$/.exec(act); if (h) pad(d, A.MK[+h[1] - 1]); }
  return true;
}

/* ---------- Browser ---------- */
function list() { return A.state.view.map((id) => A.state.tracks.get(id)).filter(Boolean); }
function browse(n) {
  const l = list(); if (!l.length) return;
  let i = l.findIndex((t) => t.id === DK.sel); i = Math.max(0, Math.min(l.length - 1, (i < 0 ? -1 : i) + Math.sign(n) * Math.min(4, Math.abs(n) || 1)));
  DK.sel = l[i].id; renderBrowser(); const r = $(`#dkList [data-id="${CSS.escape(DK.sel)}"]`); if (r) r.scrollIntoView({ block: 'nearest' });
}

/* ---------- Darstellung ---------- */
const kc = (t) => (t && t.key ? `<span class="kc" style="--h:${(t.key.n - 1) * 30}">${t.cam}</span>` : '');
function deckHtml(d) {
  const t = d.t, e = A.esc;
  return `<div class="dk" data-d="${d.n}">
  <div class="dkh"><span class="dkn">${d.n}</span><div class="dkt"><b>${t ? e(t.title) : 'Kein Track'}</b><span>${t ? e(t.artist || '') : 'Unten im Browser einen Track wählen und auf ' + d.n + ' tippen.'}</span></div>${kc(t)}</div>
  <div class="dknum"><div><small>Restzeit</small><b class="dkrem">–</b><span class="dkel"></span></div><div class="dkbeat" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="dkbpm"><small>BPM</small><b class="dkb">–</b><span class="dkp"></span></div></div>
  <canvas class="dkov" aria-label="Übersicht von Deck ${d.n}, tippen zum Springen"></canvas>
  <div class="dkpads">${A.MK.slice(0, 8).map((k) => `<button class="pad" data-pad="${k}" style="--c:${A.CUE[k].col}" ${d.ct && d.ct[k] != null ? '' : 'data-empty'}>${A.LBL[k]}</button>`).join('')}</div>
  <div class="dktr"><button class="tb cue" data-cue aria-label="Cue">CUE</button><button class="tb play" data-play aria-label="Play/Pause"><svg viewBox="0 0 24 24"><path d="M5 5v14l9-7z"/><path d="M16 5h2.5v14H16zM20.5 5H23v14h-2.5z"/></svg></button>
    <div class="dkctl"><div class="seg2"><button data-jump="-1" aria-label="Zurück springen">◀︎</button><select data-jsel aria-label="Sprungweite">${JUMPS.map((j) => `<option ${j === DK.jump ? 'selected' : ''} value="${j}">${j}</option>`).join('')}</select><button data-jump="1" aria-label="Vor springen">▶︎</button></div>
    <div class="seg2"><button data-loop="4">Loop 4</button><button data-loop="8">8</button><button data-loop="0" aria-label="Loop aus">Exit</button></div>
    <button class="tb sm" data-sync>SYNC</button></div></div>
  <div class="dktempo"><select data-range aria-label="Tempo-Bereich">${RANGES.map((r) => `<option ${r === d.range ? 'selected' : ''} value="${r}">±${Math.round(r * 100)} %</option>`).join('')}</select><input type="range" min="0" max="1" step="0.001" value="${d.tempo}" data-tempo aria-label="Tempo Deck ${d.n}"><button class="lnk" data-t0>0 %</button></div>
</div>`;
}
function mixHtml() {
  const ch = (d) => `<div class="mxch">${['hi', 'mid', 'low'].map((k) => `<label>${k === 'hi' ? 'Hi' : k === 'mid' ? 'Mid' : 'Low'}<input type="range" min="0" max="1" step="0.01" value="${d.eq[k]}" data-eq="${d.n}:${k}"></label>`).join('')}<label>Filter<input type="range" min="0" max="1" step="0.01" value="${d.filt}" data-flt="${d.n}"></label><input class="vf" type="range" min="0" max="1" step="0.01" value="${d.vol}" data-vol="${d.n}" aria-label="Kanal ${d.n}"></div>`;
  return `<div class="dkmix"><div class="mxchs">${ch(D[0])}${ch(D[1])}</div><input type="range" min="0" max="1" step="0.01" value="${DK.xf}" data-xf aria-label="Crossfader"><small>Crossfader</small></div>`;
}
function renderBrowser() {
  const el = $('#dkList'); if (!el) return; const e = A.esc;
  if (!DK.sel || !A.state.tracks.has(DK.sel)) DK.sel = A.state.focus || A.state.view[0] || null;
  el.innerHTML = list().map((t) => `<div class="dkr ${t.id === DK.sel ? 'sel' : ''} ${D.some((d) => d.id === t.id) ? 'ld' : ''}" data-id="${e(t.id)}"><span class="ti"><b>${e(t.title)}</b><span>${e(t.artist || '')}</span></span>${kc(t)}<span class="bp">${t.bpm ? t.bpm.toFixed(1) : '–'}</span><span class="en">${t.analysis ? '' : '<i>nicht analysiert</i>'}</span><button class="btn sm" data-ld="1" aria-label="Auf Deck 1">1</button><button class="btn sm" data-ld="2" aria-label="Auf Deck 2">2</button></div>`).join('') || '<p class="pnote">Keine Tracks in dieser Playlist.</p>';
}
export function render() {
  const s = $('#decks'); if (!s || !DK.on) return;
  s.innerHTML = `<div class="dkwaves"><canvas id="dkZoom" aria-label="Waveforms beider Decks"></canvas><div class="dkzoom"><button data-zoom="-1" aria-label="Weiter weg">−</button><button data-zoom="1" aria-label="Näher ran">+</button></div></div>
  <div class="dkrow">${deckHtml(D[0])}${mixHtml()}${deckHtml(D[1])}</div>
  <div class="dkbr"><div class="dkbrh"><b>Browser</b><span class="pnote">${A.esc(A.plName())} · Browser-Knopf am Controller wählt, Laden legt auf das Deck</span></div><div id="dkList"></div></div>`;
  renderBrowser(); D.forEach((d) => { d.ov = null; }); draw(true);
}
export function showDecks(on) {
  DK.on = on; cancelAnimationFrame(DK.raf);
  if (!on) return;
  if (!DK.ui) { DK.ui = true; bindUi(); }
  render(); const loop = () => { if (!DK.on) return; draw(); DK.raf = requestAnimationFrame(loop); }; loop();
}

function fit(cv) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); return { c, w: r.width, h: r.height };
}
const rgb = (v, a) => `rgba(${v[0]},${v[1]},${v[2]},${a})`;
/** Mitlaufende Waveform einer Spur: Abspielposition in der Mitte, Beat-Raster, Cues, Loop. */
function lane(c, d, y, w, h) {
  c.fillStyle = A.TH.surface; c.fillRect(0, y, w, h);
  const mid = y + h / 2, W = DK.zoom, p = pos(d), t0 = p - W / 2, px = w / W;
  if (!d.wave) { c.fillStyle = A.TH.dim; c.font = '13px "Space Grotesk",sans-serif'; c.fillText(d.loading ? `Deck ${d.n} lädt …` : `Deck ${d.n}: leer`, 14, mid + 4); return; }
  if (d.loop) { c.fillStyle = 'rgba(61,155,255,.16)'; c.fillRect((d.loop[0] - t0) * px, y, (d.loop[1] - d.loop[0]) * px, h); }
  const wv = d.wave, pps = wv.pps, hh = h / 2 - 3;
  for (let x = 0; x < w; x++) {
    const a = Math.floor((t0 + x / px + d.off) * pps), b = Math.max(a + 1, Math.floor((t0 + (x + 1) / px + d.off) * pps));
    if (b <= 0 || a >= wv.lo.length) continue;
    let lo = 0, mi = 0, hi = 0; for (let i = Math.max(0, a); i < Math.min(b, wv.lo.length); i++) { if (wv.lo[i] > lo) lo = wv.lo[i]; if (wv.mi[i] > mi) mi = wv.mi[i]; if (wv.hi[i] > hi) hi = wv.hi[i]; }
    const past = x < w / 2 ? 0.55 : 1;
    c.fillStyle = rgb(COL.lo, 0.95 * past); const l = (lo / 255) * hh; c.fillRect(x, mid - l, 1, 2 * l);
    c.fillStyle = rgb(COL.mi, 0.85 * past); const m = (mi / 255) * hh * 0.9; c.fillRect(x, mid - m, 1, 2 * m);
    c.fillStyle = rgb(COL.hi, 0.8 * past); const s = (hi / 255) * hh * 0.7; c.fillRect(x, mid - s, 1, 2 * s);
  }
  if (d.a) { // Beat-Raster: kurze Striche oben und unten, Takt-Anfänge kräftiger
    const q0 = Math.ceil(beatPos(d.a, t0)), q1 = beatPos(d.a, t0 + W);
    for (let q = q0; q <= q1; q++) { const x = Math.round((beatTime(d.a, q) - t0) * px), bar = ((q % 4) + 4) % 4 === 0; c.fillStyle = bar ? 'rgba(240,68,58,.9)' : 'rgba(233,232,228,.45)'; const L = bar ? 10 : 6; c.fillRect(x, y, 1, L); c.fillRect(x, y + h - L, 1, L); }
  }
  if (d.ct) for (const k of A.MK.slice(0, 8)) { const at = d.ct[k]; if (at == null || at < t0 || at > t0 + W) continue; const x = Math.round((at - t0) * px); c.fillStyle = A.CUE[k].col; c.fillRect(x, y, 2, h); c.fillRect(x, y, 14, 13); c.fillStyle = '#0B0C0E'; c.font = 'bold 10px "Space Grotesk",sans-serif'; c.fillText(A.LBL[k], x + 3, y + 10); }
  { const x = Math.round((d.cue - t0) * px); if (x >= 0 && x <= w) { c.fillStyle = '#FF9A1F'; c.beginPath(); c.moveTo(x - 6, y + h); c.lineTo(x + 6, y + h); c.lineTo(x, y + h - 8); c.fill(); } }
  c.fillStyle = '#fff'; c.fillRect(Math.round(w / 2) - 1, y, 2, h);
  c.fillStyle = A.TH.dim; c.font = '11px "Space Grotesk",sans-serif'; c.fillText(String(d.n), 6, y + 14);
}
function overview(d, cv) {
  const { c, w, h } = fit(cv); if (!w) return;
  if (!d.wave) { c.clearRect(0, 0, w, h); return; }
  if (!d.ov || d.ov.width !== cv.width) { // einmal pro Track zeichnen, danach nur noch Abspielposition darüber
    const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const oc = o.getContext('2d'), dpr = cv.width / w; oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wv = d.wave, n = wv.lo.length, mid = h / 2, dur = d.a ? d.a.dur : d.buf.duration;
    for (let x = 0; x < w; x++) { const a = Math.floor(((x / w) * dur + d.off) * wv.pps), b = Math.floor((((x + 1) / w) * dur + d.off) * wv.pps); let lo = 0, mi = 0, hi = 0; for (let i = Math.max(0, a); i < Math.min(b, n); i++) { lo = Math.max(lo, wv.lo[i]); mi = Math.max(mi, wv.mi[i]); hi = Math.max(hi, wv.hi[i]); }
      oc.fillStyle = rgb(COL.lo, 0.9); oc.fillRect(x, mid - (lo / 255) * mid, 1, (2 * lo / 255) * mid); oc.fillStyle = rgb(COL.mi, 0.8); oc.fillRect(x, mid - (mi / 255) * mid * 0.85, 1, (2 * mi / 255) * mid * 0.85); oc.fillStyle = rgb(COL.hi, 0.75); oc.fillRect(x, mid - (hi / 255) * mid * 0.6, 1, (2 * hi / 255) * mid * 0.6); }
    if (d.ct) for (const k of A.MK.slice(0, 8)) if (d.ct[k] != null) { oc.fillStyle = A.CUE[k].col; oc.fillRect(Math.round((d.ct[k] / dur) * w), 0, 2, h); }
    d.ov = o; d.ovDur = dur;
  }
  c.clearRect(0, 0, w, h); c.drawImage(d.ov, 0, 0, w, h);
  const x = (pos(d) / d.ovDur) * w; c.fillStyle = 'rgba(11,12,14,.55)'; c.fillRect(0, 0, x, h); c.fillStyle = '#fff'; c.fillRect(Math.round(x) - 1, 0, 2, h);
  if (d.loop) { c.fillStyle = 'rgba(61,155,255,.35)'; c.fillRect((d.loop[0] / d.ovDur) * w, 0, Math.max(2, ((d.loop[1] - d.loop[0]) / d.ovDur) * w), h); }
}
const fm = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };
function draw(force) {
  const z = $('#dkZoom'); if (!z) return;
  const { c, w, h } = fit(z); if (w) { const lh = (h - 4) / 2; lane(c, D[0], 0, w, lh); lane(c, D[1], lh + 4, w, lh); }
  for (const d of D) {
    const el = $(`.dk[data-d="${d.n}"]`); if (!el) continue;
    overview(d, $('.dkov', el));
    const p = pos(d), dur = d.a ? d.a.dur : d.buf ? d.buf.duration : 0;
    $('.dkrem', el).textContent = d.buf ? '-' + fm(dur - p) : '–'; $('.dkel', el).textContent = d.buf ? fm(p) : '';
    $('.dkb', el).textContent = d.buf && bpm(d) ? (bpm(d) * d.rate).toFixed(1) : '–';
    $('.dkp', el).textContent = d.buf ? `${tempoPct(d.rate) > 0 ? '+' : ''}${tempoPct(d.rate).toFixed(1)} %` : '';
    const q = d.a ? Math.floor(beatPos(d.a, p)) : -1; $$('.dkbeat i', el).forEach((i, k) => i.classList.toggle('on', q >= 0 && ((q % 4) + 4) % 4 === k));
    el.classList.toggle('on', playing(d)); $('[data-sync]', el).classList.toggle('on', d.sync); $('[data-cue]', el).classList.toggle('on', !!d.buf && !playing(d));
    $$('[data-loop]', el).forEach((b) => b.classList.toggle('on', +b.dataset.loop > 0 && loopLen(d) === +b.dataset.loop));
    if (d.sync && playing(other(d)) && Math.abs(d.rate - syncRate(bpm(other(d)) * other(d).rate, bpm(d), d.range)) > 1e-4) syncTo(d, false); // folgt dem anderen Deck
  }
}
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function bindUi() {
  const s = $('#decks');
  const dk = (e) => { const el = e.target.closest('.dk'); return el ? D[+el.dataset.d - 1] : null; };
  s.addEventListener('pointerdown', (e) => {
    const d = dk(e); if (!d) return;
    if (e.target.closest('[data-cue]')) { e.preventDefault(); cueDown(d); const up = () => { cueUp(d); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); }
    const ov = e.target.closest('.dkov'); if (ov && d.buf) { const r = ov.getBoundingClientRect(); seek(d, ((e.clientX - r.left) / r.width) * d.ovDur); }
  });
  s.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]'); if (z) { const i = ZOOMS.indexOf(DK.zoom) - +z.dataset.zoom; DK.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))]; return; }
    const ld = e.target.closest('[data-ld]'); if (ld) { const id = ld.closest('[data-id]').dataset.id; DK.sel = id; loadDeck(+ld.dataset.ld, id); return; }
    const r = e.target.closest('.dkr'); if (r) { DK.sel = r.dataset.id; renderBrowser(); return; }
    const d = dk(e); if (!d) return;
    if (e.target.closest('[data-play]')) playBtn(d);
    const p = e.target.closest('[data-pad]'); if (p) pad(d, p.dataset.pad);
    const j = e.target.closest('[data-jump]'); if (j) jump(d, +j.dataset.jump * DK.jump);
    const l = e.target.closest('[data-loop]'); if (l) loop(d, +l.dataset.loop);
    if (e.target.closest('[data-sync]')) { d.sync = !d.sync; if (d.sync) syncTo(d); }
    if (e.target.closest('[data-t0]')) { d.sync = false; tempoSet(d, 0.5); const r2 = $('[data-tempo]', e.target.closest('.dk')); if (r2) r2.value = 0.5; }
  });
  s.addEventListener('input', (e) => {
    const x = e.target, d = dk(e);
    if (x.matches('[data-tempo]') && d) { d.sync = false; tempoSet(d, +x.value); }
    if (x.matches('[data-xf]')) { DK.xf = +x.value; D.forEach(mixApply); }
    if (x.dataset.vol) { const dd = D[+x.dataset.vol - 1]; dd.vol = +x.value; mixApply(dd); }
    if (x.dataset.flt) { const dd = D[+x.dataset.flt - 1]; dd.filt = +x.value; mixApply(dd); }
    if (x.dataset.eq) { const [n, k] = x.dataset.eq.split(':'), dd = D[+n - 1]; dd.eq[k] = +x.value; mixApply(dd); }
  });
  s.addEventListener('change', (e) => {
    const x = e.target, d = dk(e);
    if (x.matches('[data-jsel]')) { DK.jump = +x.value; $$('[data-jsel]').forEach((y) => { y.value = x.value; }); }
    if (x.matches('[data-range]') && d) { d.range = +x.value; if (!d.sync) tempoSet(d, d.tempo); }
  });
}
