/** Zeichnungsvorschau mit Format, Maßstab, Status und fachlicher Prüfung. */
import type { Editor } from "./editor";
import { findIssues } from "./measure";
import { SCALES, buildSheet, type SheetResult } from "./sheet";
import { hasExtras } from "./cad/views3d";
import { sheetToSvg } from "./sheetSvg";
import { STATUS_LABEL, drawingStatus, fingerprint } from "./status";
import { formatLength } from "./units";

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface SheetDialogEnv {
  editor: Editor;
  /** Liefert das Wasserzeichen als SVG-Fragment für die Vorschau (Schritt 6). */
  watermarkSvg: (sheet: SheetResult) => string;
}

export class SheetDialog {
  readonly dialog: HTMLDialogElement;
  private preview: HTMLElement;
  private info: HTMLElement;
  private selFormat: HTMLSelectElement;
  private selScale: HTMLSelectElement;
  private reviewBox: HTMLElement;
  lastSheet: SheetResult | null = null;

  constructor(private env: SheetDialogEnv) {
    this.dialog = document.getElementById("sheet-dialog") as HTMLDialogElement;
    this.preview = document.getElementById("sheet-preview")!;
    this.info = document.getElementById("sheet-info")!;
    this.reviewBox = document.getElementById("sheet-review")!;
    this.selFormat = document.getElementById("sel-format") as HTMLSelectElement;
    this.selScale = document.getElementById("sel-scale") as HTMLSelectElement;
    this.selScale.append(new Option("Automatisch", "auto"));
    for (const s of SCALES) this.selScale.append(new Option(s.label, String(s.value)));
    this.selFormat.addEventListener("change", () => {
      const v = this.selFormat.value as "A4" | "A3";
      env.editor.commit(`Blattformat ${v}`, (p) => (p.sheet.format = v));
    });
    this.selScale.addEventListener("change", () => {
      const v = this.selScale.value === "auto" ? null : Number(this.selScale.value);
      env.editor.commit("Maßstab ändern", (p) => (p.sheet.scale = v));
    });
    const selViews = document.getElementById("sel-views") as HTMLSelectElement;
    selViews.addEventListener("change", () => {
      const v = selViews.value === "2d" ? "2d" : undefined;
      env.editor.commit(v ? "Zeichnung: Ansichten aus 2D" : "Zeichnung: Ansichten aus 3D", (p) => { if (v) p.sheet.views = v; else delete p.sheet.views; });
    });
    document.getElementById("btn-sheet-close")!.addEventListener("click", () => this.dialog.close());
    env.editor.subscribe(() => this.dialog.open && this.render());
  }

  open(): void {
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  render(): void {
    const { editor } = this.env;
    const p = editor.project;
    this.selFormat.value = p.sheet.format;
    this.selScale.value = p.sheet.scale === null ? "auto" : String(p.sheet.scale);
    const extras = hasExtras(p.model3d);
    const selViews = document.getElementById("sel-views") as HTMLSelectElement;
    selViews.hidden = !extras;
    document.getElementById("lbl-views")!.hidden = !extras;
    selViews.value = p.sheet.views === "2d" ? "2d" : "3d";
    const sheet = buildSheet(p, todayIso());
    this.lastSheet = sheet;
    this.preview.innerHTML = sheetToSvg(sheet, this.env.watermarkSvg(sheet)).replace(/^<\?xml[^>]*>\s*/, "");
    const svg = this.preview.querySelector("svg")!;
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Vorschau der technischen Zeichnung");

    const issues = findIssues(p, (mm) => formatLength(mm, "mm"));
    const blocking = issues.filter((i) => i.level === "missing" || i.level === "limit");
    this.info.replaceChildren();
    const st = document.createElement("p");
    st.className = `sheet-status status-${sheet.status}`;
    st.textContent = `Status: ${STATUS_LABEL[sheet.status]}`;
    this.info.append(st);
    if (blocking.length > 0) {
      const p1 = document.createElement("p");
      p1.textContent = `Die Zeichnung zeigt nur bestätigte Maße. Es fehlen noch ${blocking.length} Angabe(n), u. a.: ${blocking.slice(0, 3).map((i) => i.text).join("; ")}.`;
      this.info.append(p1);
    }
    if (!sheet.scaleFits) {
      const w = document.createElement("p");
      w.className = "field-error";
      w.textContent = "Das Teil passt im gewählten Maßstab nicht vollständig aufs Blatt. Wähle „Automatisch“, einen kleineren Maßstab oder A3.";
      this.info.append(w);
    }
    this.renderReview();
  }

  private renderReview(): void {
    const { editor } = this.env;
    const p = editor.project;
    const status = drawingStatus(p);
    const box = this.reviewBox;
    box.replaceChildren();
    const h = document.createElement("h3");
    h.textContent = "Fachliche Prüfung";
    box.append(h);
    if (status === "reviewed" && p.review) {
      const t = document.createElement("p");
      t.textContent = `Eingetragen: geprüft von ${p.review.by} am ${p.review.date}. Jede spätere Änderung hebt diesen Status automatisch auf.`;
      const undo = document.createElement("button");
      undo.type = "button";
      undo.textContent = "Prüfvermerk entfernen";
      undo.addEventListener("click", () => editor.commit("Prüfvermerk entfernen", (q) => (q.review = null)));
      box.append(t, undo);
      return;
    }
    if (status === "missing") {
      const t = document.createElement("p");
      t.className = "help";
      t.textContent = "Erst möglich, wenn keine Angaben mehr fehlen.";
      box.append(t);
      return;
    }
    const t = document.createElement("p");
    t.className = "help";
    t.textContent = "Nur eintragen, wenn eine fachkundige Person die Zeichnung tatsächlich geprüft hat. Die App selbst prüft keine Fertigungs- oder Normgerechtheit.";
    const name = document.createElement("input");
    name.id = "review-by";
    name.placeholder = "Name der prüfenden Person";
    const lbl = document.createElement("label");
    lbl.htmlFor = "review-by";
    lbl.textContent = "Geprüft von";
    const chkWrap = document.createElement("label");
    chkWrap.className = "toggle";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.id = "review-confirm";
    chkWrap.append(chk, " Ich bestätige, dass diese Zeichnung fachlich geprüft wurde.");
    const err = document.createElement("div");
    err.className = "field-error";
    err.setAttribute("role", "alert");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Prüfvermerk eintragen";
    btn.addEventListener("click", () => {
      if (!name.value.trim()) return void (err.textContent = "Bitte den Namen der prüfenden Person eintragen.");
      if (!chk.checked) return void (err.textContent = "Bitte die Prüfung ausdrücklich bestätigen.");
      const by = name.value.trim();
      editor.commit("Prüfvermerk eintragen", (q) => (q.review = { by, date: todayIso(), fingerprint: fingerprint(q) }));
    });
    box.append(t, lbl, name, chkWrap, btn, err);
  }
}
