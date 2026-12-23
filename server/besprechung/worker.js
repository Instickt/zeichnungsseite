/**
 * bkbCAD X – Besprechungen (Ton, Kamera und Chat für bis zu 6 Personen).
 *
 * Ton und Bild laufen direkt von Gerät zu Gerät (WebRTC). Dieser Server reicht nur die
 * Verbindungsdaten weiter, verteilt den Chat und achtet auf die Spielregeln:
 * wer sprechen, chatten, die Kamera oder den Bildschirm zeigen darf, wer stumm ist,
 * wer Sitzungsadmin ist, wer im Warteraum steht und wer gesperrt ist.
 *
 * Zwei Arten von Durable Objects:
 *   Besprechung – ein Raum. Chat liegt nur im Raum und wird beim Beenden gelöscht.
 *   Zentrale    – eine einzige Instanz: Liste der offenen Räume, Meldungen, Sperren.
 *
 * Wege:
 *   POST /b                       → Raum anlegen { title, rules, max, leit (SHA-256 des Leitungs-Codes) }
 *   GET  /b/<id>                  → Kurzinfo für die Einladung { title, count, max }
 *   GET  /b/<id>/ws               → WebSocket in den Raum
 *   POST /op/<aktion>             → Betreiber (Kopfzeile X-Betreiber = Code aus BETREIBER_CODE)
 *
 * Betreiber-Code: als Geheimnis BETREIBER_CODE in Cloudflare hinterlegen, nie im Code.
 * Nach 5 falschen Versuchen ist ein Anschluss 15 Minuten gesperrt.
 */

const ORIGINS = ["https://instickt.github.io", "https://www.shop-bkb.de"];
const MAX_LIMIT = 6;           // mehr geht von Gerät zu Gerät nicht zuverlässig
const MAX_CHAT = 150;
const MAX_TEXT = 2000;
const KEEP_MS = 30 * 24 * 3600 * 1000; // unbenutzte Räume verschwinden nach 30 Tagen
// Haben alle den Raum verlassen, schließt er sich nach dieser Zeit von selbst (kurzes Neuladen schadet so nicht)
const LEER_MS = 2 * 60 * 1000;
export const leerMs = (env) => Math.max(1000, Number(env?.LEER_MS) || LEER_MS);
const ID_RE = /^[A-Za-z0-9]{10,24}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const DEV_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const DAUER = { "24h": 24 * 3600 * 1000, "1w": 7 * 24 * 3600 * 1000, "1m": 30 * 24 * 3600 * 1000, "immer": 0 };
const GRUENDE = ["missbrauch", "gewalt", "belaestigung", "anderes"];

function originOk(o) { return ORIGINS.includes(o) || o === "null" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o); }
function cors(o) {
  return { "Access-Control-Allow-Origin": originOk(o) ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Betreiber", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
function json(b, s = 200, h = {}) { return new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } }); }
function newId(n = 12) {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => a[b % a.length]).join("");
}
export async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
const str = (v, n) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

/** Spielregeln säubern */
export function cleanRules(r) {
  r = r || {};
  return {
    warteraum: r.warteraum !== false,
    neuStumm: r.neuStumm !== false,
    chat: r.chat !== false,
    kamera: r.kamera !== false,
    bildschirm: r.bildschirm === true,
  };
}
export function cleanMax(m) { const n = Math.round(Number(m)); return Number.isFinite(n) ? Math.min(MAX_LIMIT, Math.max(2, n)) : MAX_LIMIT; }
/** Rechte einer neuen Person nach den Spielregeln */
export function startRechte(rules, role) {
  if (role === "leitung" || role === "betreiber") return { sprechen: true, chatten: true, kamera: true, bildschirm: true };
  return { sprechen: true, chatten: rules.chat, kamera: rules.kamera, bildschirm: rules.bildschirm };
}
export const isMod = (role) => role === "leitung" || role === "admin" || role === "betreiber";
/** Ende einer Sperre (0 = für immer) */
export function sperrEnde(dauer, now = Date.now()) { return dauer === "immer" ? 0 : now + (DAUER[dauer] ?? DAUER["24h"]); }
export function sperreAktiv(b, now = Date.now()) { return !!b && (b.until === 0 || b.until > now); }

