"""Synthetische Tracks mit bekanntem Grid für die Tests (Cue-Logik, Formate, Beat-Erkennung).

python3 tests/gen_audio.py <out.wav|.aiff> [--bpm 126] [--offset 0.25] [--sr 44100] [--layout techno] [--seed 1] [--bits 16]

Aufbau (Takte): Intro 16 (Kick + Hats) · Main 32 (Kick, Bass, Hats, Akkord) · Break 8 (nur Fläche) · Main 32 · Outro 16 (Kick + Hats).
Der erste Downbeat liegt genau bei --offset Sekunden. Ausgabe als WAV (PCM) oder AIFF (big-endian PCM); andere Formate per ffmpeg aus der WAV.
"""
import argparse, struct, wave, json
import numpy as np

LAYOUTS = {
    'techno': [('intro', 16), ('main', 32), ('break', 8), ('main', 32), ('outro', 16)],
    'short': [('intro', 8), ('main', 24), ('break', 8), ('main', 16), ('outro', 8)],
    'groove': [('intro', 8), ('main', 16), ('groove', 16), ('break', 8), ('main', 24), ('outro', 16)],
}


NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def chords(key):
    """Four-bar progression in a key like 'Am' or 'C': minor i-i-VI-VII, major I-I-IV-V (root semitone, minor?)."""
    minor = key.endswith('m'); r = NOTE[key[:-1] if minor else key]
    return [(r, 1), (r, 1), (r + 8, 0), (r + 10, 0)] if minor else [(r, 0), (r, 0), (r + 5, 0), (r + 7, 0)]  # tonic twice, as in most club tracks


