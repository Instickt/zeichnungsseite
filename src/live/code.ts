/**
 * Raum-Code: sechs Ziffern statt Link, für jeden Raum (Mindmap, Leitungsplan, Baugruppe, Besprechung).
 *
 * Der Link mit dem Schlüssel geht nicht lesbar über den Server: Das eintippende Gerät schickt einen Einmal-Schlüssel (ECDH),
 * das Gerät mit dem Code verschlüsselt den Link damit. Der Server vermittelt nur und merkt sich nichts auf Dauer.
 * Der Code gilt 10 Minuten und nur, solange die Seite mit dem Code offen ist.
 */
import { icon } from "../icons";
import { fromB64Url, toB64Url } from "../share";
import { LIVE } from "./config";
import { linkFromHash, open, randomCode, seal, type Enc } from "./crypto";
import "./code.css";

/** Wohin der Code führt: Seite und Raum-Link hinter „#“ */
export interface CodeTarget { page: string; hash: string }
const PAGES = ["struktur.html", "planung.html", "baugruppe.html", "gebaeude.html", "besprechung.html"];
/** nur eigene Seiten und echte Raum-Links, nie eine fremde Adresse öffnen */
export function targetOk(t: unknown): t is CodeTarget {
  const x = t as CodeTarget | null;
  if (!x || typeof x.page !== "string" || typeof x.hash !== "string" || !PAGES.includes(x.page)) return false;
  return x.page === "besprechung.html" ? /^#r=[A-Za-z0-9]{10,24}$/.test(x.hash) : /^#live=[A-Za-z0-9_.-]+$/.test(x.hash) && !!linkFromHash(x.hash);
}
export const cleanCode = (s: string): string => s.replace(/[\s-]/g, "");
export const isCode = (s: string): boolean => /^\d{6}$/.test(cleanCode(s));
export const showCode = (c: string): string => `${c.slice(0, 3)} ${c.slice(3)}`;

