// SQLCipher 4 (Standardwerte) ent- und verschlüsseln, nur mit WebCrypto (Browser, Worker, Node ≥ 19). Kein DOM, keine Abhängigkeit.
// Eigene Implementierung nach der öffentlichen Formatbeschreibung von SQLCipher (Zetetic, BSD-Lizenz):
//   Seite 4096 Byte, die ersten 16 Byte der Datei sind das Salz (ersetzen auf Seite 1 den Text „SQLite format 3“).
//   Schlüssel = PBKDF2-HMAC-SHA512(Passwort, Salz, 256000, 32 Byte); HMAC-Schlüssel = PBKDF2(Schlüssel, Salz ^ 0x3a, 2, 32 Byte).
//   Jede Seite: AES-256-CBC ohne Padding über [Anfang .. Seite-80], dahinter 16 Byte IV und 64 Byte HMAC-SHA512
//   über (verschlüsselter Teil + IV + Seitennummer als uint32 little-endian).
// Die entschlüsselte Datei ist eine normale SQLite-Datei mit 80 reservierten Bytes pro Seite. In diesen Bytes behalten wir IV
// und HMAC der Vorlage: So ergibt erneutes Verschlüsseln mit denselben IVs wieder exakt die Originaldatei (Prüfung beim Rücklesen).

const PS = 4096, RES = 80, ITER = 256000, HEADER = new TextEncoder().encode('SQLite format 3\0');
const subtle = () => { const s = globalThis.crypto && globalThis.crypto.subtle; if (!s) throw new Error('WebCrypto fehlt'); return s; };

async function keys(pass, salt) {
  const c = subtle();
  const base = await c.importKey('raw', typeof pass === 'string' ? new TextEncoder().encode(pass) : pass, 'PBKDF2', false, ['deriveBits']);
  const raw = new Uint8Array(await c.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations: ITER }, base, 256));
  const hsalt = salt.map((b) => b ^ 0x3a);
  const hbase = await c.importKey('raw', raw, 'PBKDF2', false, ['deriveBits']);
  const hraw = new Uint8Array(await c.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: hsalt, iterations: 2 }, hbase, 256));
  return {
    aes: await c.importKey('raw', raw, 'AES-CBC', false, ['encrypt', 'decrypt']),
    mac: await c.importKey('raw', hraw, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']),
  };
}

// WebCrypto kennt AES-CBC nur mit PKCS#7-Padding. Ohne Padding entschlüsseln: einen Block anhängen, der zu einem vollen
// Padding-Block entschlüsselt (E(0x10… XOR letzter Block)), dann schneidet WebCrypto ihn selbst wieder ab.
async function cbcDecrypt(key, iv, data) {
  const c = subtle(), last = data.subarray(data.length - 16);
  const pad = new Uint8Array(await c.encrypt({ name: 'AES-CBC', iv: last }, key, new Uint8Array(16).fill(16))).subarray(0, 16);
  const all = new Uint8Array(data.length + 16); all.set(data); all.set(pad, data.length);
  return new Uint8Array(await c.decrypt({ name: 'AES-CBC', iv }, key, all));
}
async function cbcEncrypt(key, iv, data) {
  return new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv }, key, data)).subarray(0, data.length);
}
async function hmac(key, body, pgno) {
  const m = new Uint8Array(body.length + 4); m.set(body); new DataView(m.buffer).setUint32(body.length, pgno, true);
  return new Uint8Array(await subtle().sign('HMAC', key, m));
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Sieht die Datei wie eine verschlüsselte SQLCipher-Datei aus (kein Klartext-Kopf, ganze Seiten)? */
export const isEncrypted = (buf) => { const u = new Uint8Array(buf); return u.length >= PS && u.length % PS === 0 && !eq(u.subarray(0, 16), HEADER); };

/**
 * Entschlüsselt eine SQLCipher-4-Datei.
 * @param {ArrayBuffer|Uint8Array} buf
 * @param {string} pass  Passwort
 * @returns {Promise<Uint8Array>} SQLite-Datei (Klartext, 80 reservierte Bytes pro Seite mit IV und HMAC der Vorlage)
 * Wirft „Schlüssel passt nicht“, wenn die Prüfsumme der ersten Seite nicht stimmt, und „Seite n beschädigt“ bei späteren Seiten.
 */
export async function decrypt(buf, pass) {
  const u = new Uint8Array(buf);
  if (!u.length || u.length % PS) throw new Error('Keine SQLCipher-Datei (Größe)');
  const k = await keys(pass, u.slice(0, 16)), out = new Uint8Array(u.length), n = u.length / PS;
  const one = async (p) => {
    const pg = u.subarray(p * PS, (p + 1) * PS), s = p ? 0 : 16;
    const mac = await hmac(k.mac, pg.subarray(s, PS - 64), p + 1);
    if (!eq(mac, pg.subarray(PS - 64))) throw new Error(p ? `Seite ${p + 1} beschädigt` : 'Schlüssel passt nicht');
    out.set(await cbcDecrypt(k.aes, pg.slice(PS - RES, PS - RES + 16), pg.subarray(s, PS - RES)), p * PS + s);
    out.set(pg.subarray(PS - RES), p * PS + PS - RES);
  };
  await one(0);
  for (let p = 1; p < n; p += 64) { const a = []; for (let q = p; q < Math.min(n, p + 64); q++) a.push(one(q)); await Promise.all(a); }
  out.set(HEADER, 0);
  if (new DataView(out.buffer).getUint16(16) !== PS || out[20] !== RES) throw new Error('Unerwartetes Seitenformat');
  return out;
}

/**
 * Verschlüsselt eine SQLite-Datei (Seite 4096, 80 reservierte Bytes) als SQLCipher 4.
 * IV jeder Seite: die ersten 16 der reservierten Bytes, wenn `keepIv` und sie nicht leer sind (Vorlage), sonst neu und zufällig.
 * @param {Uint8Array} plain
 * @param {string} pass
 * @param {Uint8Array} salt  16 Byte (beim Ändern einer Datei: deren Salz)
 */
export async function encrypt(plain, pass, salt, { keepIv = true } = {}) {
  const u = new Uint8Array(plain);
  if (!u.length || u.length % PS || new DataView(u.buffer, u.byteOffset).getUint16(16) !== PS || u[20] !== RES) throw new Error('SQLite-Datei braucht Seiten zu 4096 Byte mit 80 reservierten Bytes');
  if (!salt || salt.length !== 16) throw new Error('Salz fehlt');
  const k = await keys(pass, salt), out = new Uint8Array(u.length), n = u.length / PS;
  const one = async (p) => {
    const pg = u.subarray(p * PS, (p + 1) * PS), s = p ? 0 : 16;
    let iv = pg.slice(PS - RES, PS - RES + 16);
    if (!keepIv || iv.every((b) => !b)) iv = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const o = out.subarray(p * PS, (p + 1) * PS);
    o.set(await cbcEncrypt(k.aes, iv, pg.subarray(s, PS - RES)), s); o.set(iv, PS - RES);
    o.set(await hmac(k.mac, o.subarray(s, PS - 64), p + 1), PS - 64);
  };
  for (let p = 0; p < n; p += 64) { const a = []; for (let q = p; q < Math.min(n, p + 64); q++) a.push(one(q)); await Promise.all(a); }
  out.set(salt, 0);
  return out;
}
