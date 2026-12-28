// Einstellungen der Cue-Logik (früher das globale S der App). Live-Bindung: wer S importiert, sieht immer den aktuellen Stand.
// Die App lädt und speichert sie (localStorage), der Kern liest nur. In Tests: setSettings({...DEFAULTS, mixBars: 16}).
// Später soll die Logik die Werte als Parameter bekommen; bis dahin ist das der eine geteilte Zustand im Kern.
import { DEFAULTS } from './constants.js';

export let S = { ...DEFAULTS };
/** Ersetzt die Einstellungen komplett (z. B. „alles zurücksetzen“). */
export function setSettings(x) { S = x; }
