// Analyse-Worker: bekommt PCM eines Tracks, gibt das Analyse-Ergebnis zurück. Eigenes esbuild-Bündel, die App startet es als Blob.
import { analyzePcm } from '../core/analysis/analyze.js';

onmessage = async (e) => {
  const m = e.data;
  try {
    const buf = { sampleRate: m.sr, duration: m.ch[0].length / m.sr, numberOfChannels: m.ch.length, getChannelData: (c) => m.ch[c] };
    const r = await analyzePcm(m.t, buf, { maxMin: m.S.maxMin });
    postMessage({ r });
  } catch (x) {
    postMessage({ e: x.message || String(x), code: x.code || '' });
  }
};
