// Erzeugt die synthetischen Fixtures (nur wenn sich etwas geändert hat). Den Build macht der Webserver in playwright.config.js.
import { execFileSync } from 'node:child_process';

export default function globalSetup() {
  execFileSync(process.execPath, ['tests/fixtures/make-fixtures.mjs'], { stdio: 'inherit' });
}
