# Contributing

## First contribution: test a Device backup

The [Device browser test](scripts/test-device.js) saves water offline and imports daily measurements. A useful next test would check that a backup restores the original water entry. Check open pull requests for overlapping work before starting.

1. Use Node 24. Run `npm ci`, then `npm run build:device`. Run `node scripts/test-device.js` with Playwright Chromium installed, or set `CHROMIUM` to your Chrome or Chromium executable.
2. After the existing 750 ml entry survives a reload, capture the download from **Settings → Export active records (.json)**. Use only the synthetic log.
3. Open the same local URL in a second, empty browser context. Use **Import & share → Choose JSON file** to import the download. Reload and assert that **750 ml** appears once in the daily log. Leave the first context intact for the remaining checks.
4. Rerun the test. In your pull request, describe what the new assertion catches and which browser you used. Keep exports and screenshots out of the commit.

## Local development

Use Node 24. Run npm ci, npm run build and DB_PATH=:memory: npm start, then npm test in a second terminal. Set DEMO=true when starting the temporary server to run node scratch/check.mjs with Linux Chromium. Never test against a personal database.

The React dashboard is in main.jsx and style.css. server.js defines the event store, tool schemas and routes. oauth.js handles consent and token exchange. brief.js shares the same summary logic between the browser and MCP. The original landscape can be regenerated with Python, Pillow and NumPy using scratch/art.py.

Keep changes small and add integration coverage. Check phone and desktop layouts for UI changes. Use synthetic data and redact tokens, email addresses, exports, cookies and health records before sharing screenshots or logs.

Run `npm run build:device` for the static web app. Only publish `dist-device/`. Test under the repository URL prefix with `CHROMIUM=/usr/bin/chromium node scripts/test-device.js` or install Playwright Chromium and omit CHROMIUM. Set DEVICE_URL to test a deployment. This test uses a temporary browser profile and synthetic data.

The hosted Sync edition builds with `node sync/build.js`. Run `node --test sync/test.js` for the SQLite-backed D1 adapter and MCP client checks. Its identity boundary requires the Sites gateway. Publishing GitHub Pages updates only the device app.
