# Contributing

Use Node 24. Run npm ci, npm run build and DB_PATH=:memory: npm start, then npm test in a second terminal. Set DEMO=true when starting the temporary server to run node scratch/check.mjs with Linux Chromium. Never test against a personal database.

The React dashboard is in main.jsx and style.css. server.js defines the event store, tool schemas and routes. oauth.js handles consent and token exchange. brief.js shares the same summary logic between the browser and MCP. The original landscape can be regenerated with Python, Pillow and NumPy using scratch/art.py.

Keep changes small and add integration coverage. Check phone and desktop layouts for UI changes. Use synthetic data and redact tokens, email addresses, exports, cookies and health records before sharing screenshots or logs.
