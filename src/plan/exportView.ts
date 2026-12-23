import { loadBrand } from "../branding";
import { setupBranding } from "../brandingDialog";
/** Dialog „Exportieren“: Papierformat, Ausrichtung, Maßstab, Ausschnitt; Vorschau; PDF oder PNG. */
import type { Point } from "../viewport";
import type { PlanEditor } from "./editor";
import { PAPER, SCALES, buildSheet, exportPlanPdf, exportPlanPng, planSheetSpecs, rasterize, type PaperFormat, type PlanExportOptions } from "./exportPlan";
import { hasLevels } from "./levels";
import { electroPlans } from "../elektro/sheets";
import { todayIso } from "./model";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

export interface ExportEnv {
  editor: PlanEditor;
  viewCenter: () => Point;
  saveBlob: (blob: Blob, name: string) => void;
  toast: (t: string, kind?: "info" | "error") => void;
}

export function setupExportDialog(env: ExportEnv): { open: () => void } {
  const dlg = h("dialog", { id: "pl-export", class: "sheet-dialog", "aria-label": "Exportieren" });
  document.body.append(dlg);
  const pdfBtn = h("button", { type: "button", id: "pl-exp-pdf", class: "primary", text: "PDF speichern" });
  const pngBtn = h("button", { type: "button", id: "pl-exp-png", text: "Bild (PNG) speichern" });
  const close = h("button", { type: "button", id: "pl-exp-close", text: "Schließen" });
  close.addEventListener("click", () => dlg.close());
  const preview = h("div", { class: "sheet-preview", id: "pl-exp-preview" });
  const side = h("div", { class: "sheet-side" });
  dlg.append(h("div", { class: "sheet-head" }, h("h2", { text: "Plan exportieren" }), pdfBtn, pngBtn, close), h("div", { class: "sheet-body" }, preview, side));

  const opts: PlanExportOptions = { format: "A3", orientation: "landscape", scale: "fit", area: "content", background: true, legend: true, bom: false, view3d: true };
  let previewIdx = 0;
  const sel = (id: string, label: string, options: [string, string][], value: string, set: (v: string) => void) => {
    const s = h("select", { id });
    for (const [v, t] of options) { const o = h("option", { value: v, text: t }); o.selected = v === value; s.append(o); }
    s.addEventListener("change", () => { set(s.value); refresh(); });
    return h("div", { class: "field" }, h("label", { for: id, text: label }), s);
  };
  const check = (id: string, label: string, value: boolean, set: (v: boolean) => void) => {
    const c = h("input", { type: "checkbox", id }) as HTMLInputElement;
    c.checked = value;
    c.addEventListener("change", () => { set(c.checked); refresh(); });
    return h("label", { class: "toggle" }, c, ` ${label}`);
  };
  const info = h("div", { id: "pl-exp-info" });
  const branding = setupBranding(() => { if (dlg.open) { buildSide(); void refresh(); } });
  function brandBox(): HTMLElement {
    const b = loadBrand();
    const prev = h("div", { class: "kl-brand-prev" });
    if (b.logo) prev.append(h("img", { src: b.logo, alt: "Dein Logo" })); else prev.append(h("span", { text: b.name || "Kein Logo" }));
    const btn = h("button", { type: "button", id: "pl-exp-logo", text: b.logo ? "Logo ändern" : "Logo hochladen" });
    btn.addEventListener("click", () => branding.open());
    return h("div", { class: "kl-brand", id: "pl-exp-brand" }, prev, h("div", { class: "kl-brand-text" }, h("strong", { text: "Dein Logo im Plan" }), h("span", { text: "Erscheint links neben dem Schriftfeld und auf Stückliste/Montageplan. Bleibt auf diesem Gerät." })), btn);
  }
  function buildSide(): void {
    const scaled = env.editor.page.calibration !== null;
    side.replaceChildren(
      brandBox(),
      h("p", { class: "help", text: `Blatt: ${env.editor.page.name}` }),
      sel("pl-exp-format", "Papierformat", (Object.keys(PAPER) as PaperFormat[]).map((f) => [f, f]), opts.format, (v) => (opts.format = v as PaperFormat)),
      sel("pl-exp-orient", "Ausrichtung", [["landscape", "quer"], ["portrait", "hoch"]], opts.orientation, (v) => (opts.orientation = v as "landscape" | "portrait")),
      sel("pl-exp-scale", "Maßstab", [["fit", "auf Blatt einpassen"], ...(scaled ? SCALES.map((s) => [String(s), `1:${s}`] as [string, string]) : [])], String(opts.scale), (v) => (opts.scale = v === "fit" ? "fit" : Number(v))),
      ...(scaled ? [] : [h("p", { class: "pl-warn", text: "Dieses Blatt hat keinen Maßstab. Der Plan wird eingepasst und als „ohne Maßstab“ gekennzeichnet." })]),
      sel("pl-exp-area", "Ausschnitt (bei festem Maßstab)", [["content", "Mitte des Inhalts"], ["view", "Mitte der aktuellen Ansicht"]], opts.area, (v) => (opts.area = v as "content" | "view")),
      check("pl-exp-bg", "Hallenplan/Foto mitdrucken", opts.background, (v) => (opts.background = v)),
      check("pl-exp-legend", "Legende", opts.legend, (v) => (opts.legend = v)),
      check("pl-exp-bom", "Stückliste als weitere Seite(n) (nur PDF)", opts.bom, (v) => (opts.bom = v)),
      ...(electroPlans(env.editor.project).length ? [check("pl-exp-electro", "Elektro: Stromkreisliste, Verteilerplan, Messblatt und Beschriftung als weitere Seiten (nur PDF)", opts.electro !== false, (v) => (opts.electro = v))] : []),
      ...(hasLevels(env.editor.page) ? [
        check("pl-exp-3d", "3D-Gesamtansicht als erste Seite (nur PDF)", opts.view3d !== false, (v) => { opts.view3d = v; previewIdx = 0; buildSide(); }),
        sel("pl-exp-page", "Vorschau der Seite", planSheetSpecs(env.editor.page, opts).map((sp, i) => [String(i), `${i + 1}. ${sp.title}`] as [string, string]), String(previewIdx), (v) => (previewIdx = Number(v))),
        h("p", { class: "help", text: "Ab zwei Ebenen enthält das PDF je Ebene eine eigene Seite. Das Bild (PNG) zeigt die Ebene, auf der du gerade zeichnest." }),
      ] : []),
      ...(env.editor.project.assembly.steps.length ? [check("pl-exp-asm", "Montageplan als weitere Seite(n) (nur PDF)", !!opts.assembly, (v) => (opts.assembly = v))] : []),
      info,
      h("p", { class: "help", text: "Ausgeblendete Ebenen werden nicht gedruckt. Dein Logo (oben) steht im Plan links neben dem Schriftfeld. Der Export entsteht auf diesem Gerät, nichts wird hochgeladen." }),
    );
  }
  let token = 0;
  async function refresh(): Promise<void> {
    const my = ++token;
    const p = env.editor.project, page = env.editor.page;
    const specs = planSheetSpecs(page, { ...opts, viewCenter: env.viewCenter() });
    const spec = specs[Math.min(previewIdx, specs.length - 1)];
    let sheet;
    try { sheet = await buildSheet(p, spec, env.editor.assets, todayIso()); } catch (e) { if (my === token) preview.replaceChildren(h("p", { text: e instanceof Error ? e.message : "Vorschau nicht verfügbar." })); return; }
    if (my !== token) return;
    info.replaceChildren(
      h("p", { class: "pl-ok", text: `${opts.format} ${opts.orientation === "landscape" ? "quer" : "hoch"} · Maßstab ${sheet.scaleText}${specs.length > 1 ? ` · PDF mit ${specs.length} Seiten` : ""}` }),
      ...sheet.warnings.map((w) => h("p", { class: "pl-warn", text: w })),
    );
    try {
      const c = await rasterize(sheet, 40);
      if (my !== token) return;
      c.id = "pl-exp-canvas";
      c.style.width = "100%";
      c.style.height = "auto";
      c.style.background = "#fff";
      preview.replaceChildren(c);
    } catch {
      preview.replaceChildren(h("p", { text: "Vorschau nicht verfügbar." }));
    }
  }
  async function run(kind: "pdf" | "png"): Promise<void> {
    const btn = kind === "pdf" ? pdfBtn : pngBtn;
    btn.disabled = true;
    try {
      const fn = kind === "pdf" ? exportPlanPdf : exportPlanPng;
      const r = await fn(env.editor.project, env.editor.page, env.editor.assets, { ...opts, viewCenter: env.viewCenter() }, todayIso());
      env.saveBlob(r.blob, r.filename);
      env.toast(`${kind === "pdf" ? "PDF" : "Bild"} gespeichert.`);
    } catch (e) {
      env.toast(e instanceof Error ? e.message : "Export fehlgeschlagen.", "error");
    } finally {
      btn.disabled = false;
    }
  }
  pdfBtn.addEventListener("click", () => void run("pdf"));
  pngBtn.addEventListener("click", () => void run("png"));
  return {
    open: () => {
      if (env.editor.page.calibration === null && opts.scale !== "fit") opts.scale = "fit";
      buildSide();
      dlg.showModal();
      void refresh();
    },
  };
}
