/** Lieferanten-Konto, Reiter „Konfiguratoren“: ein kleines Paket zum festen Monatspreis, egal wie viele Kunden und Artikel */
import { KONFS, KONF_USES, openPreview } from "../konfig/ansicht";
import type { KonfId } from "../konfig/kern";
import { newCode, type Supplier } from "./config";
import { billOk, day, type LogEntry } from "./contract";
import { h } from "./dom";
import { costs } from "./plans";
import { konfLink, konfPlan, type Account } from "./remote";

export interface KonfState { stand: string; until: number; open: boolean; /** eigener Preis */ eigen: number; /** Preis einer Bestellung, 0 = noch keiner */ cent: number; vertrag: number; from: number; tested: boolean; zurueck: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean }[] }
interface Env { s: Supplier; account: Account | null; idle(): Promise<void>; saveNow(): Promise<void>; keep(t?: string): void; tell(t: string): void; draw(): void; go(tab: "artikel" | "wuensche"): void; btn(text: string, fn: () => void, cls?: string): HTMLButtonElement; billForm(done: () => void): HTMLElement; confirmed(e: LogEntry): void }

function buy(E: Env, a: Account, k: KonfState): void {
  const back = k.zurueck, title = back ? "Kündigung zurücknehmen?" : "Konfiguratoren bestellen", d = h("dialog", { "aria-label": title }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), form = billOk(E.s.bill) ? null : E.billForm(() => undefined), free = k.stand === "test" && Date.now() < k.until;
  const go = E.btn("Zahlungspflichtig bestellen", async () => {
    const miss = form && [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => ["firma", "strasse", "ort"].includes(i.dataset.bill!) && !i.value.trim()); if (miss) { err.textContent = "Bitte trag noch deine Rechnungsanschrift ein."; miss.focus(); return; }
    go.disabled = true; err.textContent = ""; try { await E.saveNow(); await konfPlan(a, "abo"); shut(); E.draw(); E.confirmed(a.log[0]); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; }
  }, "k");
  d.append(h("h2", { text: title }), h("p", {}, h("b", { text: costs({ cent: k.cent }) }), ", zuzüglich Umsatzsteuer. Für alle Konfiguratoren, beliebig viele Kunden und Artikel."), h("p", { text: `${back ? "Das Paket läuft dann ohne Unterbrechung weiter." : free ? `Der erste bezahlte Monat beginnt am ${day(k.until)}. Bis dahin bleibt alles kostenlos.` : "Der erste bezahlte Monat beginnt heute, der Link geht sofort auf."} Du kannst jederzeit kündigen, der Link läuft danach noch 30 Tage.` }), h("p", { class: "g", text: "Du bekommst von uns eine Rechnung. Hier wird nichts abgebucht." }), ...(form ? [h("h3", { text: "Wohin geht die Rechnung?" }), form] : []), err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  document.body.append(d); d.showModal();
}
function quit(E: Env, a: Account, k: KonfState): void {
  const d = h("dialog", { "aria-label": "Konfiguratoren kündigen" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" });
  const go = E.btn("Jetzt kündigen", async () => { go.disabled = true; try { await konfPlan(a, "kuendigen"); shut(); E.draw(); E.confirmed(a.log[0]); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; } }, "k");
  d.append(h("h2", { text: "Konfiguratoren kündigen?" }), h("p", { text: Date.now() < k.from ? `Dein kostenloser Test läuft bis zum ${day(k.from)} weiter. Es kostet nichts.` : "Es kommt kein neuer Monat mehr dazu. Der Link läuft noch 30 Tage, mindestens bis zum Ende des bezahlten Monats." }), h("p", { text: "Am Leitungsplaner ändert sich dadurch nichts." }), err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  document.body.append(d); d.showModal();
}
/** Wo steht der Vertrag, und was kann man jetzt tun? */
function deal(E: Env): HTMLElement[] {
  const a = E.account, k = a?.konf; if (!a || !k) return [h("p", { class: "g", text: "Das ist eine Vorschau. Es wird nichts bestellt." })];
  const now = Date.now(), over = k.until > 0 && now >= k.until, price = k.cent ? costs({ cent: k.cent }) : "", start = E.btn("30 Tage kostenlos testen", () => { start.disabled = true; void E.saveNow().then(() => konfPlan(a, "test")).then(() => { E.draw(); E.tell("Dein Test läuft, der Link ist offen"); }, (e: Error) => { E.tell(e.message); start.disabled = false; }); }, "k"), order = (t = "Bestellen", c = "k") => E.btn(t, () => buy(E, a, k), c), stop = () => E.btn("Kündigen", () => quit(E, a, k), "k w2");
  const say = (t: string, ...b: HTMLElement[]) => [h("section", { class: "paket", id: "k-stand" }, ...(price ? [h("p", { class: "paket-preis" }, h("b", { text: price }))] : []), h("p", { text: t }), ...(b.length ? [h("div", { class: "row" }, ...b)] : []))];
  if (a.stand === "gesperrt") return say("Dein Konto ist gesperrt. Bitte melde dich bei uns.", ...(k.kuendbar ? [stop()] : []));
  if (k.stand === "abo") return say(now < k.from ? `Du hast das Paket bestellt. Bis zum ${day(k.from)} bleibt es kostenlos.` : `Dein Paket läuft: ${costs({ cent: k.vertrag })}. Du kannst es jederzeit kündigen.`, stop());
  if (k.stand === "test") return say(over ? "Dein Test ist vorbei, der Link ist zu. Bestellst du, geht derselbe Link sofort wieder auf." : `Dein Test läuft bis zum ${day(k.until)}. Er endet von allein und kostet nichts.`, ...(price && a.stand !== "neu" ? [order(over ? "Bestellen" : "Jetzt schon bestellen", over ? "k" : "k w2")] : []));
  if (k.stand === "ende") return say(over ? "Dein Paket ist beendet, der Link ist zu. Bestellst du wieder, geht derselbe Link sofort auf." : `Du hast gekündigt. Der Link läuft noch bis zum ${day(k.until)}.`, ...(price ? [order(k.zurueck ? "Kündigung zurücknehmen" : "Wieder bestellen")] : []));
  if (!price) return say("Du kannst alles einrichten und dir ansehen. Möchtest du die Konfiguratoren nutzen, schreib uns kurz.", E.btn("Nachricht schreiben", () => E.go("wuensche"), "k"));
  return say(a.stand === "neu" ? "Du kannst schon alles einrichten und dir ansehen. Sobald wir dein Konto freigegeben haben, startest du hier deinen kostenlosen Test." : "Ein Preis für alle Konfiguratoren, egal wie viele Kunden und Artikel du hast. Ohne Bestellung endet der Test von allein.", ...(a.stand === "neu" ? [] : [start]));
}
export function konfTab(E: Env): HTMLElement[] {
  const { s } = E, k = (s.konf ??= { code: newCode(), an: KONFS.map((x) => x.id), preise: false }), live = !!E.account?.konf?.open;
  const sw = (name: string, text: string, on: boolean, id: string, set: (v: boolean) => boolean | void) => { const i = h("input", { type: "checkbox", role: "switch", id }); i.checked = on; i.addEventListener("change", () => { if (set(i.checked) === false) { i.checked = !i.checked; return; } E.keep(); E.draw(); }); return h("label", { class: "t" }, h("span", {}, h("b", { text: name }), h("small", { text })), i); };
  const count = (id: KonfId) => { const n = s.articles.filter((a) => a.show && KONF_USES[id].includes(a.use)).length; return n ? `${n} Artikel von dir zugeordnet.` : "Noch keine Artikel zugeordnet: Der Kunde schickt dir die Maße, und du bietest an."; };
  const copy = (t: string, done: string) => void E.idle().then(() => (s.konf && E.account ? E.saveNow() : undefined)).then(() => navigator.clipboard.writeText(t)).then(() => E.tell(done), () => E.tell("Bitte den Link markieren und kopieren"));
  const link = (text: string, one: string, name: string) => h("div", { class: "cl" }, h("div", {}, h("b", { text }), h("code", { text: konfLink(k.code, one) })), h("div", { class: "row" }, E.btn("Link kopieren", () => copy(konfLink(k.code, one), "Link kopiert"), "k w2"), E.btn("Für deine Webseite", () => copy(`<iframe src="${konfLink(k.code, one)}&rahmen" title="${name}" style="width:100%;height:900px;border:0"></iframe>`, "Code kopiert. Füg ihn auf deiner Webseite ein."), "k w2")));
  const on = KONFS.filter((x) => k.an.includes(x.id));
  return [h("h2", { text: "Konfiguratoren mit deinem Logo" }), h("p", { class: "g", text: "Dein Kunde gibt seine Maße ein, sieht alles in 3D und fragt direkt bei dir an. Ein Link reicht für alle Kunden, auch auf deiner Webseite. Ein Logo von uns gibt es dort nicht." }), h("div", { class: "row" }, E.btn("Ansehen", () => { try { openPreview(s); } catch { E.tell("Die Vorschau ist zu groß für diesen Browser."); } }, "k")),
    ...deal(E), h("h2", { text: "Was willst du anbieten?" }), h("div", { class: "tg" }, ...KONFS.map((x) => sw(x.name, `${x.text} ${count(x.id)}`, k.an.includes(x.id), `k-${x.id}`, (v) => { if (!v && k.an.length === 1) { E.tell("Einer muss an bleiben."); return false; } k.an = KONFS.map((y) => y.id).filter((y) => (y === x.id ? v : k.an.includes(y))); })), sw("Preise zeigen", "Deine Preise und die Summe. Artikel ohne Preis stehen auf Anfrage.", k.preise, "k-preise", (v) => void (k.preise = v))),
    h("p", { class: "g", text: "Artikel ordnest du unter „Artikel“ zu, bei „Gehört im Plan zu“. Beim Hochladen schlägt das Programm es vor, wenn die Maße in der Bezeichnung stehen, zum Beispiel „Regal 1200 × 500 × 1800 mm“ oder „Scharnier 80 kg“." }), h("div", { class: "row" }, E.btn("Zu den Artikeln", () => E.go("artikel"), "k w2")),
    h("h2", { text: "Dein Link" }), h("p", { class: "g", text: live || !E.account ? "Schick ihn deinen Kunden oder setz ihn auf deine Webseite." : "Der Link öffnet sich, sobald dein Test oder dein Paket läuft." }), link(on.length > 1 ? "Alle zusammen" : on[0].name, "", "Konfigurator"), ...(on.length > 1 ? [h("details", { class: "k-einzeln" }, h("summary", { text: "Links für einzelne Konfiguratoren" }), ...on.map((x) => link(x.name, x.id, x.name)))] : []),
    ...(E.account?.konf?.months.length ? [h("h2", { text: "Zahlungen für die Konfiguratoren" }), h("ul", {}, ...E.account.konf.months.map((m) => h("li", { text: `Monat ab ${day(m.id)}: ${costs({ cent: m.cent }).replace(/ im.*$/, "")}, ${m.paid ? "bezahlt" : "offen"}` })))] : [])];
}
