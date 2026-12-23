/**
 * Startseite rechts (ab 1700 px): die eigene Mindmap als senkrechte Roadmap. Hat sie keine Termine, steht dort die Mindmap
 * mit ihren Ästen; gibt es noch keine, nur „Mindmap“ zum Anlegen. In schmaleren Fenstern bleibt die waagerechte Roadmap (roadmap.ts).
 */
import { dateRange, datedItems, loadDoc, type TodoItem } from "../areaTodos";
import { h } from "../besprechung/ui";
import { icon } from "../icons";
import { BRANCH_COLORS, type StrukturDoc } from "../struktur/model";

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MAX = 9, PAST = 2;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const from = (x: TodoItem) => x.start ?? x.end!;
/** „ab 3.1.“ ohne Ende gilt weiter, bis es abgehakt ist */
const over = (x: TodoItem, today: string) => !!x.end && x.end < today;

/** Was in den Streifen passt: die letzten überfälligen, dann alles Laufende und Kommende */
export function pick(items: TodoItem[], today: string): { list: TodoItem[]; more: number } {
  const late = items.filter((x) => over(x, today)).slice(-PAST), list = [...late, ...items.filter((x) => !over(x, today))].sort((a, b) => from(a).localeCompare(from(b))).slice(0, MAX);
  return { list, more: items.length - list.length };
}

function roadmap(doc: StrukturDoc, items: TodoItem[], today: string): Node[] {
  const { list, more } = pick(items, today);
  const ol = h("ol", { class: "hr-line" });
  let month = "", now = false;
  const mark = () => { now = true; ol.append(h("li", { class: "hr-now" }, h("b", { text: "Heute" }))); };
  for (const x of list) {
    if (!now && from(x) > today) mark();
    const m = from(x).slice(0, 7);
    if (m !== month) { month = m; ol.append(h("li", { class: "hr-month", text: `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}` })); }
    const late = over(x, today), runs = !late && from(x) <= today;
    ol.append(h("li", { class: `hr-item${late ? " late" : ""}${runs ? " runs" : ""}`, style: `--c:${x.color}` }, h("b", { text: x.text }), h("small", { text: dateRange(x) }),
      late ? h("em", { text: "überfällig" }) : runs || x.status === "arbeit" ? h("em", { text: "läuft" }) : null));
  }
  if (!now) mark();
  return [h("h2", { id: "hr-h" }, icon("roadmap", 22), "Roadmap"), h("p", { class: "hm-sub", text: doc.root.text || "Aus deiner Mindmap" }), ol,
    more > 0 ? h("p", { class: "hm-sub", text: more === 1 ? "und 1 weiterer Termin" : `und ${more} weitere Termine` }) : "", h("a", { class: "hm-btn hm-wide", id: "hr-open", href: "./struktur.html#roadmap", text: "Roadmap öffnen" })].filter(Boolean) as Node[];
}
function mindmap(doc: StrukturDoc): Node[] {
  const br = doc.root.children;
  return [h("h2", { id: "hr-h" }, icon("mindmap", 22), "Mindmap"),
    h("div", { class: "hr-map" }, h("b", { class: "hr-root", text: doc.root.text || "Hauptthema" }),
      h("ul", {}, ...br.slice(0, MAX).map((t, i) => h("li", { style: `--c:${t.color ?? BRANCH_COLORS[i % BRANCH_COLORS.length]}` }, h("span", { text: t.text || "(ohne Text)" }), t.children.length ? h("small", { text: String(t.children.length), title: t.children.length === 1 ? "1 Unterthema" : `${t.children.length} Unterthemen` }) : null)))),
    ...(br.length > MAX ? [h("p", { class: "hm-sub", text: `und ${br.length - MAX} weitere` })] : []),
    h("a", { class: "hm-btn hm-wide", id: "hr-open", href: "./struktur.html", text: "Mindmap öffnen" })];
}
const empty = (): Node[] => [h("h2", { id: "hr-h" }, icon("mindmap", 22), "Mindmap"), h("a", { class: "hm-btn hm-wide", id: "hr-open", href: "./struktur.html", text: "Mindmap anlegen" })];

export function renderRoadSide(host: HTMLElement, now = new Date()): void {
  const doc = loadDoc(), items = doc ? datedItems(doc) : [];
  host.dataset.art = items.length ? "roadmap" : doc ? "mindmap" : "leer";
  host.replaceChildren(...(doc && items.length ? roadmap(doc, items, iso(now)) : doc ? mindmap(doc) : empty()));
}
