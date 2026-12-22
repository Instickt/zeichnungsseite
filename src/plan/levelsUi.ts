/**
 * Bedienung der Ebenen: Ebenen-Stapel neben der Zeichnung, Abschnitt in der rechten Leiste
 * mit Erklärung (bewegte Bilder), Dialog „Ebene hinzufügen“.
 */
import { helpSwitch } from "../guide";
import type { PlanEditor } from "./editor";
import { area, offers } from "./areas";
import { LEVEL_STEPS, helpAddLevel } from "./levelHelp";
import { activeLevel, addLevel, formatHeight, groundLevel, hasLevels, levelsOf, nextLevelName, onLevel, removeLevel } from "./levels";
import type { PlanPage, PlanProject } from "./model";
import { parsePlanLength } from "./units";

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
const NS = "http://www.w3.org/2000/svg";
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export interface LevelsUiEnv {
  host: HTMLElement;
  editor: PlanEditor;
  toast: (t: string, kind?: "info" | "error") => void;
  switchLevel: (id: string) => void;
  /** eigenen Grundriss für die aktuelle Ebene laden */
  pickLevelPlan: () => void;
  /** Maßstab des eigenen Grundrisses der aktuellen Ebene festlegen */
  startCalibrate: () => void;
  /** rechte Leiste neu aufbauen */
  refresh: () => void;
}

const active = (p: PlanProject) => p.pages.find((x) => x.id === p.activePageId)!;
const parseHeight = (t: string) => parsePlanLength(t, "m");
const fmtM = (mm: number) => (mm / 1000).toLocaleString("de-DE", { maximumFractionDigits: 3, useGrouping: false });

/** Welcher Schritt der Anleitung ist gerade dran? */
export function levelStep(page: PlanPage): string {
  if (!page.calibration) return "plan";
  if (!page.elements.some((e) => e.type === "pipe" || e.type === "duct")) return "draw";
  if (!hasLevels(page)) return "add";
  if (!page.elements.some((e) => (e.type === "pipe" || e.type === "duct") && e.join)) return "continue";
  if (!page.elements.some((e) => (e.type === "pipe" || e.type === "duct") && e.bundle)) return "later";
  return "bom";
}

