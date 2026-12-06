// Gemeinsames für die Unit-Tests: synthetische Tracks direkt im Speicher, ohne Browser.
import { renderClickTrack } from '../fixtures/lib/audio.mjs';
import { analyzePcm } from '../../src/core/analysis/analyze.js';

/** Puffer, wie ihn die Analyse vom AudioContext bekäme. */
export const pcmBuffer = (pcm, sr) => ({ sampleRate: sr, duration: pcm.length / sr, numberOfChannels: 1, getChannelData: () => pcm });

const cache = new Map();
/** Analysierter Klick-Track (22,05 kHz wie in der App). gridStart = Grid in rekordbox, firstBeat = echter erster Beat im Audio. */
export async function analysedTrack({ bpm = 128, firstBeat = 0.05, gridStart = firstBeat, seed = 1, sections } = {}) {
  const key = JSON.stringify([bpm, firstBeat, gridStart, seed, sections]);
  if (!cache.has(key)) {
    const r = renderClickTrack({ bpm, firstBeat, sr: 22050, seed, sections });
    const base = { tempos: [{ t: gridStart, bpm, beat: 1 }], dur: r.dur, srate: 44100, kbps: 706, bpm, size: 1 };
    cache.set(key, { analysis: await analyzePcm(base, pcmBuffer(r.pcm, 22050)), base, r });
  }
  const c = cache.get(key);
  return { ...c.base, tempos: c.base.tempos.map((x) => ({ ...x })), marks: [], manual: null, analysis: c.analysis, render: c.r };
}
