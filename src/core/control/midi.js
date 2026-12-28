// Controller über MIDI, als Daten (ADR-006). Kein DOM.
// Ein Mapping sagt: diese MIDI-Nachricht = diese WAVR-Aktion. Die App kennt nur Aktionen wie 'd1.play', nie Bytes.
// Gespeichert wird das Mapping als JSON: {v:1, name, ctl:[{a: Aktion, m: 'n:0:11' | 'c:6:31', k: Art, ok: am Gerät geprüft}]}.
// Arten: btn = Taste (Note oder CC, >0 = gedrückt), abs = Regler 0–127, abs14 = Regler mit 14 Bit (CC n + CC n+32),
//        rel = Drehgeber 1/127 (Zweierkomplement), rel64 = Drehgeber um 64 (Jogs).

/** MIDI-Bytes → {t:'n'|'c', ch, n, v, on} oder null (alles andere: Clock, SysEx, Pitch Bend …). */
export function parseMidi(d) {
  if (!d || d.length < 3) return null;
  const s = d[0] & 0xf0, ch = d[0] & 0x0f, n = d[1] & 0x7f, v = d[2] & 0x7f;
  if (s === 0x90) return { t: 'n', ch, n, v, on: v > 0 };
  if (s === 0x80) return { t: 'n', ch, n, v: 0, on: false };
  if (s === 0xb0) return { t: 'c', ch, n, v, on: v > 0 };
  return null;
}
export const msgKey = (m) => `${m.t}:${m.ch}:${m.n}`;
/** 'n:0:11' → 'Note 11 · Kanal 1' (Zahlen hexadezimal wie in den MIDI-Listen der Hersteller). */
export function keyText(k) {
  const p = /^([nc]):(\d+):(\d+)$/.exec(k || '');
  if (!p) return '–';
  const hex = (+p[3]).toString(16).toUpperCase().padStart(2, '0');
  return `${p[1] === 'n' ? 'Note' : 'CC'} ${hex} · Kanal ${+p[2] + 1}`;
}

const DECK = [
  ['play', 'Play/Pause', 'btn'], ['cue', 'Cue', 'btn'], ['sync', 'Sync', 'btn'], ['shift', 'Shift', 'btn'], ['load', 'Laden', 'btn'],
  ['pfl', 'Kopfhörer-Cue', 'btn'], ['jogtouch', 'Jog berühren', 'btn'], ['jog', 'Jog drehen', 'rel64'], ['tempo', 'Tempo-Fader', 'abs14'],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`hc${i}`, `Pad ${i} (Hot Cue ${'ABCDEFGH'[i - 1]})`, 'btn']),
  ['vol', 'Kanal-Fader', 'abs14'], ['trim', 'Trim', 'abs14'], ['hi', 'EQ Hi', 'abs14'], ['mid', 'EQ Mid', 'abs14'], ['low', 'EQ Low', 'abs14'], ['filter', 'Filter', 'abs14'],
];
/** Alle Aktionen, die ein Controller auslösen kann. Gruppe für die Anzeige, Art als Vorschlag beim Anlernen. */
export const ACTIONS = [
  ...[1, 2].flatMap((d) => DECK.map(([id, name, k]) => ({ id: `d${d}.${id}`, name, group: `Deck ${d}`, k }))),
  { id: 'xf', name: 'Crossfader', group: 'Mixer & Browser', k: 'abs14' },
  { id: 'browse', name: 'Browser drehen', group: 'Mixer & Browser', k: 'rel' },
  { id: 'browse.push', name: 'Browser drücken', group: 'Mixer & Browser', k: 'btn' },
];
const ACT = new Map(ACTIONS.map((a) => [a.id, a]));
const KINDS = ['btn', 'abs', 'abs14', 'rel', 'rel64'];

