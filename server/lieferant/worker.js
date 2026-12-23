/**
 * Lieferantenkataster: Konten der Lieferanten, ihre Artikel und die Links ihrer Kunden.
 *
 * Hier liegen NUR Einstellungen des Lieferanten und seine Kundenliste (Name, Kundennummer, E-Mail).
 * Pläne und Bestellungen bleiben auf dem Gerät des Kunden und kommen nie hierher.
 *
 * Zwei Arten von Durable Objects:
 *   Konto        – ein Lieferant mit Artikeln, Bildern und Kunden.
 *   Verzeichnis  – eine einzige Instanz: welcher Code und welcher Schlüssel zu welchem Lieferanten gehört, Fehlversuche.
 *
 * Wege:
 *   GET  /k/<code>     → Ansicht für einen Kunden (nur eingeschaltete Artikel, nie andere Kunden)
 *   GET  /konto        → Konto des Lieferanten      (Kopfzeile Authorization: Bearer <Schlüssel>)
 *   PUT  /konto        → Konto speichern { rev, supplier }; 409, wenn inzwischen woanders gespeichert wurde
 *   POST /op/<aktion>  → Betreiber (Kopfzeile X-Betreiber = Geheimnis BETREIBER_CODE): neu, liste, stand, schluessel, loeschen
 *
 * Stand eines Kontos: „neu“ (Lieferant richtet ein, Links noch zu), „test“ (30 Tage ab Start durch den Betreiber),
 * „abo“, „ende“ (gekündigt, Links laufen noch 30 Tage), „gesperrt“. Aus dem Test wird nie von allein ein Abo.
 */
const DAY = 86_400_000, WAIT = 15 * 60_000;
const CODE_RE = /^[a-z0-9]{8,24}$/, SID_RE = /^[a-z0-9]{12}$/, KEY_RE = /^[A-Za-z0-9]{32}$/;
const AREAS = ["klima", "heizung", "elektro", "lueftung"], FEATURES = ["kamera", "d3", "stueckliste", "angebot", "protokoll", "schall", "montage"];
const STAND = ["neu", "test", "abo", "ende", "gesperrt"];
const MAX_BODY = 6_000_000, MAX_ARTICLES = 5000, MAX_CLIENTS = 5000, PART = 900_000;

