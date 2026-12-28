/**
 * Tic-Tac-Toe im Chat: Seite und Spiel-Server in einer Datei (Cloudflare Worker, Durable Object mit SQLite).
 *
 *   GET /            Startseite, legt ein neues Spiel an
 *   GET /s/<id>      Spiel, dieser Link geht in den Chat
 *   GET /s/<id>/ws   Verbindung zum Raum
 *   GET /post/ws     Briefkasten der App: hier kommen Herausforderungen an
 *   GET /app.apk     Android-App (Probe)
 *
 * Ein Raum gehört immer denselben zwei Leuten. Mit der App fordert man sich darin ohne neuen Link heraus.
 * Gespeichert werden Spielstand, zwei zufällige Kennungen und der Spitzname aus der App, keine Nummern oder Cookies.
 * Ein Raum löscht sich 7 Tage nach dem letzten Zug, mit zwei Spielern nach 180 Tagen, eine Herausforderung nach einem Tag.
 */
import { DurableObject } from "cloudflare:workers";

const WEGE = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const LEER = ".........";
const TAG = 24 * 3600 * 1000;
const KENNUNG = /^[A-Za-z0-9]{24}$/;
const neuerStand = () => ({ id: "", wer: [], namen: ["", ""], f: LEER, dran: 0, beginn: 0, p: [0, 0], n: 0, ruf: 0 });
const name = (t) => (typeof t === "string" ? t : "").replace(/[\p{C}<>]/gu, "").trim().slice(0, 20);
const RAUM = /^\/s\/([A-Za-z0-9]{12})(\/ws)?$/;
const SCHLUESSEL = "30:14:59:83:27:64:F9:A5:BA:52:BF:A2:6D:12:BE:66:05:DA:4E:63:C0:A9:7D:A5:14:18:65:83:51:7C:E3:47"; // Fingerabdruck der App-Signatur
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'";

export class Spiel extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // n zählt jede Änderung, damit ein doppelter oder veralteter Tipp nichts anrichtet
    this.s = neuerStand();
    ctx.blockConcurrencyWhile(async () => { this.s = { ...this.s, ...(await ctx.storage.get("s")) }; });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req) {
    const url = new URL(req.url), q = url.searchParams, ich = q.get("ich") || "";
    if (!KENNUNG.test(ich)) return new Response("Kennung fehlt", { status: 400 });
    if (this.ctx.getWebSockets().length >= 12) return new Response("Voll", { status: 429 });
    const { wer } = this.s;
    // Wer im Browser angefangen hat, zieht mit seinem Platz in die App um
    const alt = wer.indexOf(q.get("statt"));
    if (!wer.includes(ich) && alt >= 0) wer[alt] = ich;
    else if (!wer.includes(ich) && wer.length < 2) wer.push(ich);
    const platz = wer.indexOf(ich);
    if (platz >= 0) {
      this.s.id = RAUM.exec(url.pathname)[1];
      this.s.namen[platz] = name(q.get("name")) || this.s.namen[platz];
      await this.sichern();
    }
    const [vorn, hinten] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(hinten);
    hinten.serializeAttachment(platz);
    this.anAlle();
    return new Response(null, { status: 101, webSocket: vorn });
  }

  async sichern() {
    await this.ctx.storage.put("s", this.s);
    await this.ctx.storage.setAlarm(Date.now() + (this.s.wer.length === 2 ? 180 : 7) * TAG);
  }

  async alarm() {
    for (const w of this.ctx.getWebSockets()) w.close(1000, "abgelaufen");
    await this.ctx.storage.deleteAll();
    this.s = neuerStand();
  }

  ende() {
    const { f } = this.s;
    const linie = WEGE.find((w) => f[w[0]] !== "." && w.every((i) => f[i] === f[w[0]]));
    return { linie, sieger: linie ? (f[linie[0]] === "x" ? 0 : 1) : -1, vorbei: !!linie || !f.includes(".") };
  }

  anAlle(ohne) {
    const offen = this.ctx.getWebSockets().filter((w) => w !== ohne && w.readyState === 1);
    const plaetze = offen.map((w) => w.deserializeAttachment());
    const { f, dran, p, n, wer, namen } = this.s;
    const stand = { f, dran, p, n, namen, voll: wer.length === 2, da: [plaetze.includes(0), plaetze.includes(1)], ...this.ende() };
    offen.forEach((w, i) => { try { w.send(JSON.stringify({ ...stand, du: plaetze[i] })); } catch { /* gerade getrennt */ } });
  }

  async webSocketMessage(w, text) {
    if (typeof text !== "string" || text.length > 100) return;
    let m;
    try { m = JSON.parse(text); } catch { return; }
    const du = w.deserializeAttachment(), s = this.s, { vorbei } = this.ende();
    if (!m || du < 0 || m.n !== s.n) return;
    if (m.auf && s.wer.length === 2 && Date.now() - s.ruf > 3000) {
      s.ruf = Date.now();
      await this.env.GERAET.get(this.env.GERAET.idFromName(s.wer[1 - du])).rufe(s.id, s.namen[du]);
    }
    if ((m.neu || m.auf) && vorbei) {
      const { sieger } = this.ende();
      s.beginn = sieger < 0 ? 1 - s.beginn : 1 - sieger; // wer verloren hat, fängt an
      s.dran = s.beginn;
      s.f = LEER;
    } else if (Number.isInteger(m.z) && m.z >= 0 && m.z < 9 && !vorbei && du === s.dran && s.f[m.z] === ".") {
      s.f = s.f.slice(0, m.z) + "xo"[du] + s.f.slice(m.z + 1);
      s.dran = 1 - du;
      const { sieger } = this.ende();
      if (sieger >= 0) s.p[sieger]++;
    } else if (!m.auf) return;
    s.n++;
    await this.sichern();
    this.anAlle();
  }

  webSocketClose(w) { try { w.close(); } catch { /* schon zu */ } this.anAlle(w); }
  webSocketError(w) { this.anAlle(w); }
}