// DDJ-FLX4, Entwurf nach der öffentlichen MIDI-Liste von Pioneer DJ. Jeder Eintrag ist ungeprüft (ok:false), bis er am Gerät
// angekommen ist. Deck 1 sendet auf Kanal 1, Deck 2 auf Kanal 2, Mixer und Browser auf Kanal 7, die Pads auf Kanal 8 und 10.
const FLX4_DECK = { play: 'n:0x0B', cue: 'n:0x0C', sync: 'n:0x58', shift: 'n:0x3F', pfl: 'n:0x54', jogtouch: 'n:0x36', jog: 'c:0x21', tempo: 'c:0x00', vol: 'c:0x13', trim: 'c:0x04', hi: 'c:0x07', mid: 'c:0x0B', low: 'c:0x0F' };
function flx4() {
  const ctl = [];
  const add = (a, t, ch, n) => ctl.push({ a, m: `${t}:${ch}:${n}`, k: ACT.get(a).k, ok: false });
  for (const d of [1, 2]) {
    for (const [id, v] of Object.entries(FLX4_DECK)) { const [t, n] = v.split(':'); add(`d${d}.${id}`, t, d - 1, parseInt(n, 16)); }
    add(`d${d}.load`, 'n', 6, 0x45 + d);
    add(`d${d}.filter`, 'c', 6, 0x16 + d);
    for (let i = 1; i <= 8; i++) add(`d${d}.hc${i}`, 'n', d === 1 ? 7 : 9, i - 1);
  }
  add('xf', 'c', 6, 0x1f);
  add('browse', 'c', 6, 0x40);
  add('browse.push', 'n', 6, 0x41);
  return { v: 1, name: 'DDJ-FLX4 (Entwurf)', base: 'flx4', ctl };
}
/** Fertige Vorlagen. „Leer“ ist für jeden anderen Controller: alles anlernen. */
export const PRESETS = {
  flx4: { name: 'Pioneer DJ DDJ-FLX4', make: flx4 },
  empty: { name: 'Leer (jeder andere Controller)', make: () => ({ v: 1, name: 'Eigener Controller', base: 'empty', ctl: [] }) },
};

/** Gespeichertes Mapping prüfen. Unbekanntes fliegt raus, null wenn nichts Brauchbares übrig bleibt. */
export function okMapping(o) {
  if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.ctl)) return null;
  const ctl = [];
  for (const c of o.ctl.slice(0, 500)) {
    if (!c || !ACT.has(c.a) || !KINDS.includes(c.k) || !/^[nc]:(1[0-5]|\d):(12[0-7]|1[01]\d|\d\d?)$/.test(c.m)) continue;
    const e = { a: c.a, m: c.m, k: c.k, ok: c.ok === true };
    if (c.led === false || (typeof c.led === 'string' && /^n:(1[0-5]|\d):(12[0-7]|1[01]\d|\d\d?)$/.test(c.led))) e.led = c.led;
    ctl.push(e);
  }
  return { v: 1, name: typeof o.name === 'string' ? o.name.slice(0, 80) : 'Controller', base: PRESETS[o.base] ? o.base : 'empty', ctl };
}

/**
 * Übersetzer für ein Mapping: feed(msg) → Liste von {a, v, ctl}. v ist bei Tasten true/false, bei Reglern 0…1,
 * bei Drehgebern die Schritte (+ im Uhrzeigersinn). 14-Bit-Regler: Das MSB kommt zuerst, das LSB (CC n+32) verfeinert.
 */
export function makeDecoder(map) {
  const by = new Map(), lsb = new Map(), hi = new Map();
  for (const c of map?.ctl || []) {
    if (!by.has(c.m)) by.set(c.m, []);
    by.get(c.m).push(c);
    if (c.k === 'abs14') { const [t, ch, n] = c.m.split(':'); if (t === 'c' && +n < 32) lsb.set(`c:${ch}:${+n + 32}`, c); }
  }
  return {
    feed(m) {
      if (!m) return [];
      const k = msgKey(m), out = [];
      const lo = lsb.get(k);
      if (lo && !by.has(k)) { const h = hi.get(lo.m) ?? 0; out.push({ a: lo.a, v: (h * 128 + m.v) / 16383, ctl: lo }); return out; }
      for (const c of by.get(k) || []) {
        if (c.k === 'btn') out.push({ a: c.a, v: m.on, ctl: c });
        else if (c.k === 'abs') out.push({ a: c.a, v: m.v / 127, ctl: c });
        else if (c.k === 'abs14') { hi.set(c.m, m.v); out.push({ a: c.a, v: m.v / 127, ctl: c }); }
        else if (c.k === 'rel') out.push({ a: c.a, v: m.v < 64 ? m.v : m.v - 128, ctl: c });
        else if (c.k === 'rel64') out.push({ a: c.a, v: m.v - 64, ctl: c });
      }
      return out;
    },
  };
}

