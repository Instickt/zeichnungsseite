/**
 * Tic-Tac-Toe im Chat: Seite und Spiel-Server in einer Datei (Cloudflare Worker, Durable Object mit SQLite).
 *
 *   GET /            Startseite, legt ein neues Spiel an
 *   GET /s/<id>      Spiel, dieser Link geht in den Chat
 *   GET /s/<id>/ws   Verbindung zum Raum
 *
 * Gespeichert werden nur Spielstand und zwei zufällige Kennungen, keine Namen, Nummern oder Cookies.
 * Sieben Tage nach dem letzten Zug löscht sich der Raum.
 */
import { DurableObject } from "cloudflare:workers";

const WEGE = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const LEER = ".........";
const FRIST = 7 * 24 * 3600 * 1000;
const RAUM = /^\/s\/([A-Za-z0-9]{12})(\/ws)?$/;
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'";

export class Spiel extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // n zählt jede Änderung, damit ein doppelter oder veralteter Tipp nichts anrichtet
    this.s = { wer: [], f: LEER, dran: 0, beginn: 0, p: [0, 0], n: 0 };
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get("s")) || this.s; });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req) {
    const ich = new URL(req.url).searchParams.get("ich") || "";
    if (!/^[A-Za-z0-9]{24}$/.test(ich)) return new Response("Kennung fehlt", { status: 400 });
    if (this.ctx.getWebSockets().length >= 12) return new Response("Voll", { status: 429 });
    const { wer } = this.s;
    if (!wer.includes(ich) && wer.length < 2) { wer.push(ich); await this.sichern(); }
    const [vorn, hinten] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(hinten);
    hinten.serializeAttachment(wer.indexOf(ich));
    this.anAlle();
    return new Response(null, { status: 101, webSocket: vorn });
  }

  async sichern() {
    await this.ctx.storage.put("s", this.s);
    await this.ctx.storage.setAlarm(Date.now() + FRIST);
  }

  async alarm() {
    for (const w of this.ctx.getWebSockets()) w.close(1000, "abgelaufen");
    await this.ctx.storage.deleteAll();
    this.s = { wer: [], f: LEER, dran: 0, beginn: 0, p: [0, 0], n: 0 };
  }

  ende() {
    const { f } = this.s;
    const linie = WEGE.find((w) => f[w[0]] !== "." && w.every((i) => f[i] === f[w[0]]));
    return { linie, sieger: linie ? (f[linie[0]] === "x" ? 0 : 1) : -1, vorbei: !!linie || !f.includes(".") };
  }

  anAlle(ohne) {
    const offen = this.ctx.getWebSockets().filter((w) => w !== ohne && w.readyState === 1);
    const plaetze = offen.map((w) => w.deserializeAttachment());
    const { f, dran, p, n, wer } = this.s;
    const stand = { f, dran, p, n, voll: wer.length === 2, da: [plaetze.includes(0), plaetze.includes(1)], ...this.ende() };
    offen.forEach((w, i) => { try { w.send(JSON.stringify({ ...stand, du: plaetze[i] })); } catch { /* gerade getrennt */ } });
  }

  async webSocketMessage(w, text) {
    if (typeof text !== "string" || text.length > 100) return;
    let m;
    try { m = JSON.parse(text); } catch { return; }
    const du = w.deserializeAttachment(), s = this.s, { vorbei } = this.ende();
    if (!m || du < 0 || m.n !== s.n) return;
    if (m.neu && vorbei) {
      const { sieger } = this.ende();
      s.beginn = sieger < 0 ? 1 - s.beginn : 1 - sieger; // wer verloren hat, fängt an
      s.dran = s.beginn;
      s.f = LEER;
    } else if (Number.isInteger(m.z) && m.z >= 0 && m.z < 9 && !vorbei && du === s.dran && s.f[m.z] === ".") {
      s.f = s.f.slice(0, m.z) + "xo"[du] + s.f.slice(m.z + 1);
      s.dran = 1 - du;
      const { sieger } = this.ende();
      if (sieger >= 0) s.p[sieger]++;
    } else return;
    s.n++;
    await this.sichern();
    this.anAlle();
  }

  webSocketClose(w) { try { w.close(); } catch { /* schon zu */ } this.anAlle(w); }
  webSocketError(w) { this.anAlle(w); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), r = RAUM.exec(url.pathname);
    if (r?.[2]) {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Nur für das Spiel", { status: 426 });
      if (req.headers.get("Origin") !== url.origin) return new Response("Fremde Seite", { status: 403 });
      return env.SPIEL.get(env.SPIEL.idFromName(r[1])).fetch(req);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Nicht erlaubt", { status: 405 });
    if (url.pathname === "/bild.png") return new Response(Uint8Array.from(atob(BILD), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    if (url.pathname !== "/" && !r) return new Response("Diese Seite gibt es nicht.", { status: 404 });
    return new Response(SEITE.replaceAll("%HOST%", url.origin), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
  },
};
