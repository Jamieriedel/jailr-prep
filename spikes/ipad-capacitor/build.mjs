// Baut www/spike.js aus src/spike.js und dem WAVR-Kern (esbuild aus dem Hauptprojekt).
// Ohne installiertes @capacitor/core (Rauchtest am Desktop) kommt ein kleiner Ersatz rein, der window.Capacitor nimmt.
// SPIKE_AUTO=1: die Seite läuft beim Start von selbst durch (Simulator in der CI).
import { build } from 'esbuild';
import fs from 'node:fs';

const hasCap = fs.existsSync(new URL('./node_modules/@capacitor/core/package.json', import.meta.url));
const capStub = {
  name: 'capacitor-ersatz',
  setup(b) {
    b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'core', namespace: 'capacitor-ersatz' }));
    b.onLoad({ filter: /.*/, namespace: 'capacitor-ersatz' }, () => ({ contents: 'export const registerPlugin = (n) => window.Capacitor && (window.Capacitor.Plugins?.[n] || window.Capacitor.registerPlugin?.(n));' }));
  },
};
await build({
  entryPoints: [new URL('./src/spike.js', import.meta.url).pathname], bundle: true, format: 'esm', target: 'safari16',
  outfile: new URL('./www/spike.js', import.meta.url).pathname, logLevel: 'info',
  define: { __SPIKE_AUTO__: process.env.SPIKE_AUTO ? 'true' : 'false' },
  plugins: hasCap ? [] : [capStub],
});
