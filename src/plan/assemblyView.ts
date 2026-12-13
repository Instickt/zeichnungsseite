/** Dialog „Montage“: Arbeitsschritte, Zeitraum, Personal, Notizen; Export als CSV oder PDF (mit Stückliste). */
import type { Watermark } from "../watermark";
import { assemblyCsv, assemblyIssues, makeStep, suggestSteps } from "./assembly";
import type { PlanEditor } from "./editor";
import { exportListsPdf } from "./exportPlan";
import { todayIso, type AssemblyStep } from "./model";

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

export interface AssemblyEnv {
  editor: PlanEditor;
  watermark: () => Watermark | null;
  download: (name: string, text: string, type: string) => void;
  saveBlob: (blob: Blob, name: string) => void;
  filenameBase: () => string;
  toast: (t: string, kind?: "info" | "error") => void;
}

export function setupAssemblyDialog(env: AssemblyEnv): { open: () => void } {
  const { editor } = env;
  const dlg = h("dialog", { id: "pl-asm", class: "sheet-dialog", "aria-label": "Montageplanung" });
  document.body.append(dlg);
  const csv = h("button", { type: "button", id: "pl-asm-csv", text: "CSV" });
  const pdf = h("button", { type: "button", id: "pl-asm-pdf", class: "primary", text: "PDF mit Stückliste" });
  const pdfOnly = h("button", { type: "button", id: "pl-asm-pdf-only", text: "PDF nur Montageplan" });
  const close = h("button", { type: "button", id: "pl-asm-close", text: "Schließen" });
  const body = h("div", { class: "pl-bom-body" });
  dlg.append(h("div", { class: "sheet-head" }, h("h2", { text: "Montageplanung" }), pdf, pdfOnly, csv, close), body);
  close.addEventListener("click", () => dlg.close());
  csv.addEventListener("click", () => env.download(`${env.filenameBase()}_Montageplan.csv`, assemblyCsv(editor.project), "text/csv;charset=utf-8"));
  const runPdf = async (bom: boolean) => {
    try {
      const r = await exportListsPdf(editor.project, env.watermark(), todayIso(), { assembly: true, bom });
      env.saveBlob(r.blob, r.filename);
      env.toast("PDF gespeichert (mit Wasserzeichen geprüft).");
    } catch (e) {
      env.toast(e instanceof Error ? e.message : "Export fehlgeschlagen.", "error");
    }
  };
  pdf.addEventListener("click", () => void runPdf(true));
  pdfOnly.addEventListener("click", () => void runPdf(false));

  const set = (id: string, label: string, fn: (s: AssemblyStep) => void) =>
    editor.commit(label, (p) => { const s = p.assembly.steps.find((x) => x.id === id); if (s) fn(s); });

  function stepCard(s: AssemblyStep, i: number, n: number): HTMLElement {
    const pre = `asm-${i}`;
    const text = (key: "title" | "scope" | "staff", label: string, ph = "") => {
      const inp = h("input", { type: "text", id: `${pre}-${key}`, placeholder: ph, autocomplete: "off" }) as HTMLInputElement;
      inp.value = s[key];
      inp.addEventListener("change", () => set(s.id, `${label} ändern`, (x) => (x[key] = inp.value.trim())));
      return h("div", { class: "field" }, h("label", { for: inp.id, text: label }), inp);
    };
    const date = (key: "start" | "end", label: string) => {
      const inp = h("input", { type: "date", id: `${pre}-${key}` }) as HTMLInputElement;
      inp.value = s[key];
      inp.addEventListener("change", () => set(s.id, `${label} ändern`, (x) => (x[key] = inp.value)));
      return h("div", { class: "field" }, h("label", { for: inp.id, text: label }), inp);
    };
    const crew = h("input", { type: "number", min: "0", step: "1", id: `${pre}-crew`, placeholder: "offen", inputmode: "numeric" }) as HTMLInputElement;
    crew.value = s.crew === null ? "" : String(s.crew);
    crew.addEventListener("change", () => {
      const v = crew.value.trim();
      const nv = v === "" ? null : Math.max(0, Math.round(Number(v)));
      if (v !== "" && !Number.isFinite(nv)) return;
      set(s.id, "Anzahl Monteure ändern", (x) => (x.crew = nv));
    });
    const note = h("textarea", { id: `${pre}-note`, rows: "2", placeholder: "z. B. Hebebühne nötig, Zugang über Tor 3" }) as HTMLTextAreaElement;
    note.value = s.note;
    note.addEventListener("change", () => set(s.id, "Notiz ändern", (x) => (x.note = note.value)));
    const done = h("input", { type: "checkbox", id: `${pre}-done` }) as HTMLInputElement;
    done.checked = s.done;
    done.addEventListener("change", () => set(s.id, done.checked ? "Schritt erledigt" : "Schritt offen", (x) => (x.done = done.checked)));
    const up = h("button", { type: "button", text: "↑", "aria-label": "nach oben", title: "nach oben" });
    const down = h("button", { type: "button", text: "↓", "aria-label": "nach unten", title: "nach unten" });
    const del = h("button", { type: "button", id: `${pre}-del`, text: "Entfernen" });
    up.disabled = i === 0;
    down.disabled = i === n - 1;
    const move = (d: number) => editor.commit("Schritt verschieben", (p) => { const a = p.assembly.steps; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); });
    up.addEventListener("click", () => move(-1));
    down.addEventListener("click", () => move(1));
    del.addEventListener("click", () => editor.commit("Schritt entfernen", (p) => (p.assembly.steps = p.assembly.steps.filter((x) => x.id !== s.id))));
    return h("div", { class: "pl-asm-step" + (s.done ? " done" : "") },
      h("div", { class: "pl-asm-head" }, h("strong", { text: `${i + 1}.` }), h("label", { class: "toggle" }, done, " erledigt"), h("span", { class: "pl-asm-actions" }, up, down, del)),
      h("div", { class: "pl-asm-grid" },
        text("title", "Arbeitsschritt", "z. B. Kältemittelleitungen verlegen"),
        text("scope", "Bauteile / Bereich", "z. B. WG 1–3, Halle 2"),
        date("start", "Beginn"), date("end", "Ende"),
        h("div", { class: "field" }, h("label", { for: crew.id, text: "Anzahl Monteure" }), crew),
        text("staff", "Personal (Namen/Firma)", "optional")),
      h("div", { class: "field" }, h("label", { for: note.id, text: "Notiz" }), note));
  }

  function render(): void {
    if (!dlg.open) return;
    const focusId = document.activeElement && dlg.contains(document.activeElement) ? document.activeElement.id : null;
    const a = editor.project.assembly;
    const add = h("button", { type: "button", id: "pl-asm-add", text: "+ Schritt hinzufügen" });
    add.addEventListener("click", () => editor.commit("Schritt hinzufügen", (p) => p.assembly.steps.push(makeStep())));
    const sugg = h("button", { type: "button", id: "pl-asm-suggest", text: "Schritte aus der Planung vorschlagen" });
    sugg.addEventListener("click", () => {
      const have = new Set(a.steps.map((s) => s.title));
      const neu = suggestSteps(editor.project).filter((s) => !have.has(s.title));
      if (!neu.length) { env.toast("Keine weiteren Vorschläge – alle Bauteilgruppen haben schon einen Schritt."); return; }
      editor.commit("Schritte vorschlagen", (p) => p.assembly.steps.push(...neu));
      env.toast(`${neu.length} Schritt${neu.length > 1 ? "e" : ""} vorgeschlagen. Termine und Personal bitte selbst eintragen.`);
    });
    const notes = h("textarea", { id: "pl-asm-notes", rows: "3", placeholder: "z. B. Zufahrt, Ansprechpartner vor Ort, Arbeitszeiten" }) as HTMLTextAreaElement;
    notes.value = a.notes;
    notes.addEventListener("change", () => editor.commit("Montagehinweise ändern", (p) => (p.assembly.notes = notes.value)));
    const issues = assemblyIssues(a.steps);
    body.replaceChildren(
      h("p", { class: "help", text: "Freiwillig: Arbeitsschritte mit Zeitraum und Personal. Vorschläge enthalten nur Titel und Bauteile aus dem Plan – Termine, Dauer und Personal bleiben offen, bis du sie einträgst." }),
      h("div", { class: "edge-actions" }, add, sugg),
      ...(a.steps.length ? a.steps.map((s, i) => stepCard(s, i, a.steps.length)) : [h("p", { class: "help", text: "Noch keine Schritte." })]),
      h("div", { class: "field" }, h("label", { for: "pl-asm-notes", text: "Hinweise zur Montage" }), notes),
      issues.length ? h("div", { class: "pl-asm-issues" }, h("strong", { text: "Noch offen:" }), h("ul", {}, ...issues.map((x) => h("li", { text: x.text })))) : h("p", { class: "help", text: a.steps.length ? "Alle Schritte haben Termin und Personal." : "" }),
    );
    if (focusId) document.getElementById(focusId)?.focus();
  }
  editor.onChange(render);
  return { open: () => { dlg.showModal(); render(); } };
}
