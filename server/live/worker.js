/**
 * bkbCAD X – Live-Räume (gemeinsam bearbeiten).
 *
 * Ein Raum = ein Durable Object. Höchstens 3 Personen gleichzeitig.
 * Der Server sieht keine Inhalte: Mindmap, Chat, Namen und Sprach-Verbindungsdaten
 * kommen verschlüsselt an (der Schlüssel steht nur im Link hinter dem #).
 * Er prüft nur, WER etwas darf (Besitzer / Bearbeiten / Ansehen) und hält die Spielregeln ein.
 *
 * Wege:
 *   POST /r            → neuen Raum anlegen  { owner, edit, view (SHA-256 der Zugangs-Codes), rules, snap }
 *   GET  /r/<id>/ws?t=  → WebSocket in den Raum (t = Zugangs-Code aus dem Link)
 * Ein Raum, den 90 Tage niemand geöffnet hat, löscht sich selbst.
 */

const ORIGINS = ["https://instickt.github.io"];
const MAX_PEOPLE = 3;
const MAX_MSG = 400000;          // ein verschlüsselter Stand darf höchstens so lang sein
const MAX_OPS = 400;             // danach muss ein Teilnehmer einen neuen Gesamtstand schicken
const MAX_CHAT = 200;            // so viele Chat-Nachrichten bleiben im Raum
const KEEP_MS = 90 * 24 * 3600 * 1000;
const ID_RE = /^[A-Za-z0-9]{10,24}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const ENC_RE = /^[A-Za-z0-9_-]+$/;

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
/** verschlüsselter Block { iv, ct } */
function encOk(e) { return !!e && typeof e.iv === "string" && typeof e.ct === "string" && ENC_RE.test(e.iv + e.ct) && e.ct.length < MAX_MSG; }
const CHOICES = ["alle", "bearbeiter", "aus"];
export function cleanRules(r) {
  r = r || {};
  return {
    editing: r.editing !== false,
    chat: CHOICES.includes(r.chat) ? r.chat : "alle",
    voice: CHOICES.includes(r.voice) ? r.voice : "alle",
  };
}
/** darf diese Rolle das nach den Spielregeln? `perm` = vom Besitzer für diese Person einzeln gesetzt (true/false) */
export function allowed(role, what, rules, perm) {
  if (role === "owner") return true;
  if (perm && typeof perm[what] === "boolean") return perm[what];
  if (what === "edit") return role === "edit" && rules.editing;
  const v = rules[what];
  if (v === "aus") return false;
  if (v === "bearbeiter") return role === "edit";
  return true;
}

