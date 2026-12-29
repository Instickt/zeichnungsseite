/**
 * Smart Assistent: „Was baust du?“ → Höhen → Weg je Innengerät (vorgeschlagen, grob nachgezogen oder Durchbruch angetippt) →
 * Höhensprung → was läuft mit → fertig. Gezeichnet wird erst am Ende, als ein Rückgängig-Schritt.
 */
import { svgEl } from "../canvas";
import { sized, sizes } from "../klima/presets";
import type { Point, Viewport } from "../viewport";
import { wallBodies } from "./building";
import type { PlanEditor } from "./editor";
import { activeLevel, hasLevels, levelOfElement } from "./levels";
import type { Device } from "./model";
import { INDOOR, nearestOn, onDevice } from "./network";
import { buildSmart, cutAt, lengthOf, trunkOf, wayLength, type SmartPlan, type SmartWay } from "./smartBuild";
import { crossingAt, holesOf, smartRoute } from "./smartRoute";
import { indoorsAt, nameOfDevice, OUTDOOR } from "./trunk";
import { parsePlanLength } from "./units";

export interface SmartEnv {
  host: HTMLElement; editor: PlanEditor; viewport: () => Viewport;
  toast: (t: string, k?: "info" | "error") => void;
  render: () => void; renderOver: () => void;
  /** Werkzeug an (false = gerade nicht erlaubt) bzw. zurück zur Auswahl */
  start: () => boolean; stop: () => void;
  /** Geräteliste öffnen */
  devices: () => void;
  /** Länge in mm als Text */
  len: (mm: number) => string;
  /** Ausschnitt zeigen, `bottom`/`left` px bleiben frei für das Fenster */
  show: (a: Point, b: Point, bottom: number, left: number) => void;
  open3d: () => void; check: () => void; isTouch: () => boolean;
  /** Kleines Menü an der Maus (Gerät einstellen) offen? */
  menuOpen: () => boolean;
}
type Kind = "single" | "multi";
type Step = "kind" | "wait" | "out" | "heights" | "way" | "jump" | "extra" | "done";
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...c: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const PIC = (b: string) => `<svg viewBox="0 0 96 48" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="15" width="16" height="18" rx="3" stroke="#cfd6de" stroke-width="2"/><circle cx="11" cy="24" r="4.500" stroke="#cfd6de" stroke-width="1.500"/>${b}</svg>`;
const IG = (y: number) => `<rect x="76" y="${y - 4}" width="17" height="8" rx="2" fill="#e9eef5"/>`;
const KINDS: [Kind | "vrv", string, string, string][] = [
  ["single", "Single-Split", "Ein Außengerät, ein Innengerät", PIC(`<path d="M20 24H75" stroke="#4aa3ff" stroke-width="3"/>${IG(24)}`)],
  ["multi", "Multisplit", "Jedes Innengerät hat seine eigene Leitung", PIC(`<path d="M20 20H46V9H75" stroke="#4aa3ff" stroke-width="3"/><path d="M20 24H75" stroke="#ff9f43" stroke-width="3"/><path d="M20 28H46V39H75" stroke="#c58bff" stroke-width="3"/>${IG(9)}${IG(24)}${IG(39)}`)],
  ["vrv", "VRV", "Hauptstrang mit Abzweigern. Kommt als Nächstes", PIC(`<path d="M20 24H46" stroke="#4aa3ff" stroke-width="6"/><path d="M46 24H75M46 24V9H75M60 24V39H75" stroke="#4aa3ff" stroke-width="3"/><circle cx="46" cy="24" r="4" fill="#5fd068"/><circle cx="60" cy="24" r="4" fill="#5fd068"/>${IG(9)}${IG(24)}${IG(39)}`)],
];
const COLORS = ["#4aa3ff", "#ff9f43", "#c58bff", "#5fd0c0", "#ff7a90"];
const CLEAR = 90;
const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function setupSmart(env: SmartEnv) {
  const { editor } = env;
  let step: Step | null = null, kind: Kind = "single", out: Device | null = null, queue: Device[] = [], at = 0;
  /** so viele freie Innengeräte sollen es sein, bevor es nach dem Setzen weitergeht */
  let want = 1, timer = 0, seen = 0;
  let ways: SmartWay[] = [], cur: SmartWay | null = null, outHeight: number | null = null;
  const heights = new Map<string, number | null>(), extra = { cond: true, elec: true, duct: false };
  let stroke: Point[] | undefined, through: Point | undefined, alone = false, path: Point[] | null = null, drag = false, where = { page: "", level: "" }, view = "";
  const pop = h("div", { class: "pl-bld-pop pl-detect-pop pl-smart-pop", id: "pl-smart-pop", role: "dialog", "aria-label": "Smart Assistent" });
  pop.hidden = true;
  env.host.append(pop);

  const devs = () => editor.page.elements.filter((e): e is Device => e.type === "device" && levelOfElement(editor.page, e).id === activeLevel(editor.page).id);
  const outs = () => devs().filter((d) => OUTDOOR.includes(d.kind));
  const free = () => { const done = new Set(editor.page.elements.flatMap((e) => (e.type === "device" && OUTDOOR.includes(e.kind) ? indoorsAt(editor.page, e).map((d) => d.id) : []))); return devs().filter((d) => INDOOR.includes(d.kind) && !done.has(d.id)); };
  const name = (d: Device) => { const same = devs().filter((x) => nameOfDevice(x) === nameOfDevice(d)); return same.length > 1 ? `${nameOfDevice(d)} ${same.indexOf(d) + 1}` : nameOfDevice(d); };
  /** Wände der Ebene; Fenster und Türen zählen dort als Hindernis, wo die Leitung in ihrer Höhe daran vorbeikommt (Höhe offen: 1,20 m) */
  const walls = () => {
    const lv = activeLevel(editor.page), run = (ways.length && !alone ? ways[0].height : queue[at] && heights.get(queue[at].id)) ?? 1200;
    const base = wallBodies(editor.page, lv.height + 5, lv.id), at2 = wallBodies(editor.page, lv.height + run, lv.id), key = (w: { P: Point[] }) => JSON.stringify(w.P);
    const holes = new Map(at2.map((w) => [key(w), w.holes])); return base.map((w) => ({ ...w, holes: holes.get(key(w)) ?? [] }));
  };
  const btn = (id: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
  const row = (...b: Node[]) => h("div", { class: "pl-bld-pop-actions" }, ...b);
  const help = (text: string, id = "") => h("p", { class: "pl-bld-pop-help", text, ...(id ? { id } : {}) });
  const sum = (text: string) => h("p", { class: "pl-detect-sum", id: "pl-smart-sum", text });
  const paint = (s: Step, ...c: Node[]) => { step = s; pop.dataset.state = s; pop.style.translate = ""; pop.replaceChildren(...c); pop.hidden = false; env.render(); };
  const planNow = (): SmartPlan => ({ out: out!.id, height: outHeight, ways: cur ? [...ways, cur] : ways, twin: sizes().twin, ...extra, ...(hasLevels(editor.page) ? { level: activeLevel(editor.page).id } : {}) });

  function open(): void {
    if (!env.start()) return;
    where = { page: editor.page.id, level: activeLevel(editor.page).id };
    ways = []; cur = null; at = 0; out = null; view = ""; heights.clear();
    const n = Math.max(free().length, ...outs().map((d) => d.units ?? 0));
    kind = n > 1 ? "multi" : "single";
    askKind();
  }
  function askKind(): void {
    paint("kind", h("h4", { text: "Was baust du?" }), ...KINDS.map(([id, title, text, pic]) => {
      const b = h("button", { type: "button", id: `pl-smart-${id}`, class: "pl-smart-card" + (id === kind ? " on" : "") });
      b.innerHTML = pic;
      b.append(h("span", {}, h("strong", { text: title }), h("small", { text })));
      if (id === "vrv") b.disabled = true; else b.addEventListener("click", () => { kind = id; want = 1; gather(); });
      return b;
    }), btn("pl-smart-cancel", "Abbrechen", cancel));
  }
  /** Gerät gesetzt und eingestellt: weiter im Ablauf */
  function resume(): void {
    if (step !== "wait" || !pop.hidden) return;
    if (env.menuOpen()) { timer = window.setTimeout(resume, 400); return; }
    pop.hidden = false; // zuerst sichtbar, sonst meldet sich die Neuzeichnung gleich wieder hier
    if (env.start()) gather(); else cancel();
  }
  /** Stehen die Geräte schon im Plan? */
  function gather(): void {
    const O = outs(), F = free(), miss = [...(O.length ? [] : ["das Außengerät"]), ...(F.length ? [] : [kind === "multi" ? "die Innengeräte" : "das Innengerät"])];
    if (miss.length || F.length < want) {
      want = Math.max(want, 1);
      const more = !miss.length, all = !more && O.length && devs().some((d) => INDOOR.includes(d.kind));
      paint("wait", h("h4", { text: more ? "Setz das nächste Innengerät" : all ? "Alle Innengeräte haben schon eine Leitung" : `Es fehlt noch ${miss.join(" und ")}` }),
        help(all ? "Setz ein weiteres Innengerät in den Plan, dann geht es hier weiter." : "Setz die Geräte dorthin, wo sie hinkommen. Danach geht es hier von selbst weiter."),
        row(btn("pl-smart-device", "Gerät setzen", () => { seen = devs().length; pop.hidden = true; env.devices(); }, true), btn("pl-smart-cancel", "Abbrechen", cancel)));
      return;
    }
    if (O.length > 1 && !out) {
      paint("out", h("h4", { text: "Zu welchem Außengerät?" }), help("Tipp es im Plan an oder hier in der Liste."), ...O.map((d) => btn(`pl-smart-out-${O.indexOf(d)}`, name(d), () => { out = d; gather(); })), btn("pl-smart-cancel", "Abbrechen", cancel));
      return;
    }
    out ??= O[0];
    want = 1;
    // das weiteste Gerät zuerst: Daneben können die anderen mitlaufen
    const far = [...F].sort((a, b) => d2(b.at, out!.at) - d2(a.at, out!.at));
    queue = kind === "single" ? far.slice(-1) : far;
    askHeights();
  }
  function askHeights(): void {
    const field = (d: Device) => {
      const v = heights.has(d.id) ? heights.get(d.id)! : d.mountHeight, i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 2,20", "data-unit": d.id, "aria-label": `Höhe ${name(d)} in m` });
      if (v !== null) i.value = (v / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
      i.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); });
      return { d, i, el: h("label", { class: "pl-bld-pop-field" }, h("span", { text: name(d) }), i) };
    };
    const list = [out!, ...queue].map(field), err = h("div", { class: "field-error", role: "alert", id: "pl-smart-err" });
    // erstes Innengerät eingetippt: die übrigen leeren übernehmen es
    list[1].i.addEventListener("change", () => { for (const f of list.slice(2)) if (!f.i.value.trim()) f.i.value = list[1].i.value; });
    const ok = () => {
      const vals: (number | null)[] = [];
      for (const f of list) {
        if (!f.i.value.trim()) { err.textContent = `Bitte die Höhe für „${name(f.d)}“ eintragen oder überspringen.`; f.i.focus(); return; }
        const r = parsePlanLength(f.i.value, "m");
        if (!r.ok) { err.textContent = r.error; f.i.focus(); return; }
        vals.push(r.mm);
      }
      list.forEach((f, i) => heights.set(f.d.id, vals[i]));
      go();
    };
    const go = () => { outHeight = heights.get(out!.id) ?? null; if (outHeight === null) for (const d of queue) heights.set(d.id, null); ways = []; at = 0; begin(); };
    paint("heights", h("h4", { text: "Wie hoch ist der Anschluss?" }), help("Höhe über dem Boden in Metern. Daraus kommt das senkrechte Stück."), h("div", { class: "pl-smart-heights" }, ...list.map((f) => f.el)), err,
      row(btn("pl-smart-heights-ok", "Weiter", ok, true), btn("pl-smart-skip", "Überspringen", () => { for (const f of list) heights.set(f.d.id, null); go(); })),
      ...(kind === "multi" ? [btn("pl-smart-more", "Noch ein Innengerät setzen", () => { want = free().length + 1; gather(); })] : []), btn("pl-smart-cancel", "Abbrechen", cancel));
    if (!env.isTouch()) (list.find((f) => !f.i.value) ?? list[0]).i.focus();
  }
  /** nächstes Innengerät */
  function begin(): void {
    stroke = through = undefined; alone = false; cur = null;
    find();
    if (cur) askWay(); else { env.toast("Hier komme ich mit der Leitung nicht durch. Zeichne sie bitte Punkt für Punkt.", "error"); cancel(); }
  }
  function find(): boolean {
    const d = queue[at], first = ways[0], trunk = first && !alone ? trunkOf(first, outHeight) : undefined;
    const base = { from: d.at, walls: walls(), clear: CLEAR, stroke, through };
    let r = smartRoute({ ...base, to: out!.at, trunk });
    if (!r && trunk) r = smartRoute({ ...base, to: out!.at });
    if (!r) return false;
    const height = heights.get(d.id) ?? null;
    cur = { unit: d.id, points: r.points, joins: r.joins, height, jump: null };
    if (!r.joins && height !== null && outHeight !== null && height !== outHeight) {
      // üblich ist draußen: gleich hinter dem letzten Durchbruch
      const last = r.holes.map((p) => { const n = nearestOn(p, r!.points); return lengthOf([...r!.points.slice(0, n.seg + 1), n.at]); }).sort((a, b) => b - a)[0];
      cur.jump = last === undefined ? 0 : settle(cur.points, last + 1);
    }
    return true;
  }
  /** Der Punkt darf nicht mitten in der Mauer liegen und rastet an Ecken ein */
  function settle(P: Point[], s: number): number {
    const total = lengthOf(P); let v = Math.max(0, Math.min(total, s));
    const W = walls(), inWall = (x: number) => { const p = cutAt(P, x).at; return W.some((w) => { const X = w.P.map((q) => q.x), Y = w.P.map((q) => q.y); return p.x > Math.min(...X) - 30 && p.x < Math.max(...X) + 30 && p.y > Math.min(...Y) - 30 && p.y < Math.max(...Y) + 30; }); };
    if (inWall(v)) { let a = v, b = v; while (a > 0 && inWall(a)) a -= 20; while (b < total && inWall(b)) b += 20; v = b - v <= v - a || a <= 0 ? Math.min(total, b + 40) : Math.max(0, a - 40); }
    let c = 0;
    for (let i = 0; i < P.length; i++) { if (i) c += d2(P[i - 1], P[i]); if (Math.abs(c - v) * env.viewport().scale < 10 && !inWall(c)) return c; }
    return v;
  }
  const facts = (w: SmartWay) => { if (w.joins) return `${env.len(wayLength({ ways, height: outHeight }, w))} bis zum Außengerät`; const b = Math.max(0, w.points.length - 2) + (w.jump !== null ? 2 : 0); return `${env.len(wayLength({ ways: ways.length ? ways : [w], height: outHeight }, w))} · ${b} ${b === 1 ? "Bogen" : "Bögen"}`; };
  function askWay(): void {
    const d = queue[at], n = queue.length, meets = cur!.joins;
    if (view !== where.page) { view = where.page; const P = [out!, ...queue].map((x) => x.at); env.show({ x: Math.min(...P.map((p) => p.x)) - 700, y: Math.min(...P.map((p) => p.y)) - 700 }, { x: Math.max(...P.map((p) => p.x)) + 700, y: Math.max(...P.map((p) => p.y)) + 700 }, env.isTouch() ? 250 : 0, env.isTouch() ? 0 : 320); }
    paint("way", h("h4", { text: n > 1 ? `Gerät ${at + 1} von ${n}: ${name(d)}` : "Passt der Weg?" }), sum(facts(cur!)),
      help(meets ? "Ab dem grünen Punkt läuft die Leitung neben der ersten bis zum Außengerät." : `Anders gewünscht? Zieh ${env.isTouch() ? "mit dem Finger" : "mit der Maus"} grob, wo sie laufen soll. Oder tipp auf die Wand, wo es durchgehen soll.`),
      row(btn("pl-smart-ok", "Passt", accept, true), btn("pl-smart-back", "Zurück", back)),
      ...(ways.length && (meets || alone) ? [btn("pl-smart-alone", meets ? "Lieber ein eigener Weg" : "Doch neben der ersten Leitung", () => { alone = !alone; stroke = through = undefined; find(); askWay(); })] : []));
  }
  function accept(): void { if (cur!.jump !== null) askJump(); else next(); }
  function askJump(): void {
    const up = outHeight! > cur!.height!, from = env.len(Math.abs(outHeight! - cur!.height!));
    paint("jump", h("h4", { text: `Wo soll es ${up ? "hoch" : "runter"}gehen?` }), sum(`${from} senkrecht`), help("Zieh den gelben Punkt auf der Leitung dorthin. Üblich ist draußen an der Hauswand."),
      row(btn("pl-smart-jump-ok", `Hier senkrecht ${up ? "hoch" : "runter"}`, next, true), btn("pl-smart-back", "Zurück", askWay)));
  }
  function next(): void {
    ways.push(cur!); cur = null; at++;
    if (at < queue.length) begin(); else askExtra();
  }
  function back(): void {
    if (!ways.length) { cur = null; askHeights(); return; }
    // erster Weg geändert: die anderen hängen daran, deshalb einzeln zurück
    at--; cur = ways.pop()!; stroke = through = undefined; alone = !cur.joins && ways.length > 0; askWay();
  }
  function askExtra(): void {
    const box = (k: keyof typeof extra, text: string) => { const i = h("input", { type: "checkbox", id: `pl-smart-${k}` }); i.checked = extra[k]; i.addEventListener("change", () => (extra[k] = i.checked)); return h("label", { class: "pl-detect-swap", for: `pl-smart-${k}` }, i, h("span", { text })); };
    paint("extra", h("h4", { text: "Was läuft mit?" }), box("cond", "Kondensatleitung"), box("elec", "Strom und Steuerung"), box("duct", ways.length > 1 ? "Gemeinsamer Kabelkanal" : "Kabelkanal"),
      help("Kondensat braucht Gefälle. Nach oben geht es nur mit einer Pumpe."),
      row(btn("pl-smart-draw", "Zeichnen", draw, true), btn("pl-smart-back", "Zurück", back)));
  }
  function draw(): void {
    const plan = planNow(), total = plan.ways.map((w) => wayLength(plan, w)), names = plan.ways.map((w) => name(devs().find((d) => d.id === w.unit)!));
    if (!same()) { cancel(); env.toast("Der Plan hat sich geändert. Bitte noch einmal starten.", "error"); return; }
    editor.commit(plan.ways.length > 1 ? "Klimaleitungen mit dem Smart Assistenten" : "Klimaleitung mit dem Smart Assistenten", (p) => {
      const pg = p.pages.find((x) => x.id === p.activePageId)!;
      for (const e of pg.elements) if (e.type === "device" && heights.get(e.id) != null) { e.mountHeight = heights.get(e.id)!; e.mountReference ||= "Anschluss"; }
      buildSmart(p, plan, sized);
    });
    ways = [];
    const L = editor.page.elements.find((e): e is Device => e.id === plan.out && e.type === "device")?.lines, max = Math.max(...total), all = total.reduce((s, x) => s + x, 0);
    const line = (text: string, mm: number, lim: number | null | undefined) => h("p", { class: "pl-smart-line" + (lim && mm > lim * 1000 ? " bad" : "") }, h("span", { text }), h("b", { text: lim ? `${env.len(mm)} von ${lim} m` : env.len(mm) }));
    paint("done", h("h4", { text: total.length > 1 ? `${total.length} Leitungen liegen im Plan` : "Die Leitung liegt im Plan" }),
      ...(total.length > 1 ? [...total.map((t, i) => line(names[i], t, null)), line("Längster Weg", max, L?.maxEach), line("Alle zusammen", all, L?.maxTotal)] : [line("Länge", max, L?.maxEach ?? L?.maxTotal)]),
      help(L?.maxEach || L?.maxTotal ? "Verglichen mit den Grenzen aus deinem Datenblatt." : "Ob das zum Gerät passt, zeigt der Leitungscheck mit den Werten aus dem Datenblatt."),
      row(btn("pl-smart-check", "Leitungscheck", () => { cancel(); env.check(); }, true), btn("pl-smart-3d", "In 3D ansehen", () => { cancel(); env.open3d(); }), btn("pl-smart-cancel", "Fertig", cancel)));
  }
  function cancel(): void { if (!step) return; reset(); env.stop(); env.render(); }
  function reset(): void { clearTimeout(timer); step = null; ways = []; cur = null; path = null; drag = false; pop.hidden = true; pop.replaceChildren(); }
  const same = () => where.page === editor.page.id && where.level === activeLevel(editor.page).id && [out!, ...queue].every((d) => { const e = editor.findElement(d.id); return e?.type === "device" && d2(e.at, d.at) < 1; });

  let down: Point | null = null;
  const jumpAt = () => (cur && cur.jump !== null ? cutAt(cur.points, cur.jump).at : null);
  const tool = {
    get hint(): string { return step === "jump" ? "Den gelben Punkt auf der Leitung verschieben." : "Smart Assistent: Weg grob ziehen oder die Wand antippen, durch die es gehen soll."; },
    onDown(w: Point): void {
      down = w;
      if (step === "way") path = [w];
      if (step === "jump") { const j = jumpAt()!; drag = d2(j, w) * env.viewport().scale < (env.isTouch() ? 36 : 22); }
    },
    onMove(w: Point): void {
      if (!down) return;
      if (path) { path.push(w); env.renderOver(); }
      if (drag && cur) { const n = nearestOn(w, cur.points); cur.jump = settle(cur.points, lengthOf([...cur.points.slice(0, n.seg + 1), n.at])); env.renderOver(); }
    },
    onUp(w: Point): void {
      const P = path, far = down && P && Math.max(...P.map((q) => d2(q, down!))) * env.viewport().scale >= 24;
      path = null; drag = false;
      if (!down) return;
      down = null;
      if (step === "out") { const d = outs().find((x) => onDevice(x, w)); if (d) { out = d; gather(); } return; }
      if (step !== "way") { env.renderOver(); return; }
      const keep = { stroke, through, alone };
      if (far) { stroke = P!; through = undefined; } else {
        const t = crossingAt(walls(), w, CLEAR);
        if (!t || Math.min(d2(t.a, w), d2(t.b, w)) > 600) { env.renderOver(); return; }
        through = w; stroke = undefined; if (cur!.joins) alone = true;
      }
      if (!find()) { ({ stroke, through, alone } = keep); env.toast("Dort komme ich nicht durch. Probier eine andere Stelle.", "error"); }
      askWay();
    },
    onCancel(): void { path = null; drag = false; down = null; },
    overlay(g: SVGGElement): void {
      if (!step) return;
      const vp = env.viewport(), S = (q: Point) => vp.toScreen(q), pts = (P: Point[]) => P.map((q) => { const s = S(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ");
      const line = (P: Point[], stroke: string, width: number, x: Record<string, string | number> = {}) => g.append(svgEl("polyline", { points: pts(P), fill: "none", stroke, "stroke-width": width, "stroke-linejoin": "round", "stroke-linecap": "round", ...x }));
      const dot = (p: Point, r: number, fill: string, stroke: string, x: Record<string, string | number> = {}) => { const s = S(p); g.append(svgEl("circle", { cx: s.x, cy: s.y, r, fill, stroke, "stroke-width": 3, ...x })); };
      ways.forEach((w, i) => line(w.points, COLORS[i % COLORS.length], 5, { class: "pl-smart-way" }));
      if (cur) {
        const joined = cur.joins ? (() => { const f = ways[0], n = nearestOn(cur!.points[cur!.points.length - 1], f.points); return [n.at, ...f.points.slice(n.seg + 1)]; })() : null;
        if (joined) line(joined, "#ffcd1e", 4, { "stroke-dasharray": "2 9" });
        line(cur.points, "#ffcd1e", 6, { class: "pl-smart-cur" });
        for (const p of holes()) dot(p, 7, "#1c1f24", "#fff");
        if (joined) dot(joined[0], 9, "#5fd068", "#fff");
        const j = step === "jump" ? jumpAt() : null;
        if (j) { dot(j, 24, "rgba(255,205,30,0.25)", "none"); dot(j, 13, "#1c1f24", "#ffcd1e", { class: "pl-smart-jump" }); const s = S(j), k = outHeight! > cur.height! ? -1 : 1; g.append(svgEl("path", { d: `M${s.x} ${s.y - 6 * k}V${s.y + 6 * k}M${s.x - 4} ${s.y + 2 * k}L${s.x} ${s.y + 6 * k}L${s.x + 4} ${s.y + 2 * k}`, stroke: "#ffcd1e", "stroke-width": 2.5, fill: "none", "stroke-linecap": "round" })); }
      }
      if (step === "way") dot(queue[at].at, 24, "none", "#ffcd1e", { "stroke-dasharray": "4 5" });
      if (path && path.length > 1) line(path, "#ffffff", 5, { "stroke-opacity": 0.75 });
    },
  };
  const holes = (): Point[] => holesOf(cur!.points, walls());
  return {
    tool, open, cancel,
    /** Außengerät und Innengerät ohne Leitung stehen da, der Assistent läuft noch nicht */
    get ready() { return step === null && outs().length > 0 && free().length > 0; },
    get active() { return step !== null; },
    get state() { return { step, ways, cur, out: out?.id ?? null, queue: queue.map((d) => d.id) }; },
    escape(): boolean { if (!step) return false; cancel(); return true; },
    /** anderes Werkzeug: beim Setzen der Geräte warten, sonst beenden */
    leave(): void { if (step === "wait") { pop.hidden = true; return; } if (step) { const had = ways.length || cur; reset(); if (had) env.toast("Smart Assistent beendet. Es wurde nichts gezeichnet."); } },
    /** nach jeder Änderung: Sind die fehlenden Geräte jetzt da? */
    check(): void {
      if (!step || step === "done") return;
      if (where.page !== editor.page.id || where.level !== activeLevel(editor.page).id) { cancel(); return; }
      if (step === "wait") { clearTimeout(timer); if (pop.hidden && devs().length > seen) timer = window.setTimeout(resume, 400); return; }
      if (out && !["kind", "out"].includes(step) && !same()) cancel();
    },
  };
}
