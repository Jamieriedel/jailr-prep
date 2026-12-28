// @ts-check
// Dateizugriff im Browser: Ordner wählen und durchgehen (Chrome/Edge am Desktop), Speichern unter, Download für alle anderen.

/** Gibt es den Ordner-Dialog überhaupt (Chrome/Edge, auch Android)? */
export const hasDirectoryPicker = () => typeof window.showDirectoryPicker === 'function';
/** Ordnerzugriff, so wie die App ihn nutzt: nur am Rechner, nicht auf Touch-Geräten. */
export const canPickDirectory = () => hasDirectoryPicker() && !matchMedia('(pointer:coarse)').matches;
/** „Speichern unter“ mit Handle, das man sich merken und wieder beschreiben kann. */
export const canSaveFile = () => typeof window.showSaveFilePicker === 'function';

/** Ordner-Dialog. Abbrechen wirft einen Fehler mit name 'AbortError'. */
export const pickDirectory = (opt) => window.showDirectoryPicker(opt);
/** Speichern-unter-Dialog. Abbrechen wirft einen Fehler mit name 'AbortError'. */
export const pickSaveFile = (opt) => window.showSaveFilePicker(opt);

/** Hat die App schon Zugriff (ohne zu fragen)? */
export async function hasPermission(h, mode = 'read') { return (await h.queryPermission({ mode })) === 'granted'; }
/** Zugriff prüfen und, falls nötig, nachfragen. Wirft, wenn der Ordner nicht erreichbar ist. */
export async function ensurePermission(h, mode = 'read') {
  let p = await h.queryPermission({ mode });
  if (p !== 'granted') p = await h.requestPermission({ mode });
  return p === 'granted';
}

/** Zum Schreiben am Stück öffnen (z. B. große WAV-Datei in Teilen). */
export const openWritable = (fh) => fh.createWritable();
/** Datei komplett ersetzen. */
export async function writeFile(fh, data) { const w = await fh.createWritable(); await w.write(data); await w.close(); }

/** Unterordner ohne Rücksicht auf Groß-/Kleinschreibung finden (Sticks von Windows und Mac). */
export async function childDir(h, name) { for await (const [n, c] of h.entries()) if (c.kind === 'directory' && n.toLowerCase() === name.toLowerCase()) return c; return null; }
/** Ordner und Dateiname zu einem relativen Pfad, auf Wunsch mit Anlegen der Ordner. */
export async function dirHandleFor(root, rel, create) {
  let d = root; const parts = rel.split('/').filter(Boolean), name = parts.pop();
  for (const p of parts) d = await d.getDirectoryHandle(p, { create });
  return { d, name };
}
export async function writeFileAt(root, rel, data) { const { d, name } = await dirHandleFor(root, rel, true); await writeFile(await d.getFileHandle(name, { create: true }), data); }
export async function readFileAt(root, rel) { const { d, name } = await dirHandleFor(root, rel, false); return (await d.getFileHandle(name)).getFile(); }

/**
 * Ordner rekursiv durchgehen und passende Dateien lesen (12 gleichzeitig). Versteckte Einträge werden übersprungen.
 * @param {any} h Ordner  @param {string} path Präfix für f._rel  @param {(p:string)=>boolean} want  @param {(n:number,total:number)=>void} [onN]
 */
export async function walkDir(h, path, want, onN) {
  const out = [], jobs = [];
  const rec = async (d, p, depth) => { if (depth > 12) return; const fs = []; try { for await (const [n, c] of d.entries()) { if (n.startsWith('.')) continue; if (c.kind === 'directory') fs.push(rec(c, p + n + '/', depth + 1)); else if (want(p + n)) jobs.push([c, p + n]); } } catch (e) {} await Promise.all(fs); };
  await rec(h, path, 0); let i = 0;
  const work = async () => { while (i < jobs.length) { const [c, p] = jobs[i++]; try { const f = await c.getFile(); f._rel = p; out.push(f); } catch (e) {} if (out.length % 100 === 0 && onN) onN(out.length, jobs.length); } };
  await Promise.all(Array.from({ length: 12 }, work)); return out;
}

/** Download über einen Link (alle Browser, auch Safari am iPad). */
export function download(name, data, type) {
  const b = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(b), a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none'; document.body.append(a); a.click(); a.remove();
  /* Blob-URL erst spät freigeben: Chrome liest die Datei teils erst nach Speichern-Dialog/Sicherheitsprüfung – sonst "Fehlgeschlagen" */
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}
