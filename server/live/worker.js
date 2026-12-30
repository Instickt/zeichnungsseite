/**
 * bkbCAD X – Live-Räume (gemeinsam bearbeiten).
 *
 * Ein Raum = ein Durable Object. 2 bis 15 Personen gleichzeitig (Grundeinstellung 3).
 * Der Server sieht keine Inhalte: Mindmap, Chat, Namen und Sprach-Verbindungsdaten
 * kommen verschlüsselt an (der Schlüssel steht nur im Link hinter dem #).
 * Er prüft nur, WER etwas darf (Besitzer / Bearbeiten / Ansehen) und hält die Spielregeln ein.
 *
 * Wege:
 *   POST /r            → neuen Raum anlegen  { owner, edit, view (SHA-256 der Zugangs-Codes), rules, snap }
 *   GET  /r/<id>/ws?t=  → WebSocket in den Raum (t = Zugangs-Code aus dem Link)
 * Ein Raum, den 30 Tage niemand betreten hat, löscht sich selbst.
 *   GET  /r/<id>/info?t= → { expires } (wann er sich löscht – für die Raumliste); gelöscht: 410 { deleted }
 *   GET/POST /r/<id>/a/<Bild>/<Teil>?t= → Grundrisse und Fotos (verschlüsselt, in Teilen); GET /r/<id>/a?t= → Liste
 *   Betreiber (nur mit gültigem Betreiber-Code): GET /op/rooms?t= · GET /op/bans?t= → { bans: [{ room, who, by, name, role, at }] }
 *   POST /op/unban { t, room, who } · POST /op/close { t, room, by? } → Raum ohne Beitritt beenden
 *   POST /code/<new|poll|answer|stop|ask|get> → Raum-Code (6 Ziffern): vermittelt nur, siehe class Registry → codes()
 *   Kundenseite (ein fester Link, dessen Inhalt der Betrieb erneuern kann; verschlüsselt, der Schlüssel steht nur im Link):
 *   POST /v { secret (SHA-256), page } → { id, at } · GET /v/<id>?at=<Stand> → { at, page } oder { at, same }
 *   POST /v/<id> { secret (Klartext), page } → { at } · POST /v/<id>/off { secret } → abgeschaltet (danach 410)
 *   Besuche (ohne Namen, Adressen, Kennungen auf dem Gerät): POST /hit { id, a, n?, off? } → { s: Sekunden bis zum nächsten Zeichen }
 *   GET /op/stats?t= (Betreiber) → { live, areas, days }
 *   POST /r/<id>/admin?t=<Besitzer> → { action: "rules" | "close" } ohne den Raum zu betreten
 */

const ORIGINS = ["https://instickt.github.io", "https://www.shop-bkb.de"];
const MAX_PEOPLE = 15;          // höchstens – der Besitzer stellt 2 bis 15 ein, Grundeinstellung 3
const DEFAULT_PEOPLE = 3;
const MAX_MSG = 900000;          // ein verschlüsselter Stand darf höchstens so lang sein
const MAX_OPS = 400;             // danach muss ein Teilnehmer einen neuen Gesamtstand schicken
const MAX_CHAT = 200;            // so viele Chat-Nachrichten bleiben im Raum
const MAX_LIST = 1000000;        // Zeichen je gespeicherter Liste (ein Eintrag darf bei Cloudflare höchstens 2 MB haben)
const MAX_PART = 1000000;        // ein Teil eines verschlüsselten Bildes
const MAX_IMAGE = 30000000;      // ein Bild (rund 22 MB)
const MAX_IMAGES = 80000000;     // alle Bilder eines Raums zusammen
const MAX_IMAGE_COUNT = 60;
const KEEP_MS = 30 * 24 * 3600 * 1000;   // 30 Tage ohne Besuch → Raum wird gelöscht
const ID_RE = /^[A-Za-z0-9]{10,24}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const ENC_RE = /^[A-Za-z0-9_-]+$/;
const CODE_MS = 10 * 60 * 1000;   // so lange gilt ein Raum-Code
const CODE_TRIES = 10;            // so viele falsche Codes je Anschluss in 10 Minuten
const CODE_ASKS = 20;             // so viele Geräte je Code
const CODE_MAX = 2000;            // so viele Codes gleichzeitig
export const HIT_AREAS = ["start", "zeichnen", "baugruppe", "mindmap", "leitungsplan", "kuehllast", "besprechung", "gebaeude"];
const HIT_DAYS = 60;              // so viele Tage bleiben die Tageszahlen
const HIT_MAX = 20000;            // so viele Zeichen je Tag: danach ruht die Zählung, damit die Live-Räume ihr Kontingent behalten
const HIT_LIVE = 2000;            // so viele Fenster gleichzeitig
/** Sekunden bis zum nächsten Zeichen: je mehr gerade da sind, desto seltener */
export const hitEvery = (live) => (live < 20 ? 60 : live < 60 ? 180 : 600);
const berlinDay = (at) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(at);
const opBlobOk = (b) => typeof b === "string" && ENC_RE.test(b) && b.length < 2000;

function originOk(o) { return ORIGINS.includes(o) || o === "null" || /^http:\/\/localhost(:\d+)?$/.test(o); }
function cors(o) {
  return { "Access-Control-Allow-Origin": originOk(o) ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
function json(b, s, h) { return new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } }); }
function newId(n = 14) {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => a[b % a.length]).join("");
}
async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Größe einer Liste verschlüsselter Blöcke in Zeichen */
const listSize = (list, get) => list.reduce((n, e) => n + get(e).ct.length + 60, 0);
/** verschlüsselter Block { iv, ct } */
function encOk(e) { return !!e && typeof e.iv === "string" && typeof e.ct === "string" && ENC_RE.test(e.iv + e.ct) && e.ct.length < MAX_MSG; }
const CHOICES = ["alle", "bearbeiter", "aus"];
export function cleanRules(r) {
  r = r || {};
  return {
    editing: r.editing !== false,
    chat: CHOICES.includes(r.chat) ? r.chat : "alle",
    voice: CHOICES.includes(r.voice) ? r.voice : "alle",
    max: Number.isInteger(r.max) ? Math.min(MAX_PEOPLE, Math.max(r.guest === true ? 0 : 2, r.max)) : DEFAULT_PEOPLE,
    // Gast-Raum (ein freigegebener Ast): `max` zählt nur die Gäste, der Besitzer kommt immer hinein
    ...(r.guest === true ? { guest: true } : {}),
  };
}
/** darf diese Rolle das nach den Spielregeln? `perm` = vom Besitzer für diese Person einzeln gesetzt (true/false) */
export function allowed(role, what, rules, perm) {
  // Betreiber: sichtbar im Raum und darf mitarbeiten
  if (role === "owner" || role === "op") return true;
  if (perm && typeof perm[what] === "boolean") return perm[what];
  if (what === "edit") return role === "edit" && rules.editing;
  const v = rules[what];
  if (v === "aus") return false;
  if (v === "bearbeiter") return role === "edit";
  return true;
}

