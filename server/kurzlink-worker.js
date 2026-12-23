const ORIGINS = ["https://instickt.github.io", "https://www.shop-bkb.de"];
const MAX = 300000;
function cors(o) {
  const ok = ORIGINS.includes(o) || o === "null" || /^http:\/\/localhost(:\d+)?$/.test(o);
  return { "Access-Control-Allow-Origin": ok ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
function json(b, s, h) { return new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } }); }
function newId() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => a[b % a.length]).join("");
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const h = cors(request.headers.get("Origin") || "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method === "POST" && url.pathname === "/s") {
      const t = await request.text();
      if (t.length > MAX) return json({ error: "zu gross" }, 413, h);
      let d;
      try { d = JSON.parse(t); } catch (e) { return json({ error: "kein JSON" }, 400, h); }
      if (!d || d.v !== 1 || typeof d.iv !== "string" || typeof d.ct !== "string" || !/^[A-Za-z0-9_-]+$/.test(d.iv + d.ct)) return json({ error: "Format" }, 400, h);
      let id = newId();
      if (await env.LINKS.get(id) !== null) id = newId();
      await env.LINKS.put(id, JSON.stringify({ v: 1, iv: d.iv, ct: d.ct }));
      return json({ id: id }, 201, h);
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
