// @ts-check
// Audio im Browser: ein AudioContext für Wiedergabe und Dekodieren, OfflineAudioContext zum Umrechnen der Abtastrate.

let ctx = null;
/** Der eine AudioContext der App (wird beim ersten Aufruf angelegt). */
export function audioContext() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); return ctx; }
/** Kontext ohne Ausgabe, z. B. zum Dekodieren auf eine feste Abtastrate. */
export const offlineContext = (channels, length, sampleRate) => new OfflineAudioContext(channels, length, sampleRate);
