// Bündelt die App mit esbuild zu genau einem Skript: build/app.js. Danach setzt build.py es in src/app.html ein (Schrift, Config, CSP-Hash).
//   node src/bundle.mjs
// Der Analyse-Worker wird zuerst als eigenes Bündel gebaut und als Text in die App gelegt (Modul 'virtual:analysis-worker').
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const common = { bundle: true, format: 'iife', target: 'esnext' /* nichts umschreiben: der Code läuft heute schon so in den Browsern */, charset: 'utf8', legalComments: 'none', minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false, /* Namen bleiben: SMCORE wird per toString() in den Worker gelegt */ write: false, logLevel: 'warning' };

const worker = await esbuild.build({ ...common, entryPoints: ['src/workers/analysis.worker.js'] });
const workerCode = worker.outputFiles[0].text;

const virtualWorker = {
  name: 'virtual-analysis-worker',
  setup(b) {
    b.onResolve({ filter: /^virtual:analysis-worker$/ }, (a) => ({ path: a.path, namespace: 'jailr-virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'jailr-virtual' }, () => ({ contents: 'export default ' + JSON.stringify(workerCode) + ';', loader: 'js' }));
  },
};

const app = await esbuild.build({ ...common, entryPoints: ['src/ui/app.js'], plugins: [virtualWorker] });
const code = app.outputFiles[0].text;
if (/<\/script/i.test(code)) throw new Error('Das Bündel enthält "</script" – das würde die HTML-Datei zerbrechen.');
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/app.js', code);
console.log('bundled build/app.js', Math.round(code.length / 1024), 'KB (Worker', Math.round(workerCode.length / 1024), 'KB)');
