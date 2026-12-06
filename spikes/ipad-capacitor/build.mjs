// Baut www/spike.js aus src/spike.js und dem JAILR-Kern (esbuild aus dem Hauptprojekt).
import { build } from 'esbuild';
await build({ entryPoints: [new URL('./src/spike.js', import.meta.url).pathname], bundle: true, format: 'esm', target: 'safari16', outfile: new URL('./www/spike.js', import.meta.url).pathname, logLevel: 'info' });
