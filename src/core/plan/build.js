// Set vorschlagen: Tracks entlang einer Energiekurve wählen und so ordnen, dass Tonart und Tempo passen. Kein DOM.
// Strahlsuche (die besten Anfänge bleiben im Rennen), danach Feinschliff durch Tauschen und Ersetzen.
import { keyIx, scorer, pairCost } from './score.js';

const rngOf = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/**
 * @param {{id:string,key:{n:number,l:string}|null,bpm:number,artist:string,e:number,len:number}[]} items Auswahl; e = Energie 1–5, len = Spielzeit in Sekunden
 * @param {{total:number,all?:boolean,locks?:Map<number,string>,intro?:string|null,outro?:string|null,seed?:number,curve:(x:number)=>number,
 *   opt:{tol:number,half:boolean,boost:boolean,prio:number},rate?:((a:string,b:string)=>number)|null,budget?:number}} cfg
 *   total = Ziel in Sekunden · all = alle Tracks verwenden · locks = Platz → ID · rate = eigene Bewertung (−1, 0, 1) · budget = Rechenzeit für den Feinschliff in ms
 * @returns {string[]}
 */
export function pickSet(items, cfg) {
  const n = items.length; if (!n) return [];
  const { all = false, seed = 1, curve, rate = null, budget = 1200 } = cfg, ix = new Map(items.map((t, i) => [t.id, i]));
  const K_ = Uint8Array.from(items, (t) => keyIx(t.key)), B = Float64Array.from(items, (t) => t.bpm || 0), E = Float64Array.from(items, (t) => t.e), L = Float64Array.from(items, (t) => t.len);
  const names = new Map(), A = Int32Array.from(items, (t) => { if (!t.artist) return 0; if (!names.has(t.artist)) names.set(t.artist, names.size + 1); return names.get(t.artist); });
  const score = scorer(cfg.opt), R = rngOf(seed), noise = Float64Array.from(items, () => (seed === 1 ? 0 : R() * 0.55));
  const cost = (a, b, want) => pairCost(score(K_[a], K_[b], B[a], B[b], E[a], E[b], want, A[a] > 0 && A[a] === A[b], rate ? rate(items[a].id, items[b].id) : 0));
  const sum = (l) => { let x = 0; for (const i of l) x += L[i]; return x; }, whole = sum(items.keys()), avg = whole / n, total = all ? whole : cfg.total;
  const base = new Map(); for (const [p, id] of cfg.locks || []) if (ix.has(id)) base.set(p, ix.get(id));
  const intro = cfg.intro && ix.has(cfg.intro) ? ix.get(cfg.intro) : null, outro = cfg.outro && cfg.outro !== cfg.intro && ix.has(cfg.outro) ? ix.get(cfg.outro) : null;
  if (intro != null) { for (const [p, t] of [...base]) if (t === intro) base.delete(p); base.set(0, intro); }

  const costOf = (ids) => {
    let c = 0, tm = 0;
    for (let i = 0; i < ids.length; i++) {
      const t = ids[i], mid = (tm + L[t] / 2) / total, w1 = curve(mid);
      c += 0.9 * Math.pow(Math.abs(E[t] - w1) / 1.6, 2); tm += L[t];
      if (i) { c += cost(ids[i - 1], t, w1 - curve(Math.max(0, mid - L[t] / total))); if (A[t]) for (let j = Math.max(0, i - 3); j < i - 1; j++) if (A[ids[j]] === A[t]) c += 0.15; }
    }
    return c;
  };

  const attempt = (adj, tries, left) => {
    const lockAt = new Map(base);
    let K = all ? n : Math.min(n, Math.max(2, Math.round(total / avg) + adj));
    for (const p of lockAt.keys()) K = Math.max(K, p + 1);
    if (outro != null) K = Math.max(K, 2);
    K = Math.min(K, n);
    if (outro != null) { for (const [p, t] of [...lockAt]) if (t === outro) lockAt.delete(p); lockAt.set(K - 1, outro); }
    const fixed = new Set(lockAt.values()), free = []; for (let i = 0; i < n; i++) if (!fixed.has(i)) free.push(i);
    const W = all ? 28 : 44, TOP = all ? 6 : 8, seenBy = new Int32Array(n), topC = new Float64Array(TOP), topI = new Int32Array(TOP);
    let mark = 0, beam = [{ ids: [], tm: 0, c: 0 }];
    for (let i = 0; i < K; i++) {
      const next = [], lock = lockAt.get(i), after = lock == null ? lockAt.get(i + 1) : undefined, opts = lock != null ? [lock] : free;
      for (const st of beam) {
        mark++; for (const x of st.ids) seenBy[x] = mark;
        const prev = i ? st.ids[i - 1] : -1; let m = 0;
        for (let q = 0; q < opts.length; q++) {
          const t = opts[q]; if (lock == null && seenBy[t] === mark) continue;
          const mid = (st.tm + L[t] / 2) / total, w1 = curve(mid);
          let c = 0.9 * Math.pow(Math.abs(E[t] - w1) / 1.6, 2) + noise[t];
          if (m === TOP && c >= topC[TOP - 1]) continue; // kann nicht mehr unter die Besten kommen
          if (prev >= 0) { c += cost(prev, t, w1 - curve(Math.max(0, mid - L[t] / total))); if (A[t]) for (let j = Math.max(0, i - 4); j < i - 1; j++) if (A[st.ids[j]] === A[t]) c += 0.15; }
          if (after != null) c += 0.7 * cost(t, after, null);
          if (m === TOP && c >= topC[TOP - 1]) continue;
          let p = m < TOP ? m++ : TOP - 1; while (p > 0 && topC[p - 1] > c) { topC[p] = topC[p - 1]; topI[p] = topI[p - 1]; p--; } topC[p] = c; topI[p] = t;
        }
        for (let p = 0; p < m; p++) next.push({ st, t: topI[p], c: st.c + topC[p] });
      }
      if (!next.length) break;
      next.sort((x, y) => x.c - y.c);
      const cnt = new Map(); beam = [];
      for (const x of next) { const q = cnt.get(x.t) || 0; if (q >= 6) continue; cnt.set(x.t, q + 1); beam.push({ ids: [...x.st.ids, x.t], tm: x.st.tm + L[x.t], c: x.c }); if (beam.length >= W) break; }
    }
    let ids = beam[0].ids, best = costOf(ids), better = true;
    const t0 = performance.now(), over = () => performance.now() - t0 > left;
    while (better && !over()) {
      better = false;
      for (let i = 0; i < ids.length && !over(); i++) {
        if (lockAt.has(i)) continue;
        for (let j = i + 1; j < ids.length && !over(); j++) { if (lockAt.has(j)) continue; const x = [...ids]; [x[i], x[j]] = [x[j], x[i]]; const c = costOf(x); if (c < best - 1e-6) { ids = x; best = c; better = true; } }
        if (all) continue;
        const us = new Set(ids);
        for (let q = 0; q < free.length && !over(); q++) { const t = free[q]; if (us.has(t)) continue; const x = [...ids]; x[i] = t; const c = costOf(x) + noise[t] - noise[ids[i]]; if (c < best - 1e-6) { us.delete(ids[i]); us.add(t); ids = x; best = c; better = true; } }
      }
    }
    if (!all && tries < 3 && K > 2) { // Dauer trifft nicht: mit einem Track mehr oder weniger noch einmal
      const tot = sum(ids), rest = Math.max(150, left - (performance.now() - t0));
      if (tot - total > avg * 0.55 && K > lockAt.size) return attempt(adj - 1, tries + 1, rest);
      if (total - tot > avg * 0.55 && K < n) return attempt(adj + 1, tries + 1, rest);
    }
    return ids;
  };
  return attempt(0, 0, budget).map((i) => items[i].id);
}
