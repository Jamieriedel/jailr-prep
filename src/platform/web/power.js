// @ts-check
// Bildschirm wach halten, solange ein Deck läuft (Screen Wake Lock). Fehlt die Funktion, passiert einfach nichts.
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && 'wakeLock' in navigator) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else if (!on && lock) { await lock.release(); lock = null; }
  } catch (e) { lock = null; }
}