/** Raumnummer: sechs Ziffern, nie mit der Folge „24“, damit sie nie wie ein reservierter Code aussieht. */
export function newRoomCode(zufall = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  for (;;) { const n = String(100000 + (zufall() % 900000)); if (!n.includes("24")) return n; }
}

/** gesperrt? vom Besitzer (gilt bis zu neuen Links) oder vom Betreiber (gilt immer, auch für den Besitzer) */
function isBanned(meta, role, pid) {
  if (role === "owner") return !!meta.opBanned?.["*owner"];
  return !!pid && !!(meta.banned?.[pid] || meta.opBanned?.[pid]);
}

/**
 * Verzeichnis aller Räume – nur für die Betreiber-Aufsicht.
 * Gespeichert wird je Raum: wann angelegt, der Titel und der Raumschlüssel – beides allein mit dem
 * Betreiber-Hauptschlüssel entschlüsselbar (zum Betreiber-Public-Key verschlüsselt). Der Server selbst
 * (Cloudflare) kann damit nichts anfangen; nur der Betreiber mit seinem privaten Schlüssel.
 */
export class Registry {
  constructor(ctx) { this.ctx = ctx; this.list = new Map(); this.tries = new Map(); }
  /**
   * Raum-Codes (eigene Instanz „codes“, nur im Arbeitsspeicher, nichts wird gespeichert).
   * Wer den Code eintippt, schickt einen Einmal-Schlüssel; das Gerät mit dem Code antwortet mit dem dafür verschlüsselten Link.
   * Gegen Durchprobieren: wenige Fehlversuche je Anschluss, kurze Gültigkeit.
   */
  codes(what, d, ip) {
    const now = Date.now();
    for (const [k, c] of this.list) if (c.until <= now) this.list.delete(k);
    for (const [k, t] of this.tries) if (t.until <= now) this.tries.delete(k);
    const over = (kind, max) => { const k = `${kind} ${ip}`, t = this.tries.get(k) || { n: 0, until: now + CODE_MS }; return { full: t.n >= max, add: () => { t.n++; this.tries.set(k, t); } }; };
    const no = (s) => json({ error: s === 429 ? "zu oft" : "code" }, s, {});
    const code = typeof d.code === "string" && /^\d{6}$/.test(d.code) ? d.code : null;
    const c = code && this.list.get(code);
    if (what === "new") {
      if (typeof d.secret !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(d.secret)) return no(400);
      const lim = over("neu", 40); if (lim.full || this.list.size >= CODE_MAX) return no(429);
      if (c && c.secret !== d.secret) return no(409);
      let n = code; while (!n || (!code && this.list.has(n))) n = newRoomCode();
      const ms = code && Number.isFinite(d.ms) ? Math.min(CODE_MS, Math.max(1000, d.ms)) : CODE_MS;
      lim.add(); this.list.set(n, { secret: d.secret, until: now + ms, asks: new Map() });
      return json({ code: n, ms }, 200, {});
    }
    if (what === "ask") {
      const lim = over("falsch", CODE_TRIES); if (lim.full) return no(429);
      if (!c) { lim.add(); return no(404); }
      if (typeof d.pub !== "string" || !/^[A-Za-z0-9_-]{80,100}$/.test(d.pub)) return no(400);
      if (c.asks.size >= CODE_ASKS) return no(429);
      const id = newId(20); c.asks.set(id, { pub: d.pub }); return json({ id }, 200, {});
    }
    if (!c) return no(404);
    if (what === "get") { const a = c.asks.get(d.id); return !a ? no(404) : a.m ? json({ pub: a.back, m: a.m }, 200, {}) : json({ wait: true }, 200, {}); }
    if (c.secret !== d.secret) return no(404);
    if (what === "poll") return json({ asks: [...c.asks].filter(([, a]) => !a.m).map(([id, a]) => ({ id, pub: a.pub })) }, 200, {});
    if (what === "stop") { this.list.delete(code); return json({ ok: true }, 200, {}); }
    if (what === "answer") {
      const a = c.asks.get(d.id);
      if (!a || a.m || typeof d.pub !== "string" || !/^[A-Za-z0-9_-]{80,100}$/.test(d.pub) || !encOk(d.m) || d.m.ct.length > 2000) return no(400);
      a.back = d.pub; a.m = { iv: d.m.iv, ct: d.m.ct }; return json({ ok: true }, 200, {});
    }
    return no(404);
  }
  /**
   * Besuche (eigene Instanz „stats“). Gespeichert werden nur Tageszahlen und, solange ein Fenster offen ist,
   * dessen Zufallsnummer mit Bereich und Ablaufzeit. Die Nummer entsteht bei jedem Öffnen neu.
   */
  async hit(d, now = Date.now()) {
    const st = this.ctx.storage, day = berlinDay(now);
    const t = (await st.get(`d:${day}`)) || { v: 0, p: 0, max: 0, hits: 0, a: {} };
    if (t.hits >= HIT_MAX) return { s: 0 };
    const live = (await st.get("live")) || {};
    for (const k of Object.keys(live)) if (live[k].u <= now) delete live[k];
    t.hits++;
    if (d.off) delete live[d.id];
    else {
      const known = live[d.id];
      if (!known && Object.keys(live).length >= HIT_LIVE) return { s: 0 };
      if (d.first && !known) { t.p++; t.a[d.a] = (t.a[d.a] || 0) + 1; if (d.n) t.v++; }
      live[d.id] = { a: d.a, u: now };
    }
    const n = Object.keys(live).length, s = hitEvery(n);
    if (!d.off) live[d.id].u = now + (s * 1.5) * 1000;
    t.max = Math.max(t.max, n);
    await st.put({ live, [`d:${day}`]: t });
    if (t.hits === 1) { const old = [...(await st.list({ prefix: "d:" })).keys()].sort().slice(0, -HIT_DAYS); if (old.length) await st.delete(old); }
    return { s };
  }
  async stats(now = Date.now()) {
    const live = Object.values((await this.ctx.storage.get("live")) || {}).filter((x) => x.u > now), areas = {};
    for (const x of live) areas[x.a] = (areas[x.a] || 0) + 1;
    const days = [...await this.ctx.storage.list({ prefix: "d:" })].map(([k, t]) => ({ day: k.slice(2), visits: t.v, pages: t.p, max: t.max, areas: t.a, full: t.hits >= HIT_MAX }));
    return { live: live.length, areas, today: berlinDay(now), days: days.sort((a, b) => (a.day < b.day ? 1 : -1)) };
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/hit") return json(await this.hit(await request.json()), 200, {});
    if (url.pathname === "/stats") return json(await this.stats(), 200, {});
    if (url.pathname.startsWith("/code/")) return this.codes(url.pathname.slice(6), await request.json(), request.headers.get("X-Von") || "");
    if (url.pathname === "/add") {
      const d = await request.json();
      const all = (await this.ctx.storage.get("rooms")) || {};
      all[d.id] = { id: d.id, op: d.op, created: all[d.id]?.created || d.created || Date.now(), seen: Date.now() };
      // Räume, die 30 Tage niemand betreten hat, wegräumen
      const cut = Date.now() - 30 * 24 * 3600 * 1000;
      for (const k of Object.keys(all)) if ((all[k].seen || all[k].created) < cut) delete all[k];
      await this.ctx.storage.put("rooms", all);
      return json({ ok: true }, 200, {});
    }
    if (url.pathname === "/remove") {
      const d = await request.json();
      const all = (await this.ctx.storage.get("rooms")) || {};
      delete all[d.id]; await this.ctx.storage.put("rooms", all);
      return json({ ok: true }, 200, {});
    }
    if (url.pathname === "/list") {
      const all = (await this.ctx.storage.get("rooms")) || {};
      return json({ rooms: Object.values(all).sort((a, b) => b.created - a.created) }, 200, {});
    }
    return json({ error: "?" }, 404, {});
  }
}

