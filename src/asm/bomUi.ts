/** Stückliste: Gesamtliste oder nach Unterbaugruppen gegliedert, Angaben je Bauteil ändern, CSV, Excel und PDF. */
import { MATERIALS } from "../cad/model3d";
import { Pop, button, field, h, numOf, select, type App } from "./app";
import { bomCsv, bomSheet, bomTotal, bomTree, kg, massOf, partTitle, totalMass, type BomRow } from "./bom";
import { fileName, itemKey, type AsmPart, type ItemInfo } from "./model";
import { stdMaterial } from "./normteile";
import { bomPdf } from "./pdf";
import { fmt } from "./vec";
import { writeXlsx } from "./xlsx";

const $ = (id: string) => document.getElementById(id)!;
const OWN = "\u0000eigen";

export function setupBom(app: App, saved: () => void) {
  const geom = (k: string) => app.geoms.get(k);
  let tree = false, edit: string | null = null;
  const custom = new Set<string>();
  const total = () => bomTotal(app.doc, geom);
  const rows = () => (tree ? bomTree(app.doc, geom) : total());
  const sum = () => totalMass(app.doc, geom);

  /** Eingabefelder zu einem Bauteil; gelten für alle Instanzen */
  function fields(p: AsmPart, prefix: string, done: () => void): HTMLElement[] {
    const key = itemKey(p), it = app.doc.items[key] ?? {}, m = massOf(app.doc, p, geom);
    const set = (x: Partial<ItemInfo>) => {
      const n = Object.fromEntries(Object.entries({ ...(app.doc.items[key] ?? {}), ...x }).filter(([, v]) => v !== undefined && v !== "")) as ItemInfo;
      app.change(() => { if (Object.keys(n).length) app.doc.items[key] = n; else delete app.doc.items[key]; });
      done();
    };
    const text = (id: string, v: string, ph: string, fn: (s: string) => void, num = false) => { const i = h("input", { type: "text", id: prefix + id, value: v, placeholder: ph, maxlength: "120", autocomplete: "off", ...(num ? { inputmode: "decimal" } : {}) }); i.addEventListener("change", () => fn(i.value.trim())); return i; };
    const out: HTMLElement[] = [
      field("Benennung", text("name", it.name ?? "", partTitle({ ...app.doc, items: {} }, p), (v) => set({ name: v || undefined }))),
      field("Teilnummer", text("no", it.no ?? "", "z. B. 100-0123", (v) => set({ no: v || undefined }))),
    ];
    if (p.std) out.push(h("p", { class: "asm-pop-note", text: `Werkstoff: ${stdMaterial(p.std).name} (aus der Ausführung). Ändern über „Ersetzen“.` }));
    else {
      const known = MATERIALS.some((x) => x.name === it.material), own = custom.has(key) || (!!it.material && !known);
      out.push(field("Werkstoff", select(`${prefix}mat`, [["", "nicht angegeben"], ...MATERIALS.map((x) => [x.name, x.name] as [string, string]), [OWN, "anderer …"]], own ? OWN : it.material ?? "", (v) => {
        if (v === OWN) { custom.add(key); done(); return; }
        custom.delete(key);
        set({ material: v || undefined, density: MATERIALS.find((x) => x.name === v)?.density });
      })));
      if (own) out.push(field("Name", text("matname", it.material ?? "", "z. B. 42CrMo4", (v) => set({ material: v || undefined }))), field("Dichte", text("dens", it.density ? fmt(it.density, 3) : "", "z. B. 7,85", (v) => { const n = numOf(v); set({ density: v && n > 0 ? n : undefined }); }, true), "g/cm³"));
    }
    out.push(field("Gewicht", text("mass", it.mass ? it.mass.toLocaleString("de-DE", { maximumFractionDigits: 6, useGrouping: false }) : "", m.mass === null || it.mass ? "berechnen" : m.mass.toLocaleString("de-DE", { maximumSignificantDigits: 4 }), (v) => { const n = numOf(v); set({ mass: v && n > 0 ? n : undefined }); }, true), "kg"),
      h("p", { class: "asm-pop-note", text: it.mass ? "Eingegeben. Feld leeren = wieder berechnen." : `${srcText(m.src, !!p.std)} Ein gewogenes Gewicht kannst du eintragen.` }));
    return out;
  }
  const srcText = (s: string, std: boolean) => (s === "berechnet" ? "Berechnet aus Volumen × Dichte." : s === "geschätzt" ? (std ? "Geschätzt: Normteil vereinfacht, ohne Gewinde." : "Geschätzt mit Stahl (7,85 g/cm³), solange kein Werkstoff gewählt ist.") : "Noch kein Gewicht: Dichte fehlt.");

  /* ---------- kleines Fenster an der Arbeitsstelle ---------- */
  let info: string | null = null;
  const pop = new Pop(app.host, "asm-info-pop", () => { info = null; });
  function drawInfo(): void {
    const p = info ? app.part(info) : null;
    if (!p) return;
    const n = app.doc.parts.filter((x) => itemKey(x) === itemKey(p)).length;
    pop.body.replaceChildren(...fields(p, "asm-info-", drawInfo), ...(n > 1 ? [h("p", { class: "asm-pop-note", text: `Gilt für alle ${n} gleichen Teile.` })] : []));
  }
  function openInfo(id: string): void { const p = app.part(id); if (!p) return; pop.show(`Angaben: ${p.name}`); info = id; drawInfo(); }

  /* ---------- Stückliste ---------- */
  function cell(label: string, text: string, cls = ""): HTMLElement { return h("td", { "data-l": label, class: cls, text }); }
  function draw(): void {
    const body = $("asm-bom-body"), list = rows(), s = sum();
    if (!list.length) { body.replaceChildren(h("p", { class: "help", text: "Noch keine Teile." })); return; }
    const seg = h("div", { class: "asm-seg asm-bom-mode", role: "group", "aria-label": "Art der Liste" },
      button("Gesamtliste", () => { tree = false; edit = null; draw(); }, { "aria-pressed": String(!tree), id: "asm-bom-total" }),
      button("Nach Unterbaugruppen", () => { tree = true; edit = null; draw(); }, { "aria-pressed": String(tree), id: "asm-bom-tree" }));
    const t = h("table", { class: "asm-bom" }, h("thead", {}, h("tr", {}, ...["Pos", "Menge", "Benennung", "Teilnummer", "Werkstoff", "Norm / Datei", "Ausführung", "Gewicht/Stück", "Gewicht ges.", ""].map((x) => h("th", { text: x }))))), tb = h("tbody");
    for (const r of list) {
      const name = h("td", { "data-l": "Benennung", class: "asm-bom-name" });
      name.style.setProperty("--d", String(r.level));
      if (!r.group) { const sw = h("span", { class: "asm-swatch" }); sw.style.background = r.color; name.append(sw); }
      name.append(document.createTextNode(r.name));
      const mass = h("td", { "data-l": "Gewicht je Stück", class: "asm-num" }, document.createTextNode(kg(r.mass)), ...(r.massSrc ? [h("small", { class: `asm-src ${r.massSrc}`, text: r.massSrc })] : []));
      const last = h("td", { class: "asm-bom-act" }), k = r.tag;
      if (!r.group) last.append(button("", () => { edit = edit === k ? null : k; draw(); }, { class: "asm-mini", title: "Angaben ändern", "aria-label": `${r.name}: Angaben ändern`, "aria-expanded": String(edit === k) }, "edit"));
      tb.append(h("tr", { class: r.group ? "asm-bom-group" : "", "data-pos": r.tag }, cell("Pos", r.tag), cell("Menge", String(r.qty), "asm-qty"), name, cell("Teilnummer", r.no), cell("Werkstoff", r.material || (r.group ? "" : "–")), cell("Norm / Datei", r.norm), cell("Ausführung", r.exec), mass, cell("Gewicht gesamt", r.mass === null ? "–" : kg(r.mass * r.qty), "asm-num"), last));
      if (edit === k) { const p = app.part(r.parts[0])!; tb.append(h("tr", { class: "asm-bom-edit" }, h("td", { colspan: "10" }, h("div", { class: "asm-bom-fields" }, ...fields(p, "asm-bom-", draw))))); }
    }
    t.append(tb);
    const scroll = body.querySelector(".asm-bom-wrap")?.scrollTop ?? 0;
    const wrap = h("div", { class: "asm-bom-wrap" }, t);
    body.replaceChildren(seg, wrap, h("p", { class: "asm-bom-sum", id: "asm-bom-sum" }, h("b", { text: `Gesamtgewicht ${kg(s.mass)}` }), h("small", { class: `asm-src ${s.src}`, text: s.src }), ...(s.missing ? [h("span", { text: ` · ${s.missing} Teil${s.missing === 1 ? "" : "e"} ohne Gewicht` })] : [])),
      h("p", { class: "help", text: "Berechnet = Volumen × Dichte des Werkstoffs. Geschätzt = Werkstoff fehlt (Stahl angenommen) oder Normteil ohne Gewinde. Eingegeben = von dir eingetragen. Positionsnummern im Bild und im PDF gehören zur Gesamtliste." }));
    wrap.scrollTop = scroll;
  }
  function open(): void { edit = null; draw(); ($("asm-bom-dialog") as HTMLDialogElement).showModal(); }
  async function save(kind: "csv" | "xlsx" | "pdf"): Promise<void> {
    const list = rows(), base = `${fileName(app.doc.title)}-stueckliste`;
    if (!list.length) { app.toast("Noch keine Teile.", true); return; }
    if (kind === "csv") app.download(`${base}${tree ? "-gegliedert" : ""}.csv`, new Blob([bomCsv(list)], { type: "text/csv" }));
    else if (kind === "xlsx") app.download(`${base}.xlsx`, new Blob([writeXlsx([bomSheet("Gesamtliste", total(), sum()), ...(app.doc.groups.length ? [bomSheet("Nach Unterbaugruppen", bomTree(app.doc, geom), sum())] : [])]) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    else await app.busy("PDF wird erstellt …", async () => app.download(`${base}.pdf`, await bomPdf(app.doc.title, total(), app.doc.groups.length ? bomTree(app.doc, geom) : null, sum())));
    saved();
  }
  $("asm-bom-csv").addEventListener("click", () => void save("csv"));
  $("asm-bom-xlsx").addEventListener("click", () => void save("xlsx"));
  $("asm-bom-pdf").addEventListener("click", () => void save("pdf"));
  /** Positionsnummer je Teil (Gesamtliste) */
  const posOf = (): Map<string, string> => new Map(total().flatMap((r: BomRow) => r.parts.map((id) => [id, String(r.pos)] as [string, string])));
  return { open, openInfo, save, total, sum, posOf, refresh: () => { if (($("asm-bom-dialog") as HTMLDialogElement).open) draw(); if (pop.open) { if (info && app.part(info)) { if (!pop.el.contains(document.activeElement)) drawInfo(); } else pop.close(); } }, get tree() { return tree; }, set tree(v: boolean) { tree = v; } };
}
