/**
 * Dialog „Stückliste“: automatisch ermittelte und von Hand ergänzte Positionen bearbeiten,
 * als CSV speichern. Jede Änderung ist ein Rückgängig-Schritt.
 */
import { STATUS_LABEL, bomCsv, computeBom, formatQty, type BomRow } from "./bom";
import type { PlanEditor } from "./editor";
import { newId } from "./model";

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

/** Zahl mit Komma oder Punkt; leer = null; ungültig = undefined */
export function parseQty(t: string): number | null | undefined {
  const s = t.trim().replace(/\s/g, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function setupBomDialog(editor: PlanEditor, download: (name: string, text: string, type: string) => void, filenameBase: () => string): { open: () => void } {
  const dlg = h("dialog", { id: "pl-bom", class: "sheet-dialog pl-bom-dialog", "aria-label": "Stückliste" });
  document.body.append(dlg);
  const body = h("div", { class: "pl-bom-body" });
  const csvBtn = h("button", { type: "button", id: "pl-bom-csv", class: "primary", text: "Als CSV speichern (Excel)" });
  const close = h("button", { type: "button", id: "pl-bom-close", text: "Schließen" });
  dlg.append(h("div", { class: "sheet-head" }, h("h2", { text: "Stückliste" }), csvBtn, close), body);
  close.addEventListener("click", () => dlg.close());
  csvBtn.addEventListener("click", () => {
    download(`${filenameBase()}_Stueckliste.csv`, bomCsv(editor.project, computeBom(editor.project)), "text/csv;charset=utf-8");
  });

  const setOverride = (key: string, label: string, fn: (o: { qty?: number | null; note?: string; excluded?: boolean }) => void) =>
    editor.commit(label, (p) => {
      const o = { ...(p.bom.overrides[key] ?? {}) };
      fn(o);
      if ((o.qty === null || o.qty === undefined) && !o.note && !o.excluded) delete p.bom.overrides[key];
      else p.bom.overrides[key] = o;
    });
  const setManual = (id: string, label: string, fn: (m: (typeof editor.project.bom.manual)[number]) => void) =>
    editor.commit(label, (p) => { const m = p.bom.manual.find((x) => x.id === id); if (m) fn(m); });

  function qtyCell(r: BomRow, idx: number): HTMLElement {
    const inp = h("input", { type: "text", inputmode: "decimal", id: `bom-qty-${idx}`, "aria-label": `Menge ${r.text}`, placeholder: "offen", class: "pl-bom-qty" }) as HTMLInputElement;
    inp.value = r.qty === null ? "" : formatQty(r);
    inp.addEventListener("change", () => {
      const v = parseQty(inp.value);
      if (v === undefined) { inp.setCustomValidity("Bitte eine Zahl eingeben"); inp.reportValidity(); return; }
      inp.setCustomValidity("");
      if (r.manualId) setManual(r.manualId, "Menge ändern", (m) => (m.qty = v));
      else setOverride(r.key, "Menge von Hand ändern", (o) => (o.qty = v));
    });
    const cell = h("td", { class: "num" }, inp);
    if (!r.manualId && r.status === "geändert") {
      const reset = h("button", { type: "button", class: "pl-bom-reset", title: "Automatische Menge wiederherstellen", "aria-label": "Automatische Menge wiederherstellen", text: "↺" });
      reset.addEventListener("click", () => setOverride(r.key, "Automatische Menge", (o) => (o.qty = null)));
      cell.append(reset, h("div", { class: "pl-bom-auto", text: `berechnet: ${r.autoQty === null ? "offen" : formatQty({ ...r, qty: r.autoQty })}` }));
    }
    return cell;
  }
  function textInput(value: string, label: string, onChange: (v: string) => void, placeholder = ""): HTMLInputElement {
    const inp = h("input", { type: "text", "aria-label": label, placeholder }) as HTMLInputElement;
    inp.value = value;
    inp.addEventListener("change", () => onChange(inp.value.trim()));
    return inp;
  }

  function render(): void {
    if (!dlg.open) return;
    const focusId = document.activeElement && dlg.contains(document.activeElement) ? document.activeElement.id : null;
    const p = editor.project;
    const rows = computeBom(p);
    const open = rows.filter((r) => !r.excluded && r.status === "offen").length;
    const table = h("table", { class: "pl-bom-table" });
    table.append(h("thead", {}, h("tr", {}, ...["Pos.", "Bezeichnung", "Maß / Ausführung", "Menge", "Einheit", "Status", "Herkunft", "Bemerkung", "übernehmen"].map((t) => h("th", { text: t })))));
    const tb = h("tbody");
    let pos = 0, lastGroup = "";
    rows.forEach((r, idx) => {
      if (r.group !== lastGroup) { tb.append(h("tr", { class: "pl-bom-group" }, h("th", { colspan: "9", text: r.group }))); lastGroup = r.group; }
      const tr = h("tr", { class: r.excluded ? "excluded" : "" });
      tr.append(h("td", { text: r.excluded ? "–" : String(++pos) }));
      if (r.manualId) {
        const id = r.manualId;
        tr.append(h("td", {}, textInput(r.text, "Bezeichnung", (v) => setManual(id, "Bezeichnung ändern", (m) => (m.text = v)))),
          h("td", {}, textInput(r.spec, "Maß / Ausführung", (v) => setManual(id, "Ausführung ändern", (m) => (m.spec = v)))));
      } else tr.append(h("td", { text: r.text }), h("td", { text: r.spec }));
      tr.append(qtyCell(r, idx));
      tr.append(r.manualId ? h("td", {}, textInput(r.unit, "Einheit", (v) => setManual(r.manualId!, "Einheit ändern", (m) => (m.unit = v || "Stk")))) : h("td", { text: r.unit }));
      tr.append(h("td", {}, h("span", { class: `pl-bom-status st-${r.status === "geändert" ? "changed" : r.status}`, text: STATUS_LABEL[r.status] })));
      tr.append(h("td", { class: "pl-bom-src", text: r.source }));
      tr.append(h("td", {}, textInput(r.note, "Bemerkung", (v) => (r.manualId ? setManual(r.manualId, "Bemerkung ändern", (m) => (m.note = v)) : setOverride(r.key, "Bemerkung ändern", (o) => (o.note = v))))));
      const last = h("td");
      if (r.manualId) {
        const del = h("button", { type: "button", text: "Entfernen", "aria-label": `${r.text} entfernen` });
        del.addEventListener("click", () => editor.commit("Position entfernen", (pp) => (pp.bom.manual = pp.bom.manual.filter((m) => m.id !== r.manualId))));
        last.append(del);
      } else {
        const cb = h("input", { type: "checkbox", "aria-label": `${r.text} übernehmen` }) as HTMLInputElement;
        cb.checked = !r.excluded;
        cb.addEventListener("change", () => setOverride(r.key, cb.checked ? "Position übernehmen" : "Position weglassen", (o) => (o.excluded = !cb.checked)));
        last.append(cb);
      }
      tr.append(last);
      tb.append(tr);
    });
    if (!rows.length) tb.append(h("tr", {}, h("td", { colspan: "9", class: "help", text: "Noch keine Bauteile gezeichnet. Positionen lassen sich unten auch von Hand ergänzen." })));
    table.append(tb);

    // Position ergänzen
    const fText = h("input", { type: "text", id: "bom-new-text", placeholder: "z. B. Rohrschelle", "aria-label": "Bezeichnung" }) as HTMLInputElement;
    const fSpec = h("input", { type: "text", id: "bom-new-spec", placeholder: "optional", "aria-label": "Maß / Ausführung" }) as HTMLInputElement;
    const fQty = h("input", { type: "text", id: "bom-new-qty", inputmode: "decimal", placeholder: "offen", "aria-label": "Menge" }) as HTMLInputElement;
    const fUnit = h("input", { type: "text", id: "bom-new-unit", value: "Stk", "aria-label": "Einheit" }) as HTMLInputElement;
    const add = h("button", { type: "button", id: "bom-new-add", text: "Position hinzufügen" });
    const err = h("div", { class: "field-error", role: "alert" });
    add.addEventListener("click", () => {
      const text = fText.value.trim();
      if (!text) { err.textContent = "Bitte eine Bezeichnung eingeben."; fText.focus(); return; }
      const q = parseQty(fQty.value);
      if (q === undefined) { err.textContent = "Menge bitte als Zahl eingeben oder leer lassen (= offen)."; fQty.focus(); return; }
      editor.commit("Position ergänzen", (pp) => pp.bom.manual.push({ id: newId("b"), text, spec: fSpec.value.trim(), qty: q, unit: fUnit.value.trim() || "Stk", note: "" }));
    });
    const flat = h("button", { type: "button", id: "bom-add-flat", text: "+ Montagematerial (Pauschale)", title: "Eine Position „Montagematerial“ als Pauschale. Der Betrag kommt später ins Angebot bzw. in die Rechnung." });
    flat.disabled = editor.project.bom.manual.some((m) => m.text === "Montagematerial" && m.unit === "pauschal");
    flat.addEventListener("click", () => editor.commit("Montagematerial als Pauschale ergänzen", (pp) => pp.bom.manual.push({ id: newId("b"), text: "Montagematerial", spec: "Pauschale (Befestigung, Kleinmaterial)", qty: 1, unit: "pauschal", note: "" })));
    const form = h("div", { class: "pl-bom-add" },
      h("h3", { text: "Position von Hand ergänzen" }),
      h("div", { class: "edge-actions" }, flat),
      h("div", { class: "pl-bom-add-grid" },
        h("label", {}, "Bezeichnung", fText), h("label", {}, "Maß / Ausführung", fSpec), h("label", {}, "Menge", fQty), h("label", {}, "Einheit", fUnit), add),
      err);

    body.replaceChildren(
      h("p", { class: "pl-warn", text: "Neutrale Positionen ohne Preise und ohne Gewähr. Mengen stammen nur aus gezeichneten Strecken und eingetragenen Werten (Längen = Planlänge plus eingetragene senkrechte Strecken und senkrechte Stücke zwischen den Ebenen). Es werden keine Zuschläge für Verschnitt, Bögen oder Befestigung addiert. Bitte vor der Bestellung prüfen." }),
      h("p", { class: open ? "pl-warn-text" : "help", text: open ? `${open} Position${open > 1 ? "en sind" : " ist"} offen (Maß oder Maßstab fehlt).` : "Alle übernommenen Positionen haben eine Menge." }),
      h("div", { class: "pl-bom-scroll" }, table),
      form,
    );
    if (focusId) document.getElementById(focusId)?.focus();
  }
  editor.onChange(render);
  return { open: () => { dlg.showModal(); render(); } };
}