export class LiveRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    // Lebenszeichen: antwortet Cloudflare selbst, der Raum muss dafür nicht aufwachen (kostet keine Laufzeit)
    if (typeof WebSocketRequestResponsePair !== "undefined") ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/init") return this.init(await request.json());
    // nur vom Worker selbst aufgerufen, nachdem er den Betreiber-Code geprüft hat (von außen nicht erreichbar)
    if (url.pathname === "/op-info" || url.pathname === "/op-unban" || url.pathname === "/op-close") return this.operator(url.pathname, request);
    if (url.pathname.endsWith("/info")) return this.info(url);
    const img = /\/a(?:\/([A-Za-z0-9_-]{1,60})\/(\d{1,3}))?$/.exec(url.pathname);
    if (img) return this.image(request, url, img[1], Number(img[2]));
    if (url.pathname.endsWith("/admin")) return this.admin(url, await request.text());
    return this.join(request, url);
  }

  async init(d) {
    if (await this.ctx.storage.get("meta")) return json({ error: "gibt es schon" }, 409, {});
    const meta = { owner: d.owner, edit: d.edit, view: d.view, rules: cleanRules(d.rules), created: Date.now(), id: d.id, ...(opBlobOk(d.op) ? { op: d.op } : {}) };
    await this.ctx.storage.put({ meta, snap: d.snap, ops: [], chat: [], used: Date.now() });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    // für die Betreiber-Aufsicht eintragen (nur wenn ein Betreiber eingerichtet ist und der Client den Schlüssel mitschickt)
    await this.register(meta);
    return json({ ok: true }, 201, {});
  }

  /** im Verzeichnis der Betreiber-Aufsicht eintragen bzw. als „noch benutzt“ auffrischen */
  async register(meta) {
    if (!this.env?.REG || !meta.op) return;
    try { await this.env.REG.get(this.env.REG.idFromName("registry")).fetch("https://reg/add", { method: "POST", body: JSON.stringify({ id: meta.id, op: meta.op, created: meta.created }) }); } catch { /* egal */ }
  }

  async info(url) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) {
      const deleted = await this.ctx.storage.get("deleted");
      return deleted ? json({ deleted }, 410, {}) : json({ error: "gone" }, 404, {});
    }
    const h = await sha256(url.searchParams.get("t") || "");
    if (h !== meta.owner && h !== meta.edit && h !== meta.view) return json({ error: "link" }, 403, {});
    const used = (await this.ctx.storage.get("used")) || meta.created;
    return json({ expires: used + KEEP_MS, people: this.peers().length, ...(h === meta.owner ? { rules: meta.rules } : {}) }, 200, {});
  }
  /** Besitzer verwaltet den Raum, ohne hineinzugehen: Spielregeln ändern oder Raum löschen */
  async admin(url, body) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return json({ error: "gone" }, 404, {});
    if (await sha256(url.searchParams.get("t") || "") !== meta.owner) return json({ error: "nur Besitzer" }, 403, {});
    let d; try { d = JSON.parse(body); } catch { return json({ error: "kein JSON" }, 400, {}); }
    if (d.action === "rules") {
      meta.rules = cleanRules(d.rules);
      await this.ctx.storage.put("meta", meta);
      this.broadcast({ t: "rules", rules: meta.rules });
      return json({ ok: true, rules: meta.rules }, 200, {});
    }
    if (d.action === "close") { await this.wipe(encOk(d.by) ? d.by : null); return json({ ok: true }, 200, {}); }
    return json({ error: "action" }, 400, {});
  }

  /** Betreiber-Übersicht: Sperren und Personenzahl ansehen, entsperren, Raum beenden – ohne beizutreten */
  async operator(path, request) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return json({ error: "gone" }, 404, {});
    if (path === "/op-info") return json({ people: this.peers().filter((p) => p.role !== "op").length, bans: this.bans(meta, true) }, 200, {});
    const d = await request.json();
    if (path === "/op-close") { await this.wipe(encOk(d.by) ? d.by : null, "aufsicht"); return json({ ok: true }, 200, {}); }
    const hit = await this.unban(meta, d.who);
    return json(hit ? { ok: true } : { error: "keine solche Sperre" }, hit ? 200 : 404, {});
  }
  /** Sperre aufheben (Betreiber): seine eigenen und die des Besitzers, samt zugehörigem Gerät */
  async unban(meta, who) {
    let hit = false;
    for (const list of [meta.opBanned, meta.banned]) if (list) for (const k of Object.keys(list)) if (k === who || (who && list[k]?.with === who)) { delete list[k]; hit = true; }
    if (hit) { await this.ctx.storage.put("meta", meta); this.sendBans(meta); }
    return hit;
  }

  /**
   * Grundrisse und Fotos: zu groß für eine Nachricht, deshalb verschlüsselt in Teilen.
   * Lesen darf jeder mit gültigem Link, ablegen nur wer bearbeiten darf. Ein fertiges Bild wird nie überschrieben.
   */
  async image(request, url, aid, n) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return json({ error: "gone" }, 404, {});
    const h = await sha256(url.searchParams.get("t") || "");
    const op = !!this.env?.OPERATOR_TOKEN_HASH && h === this.env.OPERATOR_TOKEN_HASH;
    const role = h === meta.owner ? "owner" : h === meta.edit ? "edit" : h === meta.view ? "view" : null;
    const pid = (url.searchParams.get("p") || "").slice(0, 24);
    if (!op && (!role || isBanned(meta, role, pid))) return json({ error: "link" }, 403, {});
    const list = (await this.ctx.storage.get("images")) || {};
    if (!aid) return json({ images: Object.keys(list).filter((k) => list[k].done) }, 200, {});
    const cur = list[aid];
    if (request.method === "GET") {
      const part = cur?.done ? await this.ctx.storage.get(`img:${aid}:${n}`) : null;
      return part ? json({ of: cur.of, m: part }, 200, {}) : json({ error: "noch nicht da" }, 404, {});
    }
    if (!op && !allowed(role, "edit", meta.rules, (pid && meta.perms?.[pid]) || null)) return json({ error: "nur wer bearbeiten darf" }, 403, {});
    if (cur?.done) return json({ ok: true, done: true }, 200, {});
    let m; try { m = JSON.parse(await request.text()); } catch { return json({ error: "kein JSON" }, 400, {}); }
    const of = Number(url.searchParams.get("of"));
    if (!Number.isInteger(of) || of < 1 || of > 60 || n >= of || typeof m?.iv !== "string" || typeof m?.ct !== "string" || !ENC_RE.test(m.iv + m.ct) || m.iv.length > 40) return json({ error: "Format" }, 400, {});
    if (m.ct.length > MAX_PART) return json({ error: "zu gross" }, 413, {});
    // nach dem Lesen der Anfrage noch einmal nachsehen (andere Teile können gleichzeitig ankommen)
    const now = (await this.ctx.storage.get("images")) || {};
    const e = now[aid] && now[aid].of === of ? now[aid] : { of, sizes: {} };
    if (e.done) return json({ ok: true, done: true }, 200, {});
    e.sizes[n] = m.ct.length;
    now[aid] = e;
    const size = (x) => Object.values(x.sizes).reduce((a, b) => a + b, 0);
    if (Object.keys(now).length > MAX_IMAGE_COUNT || size(e) > MAX_IMAGE || Object.values(now).reduce((a, x) => a + size(x), 0) > MAX_IMAGES) return json({ error: "Raum voll" }, 413, {});
    e.done = Object.keys(e.sizes).length === of;
    await this.ctx.storage.put({ [`img:${aid}:${n}`]: { iv: m.iv, ct: m.ct }, images: now });
    await this.touch();
    if (e.done) this.broadcast({ t: "image", id: aid });
    return json({ ok: true, done: e.done }, 200, {});
  }

  async join(request, url) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "WebSocket erwartet" }, 426, {});
    const meta = await this.ctx.storage.get("meta");
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const bye = (msg) => { server.send(JSON.stringify(msg)); server.close(4000, msg.t); return new Response(null, { status: 101, webSocket: client }); };
    if (!meta) return bye({ t: "gone", deleted: (await this.ctx.storage.get("deleted")) || null });
    const h = await sha256(url.searchParams.get("t") || "");
    // Betreiber-Aufsicht: tritt SICHTBAR als „Betreiber" bei (kein heimliches Mithören),
    // zählt nicht zur Höchstzahl, damit die Aufsicht auch in einen vollen Raum kann.
    if (url.searchParams.get("op") === "1") {
      const opHash = this.env?.OPERATOR_TOKEN_HASH || "";
      if (!opHash || h !== opHash) return bye({ t: "denied", what: "op" });
      const me = { op: true, visible: true, id: newId(8), role: "op", name: null };
      server.serializeAttachment(me);
      const [snap, ops, chat, base] = await Promise.all(["snap", "ops", "chat", "base"].map((k) => this.ctx.storage.get(k)));
      server.send(JSON.stringify({ t: "hello", op: true, hb: 1, seq: (base || 0) + (ops || []).length, bans: this.bans(meta, true), you: me.id, rules: meta.rules, max: meta.rules.max ?? DEFAULT_PEOPLE, snap, ops, chat, peers: this.peers() }));
      this.broadcast({ t: "peers", peers: this.peers() }, server);
      return new Response(null, { status: 101, webSocket: client });
    }
    const role = h === meta.owner ? "owner" : h === meta.edit ? "edit" : h === meta.view ? "view" : null;
    if (!role) return bye({ t: "denied", what: "link" });
    const pid = (url.searchParams.get("p") || "").slice(0, 24);
    if (isBanned(meta, role, pid)) return bye({ t: "kicked" });
    // dieselbe geöffnete Seite verbindet sich neu, die alte Verbindung hängt noch (Handy-Netz): alte ersetzen
    const cid = (url.searchParams.get("c") || "").slice(0, 24);
    if (cid) for (const w of this.ctx.getWebSockets()) {
      const a = w !== server && w.deserializeAttachment();
      if (a && !a.op && a.cid === cid && a.role === role) { w.serializeAttachment(null); try { w.close(4002, "ersetzt"); } catch { /* weg */ } }
    }
    const guests = !!meta.rules.guest;
    const others = this.ctx.getWebSockets().filter((w) => { const a = w.deserializeAttachment(); return w !== server && a && !a.op && !(guests && a.role !== "edit"); });
    // Gast-Raum: wer aus der Haupt-Mindmap mitliest (Besitzer, Ansehen-Code), belegt keinen Gast-Platz
    const quiet = guests && role !== "edit";
    if (quiet && role === "view" && this.peers().filter((p) => p.role === "view").length > 2 * MAX_PEOPLE) return bye({ t: "full", max: 2 * MAX_PEOPLE });
    const max = meta.rules.max ?? DEFAULT_PEOPLE;
    if (others.length >= max && !quiet) return bye({ t: "full", max, ...(guests ? { guest: true } : {}) });
    const me = { id: newId(8), role, name: null, pid, cid, perm: (pid && meta.perms?.[pid]) || null, muted: false };
    server.serializeAttachment(me);
    const [snap, ops, chat, base] = await Promise.all(["snap", "ops", "chat", "base"].map((k) => this.ctx.storage.get(k)));
    server.send(JSON.stringify({ t: "hello", hb: 1, ...(role === "owner" ? { bans: this.bans(meta, false) } : {}), seq: (base || 0) + (ops || []).length, expires: Date.now() + KEEP_MS, you: me.id, role, rules: meta.rules, max, snap, ops, chat, peers: this.peers() }));
    this.broadcast({ t: "peers", peers: this.peers() }, server);
    await this.touch();
    await this.register(meta);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Person hinauswerfen – mit allen Verbindungen desselben Geräts (zweites Fenster, hängende alte Verbindung) */
  throwOut(who) {
    for (const w of this.ctx.getWebSockets()) {
      const a = w.deserializeAttachment();
      if (!a || a.op || !(a.id === who.id || (who.pid && a.pid === who.pid))) continue;
      w.serializeAttachment(null);
      try { w.send(JSON.stringify({ t: "kicked" })); w.close(4001, "kicked"); } catch { /* weg */ }
    }
    this.broadcast({ t: "peers", peers: this.peers() });
  }
  /** Sperrliste: der Betreiber sieht alle Sperren, der Besitzer nur seine eigenen */
  bans(meta, op) {
    const one = (list, by) => Object.entries(list || {}).filter(([, v]) => !v?.with).map(([id, v]) => ({ id, by, name: v?.name || null, role: v?.role || null, at: v?.at || 0 }));
    return [...(op ? one(meta.opBanned, "op") : []), ...one(meta.banned, "owner")].sort((a, b) => b.at - a.at);
  }
  sendBans(meta) {
    for (const w of this.ctx.getWebSockets()) {
      const a = w.deserializeAttachment();
      if (a && (a.op || a.role === "owner")) try { w.send(JSON.stringify({ t: "bans", bans: this.bans(meta, !!a.op) })); } catch { /* weg */ }
    }
  }
  peers() {
    // die Geräte-Kennung (pid) bleibt beim Server; die Aufsicht ist als „Betreiber" sichtbar
    return this.ctx.getWebSockets().map((w) => w.deserializeAttachment()).filter((a) => a && (!a.op || a.visible)).map((a) => ({ id: a.id, role: a.role, name: a.name, perm: a.perm || null, muted: !!a.muted }));
  }
  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const w of this.ctx.getWebSockets()) if (w !== except && w.deserializeAttachment()) { try { w.send(s); } catch { /* weg */ } }
  }
  async touch() {
    await this.ctx.storage.put("used", Date.now());
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me || typeof raw !== "string" || raw.length > MAX_MSG + 2000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const meta = await this.ctx.storage.get("meta");
    if (!meta) { ws.send(JSON.stringify({ t: "gone" })); ws.close(4000, "gone"); return; }
    const no = (what) => ws.send(JSON.stringify({ t: "denied", what, ref: m.ref }));
    const relay = (toId, payload) => { const tgt = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.id === toId); if (tgt) try { tgt.send(JSON.stringify(payload)); } catch { /* weg */ } };
    // Ändern, Chat und Dateien einbringen: für den Betreiber wie für alle anderen (weiter unten)
    if (me.op && !["op", "snap", "chat", "prop"].includes(m.t)) {
      // Betreiber-Aufsicht: SICHTBAR im Raum und offen eingreifen (kein heimliches Mithören)
      switch (m.t) {
        case "rtc":
          // offene Sprache wie bei allen anderen – nur Verbindungsdaten weiterreichen
          if (encOk(m.m) && typeof m.to === "string") relay(m.to, { t: "rtc", from: me.id, m: m.m });
          return;
        case "kick": {
          const gone = this.ctx.getWebSockets().map((w) => w.deserializeAttachment()).find((a) => a && a.id === m.who);
          if (!gone || gone.op) return;
          // die Sperre des Betreibers gilt für alle, auch für den Besitzer, und übersteht neue Links
          meta.opBanned = meta.opBanned || {};
          const note = { name: gone.name || null, role: gone.role, at: Date.now() };
          if (gone.role === "owner") meta.opBanned["*owner"] = note;
          // Gerät des Besitzers: gehört zum selben Eintrag, steht nicht doppelt in der Liste
          if (gone.pid) meta.opBanned[gone.pid] = gone.role === "owner" ? { ...note, with: "*owner" } : note;
          await this.ctx.storage.put("meta", meta);
          this.throwOut(gone);
          this.sendBans(meta);
          ws.send(JSON.stringify({ t: "kickOk", who: m.who }));
          return;
        }
        case "unban":
          await this.unban(meta, m.who);
          return;
        case "close":
          await this.wipe(encOk(m.by) ? m.by : null, "aufsicht");
          return;
      }
      return;
    }
    switch (m.t) {
      case "name":
        if (!encOk(m.m)) return;
        me.name = m.m; ws.serializeAttachment(me);
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      case "op": {
        if (!allowed(me.role, "edit", meta.rules, me.perm)) return no("edit");
        if (!encOk(m.m)) return;
        const ops = (await this.ctx.storage.get("ops")) || [];
        ops.push(m.m);
        // zu viel auf einmal, bevor ein Gesamtstand kam → diese Änderung ablehnen statt den Raum zu beschädigen
        const size = listSize(ops, (e) => e);
        if (size > MAX_LIST + MAX_MSG) { ws.send(JSON.stringify({ t: "snapPlease" })); return no("size"); }
        await this.ctx.storage.put("ops", ops);
        const seq = ((await this.ctx.storage.get("base")) || 0) + ops.length;
        this.broadcast({ t: "op", m: m.m, from: me.id, seq }, ws);
        ws.send(JSON.stringify({ t: "ack", ref: m.ref, seq }));
        if (ops.length >= MAX_OPS || size > MAX_LIST) ws.send(JSON.stringify({ t: "snapPlease" }));
        await this.touch();
        return;
      }
      case "snap": {
        // ein Gesamtstand ersetzt die Einzeländerungen, die er schon enthält (hält den Raum klein)
        if (!allowed(me.role, "edit", meta.rules, me.perm) || !encOk(m.m)) return;
        const ops = (await this.ctx.storage.get("ops")) || [], base = (await this.ctx.storage.get("base")) || 0;
        // seq = letzte Änderung, die der Absender kannte. Was inzwischen dazukam, bleibt stehen.
        const upTo = Number.isInteger(m.seq) ? m.seq : base + ops.length;
        if (upTo < base || upTo > base + ops.length) return;
        await this.ctx.storage.put({ snap: m.m, ops: ops.slice(upTo - base), base: upTo });
        return;
      }
      case "chat": {
        if (!allowed(me.role, "chat", meta.rules, me.perm)) return no("chat");
        if (!encOk(m.m) || m.m.ct.length > 20000) return;
        const entry = { m: m.m, from: me.id, at: Date.now() };
        const chat = (await this.ctx.storage.get("chat")) || [];
        chat.push(entry); while (chat.length > MAX_CHAT || listSize(chat, (e) => e.m) > MAX_LIST) chat.shift();
        await this.ctx.storage.put("chat", chat);
        this.broadcast({ t: "chat", ...entry });
        return;
      }
      case "prop":
        // Datei einbringen: Vorschlag, Stimmen und Ergebnis an alle (nur wer bearbeiten darf)
        if (!allowed(me.role, "edit", meta.rules, me.perm)) return no("edit");
        if (!encOk(m.m)) return;
        this.broadcast({ t: "prop", m: m.m, from: me.id }, ws);
        return;
      case "rtc": {
        // Sprache: nur Verbindungsdaten weiterreichen, der Ton selbst läuft direkt zwischen den Geräten
        if (!allowed(me.role, "voice", meta.rules, me.perm)) return no("voice");
        if (!encOk(m.m) || typeof m.to !== "string") return;
        const target = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.id === m.to);
        const them = target?.deserializeAttachment();
        if (!target || !them || (!them.op && !allowed(them.role, "voice", meta.rules, them.perm))) return;
        target.send(JSON.stringify({ t: "rtc", from: me.id, m: m.m }));
        return;
      }
      case "rules":
        if (me.role !== "owner") return no("rules");
        meta.rules = cleanRules(m.rules);
        await this.ctx.storage.put("meta", meta);
        this.broadcast({ t: "rules", rules: meta.rules });
        return;
      case "perm": case "mute": {
        // Besitzer stellt Rechte einer Person einzeln ein (gilt auch, wenn sie wiederkommt) / schaltet sie stumm
        if (me.role !== "owner") return no(m.t);
        const target = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.id === m.who);
        const them = target?.deserializeAttachment();
        if (!target || !them || them.role === "owner") return;
        if (m.t === "mute") { them.muted = true; target.serializeAttachment(them); target.send(JSON.stringify({ t: "muted" })); }
        else {
          const perm = {};
          for (const k of ["edit", "chat", "voice"]) if (typeof m.perm?.[k] === "boolean") perm[k] = m.perm[k];
          them.perm = Object.keys(perm).length ? perm : null; target.serializeAttachment(them);
          if (them.pid) { meta.perms = meta.perms || {}; if (them.perm) meta.perms[them.pid] = them.perm; else delete meta.perms[them.pid]; await this.ctx.storage.put("meta", meta); }
        }
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      }
      case "unmuted":
        // Person schaltet sich selbst wieder laut
        me.muted = false; ws.serializeAttachment(me);
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      case "kick": {
        if (me.role !== "owner") return no("kick");
        const gone = this.ctx.getWebSockets().map((w) => w.deserializeAttachment()).find((a) => a && a.id === m.who);
        if (!gone || gone.op || gone.role === "owner") return;
        if (gone.pid) { meta.banned = meta.banned || {}; meta.banned[gone.pid] = { name: gone.name || null, role: gone.role, at: Date.now() }; await this.ctx.storage.put("meta", meta); }
        this.throwOut(gone);
        this.sendBans(meta);
        return;
      }
      case "unban": {
        // der Besitzer hebt nur seine eigenen Sperren auf, nicht die des Betreibers
        if (me.role !== "owner") return no("kick");
        if (typeof m.who === "string" && meta.banned?.[m.who]) { delete meta.banned[m.who]; await this.ctx.storage.put("meta", meta); }
        this.sendBans(meta);
        return;
      }
      case "relink": {
        // Besitzer erzeugt neue Links: alte gelten nicht mehr, alle anderen fliegen raus
        // (bleibt der Link zum Bearbeiten gleich, dürfen die Bearbeitenden bleiben)
        if (me.role !== "owner" || !HASH_RE.test(m.edit) || !HASH_RE.test(m.view)) return;
        const same = m.edit === meta.edit;
        meta.edit = m.edit; meta.view = m.view; if (!same) meta.banned = {};
        await this.ctx.storage.put("meta", meta);
        this.sendBans(meta);
        for (const w of this.ctx.getWebSockets()) {
          const a = w !== ws && w.deserializeAttachment();
          if (!a || (same && a.role === "edit")) continue;
          w.serializeAttachment(null); try { w.send(JSON.stringify({ t: "kicked", why: "relink" })); w.close(4001, "relink"); } catch { /* weg */ }
        }
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      }
      case "close":
        if (me.role !== "owner") return no("close");
        await this.wipe(encOk(m.by) ? m.by : null);
        return;
    }
  }

  async webSocketClose(ws) {
    ws.serializeAttachment(null);
    this.broadcast({ t: "peers", peers: this.peers() }, ws);
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {
    // Hinweis „gelöscht“ nach 30 Tagen ebenfalls entfernen
    if (!(await this.ctx.storage.get("meta"))) { await this.ctx.storage.deleteAll(); return; }
    const used = (await this.ctx.storage.get("used")) || 0;
    if (Date.now() - used >= KEEP_MS - 60000) await this.wipe(null, "abgelaufen");
    else await this.ctx.storage.setAlarm(used + KEEP_MS);
  }
  /** Raum löschen. Übrig bleibt nur ein kleiner Hinweis (wann, verschlüsselter Name des Besitzers), 30 Tage lang */
  async wipe(by = null, why = "besitzer") {
    const deleted = { at: Date.now(), by, why };
    const id = (await this.ctx.storage.get("meta"))?.id;
    for (const w of this.ctx.getWebSockets()) { try { w.send(JSON.stringify({ t: "gone", deleted })); w.close(4000, "gone"); } catch { /* weg */ } }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put("deleted", deleted);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    if (id && this.env?.REG) try { await this.env.REG.get(this.env.REG.idFromName("registry")).fetch("https://reg/remove", { method: "POST", body: JSON.stringify({ id }) }); } catch { /* egal */ }
  }
}