type Res = { status: number; body: Record<string, unknown> };
async function call(what: string, body: unknown): Promise<Res> {
  const r = await fetch(`${LIVE.api}/code/${what}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) as Record<string, unknown> };
}
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const pair = (): Promise<CryptoKeyPair> => crypto.subtle.generateKey(EC, false, ["deriveKey"]);
const pubOf = async (k: CryptoKeyPair): Promise<string> => toB64Url(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)));
async function shared(k: CryptoKeyPair, pub: string): Promise<CryptoKey> {
  const other = await crypto.subtle.importKey("raw", fromB64Url(pub) as BufferSource, EC, false, []);
  return crypto.subtle.deriveKey({ name: "ECDH", public: other }, k.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- Gerät, das den Code zeigt ---------- */
interface Offer { code: string; until: number; secret: string; used: number; on: boolean; ask: Set<() => void> }
const offers = new Map<string, Offer>();
/** alle Codes sofort ungültig (Raum verlassen, neue Links) */
export function stopCodes(): void { for (const k of [...offers.keys()]) stop(k); }
function stop(hash: string): void {
  const o = offers.get(hash); if (!o) return;
  o.on = false; offers.delete(hash); void call("stop", { code: o.code, secret: o.secret }).catch(() => {}); o.ask.forEach((f) => f());
}
async function offer(t: CodeTarget): Promise<Offer> {
  stop(t.hash);
  const secret = randomCode(16), r = await call("new", { secret });
  if (r.status === 429) throw new Error("Zu viele Codes in kurzer Zeit. Bitte in ein paar Minuten noch einmal.");
  if (r.status !== 200 || typeof r.body.code !== "string") throw new Error("Der Server ist gerade nicht erreichbar.");
  const o: Offer = { code: r.body.code, until: Date.now() + Number(r.body.ms), secret, used: 0, on: true, ask: new Set() };
  offers.set(t.hash, o); void serve(t, o); return o;
}
async function serve(t: CodeTarget, o: Offer): Promise<void> {
  while (o.on && Date.now() < o.until) {
    try {
      const r = await call("poll", { code: o.code, secret: o.secret });
      // Der Server wurde neu gestartet: denselben Code mit der Restzeit wieder anmelden
      if (r.status === 404 && o.on) { const a = await call("new", { secret: o.secret, code: o.code, ms: o.until - Date.now() }); if (a.status === 409) break; }
      for (const q of (r.body.asks as { id: string; pub: string }[] | undefined) ?? []) try {
        const k = await pair();
        const m = await seal(await shared(k, q.pub), t);
        if ((await call("answer", { code: o.code, secret: o.secret, id: q.id, pub: await pubOf(k), m })).status === 200) { o.used++; o.ask.forEach((f) => f()); }
      } catch { /* unbrauchbare Anfrage */ }
    } catch { /* kurz keine Verbindung */ }
    await wait(1500);
  }
  if (o.on) stop(t.hash);
}

/* ---------- Gerät, das den Code eintippt ---------- */
export async function askCode(input: string): Promise<CodeTarget> {
  const code = cleanCode(input), k = await pair();
  let r: Res; try { r = await call("ask", { code, pub: await pubOf(k) }); } catch { throw new Error("Keine Verbindung zum Server."); }
  if (r.status === 429) throw new Error("Zu viele Versuche. Bitte in 10 Minuten noch einmal.");
  if (r.status === 404) throw new Error("Diesen Code gibt es nicht oder er ist abgelaufen. Lass dir einen neuen anzeigen.");
  if (r.status !== 200) throw new Error("Der Server ist gerade nicht erreichbar.");
  for (const end = Date.now() + 25_000; Date.now() < end;) {
    const g = await call("get", { code, id: r.body.id }).catch(() => null);
    if (g?.status === 200 && typeof g.body.pub === "string") {
      const t = await open<unknown>(await shared(k, g.body.pub), g.body.m as Enc);
      if (!targetOk(t)) throw new Error("Der Code führt zu keinem Raum.");
      return t;
    }
    if (g?.status === 404) break;
    await wait(700);
  }
  throw new Error("Das andere Gerät antwortet nicht. Lass dort die Seite mit dem Code offen und versuch es noch einmal.");
}
/** Raum öffnen: auf derselben Seite über die Adresse, sonst wie ein Klick auf den Reiter (eine laufende Besprechung bleibt offen) */
function go(t: CodeTarget): void {
  if (location.pathname.endsWith(`/${t.page}`)) { location.hash = t.hash; return; }
  const a = el("a", { href: `./${t.page}${t.hash}` }); a.hidden = true; document.body.append(a); a.click(); a.remove();
}

/* ---------- Oberfläche ---------- */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids); return e;
}
/** Kasten „Raum-Code“: erst auf Wunsch einen Code holen, dann groß zeigen mit Restzeit */
export function codeBox(t: CodeTarget): HTMLElement {
  const box = el("div", { class: "code-box" });
  let timer = 0, seen = false;
  const draw = (err = ""): void => {
    const o = offers.get(t.hash); clearInterval(timer);
    const b = el("button", { type: "button", class: o ? "" : "primary", "data-code-new": "" }, o ? "Neuer Code" : "Code anzeigen");
    b.addEventListener("click", () => { b.disabled = true; void offer(t).then((n) => { n.ask.add(draw0); draw(); }, (e: Error) => draw(e.message)); });
    if (!o) { box.replaceChildren(el("div", { class: "code-text" }, el("b", { text: "Raum-Code" }), el("span", { class: "help", text: "Sechs Ziffern statt Link, zum Beispiel für dein zweites Gerät." })), b, ...(err ? [el("p", { class: "code-err", role: "alert", text: err })] : [])); return; }
    o.ask.add(draw0);
    const left = el("span", { class: "help" });
    const tick = () => {
      if (box.isConnected) seen = true; else if (seen) { clearInterval(timer); o.ask.delete(draw0); return; }
      const s = Math.max(0, Math.round((o.until - Date.now()) / 1000));
      left.textContent = `Gilt noch ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} Minuten. Lass diese Seite so lange offen.`;
    };
    tick(); timer = window.setInterval(tick, 1000);
    box.replaceChildren(el("div", { class: "code-text" }, el("b", { text: "Raum-Code" }), el("span", { class: "code-n", "data-code": o.code, text: showCode(o.code) })), b,
      el("p", { class: "help", text: "Am anderen Gerät: „Code eingeben“ auf der Startseite oder unter „Räume“. Oder die Ziffern in „Befehl suchen“ tippen. Wer den Code hat, darf mitmachen." }), left,
      ...(o.used ? [el("p", { class: "code-ok", role: "status", text: o.used === 1 ? "✓ Ein Gerät hat den Code benutzt." : `✓ ${o.used} Geräte haben den Code benutzt.` })] : []));
  };
  const draw0 = () => draw();
  draw(); return box;
}
/** Fenster „Code eingeben“; mit `given` gleich loslegen */
export function enterCode(given = ""): void {
  document.getElementById("code-dlg")?.remove();
  const d = el("dialog", { id: "code-dlg", class: "code-dlg sm-dialog" });
  const inp = el("input", { type: "text", inputmode: "numeric", id: "code-in", maxlength: "7", autocomplete: "off", placeholder: "000 000", "aria-label": "Raum-Code, sechs Ziffern" });
  const msg = el("p", { class: "code-msg", role: "status" }), ok = el("button", { type: "submit", class: "primary", id: "code-go" }, "Raum öffnen"), no = el("button", { type: "button" }, "Abbrechen");
  const f = el("form", {}, el("h2", { text: "Code eingeben" }), el("p", { class: "sm-dialog-sub", text: "Die sechs Ziffern stehen auf dem anderen Gerät im Raum-Fenster unter „Raum-Code“." }), inp, msg, el("div", { class: "dialog-actions" }, no, ok));
  let busy = false;
  const fit = () => { const c = inp.value.replace(/\D/g, "").slice(0, 6); inp.value = c.length > 3 ? showCode(c) : c; ok.disabled = busy || c.length < 6; };
  const run = async () => {
    if (busy || !isCode(inp.value)) return;
    busy = true; fit(); msg.className = "code-msg"; msg.textContent = "Suche den Raum …";
    try { const t = await askCode(inp.value); if (!d.isConnected) return; d.close(); go(t); }
    catch (e) { msg.className = "code-msg code-err"; msg.textContent = (e as Error).message; busy = false; fit(); inp.select(); }
  };
  inp.addEventListener("input", () => { fit(); if (isCode(inp.value)) void run(); });
  f.addEventListener("submit", (e) => { e.preventDefault(); void run(); });
  no.addEventListener("click", () => d.close()); d.addEventListener("close", () => d.remove());
  d.append(f); document.body.append(d); d.showModal(); inp.value = given; fit(); inp.focus(); void run();
}
/** Knopf „Code eingeben“ */
export function codeButton(before: () => void = () => {}): HTMLButtonElement {
  const b = el("button", { type: "button", class: "code-open", "data-code-enter": "" }, icon("people", 20), "Code eingeben");
  b.addEventListener("click", () => { before(); enterCode(); }); return b;
}
