/**
 * Bereich Heizung: Fußbodenheizung verlegen und Geräte für die Wärmepumpe auswählen.
 * Ein Fenster für PC und Handy; auf dem Handy bildschirmfüllend, das Bild bleibt oben stehen.
 */
import "./heizung.css";
import { GROUPS, PARTS, PART_SOURCES, SETUP0, type Part, type Setup } from "./parts";
import { layFloor, pathLength, type FloorLayout } from "./floor";
import { BEND, FLOOR_PIPES, SCREED, SOURCES, SPACINGS, SPARE, WALL_GAP, pipeName, type FloorPipe, type Source } from "./rules";
import { addTypedRoom, heatRooms, insertFloor, insertParts, typedRoom, wallsOf, type HeatRoom } from "./toPlan";
import { makeThumbs, thumb } from "./thumbs";
import type { PlanProject } from "../plan/model";
import { btn, h, m1, m2, parse, svg, whole, RADIATOR } from "./dom";
import { isOpen, mergeHeating, newPlan, parseHeating, type HeatPlan } from "./calc";
import { OPEN, STEPS, blatt, haus, isPlanView, koerper, pumpe, rohre, speicher, start, type Ctx, type PlanView } from "./planner";
import type { Point } from "../viewport";
import { ask, asked, showMissing } from "../missing";

