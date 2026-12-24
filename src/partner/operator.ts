/** Verwaltung der Lieferanten für den Betreiber: anlegen, starten, sperren, Monate abhaken. Den Code prüft nur der Server. */
import "../dragPopups";
import "./portal.css";
import { btn as plain, h } from "./dom";
import { centOf } from "./money";
import { API } from "./remote";
import { KINDS, STATES, isDone, type Wish } from "./wish";

interface Row { id: string; name: string; shop: boolean; stand: string; until: number; open: boolean; articles: number; clients: number; /** eingetragener Monatspreis */ cent: number; /** Preis im laufenden Vertrag */ vertrag: number; months: { id: string; cent: number; paid: boolean }[]; wishes?: Wish[] }
const KEY = "bkbcadx.partner.betreiber", btn = (text: string, fn: () => void, cls = "k w2") => plain(text, fn, cls);
const root = document.getElementById("konto")!, say = h("div", { id: "say", role: "status", hidden: "" }), date = (t: number | string) => new Date(t).toLocaleDateString("de-DE"), euro = (c: number) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const priceField = (id: string, value = "") => { const i = h("input", { type: "text", inputmode: "decimal", id, required: "", placeholder: "z. B. 80,00", autocomplete: "off", value }); i.addEventListener("input", () => i.setCustomValidity(centOf(i.value) === null ? "Bitte einen Betrag wie 80 oder 79,50 eintragen." : "")); return { i, el: h("label", { class: "f" }, "Preis im Monat in €, netto", i) }; };
let timer = 0; const tell = (t: string) => { say.textContent = t; say.hidden = false; clearTimeout(timer); timer = window.setTimeout(() => (say.hidden = true), 3500); };
const code = () => sessionStorage.getItem(KEY) ?? "";
async function op<T>(action: string, body: object = {}): Promise<T> {
  let r: Response; try { r = await fetch(`${API}/op/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Betreiber": code() }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) }); } catch { throw new Error("Der Server ist gerade nicht erreichbar."); }
  const d = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) { sessionStorage.removeItem(KEY); throw new Error("Dieser Code stimmt nicht."); }
  if (!r.ok) throw new Error(r.status === 429 ? "Zu viele Versuche. Bitte in 15 Minuten noch einmal." : r.status === 503 ? "Auf dem Server fehlt noch der Betreiber-Code." : d.error || "Das hat nicht geklappt.");
  return d;
}
const page = (...kids: Node[]) => root.replaceChildren(h("header", { class: "top" }, h("div", { class: "w" }, h("img", { src: "./brand/shop-bkb-logo.png", alt: "Shop-BKB" }), h("b", { text: "Lieferanten" }))), h("main", {}, h("div", { class: "w" }, ...kids)));
/** Rückfrage vor allem, was Lieferanten oder Kunden sofort merken */
function ask(title: string, text: string, yes: string, fn: () => Promise<void>): void {
  const d = h("dialog", { "aria-label": title }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" });
  const go = btn(yes, async () => { go.disabled = true; try { await fn(); shut(); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; } }, "k");
  d.append(h("h2", { text: title }), h("p", { text }), err, h("div", { class: "row" }, go, btn("Zurück", shut))); document.body.append(d); d.showModal();
}
function showKey(name: string, key: string): void {
  const d = h("dialog", { "aria-label": "Zugangsschlüssel" });
  d.append(h("h2", { text: `Zugangsschlüssel für ${name}` }), h("p", { text: "Er wird nur jetzt angezeigt. Schick ihn dem Lieferanten, damit er sich anmelden kann." }), h("code", { id: "neuer-key", text: key }),
    h("div", { class: "row" }, btn("Kopieren", () => void navigator.clipboard.writeText(key).then(() => tell("Kopiert"), () => tell("Bitte markieren und kopieren")), "k"), btn("Fertig", () => { d.close(); d.remove(); })));
  document.body.append(d); d.showModal();
}
/** Preis festlegen oder ändern; ein laufendes Abo behält seinen vereinbarten Preis */
function setPrice(r: Row): void {
  const d = h("dialog", { "aria-label": "Monatspreis" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), p = priceField("o-preis-neu", r.cent ? (r.cent / 100).toFixed(2).replace(".", ",") : ""), go = h("button", { class: "k", text: "Speichern" });
  const f = h("form", { style: "grid-template-columns:minmax(0,1fr);background:none;padding:0;margin-top:14px" }, p.el, err, h("div", { class: "row" }, go, btn("Zurück", shut)));
  f.addEventListener("submit", async (e) => { e.preventDefault(); const cent = centOf(p.i.value); if (cent === null) return; go.disabled = true; try { await op("preis", { id: r.id, cent }); await list(); shut(); tell("Preis gespeichert"); } catch (x) { err.textContent = (x as Error).message; go.disabled = false; } });
  d.append(h("h2", { text: `Monatspreis für ${r.name}` }), h("p", { text: r.vertrag ? `Das laufende Abo bleibt bei ${euro(r.vertrag)}. Der neue Preis gilt erst, wenn der Lieferant neu bestellt.` : "Diesen Preis sieht der Lieferant in seinem Konto und beim Bestellen." }), f); document.body.append(d); d.showModal(); p.i.focus();
}
/** Ein Wunsch mit Stand und Antwort; beides sieht der Lieferant in seinem Konto */
function wish(r: Row, w: Wish): HTMLElement {
  const st = h("select", { "aria-label": "Stand" }, ...Object.entries(STATES).map(([v, t]) => h("option", { value: v, text: t }))), a = h("textarea", { rows: "2", maxlength: "1000", placeholder: "Antwort an den Lieferanten (freiwillig)", "aria-label": "Antwort" }); st.value = w.state; a.value = w.answer;
  const go = btn("Speichern", () => { go.disabled = true; void op<{ wishes: Wish[] }>("wunsch", { id: r.id, wish: w.id, state: st.value, answer: a.value }).then(list).then(() => tell("Gespeichert, der Lieferant sieht es jetzt")).catch((e: Error) => { tell(e.message); go.disabled = false; }); }, "k");
  const copy = () => void navigator.clipboard.writeText(`${KINDS[w.kind] ?? w.kind} von ${r.name}, ${date(w.at)}:\n${w.text}`).then(() => tell("Kopiert"), () => tell("Bitte markieren und kopieren"));
  return h("article", { class: "wl", "data-wish": w.id }, h("div", { class: "row sp" }, h("b", { text: `${r.name}: ${KINDS[w.kind] ?? w.kind}` }), h("span", { class: `wst ${w.state}`, text: STATES[w.state] ?? w.state })), h("p", { class: "wt", text: w.text }), h("small", { class: "g", text: date(w.at) }), h("div", { class: "wv" }, st, a), h("div", { class: "row" }, go, btn("Text kopieren", copy)));
}
function wishes(rows: Row[]): HTMLElement[] {
  const all = rows.flatMap((r) => (r.wishes ?? []).map((w) => ({ r, w }))).sort((a, b) => b.w.at - a.w.at), open = all.filter((x) => !isDone(x.w)), done = all.filter((x) => isDone(x.w)), fresh = open.filter((x) => x.w.state === "neu").length, show = (l: typeof all) => l.map((x) => wish(x.r, x.w));
  return [h("section", { id: "o-wuensche" }, h("h2", { text: fresh ? `Wünsche und Feedback, ${fresh} neu` : "Wünsche und Feedback" }), ...(open.length ? show(open) : [h("p", { class: "g", text: "Im Moment ist nichts offen." })]), ...(done.length ? [h("details", {}, h("summary", { text: `Erledigt (${done.length})` }), ...show(done))] : []))];
}
function text(r: Row): string {
  const over = r.until > 0 && Date.now() >= r.until;
  return ({ neu: "wartet auf deinen Start", test: over ? "Test vorbei, Links zu" : `Test bis ${date(r.until)}`, abo: "Abo", ende: over ? "beendet, Links zu" : `gekündigt, Links bis ${date(r.until)}`, gesperrt: "gesperrt" } as Record<string, string>)[r.stand] ?? r.stand;
}
async function list(): Promise<void> {
  const { list: rows } = await op<{ list: Row[] }>("liste"), name = h("input", { type: "text", id: "o-name", required: "", maxlength: "80" }), price = priceField("o-preis"), form = h("form", {}, h("label", { class: "f" }, "Name des Lieferanten", name), price.el, h("button", { class: "k", text: "Lieferant anlegen" }));
  form.addEventListener("submit", async (e) => { e.preventDefault(); const cent = centOf(price.i.value); if (cent === null) return; try { const n = name.value.trim(), a = await op<{ key: string }>("neu", { name: n, cent }); await list(); showKey(n, a.key); } catch (x) { tell((x as Error).message); } });
  const set = (r: Row, stand: string, done: string) => async () => { await op("stand", { id: r.id, stand }); await list(); tell(done); };
  const line = (r: Row) => h("div", { class: `cl${r.open ? "" : " off"}`, "data-id": r.id }, h("div", {}, h("b", { text: r.name }), h("div", { class: "g", text: `${text(r)} · ${r.articles} Artikel · ${r.clients} Kunden · ${r.vertrag || r.cent ? `${euro(r.vertrag || r.cent)} netto im Monat` : "noch kein Preis"}${r.vertrag && r.cent && r.vertrag !== r.cent ? `, neuer Preis ${euro(r.cent)}` : ""}${r.shop ? " · Shop-Konto verbunden" : ""}` })), h("div", { class: "row" },
    ...(r.stand === "neu" ? [btn("Starten", () => ask(`${r.name} starten?`, "Die Kundenlinks gehen auf, und die 30 kostenlosen Tage beginnen heute. Die Testphase gibt es nur einmal.", "Jetzt starten", set(r, "test", "Gestartet")), "k")] : []),
    ...(r.stand === "gesperrt" ? [btn("Als Abo freigeben", () => ask(`${r.name} freigeben?`, r.vertrag || r.cent ? `Das Konto läuft danach als bezahltes Abo für ${euro(r.vertrag || r.cent)} netto im Monat.` : "Trag bitte zuerst den Monatspreis ein.", "Freigeben", set(r, "abo", "Freigegeben")))] : [btn("Sperren", () => ask(`${r.name} sperren?`, "Alle Kundenlinks gehen sofort zu.", "Sperren", set(r, "gesperrt", "Gesperrt")))]),
    btn(r.cent ? "Preis ändern" : "Preis eintragen", () => setPrice(r), r.cent ? "k w2" : "k"),
    btn("Neuer Schlüssel", () => ask("Neuen Schlüssel erstellen?", "Der alte Schlüssel gilt dann nicht mehr, und der Lieferant wird abgemeldet.", "Erstellen", async () => { const k = await op<{ key: string }>("schluessel", { id: r.id }); showKey(r.name, k.key); })),
    btn("Löschen", () => ask(`${r.name} löschen?`, "Artikel, Kunden und alle Links sind dann endgültig weg. Das lässt sich nicht zurückholen.", "Endgültig löschen", async () => { await op("loeschen", { id: r.id }); await list(); tell("Gelöscht"); }))),
    ...r.months.map((m) => h("div", { class: "row" }, h("span", { text: `ab ${date(m.id)}: ${euro(m.cent)} netto, ${m.paid ? "bezahlt" : "offen"}` }), btn(m.paid ? "Doch offen" : "Bezahlt", () => void op("bezahlt", { id: r.id, month: m.id, paid: !m.paid }).then(list).catch((e: Error) => tell(e.message))))));
  const fresh = rows.flatMap((r) => r.wishes ?? []).filter((w) => w.state === "neu").length;
  page(h("h1", { text: "Lieferanten" }), ...(fresh ? [h("div", {}, btn(fresh === 1 ? "1 neue Nachricht ansehen" : `${fresh} neue Nachrichten ansehen`, () => document.getElementById("o-wuensche")?.scrollIntoView({ behavior: "smooth" }), "k"))] : []), form, h("div", { id: "o-liste" }, ...(rows.length ? rows.map(line) : [h("p", { class: "g", text: "Noch kein Lieferant angelegt." })])), ...wishes(rows), h("div", {}, btn("Abmelden", () => { sessionStorage.removeItem(KEY); login(); })));
}
function login(hint = ""): void {
  const k = h("input", { type: "password", id: "o-code", autocomplete: "current-password", required: "" }), no = h("p", { class: "g", role: "alert", text: hint }), go = h("button", { class: "k", text: "Anmelden" }), f = h("form", { style: "grid-template-columns:minmax(0,440px)" }, h("label", { class: "f" }, "Betreiber-Code", k), go, no);
  f.addEventListener("submit", async (e) => { e.preventDefault(); go.disabled = true; sessionStorage.setItem(KEY, k.value.trim()); try { await list(); } catch (x) { sessionStorage.removeItem(KEY); no.textContent = (x as Error).message; go.disabled = false; } });
  page(h("h1", { text: "Lieferanten verwalten" }), API ? f : h("p", { text: "Diese Vorschau hat keinen Server." }));
}
document.body.append(say);
if (code() && API) list().catch((e: Error) => login(e.message)); else login();