/** gültiger Betreiber-Code? */
async function isOperator(env, t) { return !!env.OPERATOR_TOKEN_HASH && typeof t === "string" && await sha256(t) === env.OPERATOR_TOKEN_HASH; }
/** alle Räume aus dem Verzeichnis, mit Personenzahl und Sperren aus dem Raum selbst (die neuesten 200) */
async function opRooms(env) {
  const { rooms } = await (await env.REG.get(env.REG.idFromName("registry")).fetch("https://reg/list")).json();
  return Promise.all(rooms.map(async (r, i) => {
    let info = {};
    if (i < 200) try { const x = await env.ROOMS.get(env.ROOMS.idFromName(r.id)).fetch("https://room/op-info"); if (x.ok) info = await x.json(); } catch { /* Raum antwortet nicht */ }
    return { ...r, people: info.people ?? null, bans: info.bans ?? [] };
  }));
}

const PAGE_KEEP_MS = 365 * 24 * 3600 * 1000;   // Kundenseite: ein Jahr nach der letzten Aktualisierung gelöscht
/** Eine Kundenseite. Gespeichert: Prüfsumme des Betriebs-Codes und der verschlüsselte Inhalt, sonst nichts. */
export class CustomerPage {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const url = new URL(request.url), st = this.ctx.storage, at = Date.now();
    const cur = await st.get("page");
    const save = async (secret, page) => { await st.put("page", { secret, at, page: { iv: page.iv, ct: page.ct, ...(page.z === 1 ? { z: 1 } : {}) } }); await st.setAlarm(at + PAGE_KEEP_MS); return json({ at }, 200, {}); };
    if (url.pathname === "/new") {
      if (cur) return json({ error: "gibt es schon" }, 409, {});
      const d = await request.json();
      return save(d.secret, d.page);
    }
    if (!cur) return json({ error: "gone" }, (await st.get("off")) ? 410 : 404, {});
    if (request.method === "GET") return json(url.searchParams.get("at") === String(cur.at) ? { at: cur.at, same: true } : { at: cur.at, page: cur.page }, 200, {});
    const d = await request.json();
    if (typeof d.secret !== "string" || await sha256(d.secret) !== cur.secret) return json({ error: "darf nicht" }, 403, {});
    if (url.pathname === "/off") { await st.deleteAlarm(); await st.deleteAll(); await st.put("off", at); await st.setAlarm(at + KEEP_MS); return json({ ok: true }, 200, {}); }
    return encOk(d.page) ? save(cur.secret, d.page) : json({ error: "Format" }, 400, {});
  }
  /** abgelaufen (oder der Merker „abgeschaltet“ nach 30 Tagen): alles weg */
  async alarm() { await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const h = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method === "POST" && url.pathname === "/r") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      const t = await request.text();
      if (t.length > MAX_MSG + 2000) return json({ error: "zu gross" }, 413, h);
      let d; try { d = JSON.parse(t); } catch { return json({ error: "kein JSON" }, 400, h); }
      if (!d || !HASH_RE.test(d.owner) || !HASH_RE.test(d.edit) || !HASH_RE.test(d.view) || !encOk(d.snap)) return json({ error: "Format" }, 400, h);
      const id = newId(14);
      const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
      const r = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ id, owner: d.owner, edit: d.edit, view: d.view, rules: d.rules, snap: d.snap, op: d.op }) });
      if (!r.ok) return json({ error: "Raum nicht angelegt" }, 500, h);
      return json({ id }, 201, h);
    }
    const pg = /^\/v(?:\/([A-Za-z0-9]+)(\/off)?)?$/.exec(url.pathname);
    if (pg && (request.method === "POST" || (request.method === "GET" && pg[1] && !pg[2]))) {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (pg[1] && !ID_RE.test(pg[1])) return json({ error: "gone" }, 404, h);
      let body;
      if (request.method === "POST") {
        body = await request.text();
        if (body.length > MAX_MSG + 2000) return json({ error: "zu gross" }, 413, h);
        let d; try { d = JSON.parse(body); } catch { d = null; }
        if (!d || (!pg[1] && (!HASH_RE.test(d.secret) || !encOk(d.page)))) return json({ error: "Format" }, 400, h);
      }
      const id = pg[1] || newId(16);
      const r = await env.PAGES.get(env.PAGES.idFromName(id)).fetch(`https://page/${pg[1] ? (pg[2] ? "off" : "") : "new"}${url.search}`, { method: request.method, body });
      const out = await r.json();
      return json(pg[1] || !r.ok ? out : { id, ...out }, pg[1] || !r.ok ? r.status : 201, { ...h, "Cache-Control": "no-store" });
    }
    if (request.method === "POST" && url.pathname === "/hit") {
      if (!originOk(origin) || origin === "null") return json({ error: "Herkunft" }, 403, h);
      const t = await request.text();
      let d; try { d = t.length > 300 ? null : JSON.parse(t); } catch { d = null; }
      if (!d || typeof d.id !== "string" || !/^[a-f0-9]{16}$/.test(d.id) || !HIT_AREAS.includes(d.a)) return json({ error: "Format" }, 400, h);
      const r = await env.REG.get(env.REG.idFromName("stats")).fetch("https://reg/hit", { method: "POST", body: JSON.stringify({ id: d.id, a: d.a, first: d.first === true, n: d.n === true, off: d.off === true }) });
      return json(await r.json(), r.status, h);
    }
    if (request.method === "GET" && url.pathname === "/op/stats") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!await isOperator(env, url.searchParams.get("t"))) return json({ error: "kein Betreiber" }, 403, h);
      return json(await (await env.REG.get(env.REG.idFromName("stats")).fetch("https://reg/stats")).json(), 200, { ...h, "Cache-Control": "no-store" });
    }
    const cd = /^\/code\/(new|poll|answer|stop|ask|get)$/.exec(url.pathname);
    if (cd && request.method === "POST") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      const t = await request.text();
      if (t.length > 4000) return json({ error: "zu gross" }, 413, h);
      let d; try { d = JSON.parse(t); } catch { d = null; }
      if (!d || typeof d !== "object") return json({ error: "kein JSON" }, 400, h);
      // IPv6: ein Anschluss hat ein ganzes /64-Netz
      const ip = request.headers.get("CF-Connecting-IP") || "", net = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
      const r = await env.REG.get(env.REG.idFromName("codes")).fetch(`https://reg/code/${cd[1]}`, { method: "POST", body: JSON.stringify(d), headers: { "X-Von": net } });
      return new Response(r.body, { status: r.status, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    // Betreiber-Aufsicht: öffentlichen Schlüssel holen (zum Verschlüsseln des Raumschlüssels beim Anlegen)
    if (request.method === "GET" && url.pathname === "/op/pubkey") return json({ pub: env.OPERATOR_PUBKEY || null }, 200, h);
    // Betreiber-Aufsicht: alle Räume auflisten (nur mit gültigem Betreiber-Code)
    if (request.method === "GET" && url.pathname === "/op/rooms") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!env.OPERATOR_TOKEN_HASH || await sha256(url.searchParams.get("t") || "") !== env.OPERATOR_TOKEN_HASH) return json({ error: "kein Betreiber" }, 403, h);
      if (!env.REG) return json({ rooms: [] }, 200, { ...h, "Cache-Control": "no-store" });
      const rooms = await opRooms(env);
      return json({ rooms: rooms.map(({ bans, ...r }) => r) }, 200, { ...h, "Cache-Control": "no-store" });
    }
    if (request.method === "GET" && url.pathname === "/op/bans") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!await isOperator(env, url.searchParams.get("t"))) return json({ error: "kein Betreiber" }, 403, h);
      const rooms = env.REG ? await opRooms(env) : [];
      const bans = rooms.flatMap((r) => r.bans.map(({ id, ...b }) => ({ room: r.id, who: id, ...b }))).sort((a, b) => b.at - a.at);
      return json({ bans }, 200, { ...h, "Cache-Control": "no-store" });
    }
    if (request.method === "POST" && (url.pathname === "/op/unban" || url.pathname === "/op/close")) {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      const t = await request.text();
      if (t.length > 5000) return json({ error: "zu gross" }, 413, h);
      let d; try { d = JSON.parse(t); } catch { return json({ error: "kein JSON" }, 400, h); }
      if (!await isOperator(env, d?.t)) return json({ error: "kein Betreiber" }, 403, h);
      if (typeof d.room !== "string" || !ID_RE.test(d.room)) return json({ error: "gone" }, 404, h);
      const r = await env.ROOMS.get(env.ROOMS.idFromName(d.room)).fetch(`https://room/op-${url.pathname.slice(4)}`, { method: "POST", body: JSON.stringify({ who: d.who, by: d.by }) });
      return json(await r.json(), r.status, h);
    }
    const inf = /^\/r\/([A-Za-z0-9]+)\/info$/.exec(url.pathname);
    if (inf && request.method === "GET") {
      if (!ID_RE.test(inf[1])) return json({ error: "gone" }, 404, h);
      const r = await env.ROOMS.get(env.ROOMS.idFromName(inf[1])).fetch(`https://room/info?t=${encodeURIComponent(url.searchParams.get("t") || "")}`);
      return new Response(r.body, { status: r.status, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const adm = /^\/r\/([A-Za-z0-9]+)\/admin$/.exec(url.pathname);
    if (adm && request.method === "POST") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!ID_RE.test(adm[1])) return json({ error: "gone" }, 404, h);
      const body = await request.text();
      if (body.length > 5000) return json({ error: "zu gross" }, 413, h);
      const r = await env.ROOMS.get(env.ROOMS.idFromName(adm[1])).fetch(`https://room/admin?t=${encodeURIComponent(url.searchParams.get("t") || "")}`, { method: "POST", body });
      return new Response(r.body, { status: r.status, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });
    }
    const img = /^\/r\/([A-Za-z0-9]+)\/a(?:\/[A-Za-z0-9_-]{1,60}\/\d{1,3})?$/.exec(url.pathname);
    if (img && (request.method === "GET" || request.method === "POST")) {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!ID_RE.test(img[1])) return json({ error: "gone" }, 404, h);
      let body; if (request.method === "POST") { body = await request.text(); if (body.length > MAX_PART + 2000) return json({ error: "zu gross" }, 413, h); }
      const r = await env.ROOMS.get(env.ROOMS.idFromName(img[1])).fetch(`https://room${url.pathname}${url.search}`, { method: request.method, body });
      return new Response(r.body, { status: r.status, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const m = /^\/r\/([A-Za-z0-9]+)\/ws$/.exec(url.pathname);
    if (m && request.method === "GET") {
      if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);
      if (!ID_RE.test(m[1])) return json({ error: "Raum" }, 404, h);
      const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
      return stub.fetch(request);
    }
    if (request.method === "GET" && url.pathname === "/") return new Response("bkbCAD X Live-Räume laufen.", { headers: { ...h, "Content-Type": "text/plain; charset=utf-8" } });
    return json({ error: "nicht gefunden" }, 404, h);
  },
};
