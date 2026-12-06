// Test-Attrappe für den Ordnerzugriff von Chrome (File System Access API).
// Die App bekommt echte Funktionen showDirectoryPicker/showSaveFilePicker, dahinter liegt ein Temp-Ordner auf der Platte.
// So laufen die Schreibwege (feste XML-Datei, Serato-Cues in MP3, Active Loops) wie in Chrome, und der Test prüft danach die Bytes.
// Nur für Tests. Die App selbst weiß davon nichts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Legt einen leeren Temp-Ordner an und kopiert optional Fixtures hinein. */
export function sandbox(copies = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jailr-fs-'));
  for (const [to, from] of Object.entries(copies)) fs.cpSync(from, path.join(root, to), { recursive: true });
  return root;
}

/**
 * Installiert die Attrappe auf der Seite (vor openApp aufrufen, openApp(page, { pickers: true })).
 * Rückgabe: pick(kind, rel) stellt die nächste Auswahl im Dialog ein (kind 'dir' oder 'save', rel relativ zum Sandbox-Ordner),
 * picks zeigt, welche Dialoge die App geöffnet hat.
 */
export async function installFakeFs(page, root) {
  const queue = [], picks = [];
  const abs = (p) => {
    const a = path.resolve(root, p);
    if (a !== root && !a.startsWith(root + path.sep)) throw new Error('Pfad außerhalb der Sandbox: ' + p);
    return a;
  };
  await page.exposeBinding('__jfs', async (_src, op, p, data) => {
    switch (op) {
      case 'pick': {
        picks.push({ kind: p, opt: data });
        const i = queue.findIndex((q) => q.kind === p);
        if (i < 0) return null; // wie „Abbrechen“ im Dialog
        const [q] = queue.splice(i, 1);
        return { path: q.rel, name: path.basename(abs(q.rel)) };
      }
      case 'stat': { try { return fs.statSync(abs(p)).isDirectory() ? 'directory' : 'file'; } catch { return null; } }
      case 'list': return fs.readdirSync(abs(p), { withFileTypes: true }).map((d) => [d.name, d.isDirectory() ? 'directory' : 'file']);
      case 'read': { const a = abs(p); return { b64: fs.readFileSync(a).toString('base64'), mtime: fs.statSync(a).mtimeMs }; }
      case 'write': { const a = abs(p); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, Buffer.from(data, 'base64')); return true; }
      case 'mkdir': fs.mkdirSync(abs(p), { recursive: true }); return true;
      default: throw new Error('unbekannt: ' + op);
    }
  });
  await page.addInitScript(() => {
    const call = (...a) => window.__jfs(...a);
    const err = (name, msg) => new DOMException(msg, name);
    const join = (a, b) => (a ? a + '/' + b : b);
    const b64 = {
      dec(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; },
      enc(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); },
    };
    class Handle {
      constructor(kind, p, name) { this.kind = kind; this._p = p; this.name = name; }
      async isSameEntry(o) { return !!o && o.kind === this.kind && o._p === this._p; }
      async queryPermission() { return 'granted'; }
      async requestPermission() { return 'granted'; }
    }
    class FileHandle extends Handle {
      constructor(p, name) { super('file', p, name); }
      async getFile() {
        if ((await call('stat', this._p)) !== 'file') throw err('NotFoundError', 'Datei fehlt: ' + this._p);
        const r = await call('read', this._p);
        return new File([b64.dec(r.b64)], this.name, { lastModified: r.mtime });
      }
      async createWritable() {
        const parts = [], p = this._p;
        return {
          async write(d) {
            if (d && typeof d === 'object' && 'type' in d && d.type === 'write') d = d.data;
            if (typeof d === 'string') parts.push(new TextEncoder().encode(d));
            else if (d instanceof Blob) parts.push(new Uint8Array(await d.arrayBuffer()));
            else if (d instanceof ArrayBuffer) parts.push(new Uint8Array(d.slice(0)));
            else if (ArrayBuffer.isView(d)) parts.push(new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)));
            else throw new TypeError('write: unbekannter Typ');
          },
          async close() {
            const n = parts.reduce((a, b) => a + b.length, 0), all = new Uint8Array(n); let o = 0;
            for (const x of parts) { all.set(x, o); o += x.length; }
            await call('write', p, b64.enc(all));
          },
          async abort() { parts.length = 0; },
        };
      }
    }
    class DirHandle extends Handle {
      constructor(p, name) { super('directory', p, name); }
      async *entries() { for (const [n, k] of await call('list', this._p)) yield [n, k === 'directory' ? new DirHandle(join(this._p, n), n) : new FileHandle(join(this._p, n), n)]; }
      async *values() { for await (const [, h] of this.entries()) yield h; }
      async *keys() { for await (const [n] of this.entries()) yield n; }
      [Symbol.asyncIterator]() { return this.entries(); }
      async getFileHandle(n, o = {}) {
        const p = join(this._p, n), k = await call('stat', p);
        if (k === 'directory') throw err('TypeMismatchError', n + ' ist ein Ordner');
        if (!k && !o.create) throw err('NotFoundError', 'Datei fehlt: ' + p);
        if (!k) await call('write', p, '');
        return new FileHandle(p, n);
      }
      async getDirectoryHandle(n, o = {}) {
        const p = join(this._p, n), k = await call('stat', p);
        if (k === 'file') throw err('TypeMismatchError', n + ' ist eine Datei');
        if (!k && !o.create) throw err('NotFoundError', 'Ordner fehlt: ' + p);
        if (!k) await call('mkdir', p);
        return new DirHandle(p, n);
      }
      async resolve(h) {
        if (!h || !(h._p === this._p || h._p.startsWith(this._p ? this._p + '/' : ''))) return null;
        return h._p === this._p ? [] : h._p.slice(this._p ? this._p.length + 1 : 0).split('/');
      }
    }
    const pick = async (kind, opt) => {
      const r = await call('pick', kind, opt ? JSON.parse(JSON.stringify({ id: opt.id, mode: opt.mode, suggestedName: opt.suggestedName })) : null);
      if (!r) throw err('AbortError', 'Abgebrochen');
      return r;
    };
    window.showDirectoryPicker = async (opt) => { const r = await pick('dir', opt); return new DirHandle(r.path, r.name); };
    window.showSaveFilePicker = async (opt) => { const r = await pick('save', opt); return new FileHandle(r.path, r.name); };
    window.__JFS_ACTIVE = true;
  });
  return {
    root,
    picks,
    /** nächster Dialog: Ordner (kind 'dir') oder Speichern-unter (kind 'save'), Pfad relativ zur Sandbox */
    pick(kind, rel) { queue.push({ kind, rel }); },
    file: (rel) => path.join(root, rel),
    read: (rel) => fs.readFileSync(path.join(root, rel)),
    exists: (rel) => fs.existsSync(path.join(root, rel)),
  };
}
