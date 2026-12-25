/**
 * Kundenübersicht: eine Seite mit Stand der Arbeiten, offenen Punkten, Plan und 3D. Nur ansehen.
 * Alle Texte kommen aus dem Link und werden nur als Text eingesetzt.
 */
import type { Overview } from "../plan/customerPage";
import { period } from "../plan/assembly";
import { legendEntries } from "../plan/elements";
import { formatHeight, hasLevels, levelsOf, levelView } from "../plan/levels";
import type { PlanPage, PlanProject } from "../plan/model";
import { planPicture } from "../plan/planSheet";
import { MADE, LEGAL } from "./marks";

export interface OverviewData { overview: Overview; project: PlanProject | null; assets: Record<string, string>; title: string; company: string; contact: string; logo: string; made: string }

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string | null)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids.filter((k): k is Node | string => k !== null));
  return e;
};
const TICK = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1c8a4e"/><path d="m7 12.4 3.4 3.4L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const RING = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="#9aa5b1" stroke-width="2"/></svg>';
const mark = (done: boolean) => { const s = h("span", { class: "ov-mark", role: "img", "aria-label": done ? "erledigt" : "offen" }); s.innerHTML = done ? TICK : RING; return s; };
export const has3d = (g: PlanPage): boolean => hasLevels(g) || g.elements.some((e) => e.type === "wall" && !!e.auto?.room);
const madeText = (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : `Stand ${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`; };