/**
 * Welche Art passt zu den Nachrichten, die beim Anlernen kamen? Liefert {m, k} oder null.
 * Für Tasten zählt die erste Note (oder CC). Für Regler und Drehgeber zählen nur CCs: So stört es nicht, wenn man beim
 * Drehen am Jog die Oberfläche berührt (die Berührung kommt als Note).
 */
export function guessControl(msgs, want) {
  const ms = (msgs || []).filter(Boolean);
  if (want === 'btn') { const m = ms.find((x) => x.t === 'n' && x.on) || ms.find((x) => x.t === 'c'); return m ? { m: msgKey(m), k: 'btn' } : null; }
  const cc = ms.filter((x) => x.t === 'c');
  if (!cc.length) return null;
  const count = new Map();
  for (const x of cc) count.set(msgKey(x), (count.get(msgKey(x)) || 0) + 1);
  // MSB eines 14-Bit-Reglers: die kleinere Nummer, deren Partner n+32 auch kam
  let main = [...count.keys()].find((k) => { const [, ch, n] = k.split(':'); return +n < 32 && count.has(`c:${ch}:${+n + 32}`); });
  if (main) return { m: main, k: 'abs14' };
  main = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const vs = cc.filter((x) => msgKey(x) === main).map((x) => x.v);
  const near = (c, w) => vs.every((v) => Math.abs(v - c) <= w);
  if (near(64, 12) && vs.some((v) => v !== 64)) return { m: main, k: 'rel64' };
  if (vs.every((v) => v < 12 || v > 115) && vs.some((v) => v !== 0 && v !== 127)) return { m: main, k: 'rel' };
  if (want === 'rel' || want === 'rel64') return { m: main, k: want };
  return { m: main, k: 'abs' };
}

// LED-Rückmeldung. Laut Pioneers MIDI-Liste leuchtet eine Taste, wenn man ihr dieselbe Note auf demselben Kanal zurückschickt
// (Velocity 127 = an, 0 = aus). Das gilt für Tasten, die als Note ankommen. Ein Eintrag kann das mit led überschreiben:
// 'n:Kanal:Note' für eine andere LED, false für keine.
/** Aktionen, die eine Lampe haben können. Shift, Laden und Jog-Berührung haben am FLX4 keine. */
export const LED_ACTIONS = new Set([1, 2].flatMap((d) => ['play', 'cue', 'sync', 'pfl', ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `hc${i}`)].map((x) => `d${d}.${x}`)));

/** Aktion → LED-Nachricht ('n:Kanal:Note') für ein Mapping. */
export function ledTargets(map) {
  const out = new Map();
  for (const c of map?.ctl || []) {
    if (!LED_ACTIONS.has(c.a) || out.has(c.a) || c.led === false) continue;
    const m = typeof c.led === 'string' ? c.led : c.k === 'btn' && c.m.startsWith('n:') ? c.m : null;
    if (m) out.set(c.a, m);
  }
  return out;
}

/**
 * LED-Zustand (Aktion → an/aus, fehlend = aus) in MIDI-Bytes übersetzen. Nur was sich gegenüber prev geändert hat;
 * prev null = alles senden (nach dem Verbinden, damit Gerät und App gleich stehen).
 * @returns {number[][]} Liste von [Status, Note, Velocity]
 */
export function ledDiff(targets, prev, next) {
  const out = [];
  for (const [a, m] of targets) {
    const on = !!(next && next[a]);
    if (prev && !!prev[a] === on) continue;
    const [, ch, n] = m.split(':');
    out.push([0x90 | +ch, +n, on ? 127 : 0]);
  }
  return out;
}

/** Aktion a neu belegen. Alte Einträge dieser Aktion fliegen raus, und eine Nachricht gehört danach nur noch dieser Aktion. */
export function learn(map, a, got) {
  if (!ACT.has(a) || !got) return map;
  const ctl = map.ctl.filter((c) => c.a !== a && c.m !== got.m);
  ctl.push({ a, m: got.m, k: got.k, ok: true });
  return { ...map, ctl };
}

/** Eintrag als am Gerät geprüft markieren (die Nachricht kam an, während die Liste offen war). */
export function confirm(map, a, m) {
  let hit = false;
  const ctl = map.ctl.map((c) => (c.a === a && c.m === m && !c.ok ? ((hit = true), { ...c, ok: true }) : c));
  return hit ? { ...map, ctl } : map;
}