export class LiveRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/init") return this.init(await request.json());
    return this.join(request, url);
  }

  async init(d) {
    if (await this.ctx.storage.get("meta")) return json({ error: "gibt es schon" }, 409, {});
    const meta = { owner: d.owner, edit: d.edit, view: d.view, rules: cleanRules(d.rules), created: Date.now() };
    await this.ctx.storage.put({ meta, snap: d.snap, ops: [], chat: [], used: Date.now() });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return json({ ok: true }, 201, {});
  }

  async join(request, url) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "WebSocket erwartet" }, 426, {});
    const meta = await this.ctx.storage.get("meta");
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const bye = (msg) => { server.send(JSON.stringify(msg)); server.close(4000, msg.t); return new Response(null, { status: 101, webSocket: client }); };
    if (!meta) return bye({ t: "gone" });
    const h = await sha256(url.searchParams.get("t") || "");
    const role = h === meta.owner ? "owner" : h === meta.edit ? "edit" : h === meta.view ? "view" : null;
    if (!role) return bye({ t: "denied", what: "link" });
    const pid = (url.searchParams.get("p") || "").slice(0, 24);
    if (role !== "owner" && pid && meta.banned?.[pid]) return bye({ t: "kicked" });
    const others = this.ctx.getWebSockets().filter((w) => w !== server && w.deserializeAttachment());
    if (others.length >= MAX_PEOPLE) return bye({ t: "full", max: MAX_PEOPLE });
    const me = { id: newId(8), role, name: null, pid, perm: (pid && meta.perms?.[pid]) || null, muted: false };
    server.serializeAttachment(me);
    const [snap, ops, chat] = await Promise.all(["snap", "ops", "chat"].map((k) => this.ctx.storage.get(k)));
    server.send(JSON.stringify({ t: "hello", you: me.id, role, rules: meta.rules, max: MAX_PEOPLE, snap, ops, chat, peers: this.peers() }));
    this.broadcast({ t: "peers", peers: this.peers() }, server);
    await this.touch();
    return new Response(null, { status: 101, webSocket: client });
  }

  peers() {
    // die Geräte-Kennung (pid) bleibt beim Server
    return this.ctx.getWebSockets().map((w) => w.deserializeAttachment()).filter(Boolean).map((a) => ({ id: a.id, role: a.role, name: a.name, perm: a.perm || null, muted: !!a.muted }));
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
        await this.ctx.storage.put("ops", ops);
        this.broadcast({ t: "op", m: m.m, from: me.id }, ws);
        ws.send(JSON.stringify({ t: "ack", ref: m.ref }));
        if (ops.length >= MAX_OPS) ws.send(JSON.stringify({ t: "snapPlease" }));
        await this.touch();
        return;
      }
      case "snap":
        // ein Gesamtstand ersetzt alle Einzeländerungen (hält den Raum klein)
        if (!allowed(me.role, "edit", meta.rules, me.perm) || !encOk(m.m)) return;
        await this.ctx.storage.put({ snap: m.m, ops: [] });
        return;
      case "chat": {
        if (!allowed(me.role, "chat", meta.rules, me.perm)) return no("chat");
        if (!encOk(m.m) || m.m.ct.length > 20000) return;
        const entry = { m: m.m, from: me.id, at: Date.now() };
        const chat = (await this.ctx.storage.get("chat")) || [];
        chat.push(entry); while (chat.length > MAX_CHAT) chat.shift();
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
        if (!target || !allowed(them.role, "voice", meta.rules, them.perm)) return;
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
        const target = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.id === m.who);
        const gone = target?.deserializeAttachment();
        if (gone?.pid && gone.role !== "owner") { meta.banned = meta.banned || {}; meta.banned[gone.pid] = true; await this.ctx.storage.put("meta", meta); }
        if (target && target !== ws) { target.serializeAttachment(null); try { target.send(JSON.stringify({ t: "kicked" })); target.close(4001, "kicked"); } catch { /* weg */ } }
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      }
      case "relink":
        // Besitzer erzeugt neue Links: alte gelten nicht mehr, alle anderen fliegen raus
        if (me.role !== "owner" || !HASH_RE.test(m.edit) || !HASH_RE.test(m.view)) return;
        meta.edit = m.edit; meta.view = m.view; meta.banned = {};
        await this.ctx.storage.put("meta", meta);
        for (const w of this.ctx.getWebSockets()) if (w !== ws && w.deserializeAttachment()) { w.serializeAttachment(null); try { w.send(JSON.stringify({ t: "kicked", why: "relink" })); w.close(4001, "relink"); } catch { /* weg */ } }
        this.broadcast({ t: "peers", peers: this.peers() });
        return;
      case "close":
        if (me.role !== "owner") return no("close");
        await this.wipe();
        return;
    }
  }

  async webSocketClose(ws) {
    ws.serializeAttachment(null);
    this.broadcast({ t: "peers", peers: this.peers() }, ws);
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {
    const used = (await this.ctx.storage.get("used")) || 0;
    if (Date.now() - used >= KEEP_MS - 60000) await this.wipe();
    else await this.ctx.storage.setAlarm(used + KEEP_MS);
  }
  async wipe() {
    for (const w of this.ctx.getWebSockets()) { try { w.send(JSON.stringify({ t: "gone" })); w.close(4000, "gone"); } catch { /* weg */ } }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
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
      const r = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ owner: d.owner, edit: d.edit, view: d.view, rules: d.rules, snap: d.snap }) });
      if (!r.ok) return json({ error: "Raum nicht angelegt" }, 500, h);
      return json({ id }, 201, h);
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
