/** Bedienung der geometrischen Bedingungen in der Skizze: Leiste mit Auswahl und Liste, Zeichen an den Linien. */
import { CONSTRAINT_LABEL, CONSTRAINT_SIGN, NEEDS_VALUE, measureNow, possible, refGeo, solve, violated, type SkConstraint, type SkConstraintType, type SkRef } from "./constraints";
import { newId } from "../model";
import type { SketchShape } from "./model3d";

export interface ConState {
  sel: SkRef[];
  /** gerade gewähltes Maß, dessen Wert eingetippt wird */
  type: SkConstraintType | null;
  value: string;
  /** angetippte vorhandene Bedingung */
  edit: string | null;
  /** Vorschau der Skizze mit dem eingetippten Wert */
  trial: SketchShape[] | null;
  msg: string;
}
export interface ConHost {
  shapes: SketchShape[];
  list: SkConstraint[];
  num: (e: string) => number;
  state: ConState;
  /** Skizze und Bedingungen zusammen übernehmen */
  apply(label: string, list: SkConstraint[], shapes: SketchShape[]): void;
  /** Leiste und Skizze neu zeichnen */
  render(): void;
  /** nur Skizze neu zeichnen (Feld behält den Fokus) */
  redraw(): void;
}

const UNIT: Partial<Record<SkConstraintType, string>> = { length: "mm", distance: "mm", diameter: "mm", angle: "°" };
const de = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
function el<K extends keyof HTMLElementTagNameMap>(tag: K, a: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
export const refText = (shapes: SketchShape[], r: SkRef): string => {
  if (r.k === "origin") return "Nullpunkt";
  const s = shapes.find((x) => x.id === r.s);
  const what = { rect: "Rechteck", circle: "Kreis", poly: "Linie", text: "Text" }[s?.kind ?? "poly"];
  const nr = s ? shapes.filter((x) => x.kind === s.kind && !x.ref).indexOf(s) + 1 : 0;
  return r.k === "circle" ? `Kreis ${nr}` : r.k === "pt" ? (s?.kind === "circle" ? `Mitte Kreis ${nr}` : `Punkt ${r.i + 1} (${what} ${nr})`) : `${what} ${nr}, Seite ${r.i + 1}`;
};

/** neue Bedingung versuchen; liefert die Meldung, wenn sie nicht geht */
function tryAdd(o: ConHost, c: SkConstraint): string | null {
  const now = solve(o.shapes, o.list, o.num), next = [...o.list, c];
  const r = solve(o.shapes, next, o.num, c.refs[0]?.k === "origin" ? [] : [c.refs[0].s]);
  if (!r.ok) {
    const who = r.failed.filter((id) => id !== c.id).map((id) => o.list.find((x) => x.id === id)).filter((x): x is SkConstraint => !!x);
    return `„${CONSTRAINT_LABEL[c.type]}“ passt nicht zu den vorhandenen Bedingungen${who.length ? ` (${[...new Set(who.map((x) => CONSTRAINT_LABEL[x.type]))].slice(0, 3).join(", ")})` : ""}. Es wurde nichts geändert.`;
  }
  if (r.redundant > now.redundant) return `„${CONSTRAINT_LABEL[c.type]}“ ergibt sich schon aus den anderen Bedingungen.`;
  o.state.sel = []; o.state.type = null; o.state.value = ""; o.state.trial = null; o.state.msg = "";
  o.apply(`Bedingung ${CONSTRAINT_LABEL[c.type]}${c.value ? ` = ${c.value}` : ""}`, next, r.shapes);
  return null;
}
function valueField(o: ConHost, id: string, value: string, label: string, unit: string, build: (v: string) => SkConstraint[], done: (v: string) => void): HTMLElement {
  const inp = el("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", value, placeholder: "fehlt", "aria-label": `${label} in ${unit}` });
  // Vorschau in der Skizze beim Tippen, übernommen wird mit Enter bzw. OK
  inp.addEventListener("input", () => {
    if (id === "w3-con-val") o.state.value = inp.value;
    const v = o.num(inp.value);
    const r = v > 0 ? solve(o.shapes, build(inp.value.trim()), o.num) : null;
    o.state.trial = r?.ok ? r.shapes : null;
    inp.classList.toggle("is-bad", !r?.ok);
    o.redraw();
  });
  inp.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); done(inp.value.trim()); }
    else if (e.key === "Escape") { o.state.type = null; o.state.trial = null; o.state.edit = null; o.render(); }
  });
  return el("label", { class: "w3-dimf" }, el("span", { text: label }), inp, el("span", { class: "w3-dimu", text: unit }));
}

