/** Verwaltung der Lieferanten für den Betreiber: anlegen, starten, sperren, Monate abhaken. Den Code prüft nur der Server. */
import "../dragPopups";
import "./portal.css";
import { btn as plain, h } from "./dom";
import { openPreview } from "../konfig/ansicht";
import { problems, type Eigen } from "../konfig/eigen";
import { sample } from "./config";
import type { KonfState } from "./konf";
import { titleOf, day, type Bill, type LogEntry } from "./contract";
import { centOf } from "./money";
import { SUGGESTED, SUGGESTED_KONF, costs, forClients, konfCosts, type KonfPreis, type Offer } from "./plans";
import { API } from "./remote";
import { KINDS, STATES, isDone, type Wish } from "./wish";

interface Row { id: string; name: string; shop: boolean; stand: string; until: number; open: boolean; articles: number; clients: number; /** eingetragener Monatspreis */ cent: number; /** Preis im laufenden Vertrag */ vertrag: number; months: { id: string; cent: number; paid: boolean; year?: boolean }[]; wishes?: Wish[]; log?: LogEntry[]; bill?: Bill; /** Kunden mit offenem Link */ active?: number; /** Grenze der Stufe, 0 = keine */ limit?: number; /** Ende des Jahresabos */ jahr?: number; konf?: KonfState; eigen?: Eigen[] }
const KEY = "bkbcadx.partner.betreiber", btn = (text: string, fn: () => void, cls = "k w2") => plain(text, fn, cls);
const root = document.getElementById("konto")!, say = h("div", { id: "say", role: "status", hidden: "" }), date = (t: number | string) => new Date(t).toLocaleDateString("de-DE"), euro = (c: number) => (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const priceField = (id: string, value = "", free = false) => { const i = h("input", { type: "text", inputmode: "decimal", id, ...(free ? {} : { required: "" }), placeholder: free ? "leer = Standardpreise" : "z. B. 80,00", autocomplete: "off", value }); i.addEventListener("input", () => i.setCustomValidity(centOf(i.value) === null && !(free && !i.value.trim()) ? "Bitte einen Betrag wie 80 oder 79,50 eintragen." : "")); return { i, el: h("label", { class: "f" }, free ? "Eigener Preis im Monat in €, netto" : "Preis im Monat in €, netto", i) }; };
let timer = 0; const tell = (t: string) => { say.textContent = t; say.hidden = false; clearTimeout(timer); timer = window.setTimeout(() => (say.hidden = true), 3500); };
const code = () => sessionStorage.getItem(KEY) ?? "";
/** Aus dem Master-Konto des Shops gekommen: kein Betreiber-Code nötig, dafür ein Weg zurück */
const FROM = `${KEY}.master`, fromShop = () => sessionStorage.getItem(FROM) === "1", MASTER = "/master";
const forget = () => { sessionStorage.removeItem(KEY); sessionStorage.removeItem(FROM); };
/** Der Shop schickt einen Einmal-Code hinter dem # mit; er verschwindet sofort aus der Adresse */
async function enter(): Promise<void> {
  const c = /^#eintritt=([A-Za-z0-9]{32})$/.exec(location.hash)?.[1]; if (!c) return;
  history.replaceState(null, "", location.pathname + location.search); forget();
  const r = await fetch(`${API}/eintritt/verwaltung`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }), signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!r?.ok) throw new Error("Diese Anmeldung ist abgelaufen. Bitte geh noch einmal über dein Master-Konto hinein.");
  sessionStorage.setItem(KEY, ((await r.json()) as { session: string }).session); sessionStorage.setItem(FROM, "1");
}
async function op<T>(action: string, body: object = {}): Promise<T> {
  let r: Response; try { r = await fetch(`${API}/op/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Betreiber": code() }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) }); } catch { throw new Error("Der Server ist gerade nicht erreichbar."); }
  const d = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) { const m = fromShop(); forget(); throw new Error(m ? "Du warst länger nicht hier. Bitte geh noch einmal über dein Master-Konto hinein." : "Dieser Code stimmt nicht."); }
  if (!r.ok) throw new Error(r.status === 429 ? "Zu viele Versuche. Bitte in 15 Minuten noch einmal." : r.status === 503 ? "Auf dem Server fehlt noch der Betreiber-Code." : d.error || "Das hat nicht geklappt.");
  return d;
}
const page = (...kids: Node[]) => root.replaceChildren(h("header", { class: "top" }, h("div", { class: "w" }, h("img", { src: "./brand/shop-bkb-logo.webp", alt: "Shop-BKB" }), h("b", { text: "Lieferanten" }), ...(fromShop() ? [h("a", { class: "zur", href: MASTER, text: "Master-Konto", "aria-label": "Zurück zum Master-Konto" })] : []))), h("main", {}, h("div", { class: "w" }, ...kids)));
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
  const std = btn("Standardpreise nehmen", async () => { std.disabled = true; try { await op("preis", { id: r.id, staffel: true }); await list(); shut(); tell("Es gelten die Standardpreise"); } catch (x) { err.textContent = (x as Error).message; std.disabled = false; } });
  const f = h("form", { style: "grid-template-columns:minmax(0,1fr);background:none;padding:0;margin-top:14px" }, p.el, err, h("div", { class: "row" }, go, ...(r.cent ? [std] : []), btn("Zurück", shut)));
  f.addEventListener("submit", async (e) => { e.preventDefault(); const cent = centOf(p.i.value); if (cent === null) return; go.disabled = true; try { await op("preis", { id: r.id, cent }); await list(); shut(); tell("Preis gespeichert"); } catch (x) { err.textContent = (x as Error).message; go.disabled = false; } });
  d.append(h("h2", { text: `Monatspreis für ${r.name}` }), h("p", { text: r.vertrag ? `Das laufende Abo bleibt bei ${euro(r.vertrag)}. Ein neuer Preis gilt erst, wenn der Lieferant neu bestellt oder wechselt.` : "Dieser Preis gilt nur für diesen Lieferanten, anstelle der Standardpreise und für beliebig viele Kunden." }), f); document.body.append(d); d.showModal(); p.i.focus();
}
/** Ein Wunsch mit Stand und Antwort; beides sieht der Lieferant in seinem Konto */
function wish(r: Row, w: Wish): HTMLElement {
  const st = h("select", { "aria-label": "Stand" }, ...Object.entries(STATES).map(([v, t]) => h("option", { value: v, text: t }))), a = h("textarea", { rows: "2", maxlength: "1000", placeholder: "Antwort an den Lieferanten (freiwillig)", "aria-label": "Antwort" }); st.value = w.state; a.value = w.answer;
  const job = w.kind === "konfigurator", price = h("input", { type: "text", inputmode: "decimal", value: w.cent ? (w.cent / 100).toFixed(2).replace(".", ",") : "", placeholder: "z. B. 450,00", "data-preis": "" }); price.disabled = !!w.ok;
  const go = btn("Speichern", () => { const c = price.value.trim() ? centOf(price.value) : 0; if (job && c === null) { tell("Bitte einen Betrag wie 450 oder 450,00 eintragen."); return; } go.disabled = true; void op<{ wishes: Wish[] }>("wunsch", { id: r.id, wish: w.id, state: st.value, answer: a.value, ...(job && !w.ok ? { cent: c } : {}) }).then(list).then(() => tell("Gespeichert, der Lieferant sieht es jetzt")).catch((e: Error) => { tell(e.message); go.disabled = false; }); }, "k");
  const copy = () => void navigator.clipboard.writeText(`${KINDS[w.kind] ?? w.kind} von ${r.name}, ${date(w.at)}:\n${w.text}`).then(() => tell("Kopiert"), () => tell("Bitte markieren und kopieren"));
  return h("article", { class: "wl", "data-wish": w.id }, h("div", { class: "row sp" }, h("b", { text: `${r.name}: ${KINDS[w.kind] ?? w.kind}` }), h("span", { class: `wst ${w.state}`, text: STATES[w.state] ?? w.state })), h("p", { class: "wt", text: w.text }), h("small", { class: "g", text: date(w.at) }), ...(job ? [h("label", { class: "f konf-preis" }, w.ok ? `Beauftragt am ${date(w.ok)}, einmalig netto in €` : "Dein Preis einmalig in €, netto", price)] : []), h("div", { class: "wv" }, st, a), h("div", { class: "row" }, go, btn("Text kopieren", copy)));
}
function wishes(rows: Row[]): HTMLElement[] {
  const all = rows.flatMap((r) => (r.wishes ?? []).map((w) => ({ r, w }))).sort((a, b) => b.w.at - a.w.at), open = all.filter((x) => !isDone(x.w)), done = all.filter((x) => isDone(x.w)), fresh = open.filter((x) => x.w.state === "neu").length, show = (l: typeof all) => l.map((x) => wish(x.r, x.w));
  return [h("section", { id: "o-wuensche" }, h("h2", { text: fresh ? `Wünsche und Feedback, ${fresh} neu` : "Wünsche und Feedback" }), ...(open.length ? show(open) : [h("p", { class: "g", text: "Im Moment ist nichts offen." })]), ...(done.length ? [h("details", {}, h("summary", { text: `Erledigt (${done.length})` }), ...show(done))] : []))];
}
function text(r: Row): string {
  const over = r.until > 0 && Date.now() >= r.until;
  return ({ neu: "wartet auf deinen Start", test: over ? "Test vorbei, Links zu" : `Test bis ${date(r.until)}`, abo: r.jahr ? `Jahresabo bis ${date(r.jahr)}` : "Abo", ende: over ? "beendet, Links zu" : `gekündigt, Links bis ${date(r.until)}`, gesperrt: "gesperrt" } as Record<string, string>)[r.stand] ?? r.stand;
}
/** Bestellungen und Kündigungen, die der Betreiber noch nicht gesehen hat */
function news(rows: Row[]): HTMLElement[] {
  const all = rows.flatMap((r) => (r.log ?? []).filter((e) => !e.seen).map((e) => ({ r, e }))).sort((a, b) => b.e.at - a.e.at); if (!all.length) return [];
  const more = (e: LogEntry) => e.kind === "auftrag" ? `Einmalig ${euro(e.cent)} netto. ${(e.text ?? "").replace(/\n/g, " ").slice(0, 120)}` : e.konf && e.kind !== "gekuendigt" ? `${konfCosts({ cent: e.cent, einmal: e.einmal ?? 0 })}, ab ${day(e.from ?? e.at)}.` : e.kind !== "gekuendigt" ? `${costs(e)}, ${forClients(e.max)}, ab ${day(e.from ?? e.at)}.` : e.test ? `Der kostenlose Test läuft noch bis ${day(e.until!)}.` : (e.until ?? 0) > e.at ? `Die Links laufen noch bis ${day(e.until!)}. Artikel und Kunden bleiben gespeichert.` : "Artikel und Kunden bleiben gespeichert.";
  return [h("section", { id: "o-neu", "aria-label": "Neue Meldungen" }, ...all.map(({ r, e }) => { const b = btn("Gesehen", () => { b.disabled = true; void op("gesehen", { id: r.id, nr: e.nr }).then(list).catch((x: Error) => { tell(x.message); b.disabled = false; }); }); return h("div", { class: "meldung" }, h("span", {}, `${r.name}: ${titleOf(e)} am ${day(e.at)}`, h("small", { text: `${more(e)} Nummer ${e.nr}` })), b); }))];
}
/** Standardpreise für alle Lieferanten ohne eigenen Preis. Bis zum ersten Speichern nur ein Vorschlag, den kein Lieferant sieht. */
function tariffs(tiers: Offer[]): HTMLElement[] {
  const box = h("div", { class: "tarife" }), err = h("p", { class: "g", role: "alert" });
  const row = (o?: Offer) => {
    const max = h("input", { type: "text", inputmode: "numeric", value: o?.max ? String(o.max) : "", placeholder: "beliebig viele", "data-t": "max" }), cent = h("input", { type: "text", inputmode: "decimal", value: o ? (o.cent / 100).toFixed(2).replace(".", ",") : "", "data-t": "cent" }), year = h("select", { "data-t": "year" }, h("option", { value: "", text: "im Monat" }), h("option", { value: "1", text: "im Jahr" })); year.value = o?.year ? "1" : "";
    const el = h("div", { class: "tarif" }, h("label", { class: "f" }, "Bis so viele Kunden", max), h("label", { class: "f" }, "Preis in €, netto", cent), h("label", { class: "f" }, "Zahlung", year), btn("Entfernen", () => el.remove())); return el;
  };
  const save = async (l: unknown[], done: string) => { await op("tarife", { tiers: l }); await list(); tell(done); };
  const go = btn("Standardpreise speichern", () => {
    err.textContent = ""; const l = [...box.children].map((e) => { const v = (k: string) => e.querySelector<HTMLInputElement>(`[data-t="${k}"]`)!.value.trim(), m = v("max"); return { max: m ? (/^\d+$/.test(m) && Number(m) > 0 ? Number(m) : -1) : 0, cent: centOf(v("cent")), year: !!v("year") }; });
    if (!l.length || l.length > 6 || l.some((x) => x.max < 0 || !x.cent) || new Set(l.map((x) => `${x.max}${x.year}`)).size < l.length) { err.textContent = "Bitte prüf die Stufen: Jede braucht einen Betrag und eine eigene Kundenzahl. Höchstens sechs Stufen."; return; }
    ask("Standardpreise speichern?", "Alle Lieferanten ohne eigenen Preis sehen diese Stufen dann in ihrem Konto. Laufende Abos behalten ihren Preis.", "Speichern", () => save(l, "Standardpreise gespeichert"));
  }, "k");
  box.append(...(tiers.length ? tiers : SUGGESTED).map(row));
  return [h("section", { id: "o-tarife" }, h("h2", { text: "Standardpreise" }), h("p", { class: "g", text: tiers.length ? "Diese Stufen sehen alle Lieferanten ohne eigenen Preis. Laufende Abos behalten bei einer Änderung ihren Preis." : "Das ist ein Vorschlag. Lieferanten sehen ihn erst, wenn du speicherst." }), box, err, h("div", { class: "row" }, go, btn("Stufe dazu", () => box.append(row())), ...(tiers.length ? [btn("Ausschalten", () => ask("Standardpreise ausschalten?", "Lieferanten ohne eigenen Preis können dann nichts mehr bestellen. Laufende Abos bleiben, wie sie sind.", "Ausschalten", () => save([], "Ausgeschaltet")))] : []))) ];
}
/** Zwei Felder für den Preis je Konfigurator; einmalig darf leer bleiben */
function konfFields(id: string, p: KonfPreis | null): { els: HTMLElement[]; read(): KonfPreis | null } {
  const t = (c?: number) => (c ? (c / 100).toFixed(2).replace(".", ",") : ""), m = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", id, value: t(p?.cent) }), e = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", id: `${id}-einmal`, placeholder: "leer = nichts", value: t(p?.einmal) });
  return { els: [h("div", { class: "konf-preis" }, h("label", { class: "f" }, "Je Konfigurator im Monat in €, netto", m)), h("div", { class: "konf-preis" }, h("label", { class: "f" }, "Dazu einmalig in €, netto", e))], read: () => { const cent = centOf(m.value), einmal = e.value.trim() ? centOf(e.value) : 0; return cent && einmal !== null ? { cent, einmal } : null; } };
}
/** Konfiguratoren: ein Preis je Konfigurator für alle Lieferanten */
function konfTariff(p: KonfPreis): HTMLElement[] {
  const f = konfFields("o-konf", p.cent ? p : SUGGESTED_KONF), err = h("p", { class: "g", role: "alert" }), save = async (c: KonfPreis, done: string) => { await op("konfpreis", c); await list(); tell(done); };
  const go = btn("Preis speichern", () => { const c = f.read(); err.textContent = c ? "" : "Bitte Beträge wie 99 oder 99,00 eintragen."; if (c) ask("Preis für die Konfiguratoren speichern?", `Alle Lieferanten sehen dann ${konfCosts(c)} je Konfigurator und können 30 Tage kostenlos testen. Laufende Verträge behalten ihren Preis.`, "Speichern", () => save(c, "Preis gespeichert")); }, "k");
  return [h("section", { id: "o-konfpreis" }, h("h2", { text: "Konfiguratoren" }), h("p", { class: "g", text: `Regale, Scharniere und Streifenvorhang mit dem Logo des Lieferanten. Er bestellt jeden einzeln, der einmalige Betrag kommt mit dem ersten bezahlten Monat. Eigens gebaute kosten denselben Monatspreis, den einmaligen Preis nennst du bei der Anfrage. ${p.cent ? "Diesen Preis sehen alle Lieferanten ohne eigenen Preis." : "Das ist ein Vorschlag. Lieferanten sehen ihn erst, wenn du speicherst."}` }), ...f.els, err, h("div", { class: "row" }, go, ...(p.cent ? [btn("Ausschalten", () => ask("Konfiguratoren nicht mehr anbieten?", "Lieferanten ohne eigenen Preis können dann keinen mehr testen oder bestellen. Laufende Verträge bleiben.", "Ausschalten", () => save({ cent: 0, einmal: 0 }, "Ausgeschaltet")))] : []))) ];
}
/** Fertige eigene Konfiguratoren eines Lieferanten: hinterlegen, ansehen, entfernen */
function ownDialog(r: Row): void {
  const d = h("dialog", { "aria-label": "Eigene Konfiguratoren", id: "o-eigen" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), file = h("input", { type: "file", accept: ".json,application/json", hidden: "", id: "o-eigen-datei" }), again = () => list().then(() => { shut(); });
  const look = (x: Eigen) => { const s = sample(); s.name = s.short = r.name; s.logo = ""; s.konf = { code: "vorschau22", an: [], preise: false, eigen: [x.id] }; try { openPreview(s, [x], `e-${x.id}`, true); } catch { err.textContent = "Die Vorschau geht in diesem Browser nicht."; } };
  file.addEventListener("change", async () => { const f = file.files?.[0]; file.value = ""; if (!f) return; let x: Eigen; try { x = JSON.parse(await f.text()) as Eigen; } catch { err.textContent = "Diese Datei lässt sich nicht lesen."; return; } const bad = problems(x); if (bad.length) { err.textContent = bad.join(" "); return; } const had = r.eigen?.some((y) => y.id === x.id); try { await op("eigen", { id: r.id, def: x }); await again(); tell(`${x.name} ${had ? "erneuert" : `liegt jetzt nur bei ${r.name}`}`); } catch (e) { err.textContent = (e as Error).message; } });
  d.append(h("h2", { text: `Eigene Konfiguratoren von ${r.name}` }), h("p", { text: "Sie gehören nur diesem Lieferanten. Er schaltet sie in seinem Konto ein, und sie sind nur über seinen Link erreichbar. Die Datei bekommst du von Claude, wenn ein Auftrag fertig ist." }), ...(r.eigen ?? []).map((x) => h("div", { class: "cl", "data-eigen": x.id }, h("div", {}, h("b", { text: x.name }), h("div", { class: "g", text: `${x.felder.length} Eingaben, ${x.artikel.length} Artikelnummern` })), h("div", { class: "row" }, btn("Ansehen", () => look(x)), btn("Entfernen", () => ask(`${x.name} entfernen?`, "Kunden sehen diesen Konfigurator dann nicht mehr. Mit der Datei kannst du ihn wieder hinterlegen.", "Entfernen", async () => { await op("eigen", { id: r.id, weg: x.id }); await again(); tell("Entfernt"); }))))), file, err, h("div", { class: "row" }, btn("Datei hinterlegen", () => file.click(), "k"), btn("Fertig", shut)));
  document.body.append(d); d.showModal();
}
/** Zeile je Lieferant zu den Konfiguratoren */
function konfRow(r: Row): HTMLElement[] {
  const k = r.konf; if (!k) return []; const over = k.until > 0 && Date.now() >= k.until, state = ({ neu: "noch nicht genutzt", test: over ? "Test vorbei" : `Test bis ${date(k.until)}`, abo: Date.now() < k.from ? `bestellt, kostenlos bis ${date(k.from)}` : "läuft", ende: over ? "beendet" : `gekündigt, offen bis ${date(k.until)}` } as Record<string, string>)[k.stand] ?? k.stand;
  const running = Object.entries(k.einzeln).filter(([, x]) => x.stand !== "ohne"), none = { cent: 0, einmal: 0 };
  const own = () => {
    const d = h("dialog", { "aria-label": "Preis für die Konfiguratoren" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), f = konfFields("o-konf-eigen", k.eigen), save = (c: KonfPreis) => void op("konf", { id: r.id, tu: "preis", ...c }).then(list).then(() => { shut(); tell("Preis gespeichert"); }, (e: Error) => (err.textContent = e.message));
    d.append(h("h2", { text: `Konfiguratoren für ${r.name}` }), h("p", { text: `Dieser Preis gilt nur für diesen Lieferanten, anstelle vom Standardpreis.${running.length ? " Schon bestellte behalten ihren Preis." : ""}` }), ...f.els, err, h("div", { class: "row" }, btn("Speichern", () => { const c = f.read(); if (c) save(c); else err.textContent = "Bitte Beträge wie 79 oder 79,50 eintragen."; }, "k"), ...(k.eigen ? [btn("Standardpreis nehmen", () => save(none))] : []), btn("Zurück", shut))); document.body.append(d); d.showModal(); d.querySelector("input")!.focus();
  };
  const stop = (name: string, was = "") => btn("Kündigen", () => ask(`${name} kündigen?`, "Es kommt kein neuer Monat mehr dazu. Für die Kunden bleibt noch 30 Tage alles offen, mindestens bis zum Ende des bezahlten Monats.", "Kündigen", async () => { await op("konf", { id: r.id, tu: "kuendigen", was }); await list(); tell("Gekündigt"); }));
  const pay = (l: { id: string; cent: number; paid: boolean; einmal?: number }[], was = "") => l.map((m) => h("div", { class: "row" }, h("span", { text: `ab ${date(m.id)}: ${euro(m.cent)}${m.einmal ? ` und einmalig ${euro(m.einmal)}` : ""} netto, ${m.paid ? "bezahlt" : "offen"}` }), btn(m.paid ? "Doch offen" : "Bezahlt", () => void op("bezahlt", { id: r.id, month: m.id, konf: true, was, paid: !m.paid }).then(list).catch((e: Error) => tell(e.message)))));
  return [h("div", { class: "konf-op" }, h("span", { class: "g", text: `Konfiguratoren: ${state}${k.vertrag ? `, alle zusammen ${euro(k.vertrag)} netto im Monat` : ""}${k.eigen ? `, eigener Preis je Konfigurator ${konfCosts(k.eigen)}` : ""}` }), ...(k.stand === "neu" && r.stand === "neu" && k.preis.cent ? [btn("Nur Konfiguratoren starten", () => ask("Konfiguratoren starten?", `${r.name} kann den Link 30 Tage kostenlos nutzen. Der Leitungsplaner bleibt noch zu.`, "Jetzt starten", async () => { await op("konf", { id: r.id, tu: "test" }); await list(); tell("Gestartet"); }))] : []), btn(k.eigen ? "Eigenen Preis ändern" : "Eigener Preis", own), btn(r.eigen?.length ? `Eigene Konfiguratoren (${r.eigen.length})` : "Eigene Konfiguratoren", () => ownDialog(r)), ...(k.kuendbar ? [stop("Konfiguratoren")] : []), ...pay(k.months)),
    ...running.map(([id, x]) => h("div", { class: "konf-op", "data-konf": id }, h("span", { class: "g", text: `Konfigurator „${x.name}“: ${x.stand === "abo" ? (Date.now() < x.from ? `bestellt, kostenlos bis ${date(x.from)}` : "läuft") : x.open ? `gekündigt, offen bis ${date(x.until)}` : "beendet"}${x.vertrag ? `, ${euro(x.vertrag)} netto im Monat` : ""}` }), ...(x.kuendbar ? [stop(x.name, id)] : []), ...pay(x.months, id)))];
}
async function list(): Promise<void> {
  const { list: rows, tiers = [], konfpreis = { cent: 0, einmal: 0 } } = await op<{ list: Row[]; tiers?: Offer[]; konfpreis?: KonfPreis }>("liste"), name = h("input", { type: "text", id: "o-name", required: "", maxlength: "80" }), price = priceField("o-preis", "", true), form = h("form", {}, h("label", { class: "f" }, "Name des Lieferanten", name), price.el, h("button", { class: "k", text: "Lieferant anlegen" }));
  form.addEventListener("submit", async (e) => { e.preventDefault(); const cent = price.i.value.trim() ? centOf(price.i.value) : 0; if (cent === null) return; try { const n = name.value.trim(), a = await op<{ key: string }>("neu", { name: n, cent }); await list(); showKey(n, a.key); } catch (x) { tell((x as Error).message); } });
  const set = (r: Row, stand: string, done: string) => async () => { await op("stand", { id: r.id, stand }); await list(); tell(done); };
  const line = (r: Row) => h("div", { class: `cl${r.open ? "" : " off"}`, "data-id": r.id }, h("div", {}, h("b", { text: r.name }), h("div", { class: "g", text: `${text(r)} · ${r.articles} Artikel · ${r.limit ? `${r.active} von ${r.limit}` : r.clients} Kunden · ${r.vertrag || r.cent ? `${euro(r.vertrag || r.cent)} netto im ${r.vertrag && r.jahr ? "Jahr" : "Monat"}` : tiers.length ? "Standardpreise" : "noch kein Preis"}${r.vertrag && r.cent && r.vertrag !== r.cent ? `, neuer Preis ${euro(r.cent)}` : ""}${r.shop ? " · Shop-Konto verbunden" : ""}` }), ...(r.bill?.firma ? [h("div", { class: "g", text: `Rechnung an: ${[r.bill.firma, r.bill.strasse, r.bill.ort, r.bill.ust, r.bill.mail].filter(Boolean).join(", ")}` })] : [])), h("div", { class: "row" },
    ...(r.stand === "neu" ? [btn("Starten", () => ask(`${r.name} starten?`, "Die Kundenlinks gehen auf, und die 30 kostenlosen Tage beginnen heute. Die Testphase gibt es nur einmal.", "Jetzt starten", set(r, "test", "Gestartet")), "k")] : []),
    ...(r.stand === "gesperrt" ? [btn("Als Abo freigeben", () => ask(`${r.name} freigeben?`, r.vertrag || r.cent ? `Das Konto läuft danach als bezahltes Abo für ${euro(r.vertrag || r.cent)} netto im Monat.` : "Trag bitte zuerst den Monatspreis ein.", "Freigeben", set(r, "abo", "Freigegeben")))] : [btn("Sperren", () => ask(`${r.name} sperren?`, "Alle Kundenlinks gehen sofort zu.", "Sperren", set(r, "gesperrt", "Gesperrt")))]),
    btn(r.cent ? "Preis ändern" : "Eigener Preis", () => setPrice(r), r.cent || tiers.length ? "k w2" : "k"),
    btn("Neuer Schlüssel", () => ask("Neuen Schlüssel erstellen?", "Der alte Schlüssel gilt dann nicht mehr, und der Lieferant wird abgemeldet.", "Erstellen", async () => { const k = await op<{ key: string }>("schluessel", { id: r.id }); showKey(r.name, k.key); })),
    btn("Löschen", () => ask(`${r.name} löschen?`, "Artikel, Kunden und alle Links sind dann endgültig weg. Das lässt sich nicht zurückholen.", "Endgültig löschen", async () => { await op("loeschen", { id: r.id }); await list(); tell("Gelöscht"); }))),
    ...r.months.map((m) => h("div", { class: "row" }, h("span", { text: `${m.year ? "Jahr ab" : "ab"} ${date(m.id)}: ${euro(m.cent)} netto, ${m.paid ? "bezahlt" : "offen"}` }), btn(m.paid ? "Doch offen" : "Bezahlt", () => void op("bezahlt", { id: r.id, month: m.id, paid: !m.paid }).then(list).catch((e: Error) => tell(e.message))))), ...konfRow(r));
  const fresh = rows.flatMap((r) => r.wishes ?? []).filter((w) => w.state === "neu").length;
  page(h("h1", { text: "Lieferanten" }), ...news(rows), ...(fresh ? [h("div", {}, btn(fresh === 1 ? "1 neue Nachricht ansehen" : `${fresh} neue Nachrichten ansehen`, () => document.getElementById("o-wuensche")?.scrollIntoView({ behavior: "smooth" }), "k"))] : []), form, h("div", { id: "o-liste" }, ...(rows.length ? rows.map(line) : [h("p", { class: "g", text: "Noch kein Lieferant angelegt." })])), ...tariffs(tiers), ...konfTariff(konfpreis), ...wishes(rows), h("div", {}, btn("Abmelden", () => { const m = fromShop(), done = () => { forget(); if (m) location.href = MASTER; else login(); }; if (m) void op("abmelden").catch(() => {}).then(done); else done(); })));
}
function login(hint = ""): void {
  const k = h("input", { type: "password", id: "o-code", autocomplete: "current-password", required: "" }), no = h("p", { class: "g", role: "alert", text: hint }), go = h("button", { class: "k", text: "Anmelden" }), f = h("form", { style: "grid-template-columns:minmax(0,440px)" }, h("label", { class: "f" }, "Betreiber-Code", k), go, no);
  f.addEventListener("submit", async (e) => { e.preventDefault(); go.disabled = true; sessionStorage.setItem(KEY, k.value.trim()); try { await list(); } catch (x) { sessionStorage.removeItem(KEY); no.textContent = (x as Error).message; go.disabled = false; } });
  page(h("h1", { text: "Lieferanten verwalten" }), API ? f : h("p", { text: "Diese Vorschau hat keinen Server." }));
}
document.body.append(say);
void (async () => { try { if (API) await enter(); if (code() && API) await list(); else login(); } catch (e) { login((e as Error).message); } })();
