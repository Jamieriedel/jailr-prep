// E2E-Tests gegen den gebauten Stand (dist/index.html), so wie Jamie die App benutzt.
// Der Webserver baut vorher dist/, globalSetup erzeugt die Fixtures. JAILR_SKIP_BUILD=1 testet einen schon gebauten dist/.
import { defineConfig, devices } from '@playwright/test';

// Ohne UTF-8-Locale (z. B. in manchen Linux-Containern) kann Chromium Dateien mit Umlauten im Namen nicht lesen.
if (!/utf-?8/i.test(process.env.LC_ALL || process.env.LANG || '')) process.env.LC_ALL = process.env.LANG = 'C.UTF-8';

const PORT = Number(process.env.JAILR_PORT || 8765);

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // die Analyse nutzt selbst alle Kerne
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']], // in CI zusätzlich ein Bericht zum Herunterladen
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: 'off',
    actionTimeout: 20_000,
    acceptDownloads: true,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: `${process.env.JAILR_SKIP_BUILD ? '' : 'python3 src/build.py && '}python3 -m http.server ${PORT} --bind 127.0.0.1 -d dist`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: false, // immer frisch bauen, sonst testet man einen alten Stand
    stdout: 'ignore',
    stderr: 'ignore',
  },
});
