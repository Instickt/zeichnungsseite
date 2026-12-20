/**
 * bkbCAD X – Kurzlinks für die 3D-Kundenansicht (Cloudflare Worker, kostenloser Tarif).
 * Speichert nur VERSCHLÜSSELTE Pläne ({v, iv, ct}); der Schlüssel bleibt im Link beim Absender und Kunden.
 * Braucht eine KV-Bindung mit dem Variablennamen LINKS.
 *   POST /s        → {"id":"…"}   (Text bis 300 KB)
 *   GET  /s/<id>   → gespeicherter Text
 */
const ORIGINS = ["https://instickt.github.io"];
const MAX = 300_000;

function cors(origin) {
  const ok = ORIGINS.includes(origin) || origin === "null" || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
const json = (body, status, h) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });

function newId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(r, (b) => abc[b % abc.length]).join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const h = cors(request.headers.get("Origin") || "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method === "POST" && url.pathname === "/s") {
      const text = await request.text();
      if (text.length > MAX) return json({ error: "zu groß" }, 413, h);
      let d;
      try { d = JSON.parse(text); } catch { return json({ error: "kein JSON" }, 400, h); }
      if (!d || d.v !== 1 || typeof d.iv !== "string" || typeof d.ct !== "string" || !/^[A-Za-z0-9_-]+$/.test(d.iv + d.ct)) return json({ error: "Format" }, 400, h);
      let id = newId();
      if (await env.LINKS.get(id) !== null) id = newId();
      await env.LINKS.put(id, JSON.stringify({ v: 1, iv: d.iv, ct: d.ct }));
      return json({ id }, 201, h);
    }
    const m = /^\/s\/([A-Za-z0-9]{6,20})$/.exec(url.pathname);
    if (request.method === "GET" && m) {
      const v = await env.LINKS.get(m[1]);
      if (v === null) return json({ error: "nicht gefunden" }, 404, h);
      return new Response(v, { status: 200, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    if (request.method === "GET" && url.pathname === "/") return new Response("bkbCAD X Kurzlinks laufen.", { headers: { ...h, "Content-Type": "text/plain; charset=utf-8" } });
    return json({ error: "nicht gefunden" }, 404, h);
  },
};