export interface HeatHost {
  project(): PlanProject;
  /** ein Schritt, den „Rückgängig“ ganz zurücknimmt; gleiche `group` hintereinander zählt als ein Schritt */
  commit(label: string, fn: (p: PlanProject) => void, group?: object): void;
  /** wird nach jeder Änderung am Plan gerufen, auch wenn andere etwas ändern; null = abmelden */
  watch(fn: (() => void) | null): void;
  canEdit(): boolean;
  /** Raum mit dem Handy aufnehmen */
  camera(): void;
  /** Hinweisbild zum offenen Schritt in der Seitenleiste */
  help(id: string): void;
  show(then: "plan" | "3d" | "bom", text: string): void;
  toast(text: string, error?: boolean): void;
}
/** Farbe entlang des Rohrs: warm nach kühl */
const heat = (t: number) => { const a = [222, 63, 52], b = [47, 116, 200]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`; };
function pieces(P: Point[], n: number): Point[][] {
  const total = pathLength(P), out: Point[][] = [[P[0]]]; let s = 0;
  for (let i = 1; i < P.length; i++) {
    let a = P[i - 1]; const b = P[i]; let l = Math.hypot(b.x - a.x, b.y - a.y);
    while (out.length < n && s + l > (total * out.length) / n) { const t = ((total * out.length) / n - s) / l, q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; out[out.length - 1].push(q); s += l * t; l *= 1 - t; a = q; out.push([q]); }
    s += l; out[out.length - 1].push(b);
  }
  return out;
}

export type View = PlanView | "floor" | "parts";
const memory = { pipe: "16x2", spacing: 150, feed: null as number | null, setup: { ...SETUP0 } };

export function openHeating(host: HeatHost, first: View = "start"): HTMLDialogElement {
  document.getElementById("heizung")?.remove();
  const d = h("dialog", { id: "heizung", class: "hz", "aria-labelledby": "hz-title" }), body = h("div", { class: "hz-body" }), title = h("h2", { id: "hz-title" });
  let view: View = first;
  const plan: HeatPlan = structuredClone(host.project().heating ?? newPlan()), group = {}; let dirty = false, timer = 0;
  /** gemeinsamer Stand, von dem die eigenen Eingaben ausgehen */
  let base: HeatPlan = structuredClone(plan);
  const keep = (p: PlanProject) => { if (dirty) { p.heating = parseHeating(mergeHeating(base, parseHeating(plan)!, p.heating ?? newPlan()))!; base = structuredClone(p.heating); } dirty = false; clearTimeout(timer); };
  /** alle Eingaben zusammen sind ein Schritt für „Rückgängig“; gesichert wird laufend, damit andere im Raum mitsehen */
  const save = () => { if (dirty && host.canEdit()) host.commit("Heizung geplant", keep, group); };
  /** Stand übernehmen, ohne die Räume auszutauschen, die gerade offen sind */
  const take = (n: HeatPlan) => {
    const old = new Map(plan.rooms.map((r) => [r.id, r])), rooms = n.rooms.map((r) => { const o = old.get(r.id); if (!o) return r; for (const k of Object.keys(o)) delete (o as unknown as Record<string, unknown>)[k]; return Object.assign(o, r); });
    delete plan.open; Object.assign(plan, n, { rooms });
  };
  const foreign = () => {
    const now = host.project().heating ?? newPlan(); if (JSON.stringify(now) === JSON.stringify(base)) return;
    take(mergeHeating(base, parseHeating(plan)!, now)); base = structuredClone(now); steps();
    const typing = !!body.querySelector("input:focus, select:focus") || !!document.querySelector(".m-wheel");
    if (ctx.refresh) ctx.refresh(typing); else if (!typing && isPlanView(view)) { const y = body.scrollTop; go(view); body.scrollTop = y; }
  };
  const close = () => { save(); d.close(); };
  const back = btn("‹", () => go("start"), "hz-round", "hz-back"); back.setAttribute("aria-label", "Zurück zum Haus");
  const x = btn("✕", close, "hz-round", "hz-close"); x.setAttribute("aria-label", "Schließen");
  const nav = h("nav", { class: "hz-nav", "aria-label": "Schritte" }), main = h("div", { class: "hz-main-col" }, nav, body);
  d.append(h("header", { class: "hz-head" }, back, svg(RADIATOR, "0 0 48 48", "hz-sign"), title, x), main);
  d.addEventListener("close", () => { save(); host.watch(null); clearTimeout(timer); d.remove(); }); document.body.append(d);
  const steps = () => { nav.replaceChildren(...STEPS.map((s, i) => { const on = s.view === view, b = h("button", { type: "button", class: `hz-nav-b${on ? " on" : ""}${s.done(plan) ? " done" : s.say(plan) === OPEN ? " open" : ""}`, "data-nav": s.view, ...(on ? { "aria-current": "step" } : {}) }, svg(s.icon, "0 0 48 48", "hz-nav-ic"), h("span", {}, h("strong", { text: `${i + 1}. ${s.name}` }), h("small", { text: s.say(plan) }))); b.addEventListener("click", () => go(s.view)); return b; })); };
  const go = (v: View) => {
    view = v; back.hidden = v === "start"; nav.hidden = v === "start"; title.textContent = v === "start" ? "Heizung planen" : STEPS.find((s) => s.view === v)!.name;
    body.className = `hz-body hz-${v}`; delete body.dataset.pics; body.replaceChildren(); body.scrollTop = 0; ctx.refresh = undefined; steps(); host.help(v === "start" ? "heating" : `heat-${v}`);
    if (isPlanView(v)) ({ start, haus, koerper, pumpe, rohre, speicher, blatt })[v](ctx); else ({ floor, parts })[v]();
    nav.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "center" });
  };
  const sources = (list: Source[], note: string) => h("details", { class: "hz-src" }, h("summary", { text: "Woher kommen die Werte?" }), h("p", { text: note }), h("ul", {}, ...list.map((s) => h("li", {}, `${s.text}: `, h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", text: s.name })))));
  const guard = () => { if (host.canEdit()) return true; host.toast("Hier kannst du nur ansehen."); return false; };

  const ctx: Ctx = { host, body, plan, go, touch: () => { dirty = true; steps(); clearTimeout(timer); timer = window.setTimeout(save, 700); }, sources, guard, keep, close };

  /* ---------- Fußbodenheizung ---------- */
  function floor(): void {
    // Räume mit Fußbodenheizung aus Schritt 1 zuerst, dann die übrigen aufgenommenen
    const drawn = heatRooms(host.project()), planned = plan.rooms.filter((r) => r.floor && !isOpen(r, "w") && !isOpen(r, "d")).map((r) => { const f = drawn.find((q) => q.id === r.from); return f ? { ...f, name: r.name } : { ...typedRoom(1, 1), name: r.name, pts: r.pts, height: isOpen(r, "height") ? null : r.height, key: r.id }; });
    const rooms: (HeatRoom & { key?: string })[] = [...planned, ...drawn.filter((f) => !planned.some((q) => q.id === f.id))], here = host.project().activePageId;
    let room: (HeatRoom & { key?: string }) | null = planned[0] ?? rooms.find((r) => r.page === here) ?? rooms[0] ?? null, own = !room, w: number | null = null, dep: number | null = null;
    let pipe: FloorPipe = FLOOR_PIPES.find((p) => p.id === memory.pipe)!, spacing = memory.spacing, feed = memory.feed, max: number | null = null, wall = 0, at = 0.5, lay: FloorLayout | null = null;
    const map = h("div", { class: "hz-map", id: "hz-map" }), side = h("div", { class: "hz-side" }), result = h("section", { class: "hz-result", "aria-live": "polite" });
    body.append(map, side);
    const calc = () => { lay = room ? layFloor(room.pts, { spacing, maxLength: max ?? pipe.max * 1000, wall, at, feed: feed ?? 0, edge: WALL_GAP }) : null; memory.pipe = pipe.id; memory.spacing = spacing; memory.feed = feed; draw(); sum(); };
    const roomBox = h("section", { class: "hz-sec" });
    const field = (id: string, label: string, value: number | null, hold: string, fn: (mm: number | null) => void, hint = "", open?: () => boolean) => {
      const i = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: hold, value: value === null ? "" : (value / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2 }) });
      i.addEventListener("input", () => fn(parse(i.value))); if (open) ask(i, open);
      return h("label", { class: "hz-field" }, h("span", {}, label, hint && h("small", { text: hint })), h("span", { class: "hz-unit" }, i, "m"));
    };
    function roomSec(): void {
      const chips = h("div", { class: "hz-chips" });
      for (const r of rooms) { const b = btn(`${r.name}${r.page && rooms.filter((q) => q.name === r.name).length > 1 ? ` (${host.project().pages.find((g) => g.id === r.page)?.name})` : ""}`, () => { own = false; room = r; wall = 0; at = 0.5; roomSec(); calc(); }, `hz-chip${!own && room === r ? " on" : ""}`); b.setAttribute("aria-pressed", String(!own && room === r)); chips.append(b); }
      const good = (v: number | null): v is number => v !== null && v >= 500 && v <= 60_000;
      const typed = () => { room = good(w) && good(dep) ? typedRoom(w, dep) : null; calc(); };
      const o = btn("Maße eintippen", () => { own = true; wall = 0; at = 0.5; roomSec(); typed(); }, `hz-chip${own ? " on" : ""}`, "hz-own"); o.setAttribute("aria-pressed", String(own));
      const cam = btn("Mit dem Handy aufnehmen", () => { close(); host.camera(); }, "hz-chip hz-cam", "hz-cam"); chips.append(o, cam);
      roomBox.replaceChildren(h("h3", { text: "Raum" }), chips);
      if (own) roomBox.append(h("div", { class: "hz-two" }, field("hz-w", "Länge", w, "z. B. 5,00", (v) => { w = v; typed(); }, "", () => !good(w)), field("hz-d", "Breite", dep, "z. B. 4,00", (v) => { dep = v; typed(); }, "", () => !good(dep))));
    }
    const pipeBox = h("section", { class: "hz-sec" }), limit = h("div");
    const maxField = () => limit.replaceChildren(field("hz-max", "Größte Länge je Heizkreis", max ?? pipe.max * 1000, "", (v) => { max = v && v >= 10_000 ? v : null; calc(); }, "Richtwert, änderbar"));
    function pipeSec(): void {
      const row = h("div", { class: "hz-pipes", role: "group", "aria-label": "Rohr" });
      for (const p of FLOOR_PIPES) {
        const b = h("button", { type: "button", class: `hz-pipe${p === pipe ? " on" : ""}`, "data-pipe": p.id, "aria-pressed": String(p === pipe) }, svg(`<circle cx="24" cy="24" r="${p.outer}" fill="#f0ede6" stroke="#c9a15a" stroke-width="1"/><circle cx="24" cy="24" r="${p.outer - p.wall * 1.7}" fill="#1f5fae"/>`, "0 0 48 48", "hz-pipe-ic"), h("strong", { text: pipeName(p) }), h("small", { text: p.hint }));
        b.addEventListener("click", () => { pipe = p; max = null; pipeSec(); maxField(); calc(); }); row.append(b);
      }
      const gaps = h("div", { class: "hz-gaps", role: "group", "aria-label": "Abstand der Rohre" });
      for (const s of SPACINGS) { const b = h("button", { type: "button", class: `hz-gap${s.mm === spacing ? " on" : ""}`, "data-gap": String(s.mm), "aria-pressed": String(s.mm === spacing) }, h("strong", { text: s.name }), h("small", { text: s.hint })); b.addEventListener("click", () => { spacing = s.mm; pipeSec(); calc(); }); gaps.append(b); }
      pipeBox.replaceChildren(h("h3", { text: "Welches Rohr? (Durchmesser in mm)" }), row, h("h3", { text: "Abstand der Rohre" }), gaps);
    }
    roomSec(); pipeSec(); maxField();
    side.append(result, roomBox, pipeBox, h("section", { class: "hz-sec" }, h("h3", { text: "Weg zum Verteiler" }), field("hz-feed", "Vom Raum bis zum Verteiler", feed, "offen", (v) => { feed = v; calc(); }, "einfacher Weg, zählt je Kreis hin und zurück", () => !!room && feed === null), limit),
      sources(SOURCES, "Alle Vorgaben sind Richtwerte und ersetzen keine Auslegung. Wie viel Wärme der Raum braucht, wie warm das Wasser sein muss und ob die Pumpe reicht, rechnet der Fachbetrieb. Für 14 × 2 ist die größte Länge aus 16 × 2 umgerechnet."));

    function draw(): void {
      if (!room) { map.replaceChildren(h("p", { class: "hz-empty", text: "Trage Länge und Breite ein oder nimm den Raum mit dem Handy auf." })); return; }
      const P = room.pts, xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), y1 = Math.max(...ys), W = Math.max(...xs) - x0, H = y1 - Math.min(...ys), u = Math.max(W, H) / 100, pad = 9 * u;
      const X = (p: Point) => `${(p.x - x0).toFixed(1)},${(y1 - p.y).toFixed(1)}`, line = (Q: Point[]) => Q.map(X).join(" "), walls = wallsOf(P);
      let s = `<polygon points="${line(P)}" fill="#ece7dc" stroke="#8c96a1" stroke-width="${2.4 * u}" stroke-linejoin="round"/>`;
      const thick = Math.max(pipe.outer, u * 0.55);
      lay?.circuits.forEach((c) => { const n = 28; pieces(c.path, n).forEach((q, i) => (s += `<polyline class="hz-run" style="--i:${i}" points="${line(q)}" fill="none" stroke="${heat(i / (n - 1))}" stroke-width="${thick}" stroke-linejoin="round" stroke-linecap="round"/>`)); });
      if (lay && lay.circuits.length > 1) lay.circuits.forEach((c, i) => { const M = { x: c.path.reduce((a, q) => a + q.x, 0) / c.path.length, y: c.path.reduce((a, q) => a + q.y, 0) / c.path.length }, far = (q: Point) => Math.hypot(q.x - M.x, q.y - M.y), q = c.path.reduce((a, b) => (far(b) < far(a) ? b : a)); s += `<circle cx="${q.x - x0}" cy="${y1 - q.y}" r="${3.6 * u}" fill="#14181d"/><text x="${q.x - x0}" y="${y1 - q.y + 1.7 * u}" font-size="${4.8 * u}" class="hz-no">${i + 1}</text>`; });
      walls.forEach((k, i) => {
        // die Zahl weicht dem gelben Punkt aus
        const c = i === wall && Math.abs(at - 0.5) * k.mm < 16 * u ? (at < 0.5 ? 0.75 : 0.25) : 0.5, m = { x: k.a.x + (k.b.x - k.a.x) * c + k.out.x * 5 * u, y: k.a.y + (k.b.y - k.a.y) * c + k.out.y * 5 * u }; let a = (-Math.atan2(k.b.y - k.a.y, k.b.x - k.a.x) * 180) / Math.PI; if (a > 90) a -= 180; if (a <= -90) a += 180;
        s += `<text class="hz-dim" font-size="${3.9 * u}" transform="translate(${X(m).replace(",", " ")}) rotate(${a.toFixed(1)})" y="${1.3 * u}">${room!.rough ? "≈ " : ""}${m2(k.mm)} m</text><line class="hz-wall" data-wall="${i}" x1="${k.a.x - x0}" y1="${y1 - k.a.y}" x2="${k.b.x - x0}" y2="${y1 - k.b.y}" stroke-width="${12 * u}"/>`;
      });
      const e = walls[wall];
      if (e) { const q = { x: e.a.x + (e.b.x - e.a.x) * at, y: e.a.y + (e.b.y - e.a.y) * at }; s += `<g class="hz-in" transform="translate(${X(q).replace(",", " ")}) rotate(${((-Math.atan2(e.out.y, e.out.x) * 180) / Math.PI).toFixed(1)}) scale(${u})"><circle r="4.2" fill="#ffd166" stroke="#14181d" stroke-width=".8"/><path d="M2.2 0h-4.4m1.7-1.8-1.8 1.8 1.8 1.8" fill="none" stroke="#14181d" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></g>`; }
      const box = svg(s, `${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`, "hz-plan"); box.removeAttribute("aria-hidden"); box.setAttribute("role", "img"); box.setAttribute("aria-label", lay ? `Verlegeplan mit ${lay.circuits.length} Heizkreisen` : "Raum ohne Rohre");
      box.addEventListener("click", (ev) => {
        const t = (ev.target as Element).closest<SVGLineElement>("[data-wall]"); if (!t) return;
        const g = t.ownerSVGElement!, p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(g.getScreenCTM()!.inverse()), k = walls[Number(t.dataset.wall)], q = { x: p.x + x0, y: y1 - p.y };
        wall = Number(t.dataset.wall); at = Math.max(0.03, Math.min(0.97, ((q.x - k.a.x) * (k.b.x - k.a.x) + (q.y - k.a.y) * (k.b.y - k.a.y)) / (k.mm * k.mm))); calc();
      });
      map.replaceChildren(box, h("p", { class: "hz-tip" }, h("i", { class: "hz-dot" }), "Hier kommen die Rohre rein. Tippe auf eine Wand, um das zu ändern."));
    }
    function sum(): void {
      if (!room) { result.replaceChildren(h("p", { class: "hz-wait", text: "Sobald der Raum feststeht, erscheint hier die Rohrlänge." })); return; }
      if (!lay) { result.replaceChildren(h("p", { class: "hz-warn", text: "In diesen Raum passt mit diesem Abstand kein Rohr." })); return; }
      const f = lay, n = f.circuits.length, top = max ?? pipe.max * 1000;
      const list = h("ol", { class: "hz-circ" }, ...f.circuits.map((c, i) => { const bar = h("i"); bar.style.width = `${Math.min(100, (c.length / top) * 100)}%`; return h("li", { class: c.length > top ? "hz-over" : "" }, h("b", { text: `Heizkreis ${i + 1}` }), h("span", { class: "hz-bar" }, bar), h("span", { class: "hz-len", text: `${m1(c.length)} m` })); }));
      const notes: string[] = [], tips = [`Mit ${SPARE * 100} % Reserve: ${whole(f.length * (1 + SPARE))} m. Jeder Heizkreis ist ein Stück Rohr ohne Verbindung im Boden.`];
      if (!f.ok) notes.push("Ein Heizkreis wird zu lang. Wähle eine andere Stelle für den Eingang, einen größeren Abstand oder ein dickeres Rohr.");
      const len = f.circuits.map((c) => c.length); if (n > 1 && Math.max(...len) > Math.min(...len) * 1.25) notes.push("Die Kreise sind verschieden lang. Am Verteiler muss die Wassermenge je Kreis eingestellt werden.");
      if (spacing < 2 * BEND * pipe.outer) tips.push(`Rohr ${pipeName(pipe)} darf nicht enger als ${(BEND * pipe.outer) / 10} cm Radius gebogen werden. Die Kehre in der Mitte legst du deshalb als größere Schlaufe.`);
      const sides = wallsOf(room.pts).map((k) => k.mm); if (f.area / 1e6 > SCREED.area || Math.max(...sides) > SCREED.side * 1000) notes.push("So ein großer Raum braucht eine Fuge im Estrich. Heizkreise so legen, dass sie nicht über die Fuge laufen.");
      result.replaceChildren(
        h("p", { class: "hz-big" }, h("strong", { id: "hz-total", text: `${whole(f.length)} m Rohr` }), h("span", { text: `${n === 1 ? "1 Heizkreis" : `${n} Heizkreise`} · ${room.rough ? "≈ " : ""}${m1(f.area / 1000)} m²` })),
        list,
        h("p", { class: "hz-small", text: `${feed === null ? "Ohne den Weg zum Verteiler, der ist noch offen. " : "Mit dem Weg zum Verteiler. "}${tips.join(" ")}` }),
        ...notes.map((t) => h("p", { class: "hz-warn", text: t })),
        h("div", { class: "hz-two" }, btn("In den Plan", () => put("plan"), "hz-main", "hz-plan-go"), btn("In 3D ansehen", () => put("3d"), "", "hz-3d-go")));
    }
    function put(then: "plan" | "3d"): void {
      if (!room || !lay || !guard()) return; const f = lay; let r = room;
      host.commit("Fußbodenheizung", (p) => { if (!r.page) { const key = room!.key; r = addTypedRoom(p, r); const mine = plan.rooms.find((q) => q.id === key); if (mine) { mine.from = r.id; dirty = true; } } insertFloor(p, r, f, { pipe, spacing, feed }); keep(p); });
      close(); host.show(then, `Fußbodenheizung liegt im Plan: ${whole(f.length)} m Rohr. „Rückgängig“ nimmt sie wieder heraus.`);
    }
    calc();
  }

  /* ---------- Geräte ---------- */
  function parts(): void {
    if (plan.rooms.length) { memory.setup.floor = plan.rooms.some((r) => r.floor); memory.setup.radiators = plan.rooms.some((r) => !r.floor); if (!isOpen(plan, "persons")) memory.setup.water = plan.persons > 0; }
    const s: Setup = memory.setup, qty = new Map<string, number>(), list = h("div", { class: "hz-parts" }), foot = h("footer", { class: "hz-foot" });
    const chosen = () => PARTS.filter((p) => (qty.get(p.id) ?? 0) > 0).map((part) => ({ part, qty: qty.get(part.id)! }));
    const preset = () => { qty.clear(); for (const p of PARTS) if (p.need(s) === "ja") qty.set(p.id, 1); fill(); };
    const ask = (text: string, opts: [string, string, () => boolean, () => void][]) => { const row = h("div", { class: "hz-chips" }), paint = () => row.replaceChildren(...opts.map(([id, name, on, set]) => { const b = btn(name, () => { set(); paint(); preset(); }, `hz-chip${on() ? " on" : ""}`, id); b.setAttribute("aria-pressed", String(on())); return b; })); paint(); return h("div", { class: "hz-ask" }, h("span", { text }), row); };
    const total = () => { const n = chosen().reduce((a, c) => a + c.qty, 0); foot.replaceChildren(h("strong", { id: "hz-count", text: n === 1 ? "1 Teil gewählt" : `${n} Teile gewählt` }), btn("In Plan und Stückliste", () => { const c = chosen(); if (!c.length) { host.toast("Wähle zuerst mindestens ein Teil.", true); return; } if (!guard()) return; host.commit("Geräte für die Wärmepumpe", (p) => { insertParts(p, c); keep(p); }); close(); host.show("plan", "Die Geräte stehen im Plan zum Verschieben, die Kleinteile in der Stückliste."); }, "hz-main", "hz-parts-go")); };
    function card(p: Part): HTMLElement {
      const need = p.need(s), say = () => { const q = qty.get(p.id) ?? 0; return p.unit === "m" && q ? "Meter offen" : String(q); }, n = h("output", { text: say() }), c = h("article", { class: "hz-part", "data-part": p.id });
      const set = (v: number) => { qty.set(p.id, Math.max(0, Math.min(p.unit === "m" ? 1 : 99, v))); n.textContent = say(); c.classList.toggle("on", qty.get(p.id)! > 0); total(); };
      const less = btn("−", () => set((qty.get(p.id) ?? 0) - 1), "hz-round"), more = btn("+", () => set((qty.get(p.id) ?? 0) + 1), "hz-round"); less.setAttribute("aria-label", `${p.name} weniger`); more.setAttribute("aria-label", `${p.name} mehr`);
      const url = p.look && thumb(p.look), pic = p.look ? h("span", { class: "hz-pic", "data-look": p.look }, url ? h("img", { src: url, alt: "" }) : null) : null;
      c.classList.toggle("on", (qty.get(p.id) ?? 0) > 0); if (!pic) c.classList.add("hz-flat");
      c.append(...(pic ? [pic] : []), h("div", { class: "hz-part-t" }, h("strong", { text: p.name }), h("small", { text: p.text }), h("em", { class: need === "ja" ? "hz-yes" : "hz-may", text: need === "ja" ? "gehört dazu" : `je nach Haus: ${p.when}` })), h("div", { class: "hz-step" }, less, n, more));
      return c;
    }
    function fill(): void {
      list.replaceChildren(...GROUPS.map((g) => { const P = PARTS.filter((p) => p.group === g && p.need(s) !== "nein"); return P.length ? h("section", {}, h("h3", { text: g }), h("div", { class: "hz-grid" }, ...P.sort((a, b) => Number(!!b.look) - Number(!!a.look)).map(card))) : h("section", { hidden: "" }); })); total();
    }
    body.append(h("section", { class: "hz-sec hz-asks" },
      ask("Was geht vom Außengerät ins Haus?", [["hz-mono", "Heizungswasser (Monoblock)", () => !s.split, () => { s.split = false; }], ["hz-split", "Kältemittel (Split)", () => s.split, () => { s.split = true; }]]),
      ask("Macht sie auch warmes Wasser?", [["hz-ww", "Ja", () => s.water, () => { s.water = true; }], ["hz-no-ww", "Nein", () => !s.water, () => { s.water = false; }]]),
      ask("Wie kommt die Wärme in die Räume?", [["hz-fbh", "Fußbodenheizung", () => s.floor, () => { s.floor = !s.floor; if (!s.floor) s.radiators = true; }], ["hz-hk", "Heizkörper", () => s.radiators, () => { s.radiators = !s.radiators; if (!s.radiators) s.floor = true; }]])), list,
      sources(PART_SOURCES, "Die Liste ist ein Vorschlag ohne Marken und Preise. Was dein Gerät schon eingebaut hat und wie groß alles sein muss, steht in der Anleitung des Herstellers und legt der Fachbetrieb fest. Die Bilder sind nur zur Anschauung."), foot);
    preset();
    void makeThumbs([...new Set(PARTS.flatMap((p) => (p.look ? [p.look] : [])))], (k, url) => { for (const e of body.querySelectorAll(`[data-look="${k}"]`)) if (!e.firstChild) e.append(h("img", { src: url, alt: "" })); }).then(() => { d.dataset.pics = "ok"; });
  }

  host.watch(foreign); go(view); d.showModal(); showMissing(d, () => asked(d)); title.tabIndex = -1; title.focus();
  return d;
}
