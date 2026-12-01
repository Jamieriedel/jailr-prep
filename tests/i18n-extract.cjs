// Zieht deutsche Textstücke aus dem App-Skript (String- und Template-Literale), normalisiert wie L() (Zahlen → {N}, „…“ → {Q}).
// node tests/i18n-extract.cjs dist/index.html > kandidaten.json
const fs = require('fs'), acorn = require(process.env.ACORN || 'acorn'), walk = require(process.env.ACORN_WALK || 'acorn-walk');
const html = fs.readFileSync(process.argv[2], 'utf8'), js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const end = js.indexOf('/* ANALYSIS-END */');
const ast = acorn.parse(js, { ecmaVersion: 'latest', sourceType: 'script' });
const out = new Set(), skipObj = new Set(['__I18N_EN__']);
const norm = s => s.replace(/„[^“]*“/g, '{Q}').replace(/[+\-−]?\d+(?:[.,]\d+)?/g, '{N}');
function add(raw) {
  for (let f of raw.split(/<[^>]*>/)) {
    f = f.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
    if (!f || !/\p{L}{3}/u.test(f) || /^[\w.#\-\[\]=:'"()>*, ]+$/.test(f) && !/\s/.test(f) && !/[äöüßÄÖÜ]/.test(f)) continue;
    if (/^(var\(|rgba|#|[\d.]+px|M\d|translate|data:|https?:|\.|\/|[a-z]+\(|[a-z]+-[a-z]+$)/.test(f)) continue;
    if (/[{};]\s*$/.test(f) && /:/.test(f)) continue; // css
    if (!/[a-zäöüß]{2}/i.test(f)) continue;
    out.add(norm(f.replace(/\{X\}/g, '{N}')));
  }
}
walk.full(ast, n => {
  if (n.start > js.length) return;
  if (n.type === 'Literal' && typeof n.value === 'string') add(n.value);
  else if (n.type === 'TemplateLiteral') add(n.quasis.map(q => q.value.cooked).join('{X}'));
});
const words = /\b(der|die|das|und|nicht|ist|mit|auf|für|ein|eine|wird|werden|oder|zu|im|den|dem|von|bei|nach|aus|nur|noch|kein|keine|du|dein|deine|hier|wie|bitte|Takt|Track|Tracks|Datei|Fehler|Stick|Cues?|Loop|Set|Playlist|BPM)\b|[äöüßÄÖÜ]/i;
const res = [...out].filter(x => words.test(x) || /^[A-ZÄÖÜ][a-zäöüß]+( [a-zäöüß]+)*$/.test(x)).sort();
console.log(JSON.stringify(res, null, 0).replace(/","/g, '",\n"'));