/** Zweite Zeile der Skizzenleiste, solange „Bedingungen“ gewählt ist. */
export function conBar(o: ConHost): HTMLElement {
  const st = o.state, bar = el("div", { class: "w3-dimbar w3-conbar", id: "w3-conbar", role: "group", "aria-label": "Bedingungen" });
  const res = solve(o.shapes, o.list, o.num);
  bar.append(el("span", { class: `w3-con-dof${res.dof === 0 && res.ok ? " is-full" : ""}`, id: "w3-con-dof", text: !res.ok ? "Bedingungen widersprechen sich" : res.dof === 0 ? "Skizze ist voll bestimmt" : `noch ${res.dof} ${res.dof === 1 ? "Maß" : "Maße"} frei` }));
  if (st.sel.length) {
    const can = possible(st.sel);
    bar.append(el("span", { class: "w3-dimbar-t", id: "w3-con-sel", text: st.sel.map((r) => refText(o.shapes, r)).join(" + ") }));
    for (const t of can) {
      const b = el("button", { type: "button", id: `w3-con-${t}`, class: st.type === t ? "is-on" : "", "aria-pressed": String(st.type === t) }, el("b", { text: CONSTRAINT_SIGN[t] }), ` ${CONSTRAINT_LABEL[t]}`);
      b.addEventListener("click", () => {
        if (NEEDS_VALUE.has(t)) { st.type = t; st.value = de(measureNow(o.shapes, t, st.sel, o.num)); st.msg = ""; o.render(); setTimeout(() => { const i = document.getElementById("w3-con-val") as HTMLInputElement | null; i?.focus(); i?.select(); }, 0); return; }
        const g = refGeo(o.shapes, st.sel[0], o.num).pts[0];
        st.msg = tryAdd(o, { id: newId("c"), type: t, refs: [...st.sel], ...(t === "fix" ? { at: [g.u, g.v] as [number, number] } : {}) }) ?? "";
        if (st.msg) o.render();
      });
      bar.append(b);
    }
    if (st.sel.length === 2 && !can.length) bar.append(el("span", { class: "w3-con-msg", text: "Für diese zwei Teile gibt es keine gemeinsame Bedingung." }));
    if (st.type && can.includes(st.type)) {
      const t = st.type, mk = (v: string): SkConstraint => ({ id: "neu", type: t, refs: [...st.sel], value: v });
      const go = (v: string) => { const n = o.num(v); st.msg = n > 0 ? tryAdd(o, { ...mk(v), id: newId("c") }) ?? "" : "Bitte einen Wert größer als 0 eintragen."; st.trial = null; if (st.msg) o.render(); };
      const ok = el("button", { type: "button", class: "btn-create", id: "w3-con-ok", text: "Setzen" });
      ok.addEventListener("click", () => go((document.getElementById("w3-con-val") as HTMLInputElement).value.trim()));
      bar.append(valueField(o, "w3-con-val", st.value, CONSTRAINT_LABEL[t], UNIT[t]!, (v) => [...o.list, mk(v)], go), ok);
    }
    const no = el("button", { type: "button", id: "w3-con-clear", text: "Auswahl aufheben" });
    no.addEventListener("click", () => { st.sel = []; st.type = null; st.trial = null; st.msg = ""; o.render(); });
    bar.append(no);
  } else bar.append(el("span", { class: "w3-con-hint", text: "Linie, Eckpunkt, Kreis oder Nullpunkt antippen – für Parallel, Gleich, Abstand usw. ein zweites Teil dazu." }));
  if (st.msg) bar.append(el("span", { class: "w3-con-msg", id: "w3-con-msg", role: "status", text: st.msg }));
  if (o.list.length) {
    const bad = new Set(violated(o.shapes, o.list, o.num));
    const box = el("div", { class: "w3-con-list", id: "w3-con-list" });
    for (const c of o.list) {
      const chip = el("span", { class: `w3-con-chip${st.edit === c.id ? " is-on" : ""}${bad.has(c.id) ? " is-bad" : ""}`, title: c.refs.map((r) => refText(o.shapes, r)).join(" + ") });
      const name = el("button", { type: "button", class: "w3-con-name", "data-con": c.id, text: `${CONSTRAINT_SIGN[c.type]} ${CONSTRAINT_LABEL[c.type]}${c.value !== undefined ? ` ${c.value}${c.type === "angle" ? "°" : ""}` : ""}` });
      name.addEventListener("click", () => { st.edit = st.edit === c.id ? null : c.id; st.trial = null; o.render(); });
      chip.append(name);
      if (st.edit === c.id && c.value !== undefined) {
        const repl = (v: string) => o.list.map((x) => (x.id === c.id ? { ...x, value: v } : x));
        chip.append(valueField(o, "w3-con-edit", c.value, "neu", UNIT[c.type]!, repl, (v) => {
          const r = o.num(v) > 0 ? solve(o.shapes, repl(v), o.num) : null;
          st.trial = null;
          if (!r?.ok) { st.msg = r ? "Dieser Wert passt nicht zu den anderen Bedingungen." : "Bitte einen Wert größer als 0 eintragen."; o.render(); return; }
          st.edit = null; st.msg = "";
          o.apply(`${CONSTRAINT_LABEL[c.type]} = ${v}`, repl(v), r.shapes);
        }));
      }
      const x = el("button", { type: "button", class: "w3-x", title: "Bedingung lösen", "aria-label": `${CONSTRAINT_LABEL[c.type]} lösen`, text: "×" });
      x.addEventListener("click", () => { st.edit = null; st.trial = null; st.msg = ""; o.apply(`Bedingung ${CONSTRAINT_LABEL[c.type]} lösen`, o.list.filter((q) => q.id !== c.id), o.shapes); });
      chip.append(x);
      box.append(chip);
    }
    bar.append(box);
  }
  return bar;
}

