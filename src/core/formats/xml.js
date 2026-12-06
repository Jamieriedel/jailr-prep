// Kleiner, strenger XML-Parser und -Schreiber für rekordbox-XML. Kein DOM, läuft in Browser, Worker und Node.
// Kann: Elemente, Attribute, Text, CDATA, Kommentare, Processing Instructions, die fünf Standard-Entities und &#…;.
// Kann absichtlich nicht: DOCTYPE und eigene Entities (Schutz vor Entity-Bomben und externen Verweisen).

/**
 * @typedef {Object} XmlEl
 * @property {string} name
 * @property {[string,string][]} attrs  in Dateireihenfolge
 * @property {(XmlEl|{text:string})[]} children  Leerraum zwischen Elementen wird weggelassen
 */

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const NAME = /[A-Za-z_:][-A-Za-z0-9_:.]*/y;

export class XmlError extends Error {
  constructor(msg, pos, src) {
    const line = src ? src.slice(0, pos).split('\n').length : 0;
    super(`${msg}${line ? ` (Zeile ${line})` : ''}`);
    this.pos = pos;
  }
}

function decode(s, pos, src) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&([^;&\s]{1,10});/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) throw new XmlError('Ungültiges Zeichen ' + m, pos, src);
      return String.fromCodePoint(cp);
    }
    if (!(e in ENT)) throw new XmlError('Unbekannte Entity ' + m, pos, src);
    return ENT[e];
  });
}

/** Liest XML-Text. Rückgabe: Wurzelelement. Wirft XmlError bei kaputtem oder unsicherem XML. */
export function parseXml(src) {
  if (typeof src !== 'string') throw new XmlError('Kein Text');
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = src.length, stack = [], ws = /\s*/y;
  let root = null;
  const skipWs = () => { ws.lastIndex = i; ws.exec(src); i = ws.lastIndex; };
  const name = () => { NAME.lastIndex = i; const m = NAME.exec(src); if (!m) throw new XmlError('Name erwartet', i, src); i = NAME.lastIndex; return m[0]; };
  const until = (end, what) => { const j = src.indexOf(end, i); if (j < 0) throw new XmlError(what + ' nicht geschlossen', i, src); const s = src.slice(i, j); i = j + end.length; return s; };
  while (i < n) {
    const lt = src.indexOf('<', i);
    const text = src.slice(i, lt < 0 ? n : lt);
    if (text.trim()) {
      if (!stack.length) throw new XmlError('Text außerhalb des Wurzelelements', i, src);
      stack[stack.length - 1].children.push({ text: decode(text, i, src) });
    }
    if (lt < 0) break;
    i = lt;
    if (src.startsWith('<!--', i)) { i += 4; until('-->', 'Kommentar'); continue; }
    if (src.startsWith('<![CDATA[', i)) {
      i += 9; const t = until(']]>', 'CDATA');
      if (!stack.length) throw new XmlError('CDATA außerhalb des Wurzelelements', i, src);
      stack[stack.length - 1].children.push({ text: t }); continue;
    }
    if (src.startsWith('<?', i)) { i += 2; until('?>', 'Processing Instruction'); continue; }
    if (src.startsWith('<!', i)) throw new XmlError('DOCTYPE und ENTITY werden aus Sicherheitsgründen nicht gelesen', i, src);
    if (src.startsWith('</', i)) {
      i += 2; const nm = name(); skipWs();
      if (src[i] !== '>') throw new XmlError('> erwartet', i, src);
      i++;
      const top = stack.pop();
      if (!top || top.name !== nm) throw new XmlError(`</${nm}> passt nicht zu <${top ? top.name : ''}>`, i, src);
      continue;
    }
    i++;
    const el = { name: name(), attrs: [], children: [] }, seen = new Set();
    for (;;) {
      const before = i; skipWs();
      if (src[i] === '>' || src.startsWith('/>', i)) break;
      if (i === before) throw new XmlError('Leerzeichen vor Attribut erwartet', i, src);
      const an = name(); skipWs();
      if (src[i] !== '=') throw new XmlError('= erwartet nach ' + an, i, src);
      i++; skipWs();
      const q = src[i];
      if (q !== '"' && q !== "'") throw new XmlError('Anführungszeichen erwartet bei ' + an, i, src);
      i++; const at = i, raw = until(q, 'Attribut ' + an);
      if (raw.indexOf('<') >= 0) throw new XmlError('< in Attribut ' + an, at, src);
      if (seen.has(an)) throw new XmlError('Attribut doppelt: ' + an, at, src);
      seen.add(an);
      // Zeilenumbrüche und Tabs in Attributen werden laut XML-Norm zu Leerzeichen
      el.attrs.push([an, decode(raw.replace(/\r\n|[\r\n\t]/g, ' '), at, src)]);
    }
    const selfClose = src[i] === '/';
    i += selfClose ? 2 : 1;
    if (stack.length) stack[stack.length - 1].children.push(el);
    else if (root) throw new XmlError('Zweites Wurzelelement', i, src);
    else root = el;
    if (!selfClose) stack.push(el);
  }
  if (stack.length) throw new XmlError(`<${stack[stack.length - 1].name}> nicht geschlossen`, n, src);
  if (!root) throw new XmlError('Leere Datei');
  return root;
}

/** Wert eines Attributs oder null. */
export const attr = (el, k) => { for (const a of el.attrs) if (a[0] === k) return a[1]; return null; };
/** Kindelemente, optional nur mit diesem Namen. */
export const kids = (el, name) => el.children.filter((c) => c.name && (!name || c.name === name));

export const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  .replace(/\r/g, '&#13;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Schreibt ein Element mit Einrückung (2 Leerzeichen, LF), mit XML-Kopf. depth: Einrückung des Elements selbst (für Teilbäume). */
export function writeXml(root, { decl = true, depth = 0 } = {}) {
  const out = [];
  const w = (el, d) => {
    const pad = '  '.repeat(d);
    const a = el.attrs.map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('');
    if (!el.children.length) { out.push(`${pad}<${el.name}${a}/>`); return; }
    if (el.children.every((c) => 'text' in c)) { out.push(`${pad}<${el.name}${a}>${el.children.map((c) => escText(c.text)).join('')}</${el.name}>`); return; }
    out.push(`${pad}<${el.name}${a}>`);
    for (const c of el.children) if ('text' in c) out.push(pad + '  ' + escText(c.text)); else w(c, d + 1);
    out.push(`${pad}</${el.name}>`);
  };
  w(root, depth);
  return (decl ? '<?xml version="1.0" encoding="UTF-8"?>\n\n' : '') + out.join('\n').slice(depth * 2) + (depth ? '' : '\n');
}

/** Neues Element. attrs als Objekt oder Liste von Paaren. Leere Werte (null/undefined) werden weggelassen. */
export function el(name, attrs = [], children = []) {
  const list = Array.isArray(attrs) ? attrs : Object.entries(attrs);
  return { name, attrs: list.filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]), children };
}