export function setupLevelsUi(env: LevelsUiEnv) {
  const { editor } = env;
  /* ---------- Ebenen-Stapel neben der Zeichnung ---------- */
  const stack = h("div", { class: "pl-stack", id: "pl-stack", role: "navigation", "aria-label": "Ebenen-Stapel" });
  stack.addEventListener("pointerdown", (e) => e.stopPropagation());
  stack.addEventListener("click", (e) => {
    const t = (e.target as Element).closest("[data-level], #pl-stack-add");
    if (!t) return;
    if (t.id === "pl-stack-add") openAdd();
    else env.switchLevel((t as SVGGElement).dataset.level!);
  });
  env.host.append(stack);

  function renderStack(): void {
    const page = editor.page;
    stack.hidden = page.kind === "photo";
    if (stack.hidden) return;
    const ls = levelsOf(page);
    const act = activeLevel(page);
    const W = 172, PW = 54, SK = 10, PH = 12;
    // senkrechte Abstände im Verhältnis zur Höhe (mit Mindest- und Höchstabstand)
    const ys: number[] = [];
    let y = 0;
    ls.forEach((l, i) => {
      if (i > 0) y += Math.max(24, Math.min(44, ((l.height - ls[i - 1].height) / 1000) * 14));
      ys.push(y);
    });
    const top = 30, H = top + y + PH + 10;
    const sv = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
    const Y = (v: number) => H - 8 - PH - v; // von unten nach oben
    // Ebene hinzufügen (oben, ausgegraut)
    const add = s("g", { id: "pl-stack-add", class: "pl-stack-add", tabindex: 0, role: "button", "aria-label": "Ebene hinzufügen" });
    const ay = Y(y) - top + 6;
    add.append(s("rect", { x: 0, y: ay - 5, width: W, height: PH + 10, fill: "transparent" }));
    add.append(s("polygon", { points: `${6 + SK},${ay} ${6 + SK + PW},${ay} ${6 + PW},${ay + PH} 6,${ay + PH}`, fill: "#ffffff", "fill-opacity": 0.06, stroke: "#8a939e", "stroke-width": 1.2, "stroke-dasharray": "4 3" }));
    const at = s("text", { x: 6 + SK + PW + 7, y: ay + 10, class: "pl-stack-addtext" });
    at.textContent = "Ebene hinzufügen";
    add.append(at);
    const plus = s("text", { x: 6 + SK / 2 + PW / 2, y: ay + 11, "text-anchor": "middle", class: "pl-stack-plus" });
    plus.textContent = "+";
    add.append(plus);
    sv.append(add);
    // Verbindungslinie
    sv.append(s("line", { x1: 6 + SK / 2 + PW / 2, y1: Y(y) + PH / 2, x2: 6 + SK / 2 + PW / 2, y2: Y(0) + PH / 2, stroke: "#c3c8cf", "stroke-width": 1, "stroke-dasharray": "2 3" }));
    ls.forEach((l, i) => {
      const yy = Y(ys[i]);
      const on = l.id === act.id;
      const n = page.elements.filter((e) => onLevel(page, e, l.id)).length;
      const g = s("g", { class: "pl-stack-level" + (on ? " active" : ""), "data-level": l.id, id: `pl-stack-level-${i}`, tabindex: 0, role: "button", "aria-label": `${l.name} öffnen`, "aria-pressed": String(on) });
      g.append(s("rect", { x: 0, y: yy - 7, width: W, height: PH + 14, fill: "transparent" }));
      g.append(s("polygon", { points: `${6 + SK},${yy} ${6 + SK + PW},${yy} ${6 + PW},${yy + PH} 6,${yy + PH}`, fill: l.color, "fill-opacity": on ? 0.55 : 0.18, stroke: on ? "#f57c00" : l.color, "stroke-width": on ? 2 : 1 }));
      const t1 = s("text", { x: 6 + SK + PW + 7, y: yy + 5, class: "pl-stack-name" });
      t1.textContent = l.name;
      const t2 = s("text", { x: 6 + SK + PW + 7, y: yy + 16, class: "pl-stack-h" });
      t2.textContent = `${formatHeight(l.height)}${n ? ` · ${n} Teile` : ""}`;
      g.append(t1, t2);
      sv.append(g);
    });
    stack.replaceChildren(sv);
  }

  /* ---------- Dialog „Ebene hinzufügen“ ---------- */
  const dlg = h("dialog", { id: "pl-level-dlg", class: "small-dialog pl-level-dlg", "aria-label": "Ebene hinzufügen" });
  document.body.append(dlg);
  function openAdd(): void {
    const page = editor.page;
    if (page.kind === "photo") return env.toast("Ebenen gibt es nur auf Plan-Blättern, nicht auf Fotos.", "error");
    if (!page.calibration) return env.toast("Bitte zuerst den Maßstab festlegen. Ohne Maßstab gibt es keine Längen und Höhen.", "error");
    const name = h("input", { id: "pl-level-new-name", type: "text", autocomplete: "off", placeholder: nextLevelName(page) }) as HTMLInputElement;
    const hei = h("input", { id: "pl-level-new-height", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 2,50" }) as HTMLInputElement;
    const err = h("div", { class: "field-error", role: "alert", id: "pl-level-new-err" });
    const ok = h("button", { type: "button", id: "pl-level-new-ok", class: "primary", text: "Ebene anlegen" });
    const cancel = h("button", { type: "button", id: "pl-level-new-cancel", text: "Abbrechen" });
    const anim = h("div", { class: "pl-help-figure" });
    anim.innerHTML = helpAddLevel();
    const apply = () => {
      const r = parseHeight(hei.value);
      if (!hei.value.trim()) return void (err.textContent = "Bitte die Höhe der Ebene über dem Fußboden eingeben.");
      if (!r.ok) return void (err.textContent = r.error);
      if (levelsOf(editor.page).some((l) => Math.abs(l.height - r.mm) < 0.5)) return void (err.textContent = "Auf dieser Höhe gibt es schon eine Ebene.");
      let created = "";
      editor.commit("Ebene hinzufügen", (p) => { const res = addLevel(active(p), r.mm, name.value); if ("level" in res) created = `${res.level.name} (${formatHeight(res.level.height)})`; });
      dlg.close();
      editor.select(null);
      env.toast(`${created} angelegt. Du zeichnest jetzt auf dieser Ebene. Enden von Leitungen anderer Ebenen leuchten – dort antippen und weiterzeichnen.`);
    };
    for (const el of [name, hei]) el.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
    ok.addEventListener("click", apply);
    cancel.addEventListener("click", () => dlg.close());
    dlg.replaceChildren(
      h("h2", { text: "Ebene hinzufügen" }),
      anim,
      h("p", { class: "help", text: "Eine Ebene ist eine Einbauhöhe (kein Stockwerk), z. B. die Höhe, in der Leitungen unter der Decke laufen. Die neue Ebene liegt leicht farbig über dem Grundriss; Leitungen der anderen Ebenen siehst du nur noch blass." }),
      h("div", { class: "field" }, h("label", { for: "pl-level-new-height", text: "Höhe über Fußboden in m" }), hei),
      h("div", { class: "field" }, h("label", { for: "pl-level-new-name", text: "Name (frei wählbar)" }), name),
      err,
      h("div", { class: "edge-actions" }, ok, cancel));
    dlg.showModal();
    setTimeout(() => hei.focus(), 0);
  }

  /* ---------- Abschnitt in der rechten Leiste ---------- */
  let guideCache: { key: string; el: HTMLElement } | null = null;
  let guideOpen = true;
  function guide(page: PlanPage): HTMLElement {
    const cur = levelStep(page);
    guideOpen = true; // ein-/ausklappen jetzt für die ganze rechte Leiste (Knopf oben)
    const steps = LEVEL_STEPS.filter((s) => s.id !== "fittings" || offers(["lueftung"], area())), key = `${cur}|${guideOpen}|${steps.length}`;
    if (guideCache?.key === key) return guideCache.el;
    const idx = steps.findIndex((st) => st.id === cur);
    const det = h("section", { class: "panel-section pl-guide", id: "pl-level-guide" });
    const toggle = h("button", { type: "button", class: "pl-guide-toggle", id: "pl-guide-toggle", "aria-expanded": String(guideOpen), text: guideOpen ? "einklappen" : "aufklappen" });
    toggle.addEventListener("click", () => { guideOpen = !guideOpen; guideCache = null; env.refresh(); });
    det.append(h("div", { class: "pl-guide-head" }, h("h2", { text: "Schritt für Schritt" }), h("div", { class: "pl-guide-tools" }, helpSwitch("pl-level-guide-help"))));
    if (!guideOpen) { guideCache = { key, el: det }; return det; }
    const ol = h("ol", { class: "pl-guide-steps" });
    steps.forEach((st, i) => {
      const state = i < idx ? "done" : i === idx ? "now" : "next";
      const li = h("li", { class: `pl-guide-step ${state}`, "data-step": st.id });
      const d = h("details") as HTMLDetailsElement;
      d.open = state === "now";
      d.append(h("summary", {}, h("span", { class: "pl-guide-mark", text: state === "done" ? "✓" : String(i + 1) }), h("span", { text: st.title })));
      const svg = st.svg();
      if (svg) { const f = h("div", { class: "pl-help-figure" }); f.innerHTML = svg; d.append(f); }
      d.append(h("p", { class: "pl-guide-text", text: st.text }),
        h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), st.why),
        h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), st.important));
      li.append(d);
      ol.append(li);
    });
    det.append(ol);
    guideCache = { key, el: det };
    return det;
  }

  function section(): HTMLElement {
    const page = editor.page;
    const sec = h("section", { class: "panel-section pl-levels-section", id: "pl-levels" });
    sec.append(h("h2", { text: "Ebenen (Einbauhöhen)" }));
    if (page.kind === "photo") {
      sec.append(h("p", { class: "help", text: "Ebenen gibt es auf Plan-Blättern. Auf Foto-Blättern wird direkt auf dem Foto gezeichnet." }));
      return sec;
    }
    const ls = levelsOf(page);
    const act = activeLevel(page);
    const list = h("div", { class: "pl-level-list" });
    [...ls].reverse().forEach((l) => {
      const i = ls.indexOf(l);
      const n = page.elements.filter((e) => onLevel(page, e, l.id)).length;
      const b = h("button", { type: "button", class: "pl-level" + (l.id === act.id ? " active" : ""), id: `pl-level-${i}`, "aria-pressed": String(l.id === act.id), title: `${l.name} öffnen` },
        h("span", { class: "pl-level-swatch", style: `background:${l.color}` }),
        h("span", { class: "pl-level-name", text: l.name }),
        h("span", { class: "pl-level-h", text: `${formatHeight(l.height)}${n ? ` · ${n}` : ""}` }));
      b.addEventListener("click", () => env.switchLevel(l.id));
      list.append(b);
    });
    const add = h("button", { type: "button", id: "pl-level-add", class: "primary pl-level-add", text: "+ Ebene hinzufügen" });
    add.addEventListener("click", openAdd);
    sec.append(
      h("p", { class: "help", text: hasLevels(page) ? `Du zeichnest auf ${act.name} (${formatHeight(act.height)}). Klick auf eine Ebene – hier oder im Stapel neben der Zeichnung – springt dorthin.` : "Eine Ebene ist eine Einbauhöhe. Brauchst du Leitungen in einer anderen Höhe (z. B. unter der Decke), füge eine Ebene hinzu und zeichne dort weiter." }),
      list, h("div", { class: "edge-actions" }, add));
    if (hasLevels(page)) {
      const name = h("input", { id: "pl-level-name", type: "text", autocomplete: "off" }) as HTMLInputElement;
      name.value = act.name;
      name.addEventListener("change", () => {
        const v = name.value.trim();
        if (v && v !== act.name) editor.commit("Ebene umbenennen", (p) => { const l = levelsOf(active(p)).find((x) => x.id === act.id); if (l) l.name = v; });
      });
      const hei = h("input", { id: "pl-level-height", type: "text", inputmode: "decimal", autocomplete: "off" }) as HTMLInputElement;
      hei.value = fmtM(act.height);
      const err = h("div", { class: "field-error", role: "alert" });
      hei.addEventListener("change", () => {
        const r = parseHeight(hei.value);
        if (!r.ok) return void (err.textContent = r.error);
        if (ls.some((l) => l.id !== act.id && Math.abs(l.height - r.mm) < 0.5)) return void (err.textContent = "Auf dieser Höhe gibt es schon eine Ebene.");
        if (Math.abs(r.mm - act.height) < 0.01) return;
        editor.commit("Höhe der Ebene ändern", (p) => { const l = levelsOf(active(p)).find((x) => x.id === act.id); if (l) l.height = r.mm; });
      });
      sec.append(
        h("div", { class: "pl-level-edit" },
          h("div", { class: "field" }, h("label", { for: "pl-level-name", text: "Name der Ebene" }), name),
          h("div", { class: "field" }, h("label", { for: "pl-level-height", text: "Höhe über Fußboden in m" }), hei), err));
      if (act.id !== groundLevel(page).id) {
        // eigener Grundriss dieser Ebene
        const own = act.background;
        const box = h("div", { class: "pl-level-plan" }, h("strong", { text: "Grundriss dieser Ebene" }));
        if (own) {
          box.append(h("p", { class: "pl-file", text: own.name }));
          box.append(h("p", { class: act.mmPerPx ? "pl-ok" : "pl-warn", id: "pl-level-scale-state", text: act.mmPerPx ? "Maßstab festgelegt." : "Maßstab fehlt: bitte an einem bekannten Maß festlegen." }));
          const cal = h("button", { type: "button", id: "pl-level-cal", class: act.mmPerPx ? "" : "primary", text: act.mmPerPx ? "Maßstab neu festlegen" : "Maßstab festlegen" });
          cal.addEventListener("click", env.startCalibrate);
          const lock = h("input", { type: "checkbox", id: "pl-level-bg-lock" }) as HTMLInputElement;
          lock.checked = own.locked;
          lock.addEventListener("change", () => editor.commit(lock.checked ? "Grundriss sperren" : "Grundriss zum Ausrichten freigeben", (p) => { const l = levelsOf(active(p)).find((x) => x.id === act.id); if (l?.background) l.background.locked = lock.checked; }));
          const op = h("input", { type: "range", id: "pl-level-bg-opacity", min: "0.2", max: "1", step: "0.1", value: String(own.opacity) }) as HTMLInputElement;
          op.addEventListener("change", () => editor.commit("Deckkraft ändern", (p) => { const l = levelsOf(active(p)).find((x) => x.id === act.id); if (l?.background) l.background.opacity = parseFloat(op.value); }));
          const rm = h("button", { type: "button", id: "pl-level-bg-remove", class: "danger", text: "Eigenen Grundriss entfernen" });
          rm.addEventListener("click", () => editor.commit("Grundriss der Ebene entfernen", (p) => { const l = levelsOf(active(p)).find((x) => x.id === act.id); if (l) { l.background = null; l.mmPerPx = null; } }));
          const rep = h("button", { type: "button", id: "pl-level-bg-load", text: "Anderen Grundriss laden" });
          rep.addEventListener("click", env.pickLevelPlan);
          box.append(h("div", { class: "edge-actions" }, cal, rep),
            h("label", { class: "toggle" }, lock, " gesperrt (zum Ausrichten an Ebene 1 Haken entfernen und Bild ziehen)"),
            h("div", { class: "field" }, h("label", { for: "pl-level-bg-opacity", text: "Deckkraft" }), op),
            h("div", { class: "edge-actions" }, rm));
        } else {
          const load = h("button", { type: "button", id: "pl-level-bg-load", text: "Eigenen Grundriss laden" });
          load.addEventListener("click", env.pickLevelPlan);
          box.append(h("p", { class: "help", text: "Ohne eigenen Grundriss siehst du hier den Grundriss von Ebene 1. Brauchst du einen anderen (z. B. aus dem Stockwerk darüber), lade ihn hier und lege seinen Maßstab fest – wie gewohnt." }), h("div", { class: "edge-actions" }, load));
        }
        const del = h("button", { type: "button", id: "pl-level-del", class: "danger", text: "Ebene löschen" });
        del.addEventListener("click", () => {
          const n = page.elements.filter((e) => onLevel(page, e, act.id)).length;
          if (n && !confirm(`„${act.name}“ mit ${n} Teilen löschen? (Rückgängig ist möglich.)`)) return;
          editor.commit("Ebene löschen", (p) => { removeLevel(active(p), act.id); });
        });
        sec.append(box, h("div", { class: "edge-actions" }, del));
      }
    }
    return sec;
  }
  /** eigene Erklärung in der rechten Leiste (alle Schritte, aktueller Schritt aufgeklappt) */
  function guideSection(): HTMLElement {
    return guide(editor.page);
  }

  return { renderStack, section, guideSection, openAdd };
}