async function ipHash(request) { return sha256("bkb-ip:" + (request.headers.get("CF-Connecting-IP") || "lokal")); }
function zentrale(env) { return env.ZENTRALE.get(env.ZENTRALE.idFromName("zentrale")); }
async function zcall(env, path, body) {
  const r = await zentrale(env).fetch("https://z" + path, { method: "POST", body: JSON.stringify(body || {}) });
  return r.json();
}

/* ======================================================================= */

export class Besprechung {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/init") return this.init(await request.json());
    if (url.pathname === "/info") {
      const meta = await this.ctx.storage.get("meta");
      return meta ? json({ title: meta.title, count: this.inRoom().length, max: meta.max }) : json({ error: "weg" }, 404);
    }
    if (url.pathname === "/op") return this.op(await request.json());
    return this.join(request);
  }

  async init(d) {
    if (await this.ctx.storage.get("meta")) return json({ error: "gibt es schon" }, 409);
    const meta = { id: d.id, title: d.title, rules: cleanRules(d.rules), max: cleanMax(d.max), leit: d.leit, created: Date.now(), blocked: [] };
    await this.ctx.storage.put({ meta, chat: [], used: Date.now() });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return json({ ok: true }, 201);
  }

  /** alle verbundenen Personen (mit Daten) */
  all() { return this.ctx.getWebSockets().map((w) => ({ w, p: w.deserializeAttachment() })).filter((x) => x.p && !x.p.pending); }
  inRoom() { return this.all().filter((x) => !x.p.wartet); }
  pub(p) { return { id: p.id, name: p.name, role: p.role, r: p.r, stumm: p.stumm, mic: p.mic, cam: p.cam, screen: p.screen, hand: p.hand, wartet: !!p.wartet, seit: p.seit }; }
  peers() { return this.all().filter((x) => x.p.role !== "betreiber" || x.p.sichtbar).map((x) => this.pub(x.p)); }
  send(w, m) { try { w.send(JSON.stringify(m)); } catch { /* weg */ } }
  broadcast(m, onlyRoom = true) { const s = JSON.stringify(m); for (const x of onlyRoom ? this.inRoom() : this.all()) { try { x.w.send(s); } catch { /* weg */ } } }
  sendPeers() { const peers = this.peers(); for (const x of this.all()) this.send(x.w, x.p.wartet ? { t: "wait" } : { t: "peers", peers }); }
  info(text) { this.broadcast({ t: "info", text, at: Date.now() }); }
  find(id) { return this.all().find((x) => x.p.id === id); }

  async register() {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return;
    const room = this.inRoom().filter((x) => x.p.role !== "betreiber");
    try {
      await zcall(this.env, "/room", { id: meta.id, title: meta.title, max: meta.max, created: meta.created, count: room.length, names: room.map((x) => x.p.name) });
    } catch { /* Zentrale nicht erreichbar – Raum läuft trotzdem */ }
  }

  async join(request) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "WebSocket erwartet" }, 426);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pending: true, ip: await ipHash(request) });
    return new Response(null, { status: 101, webSocket: client });
  }

  async hello(ws, m) {
    const pend = ws.deserializeAttachment();
    const bye = (why, extra = {}) => { ws.serializeAttachment(null); this.send(ws, { t: "denied", why, ...extra }); try { ws.close(4000, why); } catch { /* weg */ } };
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return bye("ended");
    const name = str(m.name, 40);
    const dev = DEV_RE.test(m.dev || "") ? m.dev : null;
    if (!name || !dev) return bye("name");
    let role = "teil";
    if (typeof m.op === "string" && m.op) {
      const ok = await zcall(this.env, "/opcheck", { code: m.op, ip: pend.ip });
      if (!ok.ok) return bye("code");
      role = "betreiber";
    } else if (typeof m.leit === "string" && (await sha256(m.leit)) === meta.leit) role = "leitung";
    if (role !== "betreiber") {
      const ban = await zcall(this.env, "/bancheck", { dev, ip: pend.ip });
      if (ban.ban) return bye("banned", { until: ban.ban.until });
      if (role !== "leitung" && meta.blocked.includes(dev)) return bye("kicked");
      const count = this.inRoom().filter((x) => x.p.role !== "betreiber" && x.p.dev !== dev).length + this.all().filter((x) => x.p.wartet && x.p.dev !== dev).length;
      if (count >= meta.max) return bye("full", { max: meta.max });
    }
    // dasselbe Gerät noch einmal (z. B. neu geladen) → alte Verbindung schließen
    for (const x of this.all()) if (x.p.dev === dev && x.w !== ws) { x.w.serializeAttachment(null); try { x.w.close(4002, "again"); } catch { /* weg */ } }
    const wasAdmin = (meta.admins || []).includes(dev);
    if (role === "teil" && wasAdmin) role = "admin";
    const wartet = role === "teil" && meta.rules.warteraum;
    const me = {
      id: newId(8), dev, ip: pend.ip, name, role, r: startRechte(meta.rules, role),
      stumm: role === "teil" && meta.rules.neuStumm, mic: false, cam: false, screen: false, hand: false,
      wartet, seit: Date.now(), sichtbar: role === "betreiber",
    };
    ws.serializeAttachment(me);
    if (wartet) {
      this.send(ws, { t: "wait", title: meta.title });
      this.sendPeers();
      return;
    }
    await this.welcome(ws, me, meta);
  }

  async welcome(ws, me, meta) {
    const chat = (await this.ctx.storage.get("chat")) || [];
    this.send(ws, { t: "welcome", you: me.id, role: me.role, title: meta.title, rules: meta.rules, max: meta.max, chat, ice: await this.ice(me) });
    this.sendPeers();
    if (me.role === "betreiber") this.info("Der Betreiber ist der Besprechung beigetreten.");
    await this.ctx.storage.put("used", Date.now());
    await this.ctx.storage.delete("leerSeit");
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    await this.register();
  }
  /** Wege für diese Person: TURN nur für Eingelassene und nur, solange der Freibetrag sicher reicht */
  async ice(me) {
    if (!me || me.wartet || !sec(this.env, "TURN_KEY_ID")) return STUN_ONLY;
    let ok = false;
    try { ok = !!(await zcall(this.env, "/turnok", {})).ok; } catch { ok = false; }
    if (!ok) return STUN_ONLY;
    const meta = await this.ctx.storage.get("meta");
    return iceServers(this.env, fetch, meta?.id || "");
  }
  /** niemand mehr im Raum (Wartende und der Betreiber zählen nicht) */
  leer() { return this.inRoom().filter((x) => x.p.role !== "betreiber").length === 0; }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 64000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment();
    if (!att) return;
    if (att.pending) { if (m.t === "hello") await this.hello(ws, m); return; }
    const me = att;
    const meta = await this.ctx.storage.get("meta");
    if (!meta) { this.send(ws, { t: "ended" }); return; }
    const save = () => ws.serializeAttachment(me);
    const no = (what) => this.send(ws, { t: "no", what });
    if (me.wartet) return; // im Warteraum darf man nichts
    switch (m.t) {
      case "ice": {
        // Erneuerung vor Ablauf; höchstens alle 20 Minuten je Person
        const now = Date.now();
        if (now - (me.iceAt || 0) < 20 * 60 * 1000) return;
        me.iceAt = now; save();
        this.send(ws, { t: "ice", iceServers: await this.ice(me) });
        return;
      }
      case "me": {
        me.mic = !!m.mic && me.r.sprechen && !me.stumm;
        me.cam = !!m.cam && me.r.kamera;
        me.screen = !!m.screen && me.r.bildschirm;
        if (typeof m.hand === "boolean") { if (m.hand && !me.hand) this.info(`${me.name} meldet sich.`); me.hand = m.hand; }
        save(); this.sendPeers(); return;
      }
      case "chat": {
        if (!me.r.chatten) return no("chat");
        const text = str(m.text, MAX_TEXT);
        if (!text) return;
        const entry = { id: newId(8), from: me.id, name: me.name, text, at: Date.now() };
        const chat = (await this.ctx.storage.get("chat")) || [];
        chat.push(entry); while (chat.length > MAX_CHAT) chat.shift();
        await this.ctx.storage.put("chat", chat);
        this.broadcast({ t: "chat", ...entry });
        return;
      }
      case "rtc": {
        const target = this.find(m.to);
        if (!target || target.p.wartet || typeof m.data !== "object") return;
        this.send(target.w, { t: "rtc", from: me.id, data: m.data });
        return;
      }
      case "report": {
        const reason = GRUENDE.includes(m.reason) ? m.reason : "anderes";
        const about = this.find(m.about)?.p;
        const chat = (await this.ctx.storage.get("chat")) || [];
        const msg = typeof m.msg === "string" ? chat.find((c) => c.id === m.msg) : null;
        const of = about ? chat.filter((c) => c.from === about.id).slice(-10) : msg ? [msg] : [];
        await zcall(this.env, "/report", {
          room: meta.id, title: meta.title, reason, note: str(m.note, 500), by: me.name,
          about: about ? { id: about.id, name: about.name, dev: about.dev, ip: about.ip } : msg ? { name: msg.name } : null,
          msg: msg ? { name: msg.name, text: msg.text, at: msg.at } : null, lines: of.map((c) => ({ name: c.name, text: c.text, at: c.at })),
        });
        this.send(ws, { t: "reported" });
        return;
      }
    }
    // ab hier: nur Leitung, Sitzungsadmins und Betreiber
    if (!isMod(me.role)) return no("rechte");
    const target = typeof m.id === "string" ? this.find(m.id) : null;
    const t = target?.p;
    const protectedFrom = (p) => p && (p.role === "betreiber" || (p.role === "leitung" && me.role !== "betreiber"));
    switch (m.t) {
      case "set": {
        if (!t || protectedFrom(t)) return;
        for (const k of ["sprechen", "chatten", "kamera", "bildschirm"]) if (typeof m.r?.[k] === "boolean") t.r[k] = m.r[k];
        if (!t.r.sprechen) t.mic = false;
        if (!t.r.kamera) t.cam = false;
        if (!t.r.bildschirm) t.screen = false;
        target.w.serializeAttachment(t); this.sendPeers(); return;
      }
      case "stumm": {
        if (!t || protectedFrom(t)) return;
        t.stumm = !!m.on; if (t.stumm) t.mic = false; else { t.r.sprechen = true; t.hand = false; }
        target.w.serializeAttachment(t); this.sendPeers();
        if (!t.stumm) this.info(`${me.name} hat ${t.name} das Wort erteilt.`);
        return;
      }
      case "alleStumm": {
        for (const x of this.inRoom()) if (!isMod(x.p.role)) { x.p.stumm = true; x.p.mic = false; x.w.serializeAttachment(x.p); }
        this.sendPeers(); this.info(`${me.name} hat alle stumm geschaltet.`); return;
      }
      case "admin": {
        if (me.role === "admin" || !t || t.role === "leitung" || t.role === "betreiber") return no("rechte");
        t.role = m.on ? "admin" : "teil";
        t.r = m.on ? startRechte(meta.rules, "leitung") : t.r;
        if (m.on) t.stumm = false;
        meta.admins = (meta.admins || []).filter((d) => d !== t.dev);
        if (m.on) meta.admins.push(t.dev);
        await this.ctx.storage.put("meta", meta);
        target.w.serializeAttachment(t); this.sendPeers();
        this.info(m.on ? `${t.name} ist jetzt Sitzungsadmin.` : `${t.name} ist kein Sitzungsadmin mehr.`);
        return;
      }
      case "einlassen": {
        if (!t || !t.wartet) return;
        if (m.ja) { t.wartet = false; target.w.serializeAttachment(t); await this.welcome(target.w, t, meta); this.info(`${t.name} ist dazugekommen.`); }
        else { target.w.serializeAttachment(null); this.send(target.w, { t: "denied", why: "abgewiesen" }); try { target.w.close(4000, "abgewiesen"); } catch { /* weg */ } this.sendPeers(); }
        return;
      }
      case "kick": {
        if (!t || protectedFrom(t) || t.role === "admin" && me.role === "admin") return no("rechte");
        if (!meta.blocked.includes(t.dev)) meta.blocked.push(t.dev);
        await this.ctx.storage.put("meta", meta);
        this.drop(target.w, "kicked");
        this.info(`${t.name} wurde aus der Besprechung entfernt.`);
        await this.register();
        return;
      }
      case "rules": {
        if (me.role !== "leitung") return no("rechte");
        meta.rules = cleanRules(m.rules);
        if (m.title) meta.title = str(m.title, 80) || meta.title;
        await this.ctx.storage.put("meta", meta);
        this.broadcast({ t: "rules", rules: meta.rules, title: meta.title });
        return;
      }
      case "end": {
        if (me.role === "admin") return no("rechte");
        await this.end(me.role === "betreiber" ? "betreiber" : "leitung");
        return;
      }
    }
  }

  drop(w, why) { w.serializeAttachment(null); this.send(w, { t: "denied", why }); try { w.close(4001, why); } catch { /* weg */ } this.sendPeers(); }

  /** Betreiber-Aktionen (über die Zentrale/den Worker, nicht über den Raum-WebSocket) */
  async op(d) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta) return json({ error: "weg" }, 404);
    if (d.a === "peers") return json({ title: meta.title, max: meta.max, created: meta.created, peers: this.all().filter((x) => x.p.role !== "betreiber").map((x) => ({ ...this.pub(x.p) })) });
    if (d.a === "end") { await this.end("betreiber"); return json({ ok: true }); }
    if (d.a === "ban") {
      const x = this.find(d.peer);
      const dev = x?.p.dev || d.dev, ip = x?.p.ip || d.ip, name = x?.p.name || d.name || "?";
      if (!dev && !ip) return json({ error: "nicht im Raum" }, 404);
      await zcall(this.env, "/ban", { dev, ip, name, reason: str(d.reason, 200), dauer: d.dauer, room: meta.title });
      if (x) { this.drop(x.w, "banned"); this.info(`${name} wurde vom Betreiber ausgeschlossen.`); }
      await this.register();
      return json({ ok: true });
    }
    return json({ error: "Aktion" }, 400);
  }

  async end(by) {
    for (const x of this.all()) { x.w.serializeAttachment(null); this.send(x.w, { t: "ended", by }); try { x.w.close(4000, "ended"); } catch { /* weg */ } }
    const meta = await this.ctx.storage.get("meta");
    if (meta) { try { await zcall(this.env, "/gone", { id: meta.id }); } catch { /* egal */ } }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async webSocketClose(ws) {
    const p = ws.deserializeAttachment();
    ws.serializeAttachment(null);
    if (!p || p.pending) return;
    this.sendPeers();
    if (!p.wartet) this.broadcast({ t: "left", id: p.id });
    if (this.inRoom().length === 0) await this.ctx.storage.put("chat", []); // leerer Raum: Chat weg
    if (this.leer()) {
      // alle weg: gleich schließen, wenn nach kurzer Zeit niemand zurück ist
      const now = Date.now();
      await this.ctx.storage.put("leerSeit", now);
      await this.ctx.storage.setAlarm(now + leerMs(this.env));
    }
    await this.register();
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {
    const leerSeit = await this.ctx.storage.get("leerSeit");
    if (leerSeit && this.leer()) {
      if (Date.now() - leerSeit >= leerMs(this.env) - 2000) { await this.end("leer"); return; }
      await this.ctx.storage.setAlarm(leerSeit + leerMs(this.env));
      return;
    }
    const used = (await this.ctx.storage.get("used")) || 0;
    if (Date.now() - used >= KEEP_MS - 60000) await this.end("zeit");
    else await this.ctx.storage.setAlarm(used + KEEP_MS);
  }
}

/* ======================================================================= */

export class Zentrale {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async get(k, d) { return (await this.ctx.storage.get(k)) ?? d; }

  async fetch(request) {
    const url = new URL(request.url);
    const d = await request.json().catch(() => ({}));
    const now = Date.now();
    switch (url.pathname) {
      case "/room": {
        const rooms = await this.get("rooms", {});
        rooms[d.id] = { ...(rooms[d.id] || {}), ...d, seen: now };
        await this.ctx.storage.put("rooms", rooms);
        return json({ ok: true });
      }
      case "/gone": {
        const rooms = await this.get("rooms", {});
        delete rooms[d.id];
        await this.ctx.storage.put("rooms", rooms);
        return json({ ok: true });
      }
      case "/bancheck": {
        const bans = (await this.get("bans", [])).filter((b) => sperreAktiv(b, now));
        const ban = bans.find((b) => (d.dev && b.dev === d.dev) || (d.ip && b.ip === d.ip)) || null;
        return json({ ban: ban ? { until: ban.until } : null });
      }
      case "/ban": {
        const bans = (await this.get("bans", [])).filter((b) => sperreAktiv(b, now));
        bans.push({ id: newId(8), dev: d.dev || null, ip: d.ip || null, name: d.name, reason: d.reason, room: d.room, at: now, until: sperrEnde(d.dauer, now), dauer: d.dauer in DAUER ? d.dauer : "24h" });
        await this.ctx.storage.put("bans", bans);
        await this.log({ a: "sperre", name: d.name, dauer: d.dauer });
        return json({ ok: true });
      }
      case "/report": {
        const reports = await this.get("reports", []);
        reports.unshift({ id: newId(8), at: now, offen: true, ...d });
        while (reports.length > 500) reports.pop();
        await this.ctx.storage.put("reports", reports);
        return json({ ok: true });
      }
      case "/opcheck": return json({ ok: await this.codeOk(d.code, d.ip) });
      case "/turnok": return json(await this.turnCheck(now));
      case "/overview": {
        const reports = await this.get("reports", []);
        const flagged = new Set(reports.filter((r) => r.offen).map((r) => r.room));
        // leere Räume nur zeigen, wenn es dazu offene Meldungen gibt
        const rooms = Object.values(await this.get("rooms", {})).filter((r) => now - r.seen < 6 * 3600 * 1000 && (r.count > 0 || flagged.has(r.id)));
        const bans = (await this.get("bans", [])).filter((b) => sperreAktiv(b, now)).map(({ ip, dev, ...b }) => ({ ...b, geraet: !!dev, anschluss: !!ip }));
        return json({ turn: await this.turnCheck(now), rooms, reports: reports.map(({ about, ...r }) => ({ ...r, about: about ? { id: about.id, name: about.name } : null })), bans, log: (await this.get("log", [])).slice(0, 50) });
      }
      case "/unban": {
        const bans = await this.get("bans", []);
        const b = bans.find((x) => x.id === d.id);
        await this.ctx.storage.put("bans", bans.filter((x) => x.id !== d.id));
        if (b) await this.log({ a: "entsperrt", name: b.name });
        return json({ ok: true });
      }
      case "/reportdone": {
        const reports = await this.get("reports", []);
        for (const r of reports) if (r.id === d.id) r.offen = false;
        await this.ctx.storage.put("reports", reports);
        return json({ ok: true });
      }
      case "/reportban": {
        // Sperre aus einer Meldung heraus (wenn die Person den Raum schon verlassen hat)
        const r = (await this.get("reports", [])).find((x) => x.id === d.id);
        if (!r?.about?.dev && !r?.about?.ip) return json({ error: "keine Kennung" }, 404);
        return this.fetch(new Request("https://z/ban", { method: "POST", body: JSON.stringify({ dev: r.about.dev, ip: r.about.ip, name: r.about.name, reason: d.reason, dauer: d.dauer, room: r.title }) }));
      }
    }
    return json({ error: "?" }, 404);
  }

  async log(e) {
    const log = await this.get("log", []);
    log.unshift({ at: Date.now(), ...e });
    while (log.length > 300) log.pop();
    await this.ctx.storage.put("log", log);
  }

  /** Betreiber-Code prüfen, mit Sperre nach 5 Fehlversuchen je Anschluss */
  /** Darf gerade TURN ausgegeben werden? Höchstens alle 10 Minuten bei Cloudflare nachfragen. */
  async turnCheck(now = Date.now()) {
    const c = await this.get("turnCheck", null);
    if (c && now - c.at < 10 * 60 * 1000 && c.month === monthStart(now)) return c;
    const u = await turnUsage(this.env, fetch, now);
    const res = { ...u, at: now, month: monthStart(now) };
    await this.ctx.storage.put("turnCheck", res);
    return res;
  }
  async codeOk(code, ip) {
    const soll = this.env.BETREIBER_CODE;
    if (!soll || typeof code !== "string") return false;
    const tries = await this.get("tries", {});
    const t = tries[ip] || { n: 0, at: 0 };
    if (t.n >= 5 && Date.now() - t.at < 15 * 60 * 1000) return false;
    const ok = (await sha256("c:" + code)) === (await sha256("c:" + soll));
    if (ok) delete tries[ip]; else tries[ip] = { n: (Date.now() - t.at > 15 * 60 * 1000 ? 0 : t.n) + 1, at: Date.now() };
    await this.ctx.storage.put("tries", tries);
    return ok;
  }
}

/* ---------- Weg zwischen den Geräten (STUN/TURN) ---------- */
/**
 * Nur STUN reicht oft nicht: Handy-Netze und viele Router lassen keine direkte Verbindung zu.
 * Dann läuft Ton/Bild verschlüsselt über den TURN-Dienst von Cloudflare (sieht nichts vom Inhalt).
 * Zugangsdaten sind kurzlebig und werden hier aus dem TURN-Schlüssel erzeugt (Secrets TURN_KEY_ID, TURN_KEY_TOKEN).
 */
export const STUN_ONLY = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
// (Zahlen nicht direkt exportieren – Cloudflare hält benannte Exporte für Einstiegspunkte)
export const TURN_CONF = { ttl: 3 * 3600, limitGb: 700 }; // ttl in Sekunden; der Raum erneuert rechtzeitig
const TURN_TTL = TURN_CONF.ttl;
/** Geheimnis ohne Leerzeichen/Zeilenumbruch am Rand (beim Einfügen im Dashboard passiert das leicht) */
export function sec(env, k) { return String(env?.[k] ?? "").trim(); }
/** TURN-Zugang für genau eine Person in einem Raum erzeugen (nur aus dem Raum heraus aufgerufen) */
export async function iceServers(env, fetchFn = fetch, room = "") {
  if (!sec(env, "TURN_KEY_ID") || !sec(env, "TURN_KEY_TOKEN")) return STUN_ONLY;
  try {
    const r = await fetchFn(`https://rtc.live.cloudflare.com/v1/turn/keys/${sec(env, "TURN_KEY_ID")}/credentials/generate-ice-servers`, {
      method: "POST", headers: { Authorization: `Bearer ${sec(env, "TURN_KEY_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TURN_TTL, ...(room ? { customIdentifier: `raum-${room}`.slice(0, 64) } : {}) }),
    });
    if (!r.ok) return STUN_ONLY;
    const j = await r.json();
    if (!Array.isArray(j.iceServers) || !j.iceServers.length) return STUN_ONLY;
    // Port 53 blockieren manche Browser – diese Adressen weglassen
    return j.iceServers.map((x) => ({ ...x, urls: (Array.isArray(x.urls) ? x.urls : [x.urls]).filter((u) => !/:53(\?|$)/.test(u)) })).filter((x) => x.urls.length);
  } catch { return STUN_ONLY; }
}

/* ---------- Kostensicherung: TURN nur, solange der Freibetrag sicher reicht ---------- */
/**
 * Cloudflare schenkt 1.000 GB im Monat (TURN und SFU zusammen), danach kostet es.
 * Der Verbrauch wird über die Analytics-Schnittstelle gelesen (Secrets CF_ACCOUNT_ID, CF_ANALYTICS_TOKEN,
 * Recht „Account Analytics: Read“). Ab TURN_LIMIT_GB (Standard 700) gibt es bis Monatsende nur noch STUN.
 * Lässt sich der Verbrauch nicht lesen, gibt es im Zweifel kein TURN.
 */
const TURN_LIMIT_GB = TURN_CONF.limitGb;
export const limitGb = (env) => { const n = Number(env?.TURN_LIMIT_GB); return n > 0 && n <= 950 ? n : TURN_LIMIT_GB; };
export const monthStart = (now = Date.now()) => { const d = new Date(now); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`; };
export async function turnUsage(env, fetchFn = fetch, now = Date.now()) {
  if (!sec(env, "TURN_KEY_ID") || !sec(env, "TURN_KEY_TOKEN")) return { ok: false, reason: "kein TURN-Schlüssel" };
  if (!sec(env, "CF_ACCOUNT_ID") || !sec(env, "CF_ANALYTICS_TOKEN")) return { ok: false, reason: "Verbrauch nicht abfragbar (CF_ACCOUNT_ID / CF_ANALYTICS_TOKEN fehlen)" };
  const query = `query($a: String!, $from: Date!, $to: Date!) { viewer { accounts(filter: { accountTag: $a }) {
    callsTurnUsageAdaptiveGroups(filter: { date_geq: $from, date_leq: $to }, limit: 10000) { sum { egressBytes ingressBytes } } } } }`;
  try {
    const to = new Date(now).toISOString().slice(0, 10);
    const r = await fetchFn("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST", headers: { Authorization: `Bearer ${sec(env, "CF_ANALYTICS_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { a: sec(env, "CF_ACCOUNT_ID"), from: monthStart(now), to } }),
    });
    if (!r.ok) return { ok: false, reason: `Analytics antwortet ${r.status}` };
    const j = await r.json();
    const groups = j?.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
    if (j?.errors?.length || !Array.isArray(groups)) return { ok: false, reason: `Analytics: ${j?.errors?.[0]?.message ?? "keine Daten"}` };
    // vorsichtig: hinein und hinaus zusammen zählen (berechnet wird nur hinaus)
    const bytes = groups.reduce((a, g) => a + (Number(g?.sum?.egressBytes) || 0) + (Number(g?.sum?.ingressBytes) || 0), 0);
    const usedGb = Math.round((bytes / 1e9) * 10) / 10;
    const limit = limitGb(env);
    return { ok: usedGb < limit, usedGb, limitGb: limit, reason: usedGb < limit ? "" : "Monatsgrenze erreicht" };
  } catch (e) { return { ok: false, reason: `Analytics nicht erreichbar` }; }
}

/* ======================================================================= */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const h = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (url.pathname === "/" && request.method === "GET") return new Response("bkbCAD X Besprechungen laufen.", { headers: { ...h, "Content-Type": "text/plain; charset=utf-8" } });
    if (!originOk(origin)) return json({ error: "Herkunft" }, 403, h);

    if (request.method === "POST" && url.pathname === "/b") {
      let d; try { d = JSON.parse(await request.text()); } catch { return json({ error: "kein JSON" }, 400, h); }
      if (!d || !HASH_RE.test(d.leit || "")) return json({ error: "Format" }, 400, h);
      const id = newId(12);
      const r = await env.RAUM.get(env.RAUM.idFromName(id)).fetch("https://r/init", { method: "POST", body: JSON.stringify({ id, title: str(d.title, 80) || "Besprechung", rules: d.rules, max: d.max, leit: d.leit }) });
      if (!r.ok) return json({ error: "Raum nicht angelegt" }, 500, h);
      return json({ id }, 201, h);
    }
    // offen abrufbar nur STUN; TURN-Zugänge gibt es nur für eingelassene Teilnehmer über die Raumverbindung
    if (url.pathname === "/ice" && request.method === "GET") return json({ iceServers: STUN_ONLY }, 200, { ...h, "Cache-Control": "no-store" });
    const m = /^\/b\/([A-Za-z0-9]+)(\/ws)?$/.exec(url.pathname);
    if (m && request.method === "GET") {
      if (!ID_RE.test(m[1])) return json({ error: "Raum" }, 404, h);
      const stub = env.RAUM.get(env.RAUM.idFromName(m[1]));
      if (m[2]) return stub.fetch(request);
      const r = await stub.fetch("https://r/info");
      return json(await r.json(), r.status, h);
    }

    const o = /^\/op\/([a-z]+)$/.exec(url.pathname);
    if (o && request.method === "POST") {
      if (!env.BETREIBER_CODE) return json({ error: "nocode" }, 503, h); // Secret fehlt in Cloudflare
      const ok = await zcall(env, "/opcheck", { code: request.headers.get("X-Betreiber") || "", ip: await ipHash(request) });
      if (!ok.ok) return json({ error: "code" }, 401, h);
      let d = {}; try { d = JSON.parse(await request.text() || "{}"); } catch { /* leer */ }
      const z = async (p, b) => json(await zcall(env, p, b), 200, h);
      switch (o[1]) {
        case "check": return json({ ok: true }, 200, h);
        case "overview": return z("/overview");
        case "unban": return z("/unban", { id: d.id });
        case "reportdone": return z("/reportdone", { id: d.id });
        case "reportban": return z("/reportban", { id: d.id, dauer: d.dauer, reason: d.reason });
        case "peers": case "end": case "ban": {
          if (!ID_RE.test(d.room || "")) return json({ error: "Raum" }, 400, h);
          const r = await env.RAUM.get(env.RAUM.idFromName(d.room)).fetch("https://r/op", { method: "POST", body: JSON.stringify({ ...d, a: o[1] }) });
          if (r.status === 404 && o[1] !== "ban") await zcall(env, "/gone", { id: d.room });
          return json(await r.json(), r.status, h);
        }
      }
    }
    return json({ error: "nicht gefunden" }, 404, h);
  },
};
