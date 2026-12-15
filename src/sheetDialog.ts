/** Zeichnungsvorschau mit Format, Maßstab, Status und fachlicher Prüfung. */
import type { Editor } from "./editor";
import { findIssues } from "./measure";
import { setSheetSource, sheetFrom3D } from "./cad/views3d";
import { SCALES, buildSheet, type SheetResult } from "./sheet";
import { sheetToSvg } from "./sheetSvg";
import { STATUS_LABEL, drawingStatus, fingerprint } from "./status";
import { formatLength } from "./units";
import { SheetNotesTool } from "./sheetNotes";

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface SheetDialogEnv {
  editor: Editor;
  /** Firmenlogo des Anwenders als SVG-Fragment für die Vorschau (leer ohne Logo). */
  brandSvg: (sheet: SheetResult) => string;
}

export class SheetDialog {
  readonly dialog: HTMLDialogElement;
  private preview: HTMLElement;
  private info: HTMLElement;
  private selFormat: HTMLSelectElement;
  private selScale: HTMLSelectElement;
  private reviewBox: HTMLElement;
  lastSheet: SheetResult | null = null;
  readonly notes: SheetNotesTool;

  constructor(private env: SheetDialogEnv) {
    this.dialog = document.getElementById("sheet-dialog") as HTMLDialogElement;
    this.preview = document.getElementById("sheet-preview")!;
    this.info = document.getElementById("sheet-info")!;
    this.reviewBox = document.getElementById("sheet-review")!;
    this.selFormat = document.getElementById("sel-format") as HTMLSelectElement;
    this.selScale = document.getElementById("sel-scale") as HTMLSelectElement;
    this.notes = new SheetNotesTool(env.editor, this.dialog.querySelector(".sheet-body")!);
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
    document.getElementById("btn-sheet-close")!.addEventListener("click", () => this.dialog.close());
    env.editor.subscribe(() => this.dialog.open && this.render());
  }

  /** 2D-Zeichnung: Ansichten aus 2D; 3D-CAD: Ansichten aus dem 3D-Teil. Blatt und Schriftfeld sind gemeinsam. */
  open(source: "2d" | "3d" = "2d"): void {
    setSheetSource(source);
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  render(): void {
    const { editor } = this.env;
    const p = editor.project;
    this.selFormat.value = p.sheet.format;
    this.selScale.value = p.sheet.scale === null ? "auto" : String(p.sheet.scale);
    const sheet = buildSheet(p, todayIso());
    this.lastSheet = sheet;
    this.preview.innerHTML = sheetToSvg(sheet, this.env.brandSvg(sheet)).replace(/^<\?xml[^>]*>\s*/, "");
    const svg = this.preview.querySelector("svg")!;
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Vorschau der technischen Zeichnung");
    this.notes.attach(svg, sheet);

    const from3D = sheetFrom3D();
    const issues = from3D ? [] : findIssues(p, (mm) => formatLength(mm, "mm"));
    const blocking = issues.filter((i) => i.level === "missing" || i.level === "limit");
    this.info.replaceChildren();
    const st = document.createElement("p");
    st.className = `sheet-status status-${sheet.status}`;
    st.textContent = `Status: ${STATUS_LABEL[sheet.status]}`;
    this.info.append(st);
    if (from3D) {
      // Zeichnung aus dem 3D-CAD: Ansichten kommen aus dem 3D-Teil; Schriftfeld ist dasselbe wie in 2D
      const note = document.createElement("p");
      note.className = "help";
      note.textContent = "Zeichnung aus dem 3D-Teil: Ansichten, verdeckte Kanten und Gesamtmaße passen sich bei jeder Änderung am 3D-Teil von selbst an. Blatt und Schriftfeld gelten für 2D und 3D gemeinsam.";
      this.info.append(note);
      const fieldOf = (id: string, label: string, key: "title" | "material" | "author" | "generalTolerance", required: boolean) => {
        const wrap = document.createElement("label");
        wrap.className = "field";
        const sp = document.createElement("span");
        sp.textContent = label + (required ? " *" : "");
        const inp = document.createElement("input");
        inp.id = id; inp.value = p.meta[key]; inp.autocomplete = "off";
        if (required && !p.meta[key].trim()) inp.placeholder = "fehlt";
        inp.addEventListener("change", () => editor.commit(`Schriftfeld: ${label}`, (q) => { q.meta[key] = inp.value.trim(); }));
        inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
        wrap.append(sp, inp);
        return wrap;
      };
      this.info.append(fieldOf("sh3-title", "Benennung", "title", true), fieldOf("sh3-material", "Werkstoff", "material", true), fieldOf("sh3-tol", "Allgemeintoleranz", "generalTolerance", false), fieldOf("sh3-author", "Erstellt von", "author", false));
    }
    if (blocking.length > 0) {
      const p1 = document.createElement("p");
      p1.textContent = `Gezeichnete, noch nicht bestätigte Maße stehen mit ≈ auf dem Blatt. Es fehlen noch ${blocking.length} Angabe(n), u. a.: ${blocking.slice(0, 3).map((i) => i.text).join("; ")}.`;
      this.info.append(p1);
    }
    if (!sheet.scaleFits) {
      const w = document.createElement("p");
      w.className = "field-error";
      w.textContent = "Das Teil passt im gewählten Maßstab nicht vollständig aufs Blatt. Wähle „Automatisch“, einen kleineren Maßstab oder A3.";
      this.info.append(w);
    }
    if (from3D) this.reviewBox.replaceChildren();
    else this.renderReview();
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
