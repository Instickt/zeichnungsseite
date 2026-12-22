/**
 * „Schrauben automatisch“: Vor dem Einsetzen sind die benutzten Bohrungen im Bild nummeriert und die gewählten Teile
 * durchscheinend zu sehen. Je Stelle steht, ob sie passen: Durchmesser, Länge und Platz für Kopf und Mutter.
 */
import { icon } from "../icons";
import { h, select, type App } from "./app";
import { checkJoint, findJoints, placements, worldHoles, type FitCheck, type Joint, type JointOpts, type Placement } from "./holes";
import { FINISHES, GRADES, KIND_INFO, kindsOf, lengthsOf, type StdKind } from "./normteile";
import type { PartGeom } from "./topo";
import { add, fmt, scale } from "./vec";
import type { Mark } from "./viewer";
import type { DistanceHit } from "./worker";

export interface AutoChoice { joints: Joint[]; kind: StdKind; washers: boolean; opts: JointOpts }
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function setupAuto(app: App, insert: (c: AutoChoice) => Promise<void>, setMarks: (m: Mark[]) => void) {
  const dlg = $<HTMLDialogElement>("asm-auto-dialog"), body = $("asm-auto-body"), ok = $<HTMLButtonElement>("asm-auto-ok");
  const kindSel = $<HTMLSelectElement>("asm-auto-kind"), wash = $<HTMLInputElement>("asm-auto-washers");
  let joints: Joint[] = [], space: FitCheck[][] = [], hover: number | null = null, token = 0;
  let ghosts: { geom: PartGeom; pl: Placement }[][] = [];
  const opt = (id: string, o: [string, string][], v: string) => $(id).replaceWith(select(id, o, v, () => refresh()));
  kindSel.replaceChildren(...kindsOf("screw").map((k) => new Option(`${KIND_INFO[k].short} ${KIND_INFO[k].norm}`, k)));
  opt("asm-auto-nut", kindsOf("nut").map((k) => [k, `${KIND_INFO[k].short} ${KIND_INFO[k].norm}`]), "ISO4032");
  opt("asm-auto-washer", kindsOf("washer").map((k) => [k, `${KIND_INFO[k].short} ${KIND_INFO[k].norm}`]), "ISO7089");
  opt("asm-auto-grade", GRADES.screw.map((g) => [g, g]), "8.8");
  opt("asm-auto-finish", FINISHES.map((g) => [g, g]), "verzinkt");
  const val = (id: string) => $<HTMLSelectElement>(id).value;
  const choice = (): Omit<AutoChoice, "joints"> => ({ kind: kindSel.value as StdKind, washers: wash.checked, opts: { nut: val("asm-auto-nut") as StdKind, washer: val("asm-auto-washer") as StdKind, grade: val("asm-auto-grade"), finish: val("asm-auto-finish") } });
  const checked = () => new Set([...body.querySelectorAll<HTMLInputElement>("input[data-joint]")].filter((c) => c.checked).map((c) => Number(c.dataset.joint)));

  function open(): void {
    if (app.doc.parts.filter((p) => !p.std).length < 2) { app.toast("Dafür braucht es mindestens zwei Teile mit Bohrungen.", true); return; }
    app.select(null);
    dlg.returnValue = "";
    // Handy: Auswahl zugeklappt, damit Bild und Stellen Platz haben
    $<HTMLDetailsElement>("asm-auto-more").open = !document.documentElement.classList.contains("m");
    refresh();
    // nicht modal: Das Bild daneben bleibt sichtbar und lässt sich drehen
    dlg.show(); (document.activeElement as HTMLElement | null)?.blur();
    app.viewer.fit();
  }
  function refresh(): void {
    const c = choice();
    $("asm-auto-sum").textContent = `${KIND_INFO[c.kind].norm}, ${c.opts.grade} ${c.opts.finish}${c.washers ? ", mit Scheiben" : ", ohne Scheiben"}`;
    joints = findJoints(app.ctx(), c.kind, c.washers, c.opts);
    space = joints.map(() => []);
    draw(new Set(joints.flatMap((j, i) => (!j.problem && !j.already ? [i] : []))));
    void preview();
  }
  const FIT: Record<FitCheck["level"], string> = { ok: "check", warn: "warn", bad: "warn" };
  function checksOf(i: number): FitCheck[] { const c = choice(); return [...checkJoint(app.ctx(), joints[i], c.kind, c.washers, c.opts), ...space[i]]; }
  const worst = (l: FitCheck[]) => (l.some((x) => x.level === "bad") ? "bad" : l.some((x) => x.level === "warn") ? "warn" : "ok");
  function draw(on: Set<number>): void {
    body.replaceChildren();
    if (!joints.length) {
      const n = worldHoles(app.ctx()).length;
      body.append(h("p", { class: "asm-nogo", text: n ? `Es gibt ${n} Bohrungen, aber keine fluchtet mit einer Bohrung in einem anderen Teil. Richte die Teile zuerst mit Abhängigkeiten aus (z. B. Mittellinie).` : "In den Teilen wurden keine Bohrungen gefunden." }));
      ok.disabled = true; show();
      return;
    }
    const { kind, washers, opts } = choice(), nW = kind === "ISO10642" ? 1 : 2, ul = h("ul", { class: "asm-auto-list" });
    joints.forEach((j, i) => {
      const cb = h("input", { type: "checkbox", "data-joint": String(i) });
      cb.checked = on.has(i); cb.disabled = !!j.problem;
      cb.addEventListener("change", () => { sum(); show(); });
      const names = [...new Set(j.layers.map((l) => app.part(l.part)?.name ?? "?"))].join(" + ");
      const w = washers ? (j.tapped ? nW - 1 : nW) : 0;
      const what = j.size && j.length ? `${KIND_INFO[kind].short} ${j.size} × ${j.length}${w ? `, ${w} Scheibe${w === 1 ? "" : "n"}` : ""}${j.tapped ? ", ins Gewinde" : `, ${KIND_INFO[opts.nut!].short === "Mutter" ? "Mutter" : KIND_INFO[opts.nut!].short}`}` : "nicht automatisch";
      const fits = j.problem ? [] : checksOf(i), state = worst(fits);
      const li = h("li", { class: j.problem ? "bad" : j.already ? "done" : state === "bad" ? "misfit" : state === "warn" ? "tight" : "fits", "data-i": String(i) },
        h("label", {}, cb, h("span", { class: "asm-auto-no", text: String(i + 1) }), h("b", { text: `Stelle ${i + 1}: ${what}` })),
        h("small", { text: `durch ${names}${j.size ? ` · Klemmlänge ${fmt(j.grip, 2)} mm` : ""}` }));
      if (j.problem) li.append(h("small", { class: "asm-why", text: j.problem }));
      else {
        if (j.already) li.append(h("small", { class: "asm-why", text: "Hier sitzt schon eine Schraube." }));
        const len = select(`asm-auto-len-${i}`, lengthsOf(kind, j.size!).map((l) => [String(l), `${l} mm`]), String(j.length), (v) => { j.length = Number(v); space[i] = []; draw(checked()); void preview(); });
        li.append(h("label", { class: "asm-auto-len" }, document.createTextNode("Länge "), len));
        const f = h("div", { class: "asm-fit" });
        for (const x of fits) f.append(h("p", { class: x.level }, icon(FIT[x.level], 13), h("span", { text: x.text })));
        li.append(f);
        if (j.rule) li.append(h("small", { class: "asm-rule", text: `Länge: ${j.rule}` }));
      }
      li.addEventListener("pointerenter", () => { hover = i; show(); });
      li.addEventListener("pointerleave", () => { hover = null; show(); });
      ul.append(li);
    });
    body.append(ul, h("p", { class: "help", text: "Faustregeln: Mutter – mindestens 2 Gewindegänge Überstand. Gewindeloch – Einschraubtiefe mindestens 1 × d (Stahl). Gewählt wird die nächste übliche Handelslänge. Bitte für deinen Werkstoff prüfen." }));
    sum(); show();
  }
  function sum(): void {
    const s = checked(), bad = [...s].filter((i) => worst(checksOf(i)) === "bad").length;
    ok.disabled = !s.size;
    ok.textContent = s.size ? `${s.size} einsetzen${bad ? ` (${bad} passt nicht)` : ""}` : "Einsetzen";
  }
  /** Bohrungen, Nummern und durchscheinende Normteile im Bild */
  function show(): void {
    if (!dlg.open && !body.childElementCount) return;
    const on = checked(), cons = joints.map((j, i) => ({ j, i, st: j.problem ? "bad" : worst(checksOf(i)) }));
    const col = (st: string) => (st === "bad" ? "#ff5b4f" : st === "warn" ? "#ffd166" : "#7ee2a0");
    setMarks(cons.filter((x) => on.has(x.i) || hover === x.i || x.j.problem).flatMap(({ j, i, st }) => j.layers.map((l): Mark => ({ ref: { part: l.part, kind: "face", id: l.face }, color: hover === i ? "#5aa6ff" : col(st) }))));
    app.viewer.setTags(cons.filter((x) => on.has(x.i) || hover === x.i || x.j.problem).map(({ j, i, st }) => ({ p: add(j.o, scale(j.u, j.top + 2)), text: String(i + 1), color: hover === i ? "#5aa6ff" : col(st) })));
    app.viewer.setGhosts(cons.filter((x) => on.has(x.i) && (hover === null || hover === x.i)).flatMap(({ i, st }) => (ghosts[i] ?? []).map((g) => ({ geom: g.geom, pose: g.pl.pose, color: col(st) }))));
  }
  /** Normteile erzeugen und mit dem CAD-Kern prüfen, ob Kopf, Scheibe und Mutter Platz haben */
  async function preview(): Promise<void> {
    const my = ++token, c = choice(), sel = joints;
    const list = sel.map((j) => (j.problem || j.already ? [] : placements(j, c.kind, c.washers, c.opts)));
    try {
      const made: typeof ghosts = [];
      for (const l of list) { const g: (typeof ghosts)[number] = []; for (const pl of l) { const { geom } = await app.stdGeom(pl.spec); g.push({ geom, pl }); } made.push(g); }
      if (my !== token) return;
      ghosts = made; show();
      const parts = app.doc.parts.filter(app.visible);
      for (const p of parts) await app.ensureGeom(p);
      const items = parts.map((p) => ({ id: p.id, key: p.geom, pose: p.pose })), pairs: [string, string][] = [], role = new Map<string, { i: number; pl: Placement }>();
      for (let i = 0; i < list.length; i++) for (const pl of list[i]) {
        const id = `neu-${role.size}`; role.set(id, { i, pl });
        items.push({ id, key: (await app.stdGeom(pl.spec)).key, pose: pl.pose });
        for (const p of parts) {
          // Schraube im Kernloch überschneidet sich absichtlich (Gewinde vereinfacht)
          if (pl.role === "screw" && sel[i].tapped && sel[i].layers.some((l) => l.part === p.id && l.cls?.type === "core")) continue;
          pairs.push([id, p.id]);
        }
        for (const [o, r] of role) if (r.i !== i) pairs.push([o, id]);
      }
      const { hits } = await app.client.request<{ hits: DistanceHit[] }>({ type: "distance", items, pairs, limit: 0 });
      if (my !== token) return;
      const R: Record<Placement["role"], string> = { screw: "Schraube", washerHead: "Scheibe unter dem Kopf", washerNut: "Scheibe unter der Mutter", nut: "Mutter" };
      space = list.map((l) => (l.length ? [{ level: "ok", text: "Kopf, Scheiben und Mutter haben Platz." }] : []));
      for (const x of hits) {
        if (x.volume < 0.5) continue;
        const a = role.get(x.a), b = role.get(x.b), n = a ?? b!;
        const other = a && b ? `die ${R[b.pl.role]} von Stelle ${b.i + 1}` : `„${app.part(a ? x.b : x.a)?.name ?? "?"}“`;
        for (const i of new Set([a?.i, b?.i])) if (i !== undefined) { if (space[i][0]?.level === "ok") space[i] = []; space[i].push({ level: "bad", text: `${R[n.pl.role]} stößt an ${other}${n.pl.spec.kind === "ISO10642" ? " – der Senkkopf braucht eine 90°-Senkung" : ""}.` }); }
      }
      draw(checked());
    } catch (e) { if (my === token) app.toast(`Vorschau nicht möglich: ${(e as Error).message}`, true); }
  }
  const end = () => { token++; ghosts = []; hover = null; body.replaceChildren(); app.viewer.setGhosts([]); app.viewer.setTags([]); setMarks([]); };
  kindSel.addEventListener("change", refresh);
  wash.addEventListener("change", refresh);
  dlg.addEventListener("close", () => {
    const sel = joints.filter((_, i) => checked().has(i)), c = choice();
    end(); app.viewer.fit();
    if (dlg.returnValue === "ok" && sel.length) void insert({ joints: sel, ...c });
  });
  return { open, get isOpen() { return dlg.open; }, close: () => dlg.close("cancel"), get joints() { return joints.map((j, i) => ({ ...j, checks: j.problem ? [] : checksOf(i) })); } };
}
