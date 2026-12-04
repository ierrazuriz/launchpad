// Launchpad TV - Cloudflare Worker (reemplaza a server.py en la nube)
// Endpoints:
//   /api/quotes?s=DJ:DJI,TVC:US10Y          -> screener TradingView
//   /api/chart?s=^DJI&range=1d&interval=1m  -> Yahoo Finance
//   /api/news?q=...                         -> Google News RSS

// Orígenes que pueden usar este Worker desde el navegador.
// Agrega aquí tu dirección de GitHub Pages, p.ej. "https://usuario.github.io"
const ALLOWED_ORIGINS = [
  "http://localhost:8765",
  "http://127.0.0.1:8765",
  // "https://TU-USUARIO.github.io",
];

const UA = { "User-Agent": "Mozilla/5.0", "Content-Type": "application/json" };

function cors(origin) {
  return ALLOWED_ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {};
}

function json(obj, status, origin, ttl) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}`, ...cors(origin) },
  });
}

async function quotes(syms) {
  const r = await fetch("https://scanner.tradingview.com/global/scan", {
    method: "POST", headers: UA,
    body: JSON.stringify({ symbols: { tickers: syms }, columns: ["close", "change", "change_abs", "description"] }),
  });
  if (!r.ok) throw new Error("TradingView " + r.status);
  const data = await r.json(), out = {};
  for (const row of data.data || []) {
    const [last, pct, chg, desc] = row.d;
    out[row.s] = { last, pct, chg, desc };
  }
  return out;
}

async function chart(sym, range, interval) {
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}`;
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error("Yahoo " + r.status);
  const res = (await r.json()).chart.result[0];
  const closes = res.indicators.quote[0].close, ts = res.timestamp || [];
  const points = [];
  ts.forEach((t, i) => { if (closes[i] != null) points.push([t, closes[i]]); });
  return { meta: { last: res.meta.regularMarketPrice, prev: res.meta.chartPreviousClose }, points };
}

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ""; };

async function news(q) {
  const u = "https://news.google.com/rss/search?q=" + encodeURIComponent(q) + "&hl=es-419&gl=CL&ceid=CL:es";
  const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!r.ok) throw new Error("Google News " + r.status);
  const xml = await r.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 40).map(m => ({
    title: tag(m[1], "title"), link: tag(m[1], "link"), date: tag(m[1], "pubDate"), src: tag(m[1], "source"),
  }));
}

export default {
  async fetch(req) {
    const url = new URL(req.url), origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors(origin), "Access-Control-Allow-Methods": "GET" } });
    // Solo atiende a la página autorizada (evita que otros sitios usen tu Worker)
    if (!cors(origin)["Access-Control-Allow-Origin"]) return json({ error: "origen no autorizado" }, 403, origin, 0);
    const p = url.searchParams;
    try {
      if (url.pathname === "/api/quotes") {
        const syms = [...new Set((p.get("s") || "").split(",").filter(Boolean))].slice(0, 120);
        return json(await quotes(syms), 200, origin, 4);
      }
      if (url.pathname === "/api/chart")
        return json(await chart(p.get("s"), p.get("range") || "1d", p.get("interval") || "1m"), 200, origin, 50);
      if (url.pathname === "/api/news")
        return json(await news(p.get("q") || ""), 200, origin, 120);
      return json({ error: "ruta no encontrada" }, 404, origin, 0);
    } catch (e) {
      return json({ error: String(e.message || e) }, 502, origin, 0);
    }
  },
};
