// @ts-check
// Audio im Browser: ein AudioContext für Wiedergabe und Dekodieren, OfflineAudioContext zum Umrechnen der Abtastrate.

let ctx = null;
/** Der eine AudioContext der App (wird beim ersten Aufruf angelegt). */
export function audioContext() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); return ctx; }
/** Kontext ohne Ausgabe, z. B. zum Dekodieren auf eine feste Abtastrate. */
export const offlineContext = (channels, length, sampleRate) => new OfflineAudioContext(channels, length, sampleRate);

/** Code für den Audio-Thread laden (AudioWorklet). Erlaubt, weil unser geprüftes Skript ihn nachlädt (CSP 'strict-dynamic'). */
export async function loadWorklet(code) {
  const c = audioContext(), u = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { await c.audioWorklet.addModule(u); } finally { URL.revokeObjectURL(u); }
}
/** Knoten im Audio-Thread anlegen. */
export const workletNode = (name, opts) => new AudioWorkletNode(audioContext(), name, opts);
/** Wie viele Kanäle der Ausgang kann (4 = z. B. DDJ-FLX4: Master und Kopfhörer getrennt). */
export const outputChannels = () => audioContext().destination.maxChannelCount || 2;
/** Den Ausgang auf n Kanäle stellen, einzeln (nicht heruntergemischt). */
export function setOutputChannels(n) { const d = audioContext().destination; d.channelCount = n; d.channelCountMode = 'explicit'; d.channelInterpretation = 'discrete'; }
/** Wie lange der Ton vom Audio-Thread bis zur Box braucht, wie der Browser es meldet (Sekunden). Safari meldet outputLatency nicht, dann zählt nur baseLatency. */
export function outputDelay() { const c = ctx; if (!c) return 0; const v = (c.outputLatency || 0) + (c.baseLatency || 0); return v > 0 && v < 2 ? v : 0; }