def synth(bpm, offset, sr, layout, seed, swing=0.0, drift=0.0, key=None, key2=None):
    R = np.random.default_rng(seed)
    beat = 60.0 / bpm
    secs = LAYOUTS[layout]
    nbars = sum(n for _, n in secs)
    dur = offset + nbars * 4 * beat + 2.0
    n = int(dur * sr)
    out = np.zeros(n, dtype=np.float64)
    t_k = np.arange(int(0.35 * sr)) / sr
    kick = np.sin(2 * np.pi * (50 * t_k + (120 - 50) * 0.04 * (1 - np.exp(-t_k / 0.04)))) * np.exp(-t_k / 0.12)
    kick[:int(0.002 * sr)] *= np.linspace(0, 1, int(0.002 * sr))
    t_h = np.arange(int(0.05 * sr)) / sr
    hat = R.standard_normal(len(t_h)) * np.exp(-t_h / 0.012)
    hat = np.diff(hat, prepend=0) * 0.25
    t_b = np.arange(int(beat * 0.45 * sr)) / sr
    times = []  # every beat time (with optional drift) → truth for beat detection
    b = 0
    for kind, bars in secs:
        for bar in range(bars):
            root = [55.0, 55.0, 49.0, 43.65][(bar // 2) % 4]
            k = key2 if key2 and b >= len(times) * 0 and (b // 4) >= nbars // 2 else key
            if k:
                cr, mn = chords(k)[bar % 4]
                root = 55.0 * 2 ** (((cr - 9) % 12) / 12)
                if kind != 'intro' and bar % 1 == 0:
                    t_c = np.arange(int(beat * 4 * sr)) / sr
                    tones = [cr, cr + (3 if mn else 4), cr + 7]
                    pad = sum(sum(np.sin(2 * np.pi * 220 * 2 ** (((n - 9) % 12) / 12) * h * t_c) / h for h in (1, 2, 3)) for n in tones) * 0.05 * (1 - np.exp(-t_c / 0.05))
                    i0 = int(round((offset + b * beat) * sr)); e0 = min(n_tot := len(out), i0 + len(pad))
                    if i0 < n_tot: out[i0:e0] += pad[:e0 - i0]
            for q in range(4):
                t = offset + b * beat * (1 + drift * b / 1000.0)
                times.append(round(t, 5))
                i = int(round(t * sr))
                def put(x, at, g):
                    e = min(n, at + len(x))
                    if at < n: out[at:e] += g * x[:e - at]
                if kind in ('intro', 'main', 'outro', 'groove'):
                    put(kick, i, 0.9)
                    put(hat, i + int((beat / 2 + swing * beat / 4) * sr), 0.5 if kind != 'intro' else 0.35)
                if kind in ('main', 'groove'):
                    bass = np.sin(2 * np.pi * root * t_b) * np.exp(-t_b / 0.18) * 0.45
                    put(bass, i + int(beat / 2 * sr), 1.0)
                if kind == 'main' and q == 0 and not key:
                    t_c = np.arange(int(beat * 4 * sr)) / sr
                    chord = sum(np.sin(2 * np.pi * f * t_c) for f in (root * 4, root * 4 * 1.189, root * 4 * 1.498)) * 0.05 * np.exp(-t_c / 1.5)
                    put(chord, i, 1.0)
                if kind == 'break' and q == 0 and not key:
                    t_c = np.arange(int(beat * 4 * sr)) / sr
                    pad = sum(np.sin(2 * np.pi * f * t_c) for f in (220, 261.6, 329.6)) * 0.08
                    put(pad, i, 1.0)
                b += 1
    out = np.tanh(out * 0.9) * 0.8
    return out, times, nbars


def write(path, x, sr, bits):
    st = np.stack([x, x * 0.98], axis=1)
    if path.lower().endswith(('.aif', '.aiff')):
        pcm = (np.clip(st, -1, 1) * (2 ** (bits - 1) - 1)).astype('>i2' if bits == 16 else '>i4')
        if bits == 24:
            raw = b''.join(int(v).to_bytes(4, 'big', signed=True)[1:] for v in pcm.reshape(-1) >> 0)
        else:
            raw = pcm.tobytes()
        frames = len(st)
        # 80-bit extended sample rate
        e, m = 16383 + 15, sr
        while m < (1 << 15): m <<= 1; e -= 1
        ext = struct.pack('>HQ', e, m << 48)
        comm = struct.pack('>hIh', 2, frames, bits) + ext
        ssnd = struct.pack('>II', 0, 0) + raw
        body = b'AIFF' + b'COMM' + struct.pack('>I', len(comm)) + comm + b'SSND' + struct.pack('>I', len(ssnd)) + ssnd
        open(path, 'wb').write(b'FORM' + struct.pack('>I', len(body)) + body)
    else:
        pcm = (np.clip(st, -1, 1) * 32767).astype('<i2')
        w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes()); w.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out'); ap.add_argument('--bpm', type=float, default=126); ap.add_argument('--offset', type=float, default=0.25)
    ap.add_argument('--sr', type=int, default=44100); ap.add_argument('--layout', default='techno'); ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--bits', type=int, default=16); ap.add_argument('--swing', type=float, default=0.0); ap.add_argument('--drift', type=float, default=0.0)
    ap.add_argument('--truth', help='JSON mit Beat-Zeiten schreiben')
    ap.add_argument('--key', help="Tonart der Akkordfolge, z. B. Am oder C")
    ap.add_argument('--key2', help="Tonart ab der Hälfte (Key-Wechsel)")
    a = ap.parse_args()
    x, times, nbars = synth(a.bpm, a.offset, a.sr, a.layout, a.seed, a.swing, a.drift, a.key, a.key2)
    write(a.out, x, a.sr, a.bits)
    if a.truth: json.dump({'bpm': a.bpm, 'offset': a.offset, 'beats': times, 'bars': nbars, 'dur': len(x) / a.sr, 'key': a.key, 'key2': a.key2}, open(a.truth, 'w'))
    print('wrote', a.out, round(len(x) / a.sr, 1), 's')


if __name__ == '__main__':
    main()
