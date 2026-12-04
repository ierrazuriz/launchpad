# Launchpad TV

Monitor de mercados estilo Launchpad con datos gratuitos (TradingView, Yahoo Finance, Google News).

- `index.html` – la página (GitHub Pages).
- `worker.js` – Cloudflare Worker que consulta los datos cuando la página está en GitHub Pages.
- `server.py` + `abrir_launchpad.bat` – alternativa local, sin Cloudflare.

Para cambiar instrumentos, edita el bloque `SETS` en `index.html` (símbolos TradingView `EXCHANGE:TICKER`).