/** Zeichnet die Seite. `open3d` öffnet die 3D-Ansicht eines Blatts. Beim Aktualisieren einfach nochmal aufrufen. */
export function drawOverview(root: HTMLElement, d: OverviewData, open3d: (g: PlanPage) => void): void {
  const { steps, asks, protocols } = d.overview, pages = d.project?.pages ?? [];
  const old = root.dataset.tab ?? "";
  const card = (id: string, title: string, ...kids: (Node | null)[]) => h("section", { class: "ov-card", id }, h("h2", { text: title }), ...kids);

  const logo = d.logo ? h("img", { src: d.logo, alt: d.company || "Logo", class: "ov-logo" }) : null;
  const tel = /(?:\+|00|0)[\d\s()/-]{5,}\d/.exec(d.contact)?.[0];
  const contact = d.contact ? h("p", { class: "ov-contact", id: "ov-contact" }, ...(tel ? [d.contact.slice(0, d.contact.indexOf(tel)), h("a", { href: `tel:${tel.replace(/[^\d+]/g, "")}`, text: tel }), d.contact.slice(d.contact.indexOf(tel) + tel.length)] : [d.contact])) : null;
  const head = h("header", { class: "ov-head" }, h("div", { class: "ov-title" }, h("h1", { text: d.title }), h("p", { id: "ov-made", text: madeText(d.made) })),
    logo || d.company || contact ? h("div", { class: "ov-firm" }, logo, h("div", {}, d.company ? h("strong", { text: d.company }) : null, contact)) : null);

  // Stand der Arbeiten: der nächste offene Schritt ist hervorgehoben
  const done = steps.filter((s) => s.done).length, next = steps.findIndex((s) => !s.done);
  const bar = h("div", { class: "ov-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(steps.length), "aria-valuenow": String(done), "aria-label": "Fortschritt" }, h("i"));
  (bar.firstElementChild as HTMLElement).style.width = `${steps.length ? (done / steps.length) * 100 : 0}%`;
  const progress = steps.length ? card("ov-steps", "Stand der Arbeiten",
    h("p", { class: "ov-count", id: "ov-count", text: done === steps.length ? "Alles erledigt" : `${done} von ${steps.length} erledigt` }), bar,
    h("ol", { class: "ov-list" }, ...steps.map((s, i) => h("li", { class: s.done ? "done" : i === next ? "next" : "" }, mark(s.done),
      h("div", {}, h("b", { text: s.title }), i === next ? h("em", { text: "Als Nächstes" }) : null, s.start || s.end ? h("small", { text: period({ start: s.start, end: s.end }) }) : null))))) : null;

  const left = asks.filter((a) => !a.done).length;
  const open = asks.length ? card("ov-asks", "Offene Punkte", h("p", { class: "ov-count", text: left ? (left === 1 ? "Ein Punkt ist noch zu klären" : `${left} Punkte sind noch zu klären`) : "Alles geklärt" }),
    h("ul", { class: "ov-list" }, ...[...asks].sort((a, b) => Number(a.done) - Number(b.done)).map((a) => h("li", { class: a.done ? "done" : "next" }, mark(a.done), h("div", {}, h("b", { text: a.text })))))) : null;
  const proto = protocols.length ? card("ov-proto", "Montageprotokoll", h("ul", { class: "ov-list" }, ...protocols.map((p) => {
    const ok = p.tech || p.customer, who = p.tech && p.customer ? "Von beiden Seiten unterschrieben" : p.customer ? "Von Ihnen unterschrieben" : "Vom Monteur unterschrieben";
    return h("li", { class: ok ? "done" : "" }, mark(ok), h("div", {}, h("b", { text: p.title || "Klimaanlage" }), h("small", { text: ok ? `${who}${p.date ? `, ${p.date.split("-").reverse().join(".")}` : ""}` : "Noch nicht unterschrieben" })));
  }))) : null;

  // Pläne: je Blatt und Ebene ein Bild
  const views = pages.flatMap((g) => (hasLevels(g) ? levelsOf(g).map((l) => ({ g, view: levelView(g, l.id), level: l.id as string | undefined, name: `${pages.length > 1 ? `${g.name}, ` : ""}${l.name}`, sub: formatHeight(l.height) })) : [{ g, view: g, level: undefined, name: g.name, sub: "" }]))
    // Hinweise stehen in der 3D-Ansicht, das Planbild bleibt frei davon
    .map((v) => ({ ...v, view: { ...v.view, elements: v.view.elements.filter((e) => e.type !== "note") } }))
    .filter((v) => v.view.background || v.view.elements.some((e) => e.type !== "measure"));
  const planImg = h("img", { alt: "Plan", id: "ov-plan-img" }), planBtn = h("button", { type: "button", class: "ov-pic", id: "ov-plan-open", "aria-label": "Plan groß ansehen" }, planImg, h("span", { text: "Groß ansehen" }));
  const tabs = h("div", { class: "ov-tabs", role: "group", "aria-label": "Plan wählen" }), legend = h("ul", { class: "ov-legend" }), box3d = h("div", { class: "ov-3d" });
  // zuerst der Plan, auf dem am meisten zu sehen ist
  const most = views.reduce((b, v, i) => (v.view.elements.length > views[b].view.elements.length ? i : b), 0), was = views.findIndex((v) => v.name === old);
  let cur = was >= 0 ? was : most, page3d: PlanPage | null = null;
  const pick = (i: number) => {
    cur = i;
    const v = views[i];
    root.dataset.tab = v.name;
    tabs.querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    const pic = planPicture(d.project!, v.view, d.assets, v.level ? { page: v.g, levelId: v.level } : undefined);
    if (planImg.src) URL.revokeObjectURL(planImg.src);
    planImg.src = URL.createObjectURL(new Blob([pic.svg], { type: "image/svg+xml" }));
    planImg.width = Math.round(pic.width * 10); planImg.height = Math.round(pic.height * 10);
    planImg.alt = `Plan ${v.name}`;
    legend.replaceChildren(...legendEntries(v.view.elements).map((e) => { const s = h("i", { class: `ov-${e.kind}` }); s.style.setProperty("--c", e.color); return h("li", {}, s, e.text.replace(/ \([^)]*\)$/, "")); }));
    if (page3d !== v.g) { page3d = v.g; show3d(v.g); }
  };
  const show3d = (g: PlanPage) => {
    box3d.replaceChildren();
    if (!has3d(g)) { box3d.hidden = true; return; }
    box3d.hidden = false;
    const b = h("button", { type: "button", class: "ov-pic ov-pic3d", id: "ov-3d-open", "aria-label": "3D-Ansicht öffnen" }, h("span", { text: "In 3D ansehen und drehen" }));
    b.addEventListener("click", () => open3d(g));
    box3d.append(b);
    void import("../plan/render3d").then((m) => m.renderLevels3d(g, d.assets, 1400, 800, false)).then((r) => { b.prepend(h("img", { src: r.url, alt: "3D-Bild der Anlage", width: "1400", height: "800" })); }).catch(() => b.classList.add("ov-nopic"));
  };
  views.forEach((v, i) => { const b = h("button", { type: "button", id: `ov-tab-${i}` }, v.name, v.sub ? h("small", { text: v.sub }) : null); b.addEventListener("click", () => pick(i)); tabs.append(b); });
  tabs.hidden = views.length < 2;
  planBtn.addEventListener("click", () => zoom(planImg, views[cur].name));
  const plan = views.length ? card("ov-plan", views.length > 1 ? "Pläne" : "Plan", tabs, planBtn, legend, box3d) : null;

  const side = [open, progress, proto].filter((x): x is HTMLElement => !!x);
  const foot = h("footer", { class: "ov-foot" });
  foot.innerHTML = `${MADE}${LEGAL}`;
  root.className = "ov";
  root.replaceChildren(head, h("main", { class: `ov-main${side.length && plan ? "" : " ov-one"}` }, side.length ? h("div", { class: "ov-side" }, ...side) : null, plan), foot);
  if (views.length) pick(cur);
}

/** Plan groß: am Handy mit zwei Fingern, am PC mit Plus und Minus vergrößern, zum Verschieben ziehen */
function zoom(src: HTMLImageElement, name: string): void {
  const dlg = h("dialog", { class: "ov-zoom", id: "ov-zoom", "aria-label": `Plan ${name}` }), img = h("img", { src: src.src, alt: src.alt, draggable: "false" });
  const area = h("div", { class: "ov-zoom-area" }, img), ratio = src.width / src.height;
  let k = 1;
  const set = (n: number, cx = area.clientWidth / 2, cy = area.clientHeight / 2) => {
    const next = Math.min(8, Math.max(1, n)), f = next / k, x = (area.scrollLeft + cx) * f - cx, y = (area.scrollTop + cy) * f - cy;
    k = next;
    img.style.width = `${Math.min(area.clientWidth, area.clientHeight * ratio) * k}px`;
    area.scrollLeft = x; area.scrollTop = y;
  };
  const b = (id: string, text: string, label: string, fn: () => void) => { const e = h("button", { type: "button", id, "aria-label": label, text }); e.addEventListener("click", fn); return e; };
  dlg.append(h("div", { class: "ov-zoom-bar" }, h("strong", { text: name }), b("ov-minus", "−", "kleiner", () => set(k / 1.5)), b("ov-plus", "+", "größer", () => set(k * 1.5)), b("ov-zoom-close", "Schließen", "Schließen", () => dlg.close())), area);
  area.addEventListener("wheel", (e) => { e.preventDefault(); const r = area.getBoundingClientRect(); set(k * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const pts = new Map<number, { x: number; y: number }>();
  const gap = () => { const [p, q] = [...pts.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  area.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); area.setPointerCapture(e.pointerId); });
  area.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const before = pts.size === 2 ? gap() : 0, r = area.getBoundingClientRect();
    area.scrollLeft -= (e.clientX - p.x) / pts.size; area.scrollTop -= (e.clientY - p.y) / pts.size;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (before) { const [a, c] = [...pts.values()]; set(k * (gap() / before), (a.x + c.x) / 2 - r.left, (a.y + c.y) / 2 - r.top); }
  });
  for (const t of ["pointerup", "pointercancel"] as const) area.addEventListener(t, (e) => pts.delete(e.pointerId));
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  set(1);
}
