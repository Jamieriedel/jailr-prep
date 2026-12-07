// Bündelt die App mit esbuild zu genau einem Skript: build/app.js. Danach setzt build.py es in src/app.html ein (Schrift, Config, CSP-Hash).
//   node src/bundle.mjs
// Die Worker (Analyse, Set Master) werden zuerst als eigene Bündel gebaut und als Text in die App gelegt (Module 'virtual:analysis-worker', 'virtual:master-worker').
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const common = { bundle: true, format: 'iife', target: 'esnext' /* nichts umschreiben: der Code läuft heute schon so in den Browsern */, charset: 'utf8', legalComments: 'none', minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false, /* Namen bleiben lesbar (Fehlermeldungen, Fehlersuche im Bündel) */ write: false, logLevel: 'warning' };

const WORKERS = { 'analysis-worker': 'src/workers/analysis.worker.js', 'master-worker': 'src/workers/master.worker.js', 'deck-worklet': 'src/workers/deck.worklet.js' };
const workerCode = {};
for (const [name, entry] of Object.entries(WORKERS)) workerCode[name] = (await esbuild.build({ ...common, entryPoints: [entry] })).outputFiles[0].text;

const virtualWorker = {
  name: 'virtual-workers',
  setup(b) {
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path.slice(8), namespace: 'jailr-virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'jailr-virtual' }, (a) => {
      if (!(a.path in workerCode)) throw new Error('Unbekannter Worker: ' + a.path);
      return { contents: 'export default ' + JSON.stringify(workerCode[a.path]) + ';', loader: 'js' };
    });
  },
};

const app = await esbuild.build({ ...common, entryPoints: ['src/ui/app.js'], plugins: [virtualWorker] });
const code = app.outputFiles[0].text;
if (/<\/script/i.test(code)) throw new Error('Das Bündel enthält "</script" – das würde die HTML-Datei zerbrechen.');
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/app.js', code);
console.log('bundled build/app.js', Math.round(code.length / 1024), 'KB (Worker:', Object.entries(workerCode).map(([k, v]) => `${k} ${Math.round(v.length / 1024)} KB`).join(', ') + ')');
