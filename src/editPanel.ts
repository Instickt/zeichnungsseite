/**
 * Seitenleiste „Bearbeiten“ für die Zeichnung: Duplizieren, Verschieben,
 * Spiegeln, Muster, Kontur versetzen, Ausrichten und Gruppieren.
 * Alle Abstände, Anzahlen und Winkel gibt der Nutzer ein.
 */
import type { Editor } from "./editor";
import { outerContour, referencePoint } from "./measure";
import { newId, type Contour, type Project } from "./model";
import { ALIGN_LABEL, alignDelta, anchorOf, circularPattern, contourPattern, copyShape, isMovable, mirrorShape, offsetContourPoints, shapeBox, translateShape, unionBox, type AlignMode, type Movable } from "./transform";
import { formatLength, fromMm, parseLength, type Unit } from "./units";

export interface EditEnv {
  editor: Editor;
  getUnit: () => Unit;
  toast: (text: string, kind?: "info" | "error") => void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

const numText = (mm: number, unit: Unit) => (Math.round(fromMm(mm, unit) * 10000) / 10000).toString().replace(".", ",");

/** Formular-Zustand bleibt beim Neuaufbau der Leiste erhalten. */
const memo = new Map<string, string>();

function input(id: string, placeholder = "", mode = "decimal"): HTMLInputElement {
  const el = h("input", { id, inputmode: mode, autocomplete: "off", placeholder });
  el.value = memo.get(id) ?? "";
  el.addEventListener("input", () => memo.set(id, el.value));
  return el;
}

function row(label: string, id: string, el: HTMLElement, unit = ""): HTMLElement {
  return h("div", { class: "edge-row" }, h("label", { for: id, text: label }), el, h("span", { class: "unit", text: unit }));
}

function movables(p: Project, ids: string[]): Movable[] {
  return ids.map((id) => p.shapes.find((s) => s.id === id)).filter(isMovable);
}

export function editSection(env: EditEnv): HTMLElement | null {
  const { editor } = env;
  const unit = env.getUnit();
  const ids = editor.selectedIds();
  const sel = movables(editor.project, ids);
  if (!sel.length || editor.project.part === "shaft") return null;
  const multi = sel.length > 1;
  const sec = h("section", { class: "panel-section edit-tools", id: "edit-tools" });
  sec.append(h("h2", { text: multi ? `Bearbeiten (${sel.length} Elemente)` : "Bearbeiten" }));
  const err = h("div", { class: "field-error", role: "alert", id: "edit-err" });
  const fail = (t: string) => { err.textContent = t; };
  const len = (id: string, label: string, allowEmptyZero = false): number | null => {
    const v = (document.getElementById(id) as HTMLInputElement | null)?.value ?? "";
    if (allowEmptyZero && v.trim() === "") return 0;
    const r = parseLength(v, unit);
    if (!r.ok) { fail(`${label}: ${r.error}`); return null; }
    return r.mm;
  };
  const count = (id: string, label: string, min: number): number | null => {
    const v = Number(((document.getElementById(id) as HTMLInputElement | null)?.value ?? "").trim());
    if (!Number.isInteger(v) || v < min) { fail(`${label}: bitte eine ganze Zahl ab ${min} eingeben.`); return null; }
    return v;
  };
  const angle = (id: string, label: string, def: number): number | null => {
    const raw = ((document.getElementById(id) as HTMLInputElement | null)?.value ?? "").trim().replace(",", ".");
    if (raw === "") return def;
    const v = Number(raw);
    if (!Number.isFinite(v) || v === 0) { fail(`${label}: bitte einen Winkel in Grad eingeben.`); return null; }
    return v;
  };
  const ref = referencePoint(editor.project);
  const details = (id: string, title: string, ...content: HTMLElement[]) => {
    const d = h("details", { class: "edit-group", id });
    if (memo.get(`open:${id}`) === "1") d.open = true;
    d.addEventListener("toggle", () => memo.set(`open:${id}`, d.open ? "1" : "0"));
    d.append(h("summary", { text: title }), ...content);
    return d;
  };
  const button = (id: string, text: string, fn: () => void, primary = false) => {
    const b = h("button", { type: "button", id, text, class: primary ? "primary" : "" });
    b.addEventListener("click", () => { err.textContent = ""; fn(); });
    return b;
  };
  const selIds = sel.map((s) => s.id);

  /* Duplizieren und Verschieben */
  const dup = details("edit-dup", "Duplizieren / Verschieben",
    row("Versatz X", "ed-dx", input("ed-dx", "z. B. 20"), unit),
    row("Versatz Y", "ed-dy", input("ed-dy", "0"), unit),
    h("p", { class: "help", text: "X nach rechts, Y nach oben positiv. Leeres Feld = 0." }),
    h("div", { class: "edge-actions" },
      button("ed-duplicate", "Duplizieren", () => {
        const dx = len("ed-dx", "Versatz X", true), dy = len("ed-dy", "Versatz Y", true);
        if (dx === null || dy === null) return;
        const copies: Movable[] = [];
        editor.commit(multi ? `${sel.length} Elemente duplizieren` : "Duplizieren", (p) => {
          for (const s of movables(p, selIds)) { const c = copyShape(s); translateShape(c, dx, dy); copies.push(c); p.shapes.push(c); }
        });
        editor.selectMany(copies.map((c) => c.id), copies.at(-1)?.id ?? null);
        env.toast(`${copies.length} Kopie${copies.length > 1 ? "n" : ""} angelegt.`);
      }, true),
      button("ed-move", "Verschieben", () => {
        const dx = len("ed-dx", "Versatz X", true), dy = len("ed-dy", "Versatz Y", true);
        if (dx === null || dy === null) return;
        if (dx === 0 && dy === 0) return fail("Bitte einen Versatz eingeben.");
        editor.commit(multi ? `${sel.length} Elemente verschieben` : "Verschieben", (p) => { for (const s of movables(p, selIds)) translateShape(s, dx, dy); });
      })));
  sec.append(dup);

  /* Spiegeln */
  const axisSel = h("select", { id: "ed-mirror-axis" });
  for (const [v, t] of [["vertical", "an senkrechter Achse (links ↔ rechts)"], ["horizontal", "an waagerechter Achse (oben ↔ unten)"]]) axisSel.append(h("option", { value: v, text: t }));
  axisSel.value = memo.get("ed-mirror-axis") ?? "vertical";
  axisSel.addEventListener("change", () => memo.set("ed-mirror-axis", axisSel.value));
  const refSel = h("select", { id: "ed-mirror-ref" });
  for (const [v, t] of [["part", "Mitte des Teils (Außenkontur)"], ["selection", "Mitte der Auswahl"], ["value", "Achse bei Abstand …"]]) refSel.append(h("option", { value: v, text: t }));
  refSel.value = memo.get("ed-mirror-ref") ?? (outerContour(editor.project) && !sel.some((s) => s.id === outerContour(editor.project)?.id) ? "part" : "selection");
  const valIn = input("ed-mirror-at", "von links bzw. unten");
  const valRow = row("Achse bei", "ed-mirror-at", valIn, unit);
  valRow.hidden = refSel.value !== "value";
  refSel.addEventListener("change", () => { memo.set("ed-mirror-ref", refSel.value); valRow.hidden = refSel.value !== "value"; });
  const keep = h("input", { type: "checkbox", id: "ed-mirror-keep" });
  keep.checked = memo.get("ed-mirror-keep") !== "0";
  keep.addEventListener("change", () => memo.set("ed-mirror-keep", keep.checked ? "1" : "0"));
  sec.append(details("edit-mirror", "Spiegeln",
    h("div", { class: "field" }, h("label", { for: "ed-mirror-axis", text: "Achse" }), axisSel),
    h("div", { class: "field" }, h("label", { for: "ed-mirror-ref", text: "Lage der Achse" }), refSel),
    valRow,
    h("label", { class: "check" }, keep, " Original behalten (gespiegelte Kopie anlegen)"),
    h("div", { class: "edge-actions" }, button("ed-mirror", "Spiegeln", () => {
      const axis = axisSel.value as "vertical" | "horizontal";
      let at: number;
      if (refSel.value === "value") {
        const v = len("ed-mirror-at", "Achse bei");
        if (v === null) return;
        at = axis === "vertical" ? ref.x + v : ref.y + v;
      } else {
        const oc = outerContour(editor.project);
        const box = refSel.value === "part" && oc ? shapeBox(oc) : unionBox(sel.map(shapeBox))!;
        if (refSel.value === "part" && !oc) return fail("Es gibt noch keine Außenkontur – bitte „Mitte der Auswahl“ oder einen Abstand wählen.");
        at = axis === "vertical" ? (box.minX + box.maxX) / 2 : (box.minY + box.maxY) / 2;
      }
      const made: string[] = [];
      editor.commit(keep.checked ? "Gespiegelt kopieren" : "Spiegeln", (p) => {
        for (const s of movables(p, selIds)) {
          const t = keep.checked ? copyShape(s) : s;
          mirrorShape(t, axis, at);
          if (keep.checked) p.shapes.push(t);
          made.push(t.id);
        }
      });
      editor.selectMany(made, made.at(-1) ?? null);
    }, true))));

  /* Muster */
  const oc = outerContour(editor.project);
  const center = oc ? anchorOf(oc) : null;
  const cxIn = input("ed-pc-x", center ? `≈ ${numText(center.x - ref.x, unit)} (Teilmitte)` : "von links");
  const cyIn = input("ed-pc-y", center ? `≈ ${numText(center.y - ref.y, unit)} (Teilmitte)` : "von unten");
  const useCenter = button("ed-pc-center", "Teilmitte übernehmen", () => {
    if (!center) return fail("Es gibt noch keine Außenkontur.");
    cxIn.value = numText(center.x - ref.x, unit); cyIn.value = numText(center.y - ref.y, unit);
    memo.set("ed-pc-x", cxIn.value); memo.set("ed-pc-y", cyIn.value);
  });
  const circ = details("edit-circ", "Muster kreisförmig",
    h("p", { class: "help", text: "Verteilt Kopien um einen Mittelpunkt. Das ausgewählte Element zählt als erstes Exemplar." }),
    row("Anzahl gesamt", "ed-pc-n", input("ed-pc-n", "z. B. 6", "numeric")),
    row("Mittelpunkt von links", "ed-pc-x", cxIn, unit),
    row("Mittelpunkt von unten", "ed-pc-y", cyIn, unit),
    h("div", { class: "edge-actions" }, useCenter),
    row("Winkel gesamt", "ed-pc-a", input("ed-pc-a", "360 = rundum"), "°"),
    h("div", { class: "edge-actions" }, button("ed-pattern-circ", "Kreismuster anlegen", () => {
      const n = count("ed-pc-n", "Anzahl", 2), x = len("ed-pc-x", "Mittelpunkt von links"), y = len("ed-pc-y", "Mittelpunkt von unten"), a = angle("ed-pc-a", "Winkel", 360);
      if (n === null || x === null || y === null || a === null) return;
      const c = { x: ref.x + x, y: ref.y + y };
      const made: string[] = [];
      editor.commit(`Kreismuster (${n} Stück)`, (p) => {
        for (const s of movables(p, selIds)) for (const k of circularPattern(s, c, n, a)) { p.shapes.push(k); made.push(k.id); }
      });
      env.toast(`${made.length} Kopien angelegt.`);
    }, true)));
  sec.append(circ);

  const closedContours = editor.project.shapes.filter((s): s is Contour => s.kind === "contour" && s.origin === "user" && !selIds.includes(s.id));
  if (!multi && closedContours.length && sel[0].kind !== "contour") {
    const pathSel = h("select", { id: "ed-pk-path" });
    closedContours.forEach((c) => pathSel.append(h("option", { value: c.id, text: `${c === oc ? "Außenkontur" : `Kontur ${editor.project.shapes.filter((s) => s.kind === "contour").indexOf(c) + 1}`}${c.closed ? "" : " (offen)"}` })));
    pathSel.value = memo.get("ed-pk-path") && closedContours.some((c) => c.id === memo.get("ed-pk-path")) ? memo.get("ed-pk-path")! : (oc?.id ?? closedContours[0].id);
    pathSel.addEventListener("change", () => memo.set("ed-pk-path", pathSel.value));
    sec.append(details("edit-path", "Muster entlang einer Kontur",
      h("p", { class: "help", text: "Verteilt das Element gleichmäßig entlang der Kontur (geschlossen: rundum, offen: vom Anfang bis zum Ende). Das Element selbst wird an die erste Stelle gesetzt." }),
      h("div", { class: "field" }, h("label", { for: "ed-pk-path", text: "Kontur" }), pathSel),
      row("Anzahl gesamt", "ed-pk-n", input("ed-pk-n", "z. B. 8", "numeric")),
      row("Randabstand nach innen", "ed-pk-in", input("ed-pk-in", "z. B. 10"), unit),
      row("Startabstand entlang Kontur", "ed-pk-start", input("ed-pk-start", "0"), unit),
      h("div", { class: "edge-actions" }, button("ed-pattern-path", "Muster entlang Kontur anlegen", () => {
        const n = count("ed-pk-n", "Anzahl", 1), inset = len("ed-pk-in", "Randabstand"), start = len("ed-pk-start", "Startabstand", true);
        if (n === null || inset === null || start === null) return;
        const path = editor.project.shapes.find((s) => s.id === pathSel.value) as Contour;
        const r = contourPattern(sel[0], path, n, inset, start);
        if (!r) return fail("Die Kontur ist zu kurz für ein Muster.");
        editor.commit(`Muster entlang Kontur (${n} Stück)`, (p) => {
          const s = movables(p, selIds)[0];
          const a0 = anchorOf(s);
          translateShape(s, r.first.x - a0.x, r.first.y - a0.y);
          if ("positionStatus" in s) s.positionStatus = "estimated";
          for (const c of r.copies) { if ("positionStatus" in c) c.positionStatus = "estimated"; p.shapes.push(c); }
        });
        env.toast(`${r.copies.length + 1} Exemplare entlang der Kontur. Lagen bitte prüfen und bestätigen.`);
      }, true))));
  }

  /* Kontur versetzen */
  if (!multi && sel[0].kind === "contour") {
    const c0 = sel[0];
    const dirSel = h("select", { id: "ed-off-dir" });
    for (const [v, t] of [["out", c0.closed ? "nach außen" : "nach links"], ["in", c0.closed ? "nach innen" : "nach rechts"]]) dirSel.append(h("option", { value: v, text: t }));
    dirSel.value = memo.get("ed-off-dir") ?? "in";
    dirSel.addEventListener("change", () => memo.set("ed-off-dir", dirSel.value));
    const asNew = h("input", { type: "checkbox", id: "ed-off-new" });
    asNew.checked = memo.get("ed-off-new") !== "0";
    asNew.addEventListener("change", () => memo.set("ed-off-new", asNew.checked ? "1" : "0"));
    sec.append(details("edit-offset", "Kontur versetzen (Abstand)",
      row("Abstand", "ed-off-d", input("ed-off-d", "z. B. 5"), unit),
      h("div", { class: "field" }, h("label", { for: "ed-off-dir", text: "Richtung" }), dirSel),
      h("label", { class: "check" }, asNew, " Als neue Kontur anlegen (Original bleibt)"),
      h("p", { class: "help", text: "Jede Kante wird parallel verschoben, Ecken bleiben spitz. Fasen und Radien werden nicht übernommen." }),
      h("div", { class: "edge-actions" }, button("ed-offset", "Versetzen", () => {
        const d = len("ed-off-d", "Abstand");
        if (d === null) return;
        if (!(d > 0)) return fail("Der Abstand muss größer als 0 sein.");
        const pts = offsetContourPoints(c0, dirSel.value === "out" ? d : -d);
        if (!pts) return fail("Versetzen nicht möglich: Der Abstand ist zu groß für diese Kontur, die Kontur würde sich überschneiden oder verschwinden.");
        let id = c0.id;
        editor.commit("Kontur versetzen", (p) => {
          if (asNew.checked) {
            const c = copyShape(c0);
            c.points = pts;
            c.edgeStatus = c.edgeStatus.map(() => "estimated");
            c.corners = undefined;
            p.shapes.push(c);
            id = c.id;
          } else {
            const c = p.shapes.find((s) => s.id === c0.id) as Contour;
            c.points = pts;
            c.edgeStatus = c.edgeStatus.map(() => "estimated");
            c.corners = undefined;
          }
        });
        editor.select(id);
      }, true))));
  }

  /* Ausrichten */
  const alignRef = h("select", { id: "ed-align-ref" });
  if (multi) alignRef.append(h("option", { value: "primary", text: "am zuletzt angeklickten Element" }));
  if (oc) alignRef.append(h("option", { value: "part", text: "am Teil (Außenkontur)" }));
  if (alignRef.options.length) {
    const prev = memo.get("ed-align-ref");
    if (prev && [...alignRef.options].some((o) => o.value === prev)) alignRef.value = prev;
    alignRef.addEventListener("change", () => memo.set("ed-align-ref", alignRef.value));
    const grid = h("div", { class: "align-grid" });
    for (const mode of Object.keys(ALIGN_LABEL) as AlignMode[]) {
      grid.append(button(`ed-align-${mode}`, ALIGN_LABEL[mode], () => {
        const p = editor.project;
        const refShape = alignRef.value === "part" ? outerContour(p) : (p.shapes.find((s) => s.id === editor.selection) ?? null);
        if (!refShape || !isMovable(refShape)) return fail("Kein Bezug zum Ausrichten gefunden.");
        const box = shapeBox(refShape);
        const targets = selIds.filter((id) => id !== refShape.id);
        if (!targets.length) return fail("Bitte mindestens ein weiteres Element auswählen (Strg-Taste + Klick).");
        editor.commit(`Ausrichten: ${ALIGN_LABEL[mode]}`, (q) => {
          for (const s of movables(q, targets)) {
            const d = alignDelta(s, box, mode);
            translateShape(s, d.x, d.y);
            if ("positionStatus" in s) s.positionStatus = "estimated";
          }
        });
      }));
    }
    sec.append(details("edit-align", "Ausrichten",
      h("div", { class: "field" }, h("label", { for: "ed-align-ref", text: "Bezug" }), alignRef),
      grid,
      h("p", { class: "help", text: "Bohrungen und Nuten werden mit ihrem Rand bzw. ihrer Mitte ausgerichtet. Die Lage ist danach „geschätzt“, bis du sie bestätigst." })));
  }

  /* Gruppieren */
  const groups = editor.project.groups ?? [];
  const inGroup = groups.filter((g) => g.members.some((m) => selIds.includes(m)));
  const gActions = h("div", { class: "edge-actions" });
  if (multi) gActions.append(button("ed-group", "Gruppieren", () => {
    editor.commit("Gruppieren", (p) => {
      p.groups = (p.groups ?? []).map((g) => ({ ...g, members: g.members.filter((m) => !selIds.includes(m)) })).filter((g) => g.members.length > 1);
      p.groups.push({ id: newId("grp"), members: [...selIds] });
    });
    editor.selectMany(selIds, editor.selection);
    env.toast(`${selIds.length} Elemente gruppiert. Ein Klick auf ein Element wählt jetzt die ganze Gruppe.`);
  }, true));
  if (inGroup.length) gActions.append(button("ed-ungroup", "Gruppe auflösen", () => {
    const gids = inGroup.map((g) => g.id);
    editor.commit("Gruppe auflösen", (p) => (p.groups = (p.groups ?? []).filter((g) => !gids.includes(g.id))));
  }));
  sec.append(h("div", { class: "edit-group-actions" },
    h("p", { class: "help", text: inGroup.length ? "Die Auswahl gehört zu einer Gruppe." : multi ? "Mehrere Elemente ausgewählt: Duplizieren, Spiegeln und Verschieben gelten für alle." : "Tipp: Mit gedrückter Strg-Taste weitere Elemente anklicken, um mehrere gemeinsam zu bearbeiten oder zu gruppieren." }),
    gActions));
  sec.append(err);
  return sec;
}

export function selectionSummary(env: EditEnv): HTMLElement {
  const ids = env.editor.selectedIds();
  const p = env.editor.project;
  const names = ids.map((id) => p.shapes.find((s) => s.id === id)).filter(Boolean).map((s) => (s!.kind === "hole" ? `Bohrung Ø ${formatLength(s!.diameter, env.getUnit())}` : s!.kind === "slot" ? "Nut/Langloch" : s!.kind === "contour" ? "Kontur" : s!.kind === "notch" ? "Offene Nut" : "Absatz"));
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return h("section", { class: "panel-section", id: "multi-summary" },
    h("h2", { text: `${ids.length} Elemente ausgewählt` }),
    h("ul", { class: "multi-list" }, ...[...counts].map(([n, c]) => h("li", { text: `${c} × ${n}` }))),
    h("p", { class: "help", text: "Strg-Taste + Klick fügt hinzu oder entfernt. Klick auf freie Fläche hebt die Auswahl auf." }));
}
