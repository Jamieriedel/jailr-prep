// @ts-check
// IndexedDB-Umsetzung der Repository-Schnittstelle aus src/core/library/store.js (ADR-004).
// Datenbank 'jailr-prep', Version 3, Bereiche analysis, manual, handles, sets – unverändert gegenüber v4.0.
import { STORES } from '../../core/library/store.js';

/**
 * Öffnet die Datenbank erst beim ersten Zugriff. Ohne IndexedDB (privates Fenster, gesperrt) liefert sie leere Ergebnisse, wie bisher.
 * @param {{name?:string, version?:number, stores?:string[], onBlocked?:()=>void}} [o]
 */
export function openStore({ name = 'jailr-prep', version = 3, stores = STORES, onBlocked = () => {} } = {}) {
  /** @type {IDBDatabase|null|undefined} */ let db;
  /** @returns {Promise<IDBDatabase|null>} */
  const open = () => {
    if (db !== undefined) return Promise.resolve(db);
    return new Promise((res) => {
      try {
        const r = indexedDB.open(name, version);
        r.onupgradeneeded = () => { for (const n of stores) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
        r.onsuccess = () => { db = r.result; db.onversionchange = () => { db?.close(); db = undefined; }; res(db); };
        r.onblocked = onBlocked;
        r.onerror = () => { db = null; res(null); };
      } catch (e) { db = null; res(null); }
    });
  };
  return {
    kind: 'indexeddb',
    /** @param {string} st */
    async all(st) {
      const d = await open(), m = new Map(); if (!d) return m;
      return new Promise((res) => {
        try { const q = d.transaction(st).objectStore(st).openCursor(); q.onsuccess = () => { const c = q.result; if (c) { m.set(c.key, c.value); c.continue(); } else res(m); }; q.onerror = () => res(m); } catch (e) { res(m); }
      });
    },
    /** @param {string} st @param {IDBValidKey} k */
    async get(st, k) {
      const d = await open(); if (!d) return null;
      return new Promise((res) => { try { const q = d.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); } catch (e) { res(null); } });
    },
    /** @param {string} st @param {IDBValidKey} k @param {any} v */
    async put(st, k, v) {
      const d = await open(); if (!d) return;
      return new Promise((res) => {
        try { const tx = d.transaction(st, 'readwrite'); if (v == null) tx.objectStore(st).delete(k); else tx.objectStore(st).put(v, k); tx.oncomplete = () => res(undefined); tx.onerror = () => res(undefined); } catch (e) { res(undefined); }
      });
    },
  };
}
