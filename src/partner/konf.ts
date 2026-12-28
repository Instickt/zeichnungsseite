/** Lieferanten-Konto, Reiter „Konfiguratoren“: ein Test für alle, danach je Konfigurator ein fester Preis, egal wie viele Kunden und Artikel */
import { unknownNos } from "../konfig/eigen";
import { KONFS, KONF_USES, openPreview } from "../konfig/ansicht";
import { acceptOffer, sendWish } from "./remote";
import { euro } from "./prices";
import { stateFor, type Wish } from "./wish";
import type { KonfId } from "../konfig/kern";
import { newCode, type Supplier } from "./config";
import { billOk, day, type LogEntry } from "./contract";
import { h } from "./dom";
import { costs, konfCosts, type KonfPreis } from "./plans";
import { konfLink, konfPlan, type Account } from "./remote";

/** ein Konfigurator: sein Vertrag und was eine Bestellung jetzt kosten würde; stand „ohne“ = nie bestellt */
export interface Einzeln extends KonfPreis { name: string; stand: string; until: number; open: boolean; vertrag: number; from: number; zurueck: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean; einmal?: number }[] }
/** Test für alle zusammen, danach ein Vertrag je Konfigurator. vertrag, from, kuendbar und months hier gelten nur für alte Verträge über alle zusammen. */
export interface KonfState { stand: string; until: number; open: boolean; /** eigener Preis */ eigen: KonfPreis | null; /** gilt je Konfigurator, cent 0 = noch keiner */ preis: KonfPreis; vertrag: number; from: number; tested: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean }[]; einzeln: Record<string, Einzeln> }
interface Env { s: Supplier; account: Account | null; idle(): Promise<void>; saveNow(): Promise<void>; keep(t?: string): void; tell(t: string): void; draw(): void; go(tab: "artikel" | "wuensche"): void; btn(text: string, fn: () => void, cls?: string): HTMLButtonElement; billForm(done: () => void): HTMLElement; confirmed(e: LogEntry): void }