const local = (o) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
const originOk = (o, env) => String(env.ORIGINS ?? "").split(/\s+/).filter(Boolean).includes(o) || (env.LOKAL === "1" && local(o));
const json = (b, s = 200, h = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const random = (n, a) => { let r = ""; while (r.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - (256 % a.length) && r.length < n) r += a[b % a.length]; return r; };
const newSid = () => random(12, "abcdefghjkmnpqrstuvwxyz23456789"), newKey = () => random(32, "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789");
async function sha256(s) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join(""); }

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v, n) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const url = (v) => { const t = str(v, 300); return /^https?:\/\/[^\s"'<>]+$/.test(t) ? t : ""; };
const image = (v, n) => (typeof v === "string" && v.length <= n && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");
function rights(r) { const pick = (l, all) => all.filter((x) => Array.isArray(l) && l.includes(x)), areas = pick(r?.areas, AREAS); return { areas: areas.length ? areas : ["klima"], features: pick(r?.features, FEATURES) }; }
/** nur bekannte Felder in erlaubter Länge; alles andere fällt weg */
export function cleanSupplier(s) {
  if (!isObj(s) || !Array.isArray(s.articles) || !Array.isArray(s.clients)) return null;
  if (s.articles.length > MAX_ARTICLES || s.clients.length > MAX_CLIENTS) return null;
  const nos = new Set(), codes = new Set(), articles = [], clients = [], pics = {};
  for (const a of s.articles) {
    const no = str(a?.no, 60), name = str(a?.name, 200), per = Number(a?.per), pic = str(a?.pic, 20);
    if (!no || !name || nos.has(no)) continue; nos.add(no);
    articles.push({ no, name, group: str(a.group, 60), use: str(a.use, 30), size: str(a.size, 40), pack: str(a.pack, 40) || "Stück", per: per > 0 && per < 100_000 ? per : 1, show: a.show !== false, ...(pic ? { pic } : {}) });
  }
  for (const c of s.clients) {
    const code = str(c?.code, 24), name = str(c?.name, 120);
    if (!CODE_RE.test(code) || !name || codes.has(code)) return null; codes.add(code);
    clients.push({ code, name, customerNo: str(c.customerNo, 40), email: str(c.email, 120), blocked: c.blocked === true, ...(isObj(c.own) ? { own: rights(c.own) } : {}) });
  }
  if (isObj(s.pics)) for (const [k, v] of Object.entries(s.pics).slice(0, 2000)) if (/^[A-Za-z0-9_-]{1,20}$/.test(k) && image(v, 60_000)) pics[k] = v;
  return {
    name: str(s.name, 80), short: str(s.short, 20), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#1f6fb2", logo: image(s.logo, 900_000), email: str(s.email, 120), phone: str(s.phone, 40),
    imprint: url(s.imprint), privacy: url(s.privacy), note: str(s.note, 300), source: str(s.source, 200), rights: rights(s.rights), articles, pics, clients,
  };
}
/** Sind die Kundenlinks gerade offen? */
export function isOpen(m, now = Date.now()) { return !!m && (m.stand === "abo" || ((m.stand === "test" || m.stand === "ende") && now < m.until)); }
/** Was ein Kunde bekommt: seine eigenen Angaben, nur eingeschaltete Artikel und nur deren Bilder */
export function viewFor(s, code) {
  const client = s.clients.find((c) => c.code === code); if (!client || client.blocked) return null;
  const articles = s.articles.filter((a) => a.show), used = new Set(articles.map((a) => a.pic)), { clients: _c, source: _s, pics, ...rest } = s;
  return { ...rest, articles, pics: Object.fromEntries(Object.entries(pics).filter(([k]) => used.has(k))), clients: [client] };
}

export class Konto {
  constructor(ctx) { this.store = ctx.storage; }
  /** ein Wert im Speicher darf höchstens 2 MB groß sein, deshalb in Teilen */
  async read() { const n = await this.store.get("n"); if (!n) return null; let t = ""; for (let i = 0; i < n; i++) t += await this.store.get(`d${i}`); return JSON.parse(t); }
  async write(s, meta) {
    const t = JSON.stringify(s), n = Math.ceil(t.length / PART) || 1, old = (await this.store.get("n")) ?? 0, put = { n, meta };
    // Zeichen über U+00FF kosten zwei Bytes: diese Teile bleiben sicher unter der Grenze
    for (let i = 0; i < n; i++) put[`d${i}`] = t.slice(i * PART, (i + 1) * PART);
    await this.store.transaction(async (tx) => { await tx.put(put); for (let i = n; i < old; i++) await tx.delete(`d${i}`); });
  }
  async fetch(request) {
    const path = new URL(request.url).pathname, d = await request.json(), meta = await this.store.get("meta");
    if (path === "/neu") { if (meta) return json({ error: "gibt es schon" }, 409); await this.write(d.supplier, { stand: "neu", until: 0, rev: 1, created: Date.now() }); return json({ ok: true }, 201); }
    if (!meta) return json({ error: "weg" }, 404);
    if (path === "/lesen") return json({ meta, supplier: await this.read() });
    if (path === "/pruefen") return json({ ok: d.rev === meta.rev, rev: meta.rev });
    if (path === "/speichern") {
      if (d.rev !== meta.rev) return json({ error: "veraltet", rev: meta.rev }, 409);
      const next = { ...meta, rev: meta.rev + 1 }; await this.write(d.supplier, next); return json({ meta: next });
    }
    if (path === "/kunde") { const v = isOpen(meta) ? viewFor(await this.read(), d.code) : null; return v ? json({ rev: meta.rev, supplier: v }) : json({ error: "nicht aktiv" }, 404); }
    if (path === "/stand") {
      const now = Date.now(), next = { ...meta, stand: d.stand, until: d.stand === "test" || d.stand === "ende" ? now + 30 * DAY : 0 };
      if (d.stand === "test" && meta.tested) return json({ error: "Die Testphase gibt es nur einmal." }, 409);
      if (d.stand === "test") next.tested = now;
      await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/loeschen") { await this.store.deleteAll(); return json({ ok: true }); }
    return json({ error: "nicht gefunden" }, 404);
  }
}

export class Verzeichnis {
  constructor(ctx, env) { this.store = ctx.storage; this.env = env; }
  /** Fehlversuche je Anschluss, damit niemand Codes durchprobiert */
  async blocked(kind, ip, max) { const t = await this.store.get(`t:${kind}:${ip}`); return !!t && Date.now() - t.at < WAIT && t.n >= max; }
  async miss(kind, ip) {
    const k = `t:${kind}:${ip}`, t = await this.store.get(k), now = Date.now(); await this.store.put(k, { n: t && now - t.at < WAIT ? t.n + 1 : 1, at: t && now - t.at < WAIT ? t.at : now });
    if (!(await this.store.getAlarm())) await this.store.setAlarm(now + DAY);
  }
  async alarm() { for (const [k, t] of await this.store.list({ prefix: "t:" })) if (Date.now() - t.at > WAIT) await this.store.delete(k); }
  async fetch(request) {
    const path = new URL(request.url).pathname, d = await request.json();
    if (path === "/op") {
      if (await this.blocked("op", d.ip, 5)) return json({ error: "warten" }, 429);
      if ((await sha256(`c:${d.code}`)) === (await sha256(`c:${this.env.BETREIBER_CODE}`))) return json({ ok: true });
      await this.miss("op", d.ip); return json({ error: "code" }, 401);
    }
    if (path === "/code" || path === "/key") {
      const kind = path.slice(1);
      if (await this.blocked(kind, d.ip, kind === "key" ? 10 : 30)) return json({ error: "warten" }, 429);
      const sid = d.value ? await this.store.get(`${kind}:${d.value}`) : null;
      if (sid) return json({ sid }); await this.miss(kind, d.ip); return json({ error: "nicht aktiv" }, 404);
    }
    if (path === "/neu") { await this.store.put({ [`sid:${d.sid}`]: { name: d.name, key: d.key }, [`key:${d.key}`]: d.sid }); return json({ ok: true }); }
    if (path === "/schluessel") { const e = await this.store.get(`sid:${d.sid}`); if (!e) return json({ error: "weg" }, 404); await this.store.delete(`key:${e.key}`); await this.store.put({ [`sid:${d.sid}`]: { ...e, key: d.key }, [`key:${d.key}`]: d.sid }); return json({ ok: true }); }
    if (path === "/liste") return json({ list: [...(await this.store.list({ prefix: "sid:" }))].map(([k, v]) => ({ id: k.slice(4), name: v.name })) });
    if (path === "/codes") {
      const e = await this.store.get(`sid:${d.sid}`); if (!e) return json({ error: "weg" }, 404);
      const old = (await this.store.get(`codes:${d.sid}`)) ?? [], keep = new Set(d.codes), fresh = d.codes.filter((c) => !old.includes(c));
      for (const c of fresh) if (await this.store.get(`code:${c}`)) return json({ error: "code vergeben" }, 409);
      await this.store.transaction(async (tx) => { for (const c of fresh) await tx.put(`code:${c}`, d.sid); for (const c of old) if (!keep.has(c)) await tx.delete(`code:${c}`); await tx.put({ [`codes:${d.sid}`]: d.codes, [`sid:${d.sid}`]: { ...e, name: d.name } }); });
      return json({ ok: true });
    }
    if (path === "/loeschen") { const e = await this.store.get(`sid:${d.sid}`); for (const c of (await this.store.get(`codes:${d.sid}`)) ?? []) await this.store.delete(`code:${c}`); if (e) await this.store.delete(`key:${e.key}`); await this.store.delete(`codes:${d.sid}`); await this.store.delete(`sid:${d.sid}`); return json({ ok: true }); }
    return json({ error: "nicht gefunden" }, 404);
  }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname, origin = request.headers.get("Origin") ?? "", good = originOk(origin, env);
    const h = { ...(good ? { "Access-Control-Allow-Origin": origin } : {}), "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Betreiber", "Access-Control-Max-Age": "86400", Vary: "Origin", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (!good) return json({ error: "Herkunft" }, 403, h);
    const post = (stub, p, b) => stub.fetch(`https://x${p}`, { method: "POST", body: JSON.stringify(b) }), pass = async (r) => json(await r.json(), r.status, h);
    const dir = env.VERZEICHNIS.get(env.VERZEICHNIS.idFromName("eins")), konto = (sid) => env.KONTO.get(env.KONTO.idFromName(sid)), ip = await sha256(`ip:${request.headers.get("CF-Connecting-IP") ?? "lokal"}`);
    const body = async () => { if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return null; const t = await request.text(); if (t.length > MAX_BODY) return null; try { const v = JSON.parse(t || "{}"); return isObj(v) ? v : null; } catch { return null; } };

    const k = /^\/k\/([^/]+)$/.exec(path);
    if (k && request.method === "GET") {
      const r = await post(dir, "/code", { value: CODE_RE.test(k[1]) ? k[1] : "", ip }); if (!r.ok) return pass(r);
      return pass(await post(konto((await r.json()).sid), "/kunde", { code: k[1] }));
    }
    if (path === "/konto") {
      const key = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "", r = await post(dir, "/key", { value: KEY_RE.test(key) ? await sha256(`k:${key}`) : "", ip });
      if (!r.ok) return json({ error: r.status === 429 ? "warten" : "anmelden" }, r.status === 429 ? 429 : 401, h);
      const { sid } = await r.json();
      if (request.method === "GET") return pass(await post(konto(sid), "/lesen", {}));
      if (request.method === "PUT") {
        const d = await body(), supplier = d && cleanSupplier(d.supplier); if (!supplier) return json({ error: "Format" }, 400, h);
        // erst prüfen, ob der Stand passt, dann die Codes eintragen, dann speichern
        const c = await (await post(konto(sid), "/pruefen", { rev: d.rev })).json(); if (!c.ok) return json({ error: "veraltet", rev: c.rev }, 409, h);
        const n = await post(dir, "/codes", { sid, name: supplier.name, codes: supplier.clients.map((x) => x.code) }); if (!n.ok) return pass(n);
        return pass(await post(konto(sid), "/speichern", { rev: d.rev, supplier }));
      }
    }
    const o = /^\/op\/([a-z]+)$/.exec(path);
    if (o && request.method === "POST") {
      if (!env.BETREIBER_CODE) return json({ error: "nocode" }, 503, h);
      const a = await post(dir, "/op", { code: request.headers.get("X-Betreiber") ?? "", ip }); if (!a.ok) return pass(a);
      const d = await body(); if (!d) return json({ error: "Format" }, 400, h);
      if (o[1] === "liste") { const { list } = await (await post(dir, "/liste", {})).json(); return json({ list: await Promise.all(list.map(async (x) => { const r = await post(konto(x.id), "/lesen", {}); if (!r.ok) return x; const { meta, supplier: s } = await r.json(); return { ...x, stand: meta.stand, until: meta.until, open: isOpen(meta), articles: s.articles.length, clients: s.clients.length }; })) }, 200, h); }
      if (o[1] === "neu") {
        const name = str(d.name, 80); if (!name) return json({ error: "Name fehlt" }, 400, h);
        const sid = newSid(), key = newKey(), supplier = cleanSupplier({ name, short: str(d.short, 20) || name.slice(0, 20), articles: [], clients: [], rights: { areas: ["klima"], features: ["kamera", "d3", "stueckliste", "protokoll"] }, note: "Bitte bestätigen Sie Preis und Liefertermin." });
        const r = await post(konto(sid), "/neu", { supplier }); if (!r.ok) return pass(r); await post(dir, "/neu", { sid, name, key: await sha256(`k:${key}`) }); return json({ id: sid, key }, 201, h);
      }
      if (!SID_RE.test(d.id ?? "")) return json({ error: "Konto" }, 400, h);
      if (o[1] === "stand") return STAND.includes(d.stand) ? pass(await post(konto(d.id), "/stand", { stand: d.stand })) : json({ error: "Stand" }, 400, h);
      if (o[1] === "schluessel") { const key = newKey(), r = await post(dir, "/schluessel", { sid: d.id, key: await sha256(`k:${key}`) }); return r.ok ? json({ key }, 200, h) : pass(r); }
      if (o[1] === "loeschen") { await post(dir, "/loeschen", { sid: d.id }); return pass(await post(konto(d.id), "/loeschen", {})); }
    }
    return json({ error: "nicht gefunden" }, 404, h);
  },
};
