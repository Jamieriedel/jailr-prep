// Repository-Schnittstelle für die lokale Datenhaltung (ADR-004). Die App weiß nicht, welche Datenbank darunter liegt.
// Heute: IndexedDB im Browser (src/platform/web/storage.js). Später ggf. SQLite (WASM oder nativ in der iPad-Hülle) mit derselben Schnittstelle.
//
// Vertrag (jede Umsetzung hält sich genau daran, geprüft in tests/unit/store.test.mjs):
//   all(store)            → Promise<Map<key, value>>   alle Einträge eines Bereichs; Bereich unbekannt oder Speicher weg → leere Map
//   get(store, key)       → Promise<value|null>         fehlt → null
//   put(store, key, value)→ Promise<void>               value null/undefined löscht den Eintrag
//   Werte sind Kopien (structured clone): Änderungen am gelesenen Objekt ändern den Speicher nicht.
//   Fehler im Speicher werfen nicht, die App läuft dann ohne Speicher weiter (wie bisher).

/** Die Bereiche der App: Analysen, eigene Eingaben pro Track, Datei-/Ordnerzugriffe, Sets. */
export const STORES = ['analysis', 'manual', 'handles', 'sets'];

/** Umsetzung im Arbeitsspeicher, für Tests, Node und als Rückfall ohne Datenbank. */
export function memoryStore(stores = STORES) {
  const data = new Map(stores.map((s) => [s, new Map()]));
  const copy = (v) => (v == null ? v : structuredClone(v));
  return {
    kind: 'memory',
    async all(st) { const m = data.get(st); return new Map([...(m || [])].map(([k, v]) => [k, copy(v)])); },
    async get(st, k) { const m = data.get(st); return m && m.has(k) ? copy(m.get(k)) : null; },
    async put(st, k, v) { const m = data.get(st); if (!m) return; if (v == null) m.delete(k); else m.set(k, copy(v)); },
  };
}

/** Hängt Beobachter an einen Speicher (z. B. „geändert, beim nächsten Abgleich mitschicken“). Der Speicher selbst bleibt unverändert. */
export function withHooks(store, { onPut } = {}) {
  return { ...store, kind: store.kind, all: (st) => store.all(st), get: (st, k) => store.get(st, k), async put(st, k, v) { if (onPut) onPut(st, k, v); return store.put(st, k, v); } };
}
