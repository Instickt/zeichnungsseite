/** Fenster „Bohrplan“: jeder Wanddurchbruch mit den Maßen zum Anreißen, von beiden Seiten. PDF entsteht auf dem Gerät. */
import "./drill.css";
import { loadBrand } from "../branding";
import { drawBrandInBox } from "../brandPdf";
import { jsPDF, loadPdf } from "../pdf";
import { drills, elevation, keyPlan, setDrillBit, type Drill, type Ink } from "./drillPlan";
import type { PlanEditor } from "./editor";
import type { PlanPage } from "./model";
import { lineSizeText } from "./netDraw";
import { planFilename } from "./storage";
import { formatPlanNumber, parsePlanLength } from "./units";

export interface DrillEnv { editor: PlanEditor; readOnly: () => boolean; saveBlob: (b: Blob, name: string) => void; toast: (t: string, k?: "info" | "error") => void }

const cm = (mm: number): string => `${formatPlanNumber(Math.round(mm), "cm")} cm`;
/** Bohrer mit Nachkommastellen, 22,5 bleibt 22,5 */
const bitText = (mm: number): string => mm.toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false });
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

export function toSvg(ink: Ink[], w: number, h: number, label: string): string {
  const n = (v: number) => v.toFixed(2);
  const s = ink.map((i) => i.k === "line" ? `<line x1="${n(i.a.x)}" y1="${n(i.a.y)}" x2="${n(i.b.x)}" y2="${n(i.b.y)}" stroke="${i.c}" stroke-width="${n(i.w)}" stroke-linecap="round"${i.dash ? ` stroke-dasharray="${n(i.w * 4)} ${n(i.w * 3)}"` : ""}/>`
    : i.k === "rect" ? `<rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" fill="${i.fill ?? "none"}" stroke="${i.stroke ?? "none"}" stroke-width="${n(w / 350)}"${i.dash ? ` stroke-dasharray="${n(w / 90)} ${n(w / 130)}"` : ""}/>`
    : i.k === "circle" ? `<circle cx="${n(i.x)}" cy="${n(i.y)}" r="${n(i.r)}" fill="${i.fill ?? "none"}" stroke="${i.stroke}" stroke-width="${n(i.sw)}"/>`
    : `<text x="${n(i.x)}" y="${n(i.y)}" font-size="${n(i.size)}" fill="${i.c}" font-family="Helvetica,Arial,sans-serif" font-weight="${i.bold ? 700 : 400}" text-anchor="${{ left: "start", center: "middle", right: "end" }[i.align]}">${esc(i.t)}</text>`).join("");
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${s}</svg>`;
}

type Pdf = InstanceType<typeof jsPDF>;
function toPdf(doc: Pdf, ink: Ink[], ox: number, oy: number): void {
  for (const i of ink) {
    if (i.k === "line") { doc.setDrawColor(i.c); doc.setLineWidth(i.w); doc.setLineDashPattern(i.dash ? [i.w * 4, i.w * 3] : [], 0); doc.line(ox + i.a.x, oy + i.a.y, ox + i.b.x, oy + i.b.y); }
    else if (i.k === "rect") { doc.setLineWidth(0.25); doc.setLineDashPattern(i.dash ? [1.2, 0.8] : [], 0); if (i.stroke) doc.setDrawColor(i.stroke); if (i.fill) doc.setFillColor(i.fill); doc.rect(ox + i.x, oy + i.y, i.w, i.h, i.fill && i.stroke ? "FD" : i.fill ? "F" : "S"); }
    else if (i.k === "circle") { doc.setLineDashPattern([], 0); doc.setLineWidth(i.sw); doc.setDrawColor(i.stroke); if (i.fill) doc.setFillColor(i.fill); doc.circle(ox + i.x, oy + i.y, i.r, i.fill ? "FD" : "S"); }
    else { doc.setFont("helvetica", i.bold ? "bold" : "normal"); doc.setFontSize(i.size * 2.83); doc.setTextColor(i.c); doc.text(i.t, ox + i.x, oy + i.y, { align: i.align }); }
  }
  doc.setLineDashPattern([], 0);
}

/** Angaben neben der Zeichnung */
function facts(d: Drill): string[] {
  const n = d.lines.length;
  return [d.bit ? `Bohrer Ø ${bitText(d.bit)} mm` : "Bohrer: noch nicht eingetragen", `Wand ${cm(d.thickness)} dick`, n > 1 ? `${n} Leitungen gehen durch` : "1 Leitung geht durch"];
}
const slantText = (d: Drill): string => `Die Leitung geht schräg durch die Wand. Die Löcher auf beiden Seiten sind um ${cm(d.slant)} versetzt.`;
/** Was nur der Mensch vor Ort wissen kann */
const NOTE = "Maße aus dem Plan, vor dem Bohren an der Wand nachmessen. Höhe ab Fußboden der Ebene, nicht ab Gelände. Leitungen in der Wand, Statik und Brandschutz prüft das Programm nicht.";

export async function drillPdf(name: string, pages: { page: PlanPage; list: Drill[] }[]): Promise<Blob> {
  await loadPdf();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true }), brand = loadBrand();
  let first = true;
  const safe = (s: string) => s.replace(/[^\u0020-\u00ff\u20ac\u2013\u201e\u201c]/g, " ");
  for (const { page, list } of pages) for (const d of list) {
    if (!first) doc.addPage();
    first = false;
    drawBrandInBox(doc, { x: 140, y: 10, w: 52, h: 16 }, brand);
    doc.setTextColor("#000000"); doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text(`Wanddurchbruch ${d.no}`, 18, 20);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text(safe([name, page.name].filter(Boolean).join(" · ")).slice(0, 90), 18, 26);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(facts(d).join("   |   "), 18, 35);
    d.sides.forEach((s, i) => {
      const y = 45 + i * 112;
      doc.setTextColor("#000000"); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(s.name, 18, y);
      toPdf(doc, elevation(d, s, 138, 92, cm), 14, y + 3); toPdf(doc, keyPlan(page, d, s, 38, 38), 154, y + 6);
      doc.setTextColor("#555555"); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text("Hier stehst du", 173, y + 47, { align: "center" });
    });
    doc.setTextColor("#333333"); doc.setFontSize(9); doc.text(doc.splitTextToSize((d.slant ? `${slantText(d)} ` : "") + NOTE, 174) as string[], 18, 272);
  }
  return doc.output("blob");
}

export function setupDrillDialog(env: DrillEnv): { open: () => void } {
  const { editor } = env;
  const dlg = el("dialog", { id: "pl-drill", class: "sheet-dialog pl-drill", "aria-label": "Bohrplan" }), body = el("div", { class: "pl-drill-body" });
  const pdf = el("button", { type: "button", id: "pl-drill-pdf", class: "primary", text: "Als PDF speichern" }), close = el("button", { type: "button", id: "pl-drill-close", text: "Schließen" });
  dlg.append(el("div", { class: "sheet-head" }, el("h2", { text: "Bohrplan" }), pdf, close), body);
  document.body.append(dlg);
  close.addEventListener("click", () => dlg.close());
  /** gewählte Wandseite je Loch */
  const side = new Map<string, number>();

  // Neu zeichnen, ohne jemandem das Feld beim Tippen oder den Knopf unter dem Finger wegzunehmen
  let waiting = false, pressed = false;
  const typing = () => document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement);
  function later(force = false): void {
    waiting = true;
    if (!pressed) setTimeout(() => { if (waiting && dlg.open && !pressed && (force || !typing())) render(); });
  }
  dlg.addEventListener("pointerdown", () => { pressed = true; }, true);
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, () => { if (!pressed) return; pressed = false; if (waiting) later(); }, true);

  function card(d: Drill): HTMLElement {
    const at = side.get(d.key) ?? 0, s = d.sides[at], page = editor.page;
    const tab = (i: number) => { const b = el("button", { type: "button", "aria-pressed": String(i === at), "data-side": String(i), text: d.sides[i].name }); b.addEventListener("click", () => { side.set(d.key, i); render(); }); return b; };
    const pic = el("div", { class: "pl-drill-pic" }), map = el("div", { class: "pl-drill-map" });
    pic.innerHTML = toSvg(elevation(d, s, 520, 330, cm), 520, 330, `Wand ${s.name}: Mitte ${cm(s.left)} von links, ${cm(s.right)} von rechts, ${s.height === null ? "Höhe offen" : `${cm(s.height)} über Fußboden`}`);
    map.innerHTML = toSvg(keyPlan(page, d, s, 130, 130), 130, 130, "Lage der Wand im Grundriss") + "<span>Hier stehst du</span>";
    const inp = el("input", { type: "text", inputmode: "decimal", id: `pl-drill-bit-${d.no}`, placeholder: "z. B. 65", "aria-label": `Bohrer für Durchbruch ${d.no} in mm` });
    inp.value = d.bit ? bitText(d.bit) : ""; inp.disabled = env.readOnly();
    inp.addEventListener("blur", () => { if (waiting) later(); });
    inp.addEventListener("change", () => {
      const t = inp.value.trim(), r = t ? parsePlanLength(t, "mm") : null;
      if (r && (!r.ok || r.mm <= 0)) { inp.setCustomValidity("Bitte eine Zahl in mm eingeben"); inp.reportValidity(); return; }
      inp.setCustomValidity("");
      editor.commit("Bohrer eintragen", () => setDrillBit(editor.page, d, r?.ok ? r.mm : null));
      later(true);
    });
    const lines = d.lines.map((l) => lineSizeText(page, l.lineId));
    return el("section", { class: "pl-drill-card", "data-no": String(d.no) },
      el("div", { class: "pl-drill-top" }, el("h3", { text: `Wanddurchbruch ${d.no}` }), el("div", { class: "pl-drill-sides", role: "group", "aria-label": "Wandseite" }, tab(0), tab(1))),
      el("div", { class: "pl-drill-row" }, pic, map),
      el("ul", { class: "pl-drill-nums" },
        ...[["von links", cm(s.left)], ["von rechts", cm(s.right)], ["über Fußboden", s.height === null ? "offen" : cm(s.height)], ["Wanddicke", cm(d.thickness)]].map(([a, b]) => el("li", {}, el("b", { text: b }), el("span", { text: a })))),
      s.open ? el("p", { class: "pl-drill-warn", text: s.open === "leer" ? "Bei der Leitung ist keine Höhe eingetragen. Tipp sie im Plan an und trag die Höhe ein, dann steht sie hier." : "Die eingetragene Höhe gilt nicht für die Mitte. Tipp die Leitung im Plan an, trag die Höhe der Mitte ein und schreib bei „Bezug der Höhe“ das Wort Mitte." }) : "",
      d.slant ? el("p", { class: "pl-drill-warn", text: slantText(d) }) : "",
      el("div", { class: "pl-drill-bit" }, el("label", { for: inp.id, text: "Bohrer Ø in mm" }), inp, el("span", { text: `${d.lines.length > 1 ? `${d.lines.length} Leitungen` : "1 Leitung"} im Plan: ${lines.join(", ")}` })));
  }

  function render(): void {
    const page = editor.page, r = page.calibration ? drills(page) : null, top = body.scrollTop, had = typing() ? document.activeElement!.id : "";
    waiting = false;
    pdf.disabled = !r?.list.length;
    if (!r?.list.length) {
      body.replaceChildren(el("div", { class: "pl-drill-empty" }, el("strong", { text: page.calibration ? "Noch kein Wanddurchbruch im Plan" : "Der Plan hat noch keinen Maßstab" }),
        el("p", { text: page.calibration ? "Zeichne Wände und führe eine Leitung von einer Wandseite auf die andere. Dann stehen hier die Maße zum Anreißen." : "Lege zuerst den Maßstab fest, sonst gibt es keine echten Maße." })));
    } else body.replaceChildren(...r.list.map(card));
    if (r?.skipped.length) body.append(el("p", { class: "pl-drill-note", text: `Ohne Maße: ${r.skipped.map((s) => `Nr. ${s.no} (${s.why})`).join(", ")}.` }));
    if (r?.list.length) body.append(el("p", { class: "pl-drill-note", text: NOTE }));
    body.scrollTop = top;
    if (had) document.getElementById(had)?.focus({ preventScroll: true });
  }
  editor.onChange(() => { if (dlg.open) later(); });
  pdf.addEventListener("click", async () => {
    const pages = editor.project.pages.filter((p) => p.calibration).map((page) => ({ page, list: drills(page).list })).filter((x) => x.list.length);
    try { env.saveBlob(await drillPdf(editor.project.meta.name, pages), `${planFilename(editor.project).replace(/\.planung\.json$/, "")}_Bohrplan.pdf`); } catch (e) { env.toast(e instanceof Error ? e.message : "Das PDF konnte nicht erstellt werden.", "error"); }
  });
  return { open: () => { render(); dlg.showModal(); body.scrollTop = 0; } };
}