/** Zeichen der Bedingungen und die aktuelle Auswahl in der Skizze (Bildschirmpixel). */
export function conBadges(parent: Element, o: { shapes: SketchShape[]; list: SkConstraint[]; num: (e: string) => number; state: ConState | null }, map: (p: { u: number; v: number }) => { x: number; y: number }, onPick: (id: string) => void): void {
  const NS = "http://www.w3.org/2000/svg", kids: Element[] = [];
  const mk = (tag: string, a: Record<string, string | number>, text?: string) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text !== undefined) e.textContent = text; return e; };
  const mark = (r: SkRef, cls: string) => {
    const g = refGeo(o.shapes, r, o.num), p = g.pts.map(map);
    if (g.pts.some((q) => !Number.isFinite(q.u + q.v))) return;
    if (r.k === "edge") kids.push(mk("line", { x1: p[0].x, y1: p[0].y, x2: p[1].x, y2: p[1].y, class: cls }));
    else if (r.k === "circle") { const e = map({ u: g.pts[0].u + g.d! / 2, v: g.pts[0].v }); kids.push(mk("circle", { cx: p[0].x, cy: p[0].y, r: Math.hypot(e.x - p[0].x, e.y - p[0].y), class: cls })); }
    else kids.push(mk("circle", { cx: p[0].x, cy: p[0].y, r: 6, class: `${cls} is-pt` }));
  };
  const on = o.list.find((c) => c.id === o.state?.edit);
  on?.refs.forEach((r) => mark(r, "w3-con-hl"));
  o.state?.sel.forEach((r) => mark(r, "w3-con-pick"));
  const bad = new Set(violated(o.shapes, o.list, o.num)), at = new Map<string, number>();
  for (const c of o.list) for (const r of c.type === "distance" || c.refs.some((q) => q.k === "origin") ? [c.refs.find((q) => q.k !== "origin")!] : c.refs) {
    const g = refGeo(o.shapes, r, o.num);
    if (g.pts.some((q) => !Number.isFinite(q.u + q.v))) continue;
    let p: { x: number; y: number }, n = { x: 0, y: -1 };
    if (r.k === "edge") { const a = map(g.pts[0]), b = map(g.pts[1]), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; }
    else p = r.k === "circle" ? map({ u: g.pts[0].u, v: g.pts[0].v + g.d! / 2 }) : map(g.pts[0]);
    const text = `${CONSTRAINT_SIGN[c.type]}${c.value !== undefined ? ` ${c.value}${c.type === "angle" ? "°" : ""}` : ""}`;
    // mehrere Zeichen an derselben Stelle nebeneinander
    const key = `${Math.round(p.x)}|${Math.round(p.y)}`, off = at.get(key) ?? 0, w = Math.max(20, 9 + text.length * 7);
    at.set(key, off + w + 3);
    const x = p.x + n.x * 16 + (r.k === "edge" ? off : off + 12), y = p.y + n.y * 16;
    const b = mk("g", { class: `w3-con-badge${bad.has(c.id) ? " is-bad" : ""}${o.state?.edit === c.id ? " is-on" : ""}`, "data-con": c.id });
    b.append(mk("rect", { x: x - 10, y: y - 10, width: w, height: 20, rx: 5 }), mk("text", { x: x - 10 + w / 2, y: y + 4.5, "text-anchor": "middle" }, text));
    const t = mk("title", {}, `${CONSTRAINT_LABEL[c.type]}: ${c.refs.map((q) => refText(o.shapes, q)).join(" + ")}`);
    b.append(t);
    b.addEventListener("pointerdown", (e) => { e.stopPropagation(); onPick(c.id); });
    kids.push(b);
  }
  parent.replaceChildren(...kids);
}
