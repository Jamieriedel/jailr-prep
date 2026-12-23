// Was passt als Nächstes? Harmonie (Camelot), Tempo und Energie zum laufenden Track. Kein DOM.
// Keys wie in der App: {n: 1–12, l: 'A' (Moll) | 'B' (Dur)}.

/** Beziehung zweier Keys: Name und Güte (0–1), oder null wenn es reibt. */
export function keyRel(a, b) {
  if (!a || !b) return null;
  const d = (((b.n - a.n) % 12) + 12) % 12;
  if (a.l === b.l) {
    if (d === 0) return { name: 'gleicher Key', q: 1 };
    if (d === 1) return { name: '+1', q: 0.9 };
    if (d === 11) return { name: '−1', q: 0.9 };
    if (d === 2) return { name: '+2 (Energie)', q: 0.6 };
    if (d === 7) return { name: '+7 (Halbton hoch)', q: 0.45 };
    return null;
  }
  if (d === 0) return { name: a.l === 'A' ? 'Dur-Parallele' : 'Moll-Parallele', q: 0.85 };
  if ((a.l === 'A' && d === 3) || (a.l === 'B' && d === 9)) return { name: 'Diagonal', q: 0.55 };
  return null;
}
/** Passt der Key so gut, dass der Browser ihn grün zeigt? Gleicher Key, ±1 oder Parallele (Moll/Dur). */
export const keyFits = (a, b) => { const r = keyRel(a, b); return !!r && r.q >= 0.85; };
/** Key nach Tempo-Änderung ohne Keylock: ein Halbton = 7 Schritte im Camelot-Rad. */
export function shiftKey(k, rate) {
  if (!k) return null;
  const semi = Math.round(12 * Math.log2(rate));
  return semi ? { n: ((((k.n - 1 + 7 * semi) % 12) + 12) % 12) + 1, l: k.l } : k;
}
/** Tempo-Abstand in Prozent (halbes/doppeltes Tempo zählt als passend). */
export function bpmGap(from, to) {
  if (!(from > 0) || !(to > 0)) return null;
  let r = to / from; if (r > 1.5) r /= 2; else if (r < 0.75) r *= 2;
  return (r - 1) * 100;
}
/**
 * Wertung eines Kandidaten zum laufenden Track: 0–100. Key zählt am meisten, dann Tempo (bis ±6 % gut), dann Energie (gleich oder +1).
 * Liefert auch die Gründe für die Anzeige.
 */
export function matchScore(cur, cand) {
  const k = keyRel(cur.key, cand.key), g = bpmGap(cur.bpm, cand.bpm);
  const kq = k ? k.q : cur.key && cand.key ? 0 : 0.4;
  const bq = g == null ? 0.4 : Math.max(0, 1 - Math.abs(g) / 8);
  let eq = 0.5; if (cur.energy != null && cand.energy != null) { const d = cand.energy - cur.energy; eq = d === 0 || d === 1 ? 1 : d === -1 ? 0.7 : Math.abs(d) === 2 ? 0.3 : 0; }
  return { score: Math.round(100 * (0.5 * kq + 0.35 * bq + 0.15 * eq)), key: k, gap: g };
}
