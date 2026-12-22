/**
 * Drehen von Teilen: Ringe zum Anfassen (der Ring folgt der Maus 1 : 1), immer nur um eine Achse, mit Einrasten und
 * genauer Winkel-Eingabe. Hängt das Teil an einem Scharnier, gibt es nur den Ring um diese Achse.
 */
import { Pop, button, field, h, numOf, select, type App } from "./app";
import { moved, type Motion } from "./motion";
import { unitCenter, unitsOf } from "./solver";
import { fmt, type Pose, type V3 } from "./vec";
import type { RotAxis } from "./viewer";

const XYZ: RotAxis[] = [
  { d: [1, 0, 0], color: "#ff5252", label: "X" },
  { d: [0, 1, 0], color: "#4cd964", label: "Y" },
  { d: [0, 0, 1], color: "#4a9dff", label: "Z" },
];
const DEG = 180 / Math.PI;

export function setupRotate(app: App, isOn: () => boolean, leave: () => void) {
  let snap = 5, axis = 2, part: string | null = null, axes: RotAxis[] = [], center: V3 = [0, 0, 0];
  let base: Map<string, Pose> | null = null, near: Map<string, Pose> | null = null, commit: (() => void) | null = null;
  let angle = 0, good = 0, key = "";
  const pop = new Pop(app.host, "asm-rot-pop", () => { cancel(); if (isOn()) leave(); });
  const poses = () => new Map(app.doc.parts.map((p) => [p.id, p.pose]));

  /** warum sich ein Teil nicht drehen lässt (null = geht) */
  function blocked(id: string): string | null {
    const p = app.part(id);
    if (!p) return "Teil nicht gefunden.";
    if (p.fixed) return `„${p.name}“ ist fixiert und bleibt stehen. Zum Drehen rechts „Fixiert“ ausschalten.`;
    const u = unitsOf(app.ctx()).find((x) => x.some((y) => y.id === id))!;
    if (u.some((x) => x.fixed)) return `„${p.name}“ ist gesperrt oder hängt starr an einem festen Teil.`;
    if (app.dof(id)?.rot === 0) return `„${p.name}“ lässt sich nicht drehen – die Abhängigkeiten halten es fest. Zum Drehen eine davon löschen oder unterdrücken.`;
    return null;
  }
  function setup(id: string): boolean {
    if (blocked(id)) return false;
    const f = app.dof(id), ctx = app.ctx();
    part = id;
    center = unitCenter(ctx, unitsOf(ctx).find((u) => u.some((p) => p.id === id))!);
    if (f?.rot === 1 && f.axis) { axes = [{ d: f.axis.d, color: "#ffd166", label: "Achse" }]; center = f.axis.p; axis = 0; }
    else { axes = XYZ; if (axis > 2) axis = 2; }
    app.viewer.showRotate({ part: id, c: center, axes });
    return true;
  }
  const motion = (): Motion => ({ kind: "turn", p: center, d: axes[axis].d });
  /** Winkel zeigen (Vorschau am Teil); true = möglich */
  function preview(deg: number): boolean {
    if (!part) return false;
    if (!base) { base = poses(); near = base; commit = app.begin(); good = 0; }
    angle = deg;
    const r = moved(app.ctx(), app.cons(), part, base, motion(), deg / DEG, near!);
    if (r) { near = r; good = deg; app.setPoses(r); }
    app.viewer.showAngle(axis, (r ? deg : good) / DEG, r ? `${axes[axis].label} ${deg > 0 ? "+" : ""}${fmt(deg, 1)}°` : `Anschlag bei ${fmt(good, 1)}°`, !r);
    return !!r;
  }
  function finish(): void {
    const c = commit;
    base = near = commit = null; angle = 0;
    if (c && good) c();
    good = 0; key = "";
    sync();
  }
  function cancel(): void {
    if (base) app.setPoses(base);
    base = near = commit = null; angle = good = 0; key = "";
  }
  /** Ringe und Fenster an die Auswahl anpassen */
  function sync(): void {
    if (app.viewer.rotating || base) return;
    if (!isOn()) { part = null; key = ""; app.viewer.showRotate(null); pop.close(); return; }
    const id = app.selected, why = id ? blocked(id) : null;
    if (id && !why) setup(id); else { part = null; app.viewer.showRotate(null); }
    const k = `${id}|${why}|${axes.length}|${axis}|${snap}`;
    if (k !== key || !pop.open) { const fresh = !key.startsWith(`${id}|`); key = k; draw(id, why); if (fresh && id && !why) app.uncover([id]); }
  }
  function draw(id: string | null, why: string | null): void {
    pop.show(id ? `Drehen: ${app.part(id)?.name ?? ""}` : "Drehen");
    if (!id || why) { pop.body.replaceChildren(h("p", { class: id ? "asm-pop-warn" : "asm-pop-note", text: why ?? "Teil antippen, das sich drehen soll." })); return; }
    const seg = h("div", { class: "asm-seg asm-rot-axes", role: "group", "aria-label": "Drehachse" });
    axes.forEach((a, i) => { const b = button(axes.length > 1 ? `um ${a.label}` : "um die freie Achse", () => { cancel(); axis = i; sync(); }, { "aria-pressed": String(i === axis), "data-axis": String(i) }); b.style.setProperty("--c", a.color); seg.append(b); });
    const inp = h("input", { type: "text", id: "asm-rot-angle", inputmode: "decimal", value: "0", "aria-label": "Winkel in Grad", autocomplete: "off" });
    const read = () => { const v = numOf(inp.value); return Number.isFinite(v) ? v : null; };
    const msg = h("p", { class: "asm-pop-warn", id: "asm-rot-msg", hidden: "" });
    let done = false; // nach dem Übernehmen meldet das Feld beim Verlassen noch einmal „geändert“
    const show = () => { if (done) return; const v = read(); const ok = v === null || preview(v); msg.hidden = ok; msg.textContent = ok ? "" : `So weit geht es nicht – die Abhängigkeiten lassen nur etwa ${fmt(good, 1)}° zu.`; };
    const apply = () => { const v = read(); if (v !== null && v !== 0 && preview(v)) { done = true; finish(); app.toast(`Um ${fmt(v, 1)}° gedreht.`); } else if (v === 0) cancel(); };
    inp.addEventListener("beforeinput", () => { done = false; });
    inp.addEventListener("input", show);
    inp.addEventListener("change", show);
    inp.addEventListener("focus", () => inp.select());
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } if (e.key === "Escape") { e.stopPropagation(); cancel(); inp.value = "0"; inp.blur(); sync(); } });
    const quick = h("div", { class: "asm-pop-row" });
    for (const d of [-90, -45, 45, 90]) quick.append(button(`${d > 0 ? "+" : "−"}${Math.abs(d)}°`, () => { cancel(); if (preview(d)) finish(); else { cancel(); sync(); app.toast("Das lassen die Abhängigkeiten nicht zu.", true); } }, { "data-turn": String(d) }));
    pop.body.replaceChildren(...(axes.length > 1 ? [seg] : []),
      h("div", { class: "asm-pop-row" }, field("Winkel", inp, "°"), button("Drehen", apply, { class: "primary", id: "asm-rot-ok" })), msg, quick,
      field("Einrasten", select("asm-rot-snap", [["0", "aus"], ["1", "alle 1°"], ["5", "alle 5°"], ["15", "alle 15°"], ["45", "alle 45°"], ["90", "alle 90°"]], String(snap), (v) => { snap = Number(v); })),
      h("p", { class: "asm-pop-note", text: axes.length > 1 ? "Am farbigen Ring ziehen: Das Teil folgt genau der Maus. Umschalt-Taste = ohne Einrasten." : "Dieses Teil hängt an einer Achse und dreht nur darum. Am gelben Ring ziehen." }));
  }
  app.viewer.onRotatePick = (id) => {
    const why = blocked(id);
    if (why) { app.toast(why, true); return false; }
    if (app.selected !== id) app.select(id);
    return setup(id);
  };
  app.viewer.onRotateStart = (i) => { cancel(); axis = i; };
  app.viewer.onRotate = (_i, rad, fine) => {
    const deg = rad * DEG, s = fine || !snap ? 0.1 : snap, d = Math.round(Math.round(deg / s) * s * 10) / 10;
    if (d !== angle || !base) preview(d);
    const inp = document.getElementById("asm-rot-angle") as HTMLInputElement | null;
    if (inp) inp.value = fmt(good, 1);
  };
  app.viewer.onRotateEnd = (_i, movedIt) => { if (movedIt) finish(); };
  return { sync, cancel, get busy() { return !!base; } };
}
