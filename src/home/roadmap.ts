/** Startseite: Roadmap aus den Themen der Mindmap, die einen Termin haben (nur aus diesem Browser). */
import { AREA_LINKS, fmtDate } from "../struktur/model";
import { datedItems, loadDoc, dateRange, type TodoItem } from "../areaTodos";

const NS = "http://www.w3.org/2000/svg";
const s = (tag: string, a: Record<string, string | number>, text?: string) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text !== undefined) e.textContent = text; return e; };
const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

export function renderHomeRoadmap(host: HTMLElement, today = new Date()): void {
  const doc = loadDoc();
  const items = doc ? datedItems(doc).slice(0, 12) : [];
  if (!items.length) { host.hidden = true; return; }
  host.hidden = false;
  const t0 = Math.min(...items.map((x) => day(x.start ?? x.end!)));
  const t1 = Math.max(...items.map((x) => day(x.end ?? x.start!)));
  // ganze Monate zeigen
  const d0 = new Date(t0 * 864e5), d1 = new Date(t1 * 864e5);
  const a = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 864e5;
  const b = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 1) / 864e5;
  const W = 1100, L = 260, R = 20, rowH = 30, top = 34, H = top + items.length * rowH + 12;
  const X = (d: number) => L + ((d - a) / (b - a)) * (W - L - R);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "home-road-svg", role: "img", "aria-label": "Roadmap aus der Mindmap" }) as SVGSVGElement;
  // Monatsraster
  for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth(); Date.UTC(y, m, 1) / 864e5 < b; m++) {
    if (m > 11) { m = 0; y++; }
    const x = X(Date.UTC(y, m, 1) / 864e5), xn = X(Date.UTC(y, m + 1, 1) / 864e5);
    svg.append(s("line", { x1: x, y1: top - 8, x2: x, y2: H - 6, class: "home-road-grid" }));
    svg.append(s("text", { x: (x + xn) / 2, y: top - 14, class: "home-road-month", "text-anchor": "middle" }, `${MONTHS[m]} ${String(y).slice(2)}`));
  }
  items.forEach((it: TodoItem, i) => {
    const y = top + i * rowH;
    const st = day(it.start ?? it.end!), en = day(it.end ?? it.start!);
    const area = AREA_LINKS.find((x) => x.id === it.link)?.label;
    svg.append(s("text", { x: 8, y: y + 19, class: "home-road-label" }, it.text.length > 24 ? `${it.text.slice(0, 23)}…` : it.text));
    if (area) svg.append(s("text", { x: L - 10, y: y + 19, class: "home-road-area", "text-anchor": "end" }, area));
    const x0 = X(st), x1 = Math.max(X(en + 1), x0 + 8);
    const bar = s("rect", { x: x0, y: y + 6, width: x1 - x0, height: 18, rx: 5, fill: it.color, class: "home-road-bar" + (it.status === "arbeit" ? " busy" : "") });
    bar.append(s("title", {}, `${it.text} · ${dateRange(it)}${it.branch ? ` · ${it.branch}` : ""}`));
    svg.append(bar);
  });
  const td = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 864e5;
  if (td >= a && td <= b) {
    svg.append(s("line", { x1: X(td), y1: top - 8, x2: X(td), y2: H - 6, class: "home-road-today" }));
    svg.append(s("text", { x: X(td) + 4, y: H - 8, class: "home-road-today-t" }, `heute ${fmtDate(new Date(td * 864e5).toISOString().slice(0, 10))}`));
  }
  const head = document.createElement("div");
  head.className = "home-road-head";
  head.innerHTML = `<h2 id="home-roadmap-title">Roadmap</h2><p>Termine aus deiner Mindmap – nur in diesem Browser gespeichert. <a href="./struktur.html">In der Mindmap bearbeiten →</a></p>`;
  host.replaceChildren(head, svg);
}
