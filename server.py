"""Launchpad TV - servidor local.

Sirve index.html y dos endpoints:
  /api/quotes?s=DJ:DJI,TVC:US10Y,...   -> precios desde el screener de TradingView
  /api/chart?s=^DJI&range=1d&interval=1m -> serie intradia desde Yahoo Finance

Uso:  python server.py   y abrir http://localhost:8765/index.html
"""
import json, os, time, urllib.parse, urllib.request
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

PORT = int(os.environ.get("PORT", 8765))
UA = {"User-Agent": "Mozilla/5.0", "Content-Type": "application/json"}
_cache = {}


def cached(key, ttl, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


def tv_quotes(symbols):
    body = json.dumps({"symbols": {"tickers": symbols},
                       "columns": ["close", "change", "change_abs", "description"]}).encode()
    req = urllib.request.Request("https://scanner.tradingview.com/global/scan", data=body, headers=UA)
    data = json.load(urllib.request.urlopen(req, timeout=15))
    out = {}
    for row in data.get("data", []):
        c, pct, chg, desc = row["d"]
        out[row["s"]] = {"last": c, "pct": pct, "chg": chg, "desc": desc}
    return out


def yahoo_chart(sym, rng, interval):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym)
           + f"?range={rng}&interval={interval}")
    y = json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=15))
    r = y["chart"]["result"][0]
    closes = r["indicators"]["quote"][0]["close"]
    pts = [[t, c] for t, c in zip(r.get("timestamp") or [], closes) if c is not None]
    return {"meta": {"last": r["meta"].get("regularMarketPrice"),
                     "prev": r["meta"].get("chartPreviousClose")}, "points": pts}


def google_news(query, lang="es-419", country="CL"):
    import xml.etree.ElementTree as ET
    url = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(query)
           + f"&hl={lang}&gl={country}&ceid={country}:{lang.split('-')[0]}")
    root = ET.fromstring(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=15).read())
    items = []
    for it in root.iter("item"):
        src = it.find("source")
        items.append({"title": it.findtext("title", ""), "link": it.findtext("link", ""),
                      "date": it.findtext("pubDate", ""), "src": src.text if src is not None else ""})
    return items[:40]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        try:
            if u.path == "/api/quotes":
                syms = sorted(set(q["s"][0].split(",")))
                return self.send_json(cached("q:" + ",".join(syms), 4, lambda: tv_quotes(syms)))
            if u.path == "/api/chart":
                s, rng, iv = q["s"][0], q.get("range", ["1d"])[0], q.get("interval", ["1m"])[0]
                return self.send_json(cached(f"c:{s}:{rng}:{iv}", 50, lambda: yahoo_chart(s, rng, iv)))
            if u.path == "/api/news":
                qq = q["q"][0]
                return self.send_json(cached("n:" + qq, 120, lambda: google_news(qq)))
        except Exception as e:  # noqa: BLE001
            return self.send_json({"error": str(e)}, 502)
        return super().do_GET()


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f"Launchpad en http://localhost:{PORT}/index.html")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