/** Briefkasten von einem Handy: hebt Herausforderungen auf, bis die App sie abholt. */
export class Geraet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async offen() {
    const r = (await this.ctx.storage.get("rufe")) || {};
    return Object.fromEntries(Object.entries(r).filter(([, x]) => Date.now() - x.zeit < TAG));
  }

  async rufe(raum, von) {
    const r = await this.offen();
    r[raum] = { von, zeit: Date.now() };
    await this.ctx.storage.put("rufe", Object.fromEntries(Object.entries(r).sort((a, b) => b[1].zeit - a[1].zeit).slice(0, 20)));
    await this.ctx.storage.setAlarm(Date.now() + TAG);
    this.sage([{ raum, von }]);
  }

  sage(rufe) { for (const w of this.ctx.getWebSockets()) try { w.send(JSON.stringify({ rufe })); } catch { /* gerade getrennt */ } }

  async fetch() {
    if (this.ctx.getWebSockets().length >= 4) return new Response("Voll", { status: 429 });
    const [vorn, hinten] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(hinten);
    const rufe = Object.entries(await this.offen()).map(([raum, x]) => ({ raum, von: x.von }));
    if (rufe.length) hinten.send(JSON.stringify({ rufe }));
    return new Response(null, { status: 101, webSocket: vorn });
  }

  async webSocketMessage(w, text) {
    let m;
    try { m = typeof text === "string" && text.length < 100 && JSON.parse(text); } catch { return; }
    if (!m || typeof m.weg !== "string") return;
    const r = await this.offen();
    delete r[m.weg];
    await this.ctx.storage.put("rufe", r);
  }

  webSocketClose(w) { try { w.close(); } catch { /* schon zu */ } }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), r = RAUM.exec(url.pathname);
    const post = url.pathname === "/post/ws";
    if (r?.[2] || post) {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Nur für das Spiel", { status: 426 });
      if (req.headers.get("Origin") !== url.origin) return new Response("Fremde Seite", { status: 403 });
      const ich = url.searchParams.get("ich") || "";
      if (post) return KENNUNG.test(ich) ? env.GERAET.get(env.GERAET.idFromName(ich)).fetch(req) : new Response("Kennung fehlt", { status: 400 });
      return env.SPIEL.get(env.SPIEL.idFromName(r[1])).fetch(req);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Nicht erlaubt", { status: 405 });
    if (url.pathname === "/bild.png") return new Response(Uint8Array.from(atob(BILD), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    if (url.pathname === "/app.apk") return new Response(Uint8Array.from(atob(APP), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="Chat-Spiele.apk"', "Cache-Control": "no-cache" } });
    // Damit Android den Link gleich in der App öffnet, mit dem Chat dahinter
    if (url.pathname === "/.well-known/assetlinks.json") return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "de.chatspiele.tastatur", sha256_cert_fingerprints: [SCHLUESSEL] } }]);
    if (url.pathname !== "/" && !r) return new Response("Diese Seite gibt es nicht.", { status: 404 });
    return new Response(SEITE.replaceAll("%HOST%", url.origin), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
  },
};