function buy(E: Env, a: Account, k: KonfState, id: string): void {
  const x = k.einzeln[id]!, back = x.zurueck, title = back ? "Kündigung zurücknehmen?" : `Konfigurator „${x.name}“ bestellen`, d = h("dialog", { "aria-label": title }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), form = billOk(E.s.bill) ? null : E.billForm(() => undefined), free = k.stand === "test" && Date.now() < k.until;
  const go = E.btn("Zahlungspflichtig bestellen", async () => {
    const miss = form && [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => ["firma", "strasse", "ort"].includes(i.dataset.bill!) && !i.value.trim()); if (miss) { err.textContent = "Bitte trag noch deine Rechnungsanschrift ein."; miss.focus(); return; }
    go.disabled = true; err.textContent = ""; try { await E.saveNow(); await konfPlan(a, "abo", id, x); shut(); E.draw(); E.confirmed(a.log[0]); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; }
  }, "k");
  d.append(h("h2", { text: title }), h("p", {}, h("b", { text: konfCosts(x) }), ", alles netto und zuzüglich Umsatzsteuer. Für beliebig viele Kunden und Artikel."), h("p", { text: `${back ? "Er läuft dann ohne Unterbrechung weiter." : free ? `Der erste bezahlte Monat beginnt am ${day(k.until)}. Bis dahin bleibt alles kostenlos.` : "Der erste bezahlte Monat beginnt heute, und deine Kunden sehen ihn sofort."}${x.einmal ? ` Der einmalige Betrag kommt mit dem ersten bezahlten Monat.${free ? " Kündigst du vorher, fällt er weg." : ""}` : ""} Du kannst jederzeit kündigen, danach bleibt er noch 30 Tage offen.` }), h("p", { class: "g", text: "Du bekommst von uns eine Rechnung. Hier wird nichts abgebucht." }), ...(form ? [h("h3", { text: "Wohin geht die Rechnung?" }), form] : []), err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  document.body.append(d); d.showModal();
}
/** Kündigen: einen Konfigurator, ohne id einen alten Vertrag über alle zusammen */
function quit(E: Env, a: Account, k: KonfState, id = ""): void {
  const x = id ? k.einzeln[id]! : k, name = id ? `Konfigurator „${k.einzeln[id]!.name}“` : "Konfiguratoren", d = h("dialog", { "aria-label": `${name} kündigen` }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" });
  const go = E.btn("Jetzt kündigen", async () => { go.disabled = true; try { await konfPlan(a, "kuendigen", id); shut(); E.draw(); E.confirmed(a.log[0]); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; } }, "k");
  d.append(h("h2", { text: `${name} kündigen?` }), h("p", { text: Date.now() < x.from ? `Dein kostenloser Test läuft bis zum ${day(x.from)} weiter. Es kostet nichts.` : "Es kommt kein neuer Monat mehr dazu. Für deine Kunden bleibt noch 30 Tage alles offen, mindestens bis zum Ende des bezahlten Monats." }), h("p", { text: "An deinen anderen Verträgen ändert sich dadurch nichts." }), err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  document.body.append(d); d.showModal();
}
/** Wo steht der Test, was kostet es, und was ist bestellt? */
function deal(E: Env): HTMLElement[] {
  const a = E.account, k = a?.konf; if (!a || !k) return [h("p", { class: "g", text: "Das ist eine Vorschau. Es wird nichts bestellt." })];
  const now = Date.now(), over = k.until > 0 && now >= k.until, price = k.preis.cent ? konfCosts(k.preis) : "", start = E.btn("30 Tage kostenlos testen", () => { start.disabled = true; void E.saveNow().then(() => konfPlan(a, "test")).then(() => { E.draw(); E.tell("Dein Test läuft, der Link ist offen"); }, (e: Error) => { E.tell(e.message); start.disabled = false; }); }, "k");
  const some = Object.values(k.einzeln).some((x) => x.stand !== "ohne"), say = (t: string, ...b: HTMLElement[]) => h("section", { class: "paket", id: "k-stand" }, ...(price ? [h("p", { class: "paket-preis" }, h("b", { text: price })), h("p", { class: "g", text: "Der Preis gilt je Konfigurator, netto. Du bestellst nur, was du brauchst." })] : []), h("p", { text: t }), ...(b.length ? [h("div", { class: "row" }, ...b)] : []));
  const old = !!k.vertrag && k.stand === "abo", blocked = a.stand === "gesperrt", may = !blocked && a.stand !== "neu" && (k.stand === "test" || (k.stand === "ende" && over));
  const line = ([id, x]: [string, Einzeln]) => {
    const t = x.stand === "abo" ? (now < x.from ? `Bestellt. Bis zum ${day(x.from)} bleibt er kostenlos, danach ${costs({ cent: x.vertrag })}.` : `Läuft für ${costs({ cent: x.vertrag })}.`) : x.stand === "ende" && x.open ? `Gekündigt. Für deine Kunden noch bis zum ${day(x.until)} offen.` : k.stand === "test" && !over ? "Noch nicht bestellt. Im Test ist er kostenlos." : "Nicht bestellt. Deine Kunden sehen ihn nicht.";
    return h("div", { class: "cl", "data-konf": id }, h("div", {}, h("b", { text: x.name }), h("div", { class: "g", text: t })), h("div", { class: "row" }, ...(x.kuendbar ? [E.btn("Kündigen", () => quit(E, a, k, id), "k w2")] : may && x.cent ? [E.btn(x.zurueck ? "Kündigung zurücknehmen" : "Bestellen", () => buy(E, a, k, id), "k")] : [])));
  };
  const gone = (id: string) => id.startsWith("e-") && !a.eigen.some((e) => `e-${e.id}` === id), rows = may || some ? [h("div", { id: "k-liste" }, ...Object.entries(k.einzeln).filter(([id, x]) => !gone(id) || x.kuendbar).map(line))] : [];
  if (blocked) return [say("Dein Konto ist gesperrt. Bitte melde dich bei uns.", ...(k.kuendbar ? [E.btn("Kündigen", () => quit(E, a, k), "k w2")] : [])), ...rows];
  if (old) return [say(`Dein Paket mit allen Konfiguratoren läuft weiter für ${costs({ cent: k.vertrag })}. Du kannst es jederzeit kündigen.`, ...(k.kuendbar ? [E.btn("Kündigen", () => quit(E, a, k), "k w2")] : []))];
  if (k.stand === "test") return [say(!over ? `Dein Test mit allen Konfiguratoren läuft bis zum ${day(k.until)}. Er endet von allein und kostet nichts.` : some ? "Dein Test ist vorbei. Deine Kunden sehen, was du bestellt hast." : "Dein Test ist vorbei, der Link ist zu. Bestellst du einen Konfigurator, geht derselbe Link sofort wieder auf."), ...rows];
  if (k.stand === "ende") return [say(over ? "Bestellst du einen Konfigurator, geht derselbe Link sofort auf." : `Du hast gekündigt. Der Link läuft noch bis zum ${day(k.until)}.`), ...rows];
  if (!price) return [say("Du kannst alles einrichten und dir ansehen. Möchtest du die Konfiguratoren nutzen, schreib uns kurz.", E.btn("Nachricht schreiben", () => E.go("wuensche"), "k"))];
  return [say(a.stand === "neu" ? "Du kannst schon alles einrichten und dir ansehen. Sobald wir dein Konto freigegeben haben, startest du hier deinen kostenlosen Test." : "Teste 30 Tage lang alle Konfiguratoren kostenlos. Ohne Bestellung endet der Test von allein.", ...(a.stand === "neu" ? [] : [start]))];
}
/** Anfrage für einen eigenen Konfigurator; der Betreiber antwortet mit einem Preis */
function request(E: Env, a: Account): void {
  const d = h("dialog", { "aria-label": "Eigenen Konfigurator anfragen", id: "k-anfrage" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), area = (label: string, id: string, hint: string, need = true) => { const t = h("textarea", { id, rows: "3", maxlength: "440", placeholder: hint, ...(need ? { required: "" } : {}) }); return { t, el: h("label", { class: "f" }, label, t) }; };
  const what = area("Was soll dein Kunde zusammenstellen?", "k-was", "z. B. eine Werkbank mit Schubladen"), into = area("Was gibt er ein?", "k-ein", "z. B. Breite, Höhe, Material, Zahl der Schubladen"), out = area("Was soll herauskommen?", "k-aus", "z. B. Artikelnummern und Mengen, Regeln wie „ab 220 cm ein Fuß mehr“", false), go = h("button", { class: "k", text: "Anfrage senden" });
  const f = h("form", { class: "eins" }, what.el, into.el, out.el, err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  f.addEventListener("submit", async (e) => { e.preventDefault(); const l = [["Zusammenstellen", what.t], ["Eingaben", into.t], ["Ergebnis", out.t]] as const; const bad = [what.t, into.t].find((t) => !t.value.trim()); if (bad) { bad.value = ""; bad.reportValidity(); return; } go.disabled = true; try { await sendWish(a, "konfigurator", l.filter(([, t]) => t.value.trim()).map(([k, t]) => `${k}: ${t.value.trim()}`).join("\n")); shut(); E.draw(); E.tell("Deine Anfrage ist angekommen"); } catch (x) { err.textContent = (x as Error).message; go.disabled = false; } });
  d.append(h("h2", { text: "Dein eigener Konfigurator" }), h("p", { text: "Beschreib kurz, was du brauchst. Wir schauen es uns an und nennen dir hier einen Preis. Die Anfrage kostet nichts und verpflichtet dich zu nichts." }), f); document.body.append(d); d.showModal();
}
function accept(E: Env, a: Account, w: Wish): void {
  const d = h("dialog", { "aria-label": "Konfigurator beauftragen" }), shut = () => { d.close(); d.remove(); }, err = h("p", { class: "g", role: "alert" }), form = billOk(E.s.bill) ? null : E.billForm(() => undefined);
  const go = E.btn("Zahlungspflichtig beauftragen", async () => {
    const miss = form && [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => ["firma", "strasse", "ort"].includes(i.dataset.bill!) && !i.value.trim()); if (miss) { err.textContent = "Bitte trag noch deine Rechnungsanschrift ein."; miss.focus(); return; }
    go.disabled = true; err.textContent = ""; try { await E.saveNow(); await acceptOffer(a, w); shut(); E.draw(); E.confirmed(a.log[0]); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; }
  }, "k");
  const p = a.konf?.preis.cent, pm = p ? ` für ${costs({ cent: p })}, ohne weiteren einmaligen Betrag` : "";
  d.append(h("h2", { text: "Konfigurator beauftragen" }), h("p", { class: "wt", text: w.text }), ...(w.answer ? [h("p", { class: "wa" }, h("b", { text: "Dazu von uns: " }), w.answer)] : []), h("p", {}, h("b", { text: `Einmalig ${euro(w.cent!)} netto` }), ", zuzüglich Umsatzsteuer."), h("p", { text: `Wir bauen ihn danach für dich. Er läuft über deinen Konfigurator-Link. Ist er fertig, bestellst du ihn wie die anderen${pm}. Kein anderer Lieferant bekommt ihn.` }), h("p", { class: "g", text: "Du bekommst von uns eine Rechnung. Hier wird nichts abgebucht." }), ...(form ? [h("h3", { text: "Wohin geht die Rechnung?" }), form] : []), err, h("div", { class: "row" }, go, E.btn("Zurück", shut, "k w2")));
  document.body.append(d); d.showModal();
}
/** Eigene Konfiguratoren: fertige an- und ausschalten, Aufträge verfolgen, neue anfragen */
function ownPart(E: Env, sw: (name: string, text: string, on: boolean, id: string, set: (v: boolean) => boolean | void) => HTMLElement): HTMLElement[] {
  const a = E.account; if (!a) return []; const k = E.s.konf!, asked = a.wishes.filter((w) => w.kind === "konfigurator");
  return [h("section", { class: "eigene", id: "k-eigene" }, h("h2", { text: "Nur für dich gebaut" }), h("p", { class: "g", text: "Du brauchst einen Konfigurator für dein eigenes Produkt? Gib ihn bei uns in Auftrag. Er erscheint nur über deinen Link und bei keinem anderen Lieferanten." }),
    ...(a.eigen.length ? [h("div", { class: "tg" }, ...a.eigen.map((x) => { const miss = unknownNos(x, E.s.articles).length; return sw(x.name, `${x.sub}${miss ? ` ${miss} ${miss === 1 ? "Artikelnummer fehlt" : "Artikelnummern fehlen"} noch in deinen Artikeln.` : ""}`, !!k.eigen?.includes(x.id), `k-e-${x.id}`, (v) => { if (!v && !k.an.length && (k.eigen?.length ?? 0) < 2) { E.tell("Einer muss an bleiben."); return false; } k.eigen = (k.eigen ?? []).filter((y) => y !== x.id); if (v) k.eigen.push(x.id); }); }))] : []),
    ...asked.map((w) => h("article", { class: "wl", "data-auftrag": w.id }, h("div", { class: "row sp" }, h("b", { text: `Anfrage vom ${day(w.at)}` }), h("span", { class: `wst ${w.state}`, text: stateFor(w) })), h("p", { class: "wt", text: w.text }), ...(w.answer ? [h("p", { class: "wa" }, h("b", { text: "Antwort: " }), w.answer)] : []), ...(w.cent && w.state !== "nein" ? [h("p", {}, h("b", { text: `Einmalig ${euro(w.cent)} netto` }), w.ok ? `, beauftragt am ${day(w.ok)}` : "")] : []), ...(w.cent && !w.ok && w.state !== "nein" ? [h("div", { class: "row" }, E.btn("Beauftragen", () => accept(E, a, w), "k"))] : []))),
    h("div", { class: "row" }, E.btn(asked.length ? "Noch einen anfragen" : "Eigenen Konfigurator anfragen", () => request(E, a), asked.length ? "k w2" : "k")))];
}
export function konfTab(E: Env): HTMLElement[] {
  const { s } = E, k = (s.konf ??= { code: newCode(), an: KONFS.map((x) => x.id), preise: false }), live = !!E.account?.konf?.open;
  const sw = (name: string, text: string, on: boolean, id: string, set: (v: boolean) => boolean | void) => { const i = h("input", { type: "checkbox", role: "switch", id }); i.checked = on; i.addEventListener("change", () => { if (set(i.checked) === false) { i.checked = !i.checked; return; } E.keep(); E.draw(); }); return h("label", { class: "t" }, h("span", {}, h("b", { text: name }), h("small", { text })), i); };
  const count = (id: KonfId) => { const n = s.articles.filter((a) => a.show && KONF_USES[id].includes(a.use)).length; return n ? `${n} Artikel von dir zugeordnet.` : "Noch keine Artikel zugeordnet: Der Kunde schickt dir die Maße, und du bietest an."; };
  const copy = (t: string, done: string) => void E.idle().then(() => (s.konf && E.account ? E.saveNow() : undefined)).then(() => navigator.clipboard.writeText(t)).then(() => E.tell(done), () => E.tell("Bitte den Link markieren und kopieren"));
  const link = (text: string, one: string, name: string) => h("div", { class: "cl" }, h("div", {}, h("b", { text }), h("code", { text: konfLink(k.code, one) })), h("div", { class: "row" }, E.btn("Link kopieren", () => copy(konfLink(k.code, one), "Link kopiert"), "k w2"), E.btn("Für deine Webseite", () => copy(`<iframe src="${konfLink(k.code, one)}&rahmen" title="${name}" style="width:100%;height:900px;border:0"></iframe>`, "Code kopiert. Füg ihn auf deiner Webseite ein."), "k w2")));
  const paid = [...(E.account?.konf?.months ?? []).map((m) => ({ ...m, name: "Alle Konfiguratoren", einmal: 0 })), ...Object.values(E.account?.konf?.einzeln ?? {}).flatMap((x) => x.months.map((m) => ({ ...m, name: x.name })))].sort((x, y) => x.id.localeCompare(y.id));
  const kf = E.account?.konf, nur = live && kf && kf.stand === "test" && Date.now() >= kf.until ? Object.keys(kf.einzeln).filter((id) => kf.einzeln[id]!.open) : null; // nach dem Test nur, was bestellt ist
  const on: { id: string; name: string }[] = [...KONFS.filter((x) => k.an.includes(x.id)), ...(E.account?.eigen ?? []).filter((x) => k.eigen?.includes(x.id)).map((x) => ({ id: `e-${x.id}`, name: x.name }))].filter((x) => !nur || nur.includes(x.id));
  return [h("h2", { text: "Konfiguratoren mit deinem Logo" }), h("p", { class: "g", text: "Dein Kunde gibt seine Maße ein, sieht alles in 3D und fragt direkt bei dir an. Ein Link reicht für alle Kunden, auch auf deiner Webseite. Ein Logo von uns gibt es dort nicht." }), h("div", { class: "row" }, E.btn("Ansehen", () => { try { openPreview(s, E.account?.eigen); } catch { E.tell("Die Vorschau ist zu groß für diesen Browser."); } }, "k")),
    ...deal(E), h("h2", { text: "Was willst du anbieten?" }), h("div", { class: "tg" }, ...KONFS.map((x) => sw(x.name, `${x.text} ${count(x.id)}`, k.an.includes(x.id), `k-${x.id}`, (v) => { if (!v && k.an.length === 1 && !k.eigen?.length) { E.tell("Einer muss an bleiben."); return false; } k.an = KONFS.map((y) => y.id).filter((y) => (y === x.id ? v : k.an.includes(y))); })), sw("Preise zeigen", "Deine Preise und die Summe. Artikel ohne Preis stehen auf Anfrage.", k.preise, "k-preise", (v) => void (k.preise = v))),
    h("p", { class: "g", text: "Artikel ordnest du unter „Artikel“ zu, bei „Gehört im Plan zu“. Beim Hochladen schlägt das Programm es vor, wenn die Maße in der Bezeichnung stehen, zum Beispiel „Regal 1200 × 500 × 1800 mm“ oder „Scharnier 80 kg“." }), h("div", { class: "row" }, E.btn("Zu den Artikeln", () => E.go("artikel"), "k w2")),
    ...ownPart(E, sw), h("h2", { text: "Dein Link" }), h("p", { class: "g", text: live || !E.account ? "Schick ihn deinen Kunden oder setz ihn auf deine Webseite." : "Der Link öffnet sich, sobald dein Test läuft oder du einen Konfigurator bestellt hast." }), link(on.length > 1 ? "Alle zusammen" : (on[0]?.name ?? "Konfigurator"), "", "Konfigurator"), ...(on.length > 1 ? [h("details", { class: "k-einzeln" }, h("summary", { text: "Links für einzelne Konfiguratoren" }), ...on.map((x) => link(x.name, x.id, x.name)))] : []),
    ...(paid.length ? [h("h2", { text: "Zahlungen für die Konfiguratoren" }), h("ul", {}, ...paid.map((m) => h("li", { text: `${m.name}, Monat ab ${day(m.id)}: ${euro(m.cent)}${m.einmal ? ` und einmalig ${euro(m.einmal)}` : ""} netto, ${m.paid ? "bezahlt" : "offen"}` })))] : [])];
}
