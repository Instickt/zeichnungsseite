/**
 * Muss als Erstes geladen werden (vor der Touch-Ansicht): Name und Logo des Lieferanten einsetzen, gesperrte Bereiche und
 * alle Wege zu bkbCAD X und zum Shop entfernen. Ohne Lieferanten-Link passiert hier nichts.
 */
import { BOXES, offerOnly } from "../klima/presets";
import { CLOSED, FEATURES, codeNow, partner, refused } from "./config";
import { brandImg, logos } from "./brand";
import { isLight } from "./logo";
import { offerOf } from "./match";
import { pausePage } from "./pause";
import { API, fetchView, kept, paused } from "./remote";
import "./partner.css";

const P = partner(), partnerReady = () => !!kept(codeNow() ?? "");
// Im Hintergrund nachsehen, ob der Link noch gilt; Änderungen des Lieferanten gelten ab dem nächsten Öffnen
if (P && API && !sessionStorage.getItem("px.vorschau")) { const check = () => void fetchView(P.client.code).then((r) => { if (r === "zu") location.reload(); else if (r === "pause") closing(null); else if (r !== "netz" && r !== "spaeter") { const t = kept(P.client.code)?.bis; if (t && t - Date.now() < 14 * 86_400_000) closing(t); } }); check(); setInterval(check, 15 * 60_000); }
/** Der Link geht bald oder jetzt zu: einmal Bescheid sagen, aber niemanden mitten im Zeichnen hinauswerfen */
function closing(until: number | null): void {
  const mark = `px.ende.${until ?? "zu"}`; if (!P || sessionStorage.getItem(mark)) return; sessionStorage.setItem(mark, "1");
  const d = document.createElement("dialog"), t = document.createElement("h2"), p = document.createElement("p"), b = document.createElement("button"), who = P.supplier.name; d.className = "px-dlg px-hello"; d.id = "px-ende";
  t.textContent = until ? `Dieser Planer ist noch bis zum ${new Date(until).toLocaleDateString("de-DE")} offen` : "Dieser Planer macht ab jetzt Pause";
  p.textContent = until ? `Speicher deine Pläne bis dahin als Datei. Fragen dazu beantwortet dir ${who}.` : `Du kannst hier noch fertig zeichnen. Speicher deinen Plan bitte als Datei, bevor du die Seite schließt. Fragen dazu beantwortet dir ${who}.`;
  b.type = "button"; b.className = "go"; b.textContent = "Verstanden"; b.addEventListener("click", () => d.close()); d.append(t, p, b); document.body.append(d);
  // erst nach der Begrüßung, nie zwei Fenster übereinander
  const show = () => (document.querySelector("dialog[open]") ? setTimeout(show, 1500) : d.showModal()); setTimeout(show, 1500);
}
if (refused()) {
  document.title = "Leitungsplaner"; document.querySelector('link[rel="icon"]')?.remove();
  const note = document.createElement("div"), h = document.createElement("h1"), p = document.createElement("p");
  note.id = "px-refused"; h.textContent = "Dieser Link ist nicht aktiv"; p.textContent = "Bitte frag bei deinem Lieferanten nach einem neuen Link."; note.append(h, p);
  document.body.replaceChildren(note);
  if (API) {
    // Die Ansicht holen und die Seite dann neu starten: So läuft vorher nichts vom normalen Programm an
    const say = (a: string, b: string) => { h.textContent = a; p.textContent = b; }, title = h.textContent, text = p.textContent;
    say("Einen Moment", "Dein Leitungsplaner wird geladen.");
    const r = await fetchView(codeNow() ?? "");
    if (r === "ok" || r === "neu") { if (partnerReady()) location.reload(); else say("Das hat nicht geklappt", "Bitte erlaube dieser Seite, Daten auf deinem Gerät zu speichern."); }
    else if (r === "pause" && paused) await pausePage(note, codeNow() ?? "", paused);
    else if (r === "zu") say(title, text);
    else {
      say(r === "netz" ? "Keine Verbindung" : "Bitte kurz warten", r === "netz" ? "Bitte prüf dein Internet und versuch es dann noch einmal." : "Es gab zu viele Versuche. In 15 Minuten geht es weiter.");
      const b = document.createElement("button"); b.type = "button"; b.textContent = "Noch einmal versuchen"; b.addEventListener("click", () => location.reload()); note.append(b);
    }
  }
  await new Promise<never>(() => undefined); // hält das Programm hier an, damit das normale Programm gar nicht erst startet
}
if (P) {
  const { supplier: s, rights } = P, name = `${s.short || s.name} Leitungsplaner`, root = document.documentElement;
  root.classList.add("px");
  root.style.setProperty("--px", s.color); root.classList.toggle("px-light", isLight(s.color));
  document.title = name;
  document.querySelector('link[rel="icon"]')?.removeAttribute("href"); void logos?.then((l) => document.querySelector('link[rel="icon"]')?.setAttribute("href", l.clear));
  // beim Zeichnen stehen nur Größen zur Wahl, für die es Artikel gibt
  offerOnly(offerOf(s.articles)); if (!BOXES.length) document.querySelectorAll('[data-ptool="cable"]').forEach((e) => e.classList.add("px-off"));
  // Knöpfe, die der Lieferant nicht freigegeben hat; leere Gruppen verschwinden mit
  for (const f of FEATURES) if (!rights.features.includes(f.id)) for (const q of f.off) document.querySelectorAll(q).forEach((e) => e.classList.add("px-off"));
  // als Regel, weil manche dieser Knöpfe erst später entstehen
  const css = document.createElement("style"); css.textContent = `${CLOSED.map((q) => `html.px ${q}`).join(", ")} { display: none !important; }`; document.head.append(css);
  for (const q of CLOSED) document.querySelectorAll(q).forEach((e) => e.classList.add("px-off"));
  for (const g of document.querySelectorAll<HTMLElement>(".bkb-bar > .bkb-group")) { const b = [...g.querySelectorAll("button")]; if (b.length && b.every((x) => x.classList.contains("px-off"))) g.classList.add("px-off"); }
  for (const a of ["klima", "heizung", "elektro", "lueftung"] as const) if (!rights.areas.includes(a)) root.classList.add(`px-no-${a}`);
  if (rights.areas.length < 2) root.classList.add("px-one-area");
  // Fußzeile: Rechtliches des Lieferanten statt des Shops
  document.querySelectorAll('.statusbar .privacy a:not([data-legal="impressum"]):not([data-legal="datenschutz"])').forEach((a) => { const t = a.previousSibling; if (t?.nodeType === Node.TEXT_NODE) t.textContent = t.textContent!.replace(/ · $/, ""); a.remove(); });
  const mark = () => brandImg("px-logo");
  const swap = (from: ParentNode) => {
    for (const b of from.querySelectorAll<HTMLElement>(".bkb-brand, .m-drawer-brand, .m-home-brand")) if (!b.querySelector(".px-logo")) { b.removeAttribute("data-icon"); b.replaceChildren(mark()); }
    for (const b of from.querySelectorAll<HTMLElement>(".m-title")) if (!b.querySelector(".px-logo")) b.prepend(mark());
    for (const a of from.querySelectorAll<HTMLAnchorElement>('a[href*="shop-bkb"]')) { const to = a.dataset.legal === "datenschutz" ? s.privacy : s.imprint; a.dataset.px = "1"; if (to) a.href = to; else { a.href = "#px-recht"; a.removeAttribute("target"); } }
  };
  const words = (n: Node) => { if (n.nodeType === Node.TEXT_NODE && /bkb-?cad/i.test(n.nodeValue!) && !(n.parentElement instanceof HTMLScriptElement)) n.nodeValue = n.nodeValue!.replace(/bkbCAD[- ]X-Server/g, "Server des Planers").replace(/bkbCAD[- ]X/g, name); };
  const sweep = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) return words(n);
    if (!(n instanceof Element)) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (w.nextNode()) words(w.currentNode);
    for (const e of [n, ...n.querySelectorAll("[title], [aria-label]")]) for (const k of ["title", "aria-label"]) { const v = e.getAttribute(k); if (v && /bkbCAD/.test(v)) e.setAttribute(k, v.replace(/bkbCAD[- ]X/g, name)); }
    if (n.parentElement) swap(n.parentElement);
  };
  sweep(document.body); swap(document);
  new MutationObserver((l) => { for (const m of l) { m.addedNodes.forEach(sweep); if (m.type === "characterData") words(m.target); } }).observe(document.body, { childList: true, characterData: true, subtree: true });
}
