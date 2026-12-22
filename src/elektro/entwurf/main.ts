/** Interner Entwurf „Elektro“ im Leitungsplan: zeigt Bedienung und Rechenkern an zwei Beispielen. Wird nicht veröffentlicht (fehlt in vite.config.ts). */
import "../../dragPopups";
import "./icons";
import "../../style.css";
import "../../plan/plan.css";
import "../../bkb.css";
import "./entwurf.css";
import { applyIcons } from "../../icons";
import { setupRibbon } from "../../ribbon";
import { TRADES, tradeIcon } from "../../aufmass/trades";
import "../../mobile/shell";
import type { Point } from "../../viewport";
import { MAX_DROP, VERLEGEART, luminaires, type Verlegeart } from "../calc";
import { bom, build, kw, type Circuit, type Plan } from "../circuits";
import { halle, haus } from "../examples";
import { KIND, LEVEL_NAME, ZONES, area, devName, height, need, watt, type Dev, type Kind, type Level, type Room } from "../model";
import { besideWindow, outfit, sides } from "../outfit";
import { symbol } from "../symbols";
import { helpFor } from "./help";
import { show3d } from "./view3d";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const M = document.documentElement.classList.contains("m"), Q = new URLSearchParams(location.search);
const n2 = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const site = Q.get("projekt") === "halle" ? halle() : haus(), big = !site.wohnung, SYM = big ? 1050 : 330;
let plan: Plan = build(site), lanes = lanesOf(plan);
let tool = "select", sel: string | null = null, focus: string | null = null, ghosts: Dev[] = [], ghostRoom: string | null = null, cables = true, hover: Dev | null = null;
const view = { s: 0.05, x: 0, y: 0 };
const X = (p: Point) => view.x + p.x * view.s, Y = (p: Point) => view.y - p.y * view.s;
const world = (x: number, y: number): Point => ({ x: (x - view.x) / view.s, y: (view.y - y) / view.s });

/** Kabel, die ein Stück gemeinsam laufen, bekommen verschiedene Spuren */
function lanesOf(p: Plan): Map<string, number> {
  const g = p.site.grid, own = new Map<string, Set<number>>(), used: Set<number>[] = [], raw = new Map<string, number>();
  for (const c of p.circuits) {
    const s = new Set<number>();
    for (const b of c.route.branches) for (let i = 1; i < b.pts.length; i++) { const a = b.pts[i - 1], e = b.pts[i], k = Math.max(1, Math.round((Math.abs(e.x - a.x) + Math.abs(e.y - a.y)) / g)); for (let j = 0; j <= k; j++) s.add(Math.round((a.x + ((e.x - a.x) * j) / k) / g) * 5000 + Math.round((a.y + ((e.y - a.y) * j) / k) / g)); }
    own.set(c.id, s);
  }
  for (const c of [...p.circuits].sort((a, b) => own.get(b.id)!.size - own.get(a.id)!.size)) {
    let i = 0; for (; ; i++) { used[i] ??= new Set(); if (![...own.get(c.id)!].some((k) => used[i].has(k))) break; }
    for (const k of own.get(c.id)!) used[i].add(k); raw.set(c.id, i);
  }
  return new Map([...raw].map(([k, i]) => [k, i % 2 ? (i + 1) / 2 : -i / 2]));
}
const circuitOf = (d: Dev): Circuit | undefined => plan.circuits.find((c) => c.id === d.circuit);

/* ---------------- Plan zeichnen ---------------- */
const host = $("pl-canvas-host"), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
svg.setAttribute("class", "el-svg"); host.prepend(svg);
const wallPoly = (w: (typeof site.walls)[number]) => { const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), u = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l }, k = w.t / 2, e = w.t >= 240 ? k : 0; return { u, n: { x: -u.y, y: u.x }, a: { x: w.a.x - u.x * e, y: w.a.y - u.y * e }, b: { x: w.b.x + u.x * e, y: w.b.y + u.y * e } }; };
const pline = (P: Point[], cls: string, x = "") => `<polyline points="${P.map((p) => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`).join(" ")}" class="${cls}" ${x}/>`;

function wallsSvg(): string {
  let o = "";
  for (const t of [1, 0]) for (const w of site.walls) { const p = wallPoly(w); o += `<line x1="${X(p.a)}" y1="${Y(p.a)}" x2="${X(p.b)}" y2="${Y(p.b)}" class="${t ? "el-wall-o" : "el-wall"}" stroke-width="${w.t * view.s + (t ? 2 : 0)}"/>`; }
  for (const op of site.openings) {
    const w = site.walls.find((x) => x.id === op.wall)!, { u, n: q } = wallPoly(w), c = { x: w.a.x + u.x * op.at, y: w.a.y + u.y * op.at }, h = op.w / 2, at = (s: number, d: number) => ({ x: c.x + u.x * s + q.x * d, y: c.y + u.y * s + q.y * d });
    o += `<line x1="${X(at(-h, 0))}" y1="${Y(at(-h, 0))}" x2="${X(at(h, 0))}" y2="${Y(at(h, 0))}" class="el-gap" stroke-width="${w.t * view.s + 3}"/>`;
    for (const s of [-h, h]) o += pline([at(s, w.t / 2), at(s, -w.t / 2)], "el-jamb");
    if (op.kind === "window") for (const d of [w.t / 2, 0, -w.t / 2]) o += pline([at(-h, d), at(h, d)], "el-win");
    else if (op.w > 1500) o += pline([at(-h, 0), at(h, 0)], "el-win", 'stroke-dasharray="8 5"');
    else { const k = op.hinge ?? 1, d = op.into ?? 1, a = at(k * h, (d * w.t) / 2), b = at(k * h, d * (w.t / 2 + op.w)), e = at(-k * h, (d * w.t) / 2), r = op.w * view.s; const cross = (X(b) - X(a)) * (Y(e) - Y(a)) - (Y(b) - Y(a)) * (X(e) - X(a)); o += pline([a, b], "el-door") + `<path d="M${X(b)} ${Y(b)}A${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${X(e)} ${Y(e)}" class="el-door"/>`; }
  }
  return o;
}

function cablesSvg(): string {
  const gap = M ? 1.9 : 2.6, w = M ? 1.4 : 1.8; let o = "";
  for (const c of [...plan.circuits].sort((a, b) => Number(a.id === focus) - Number(b.id === focus))) {
    const on = focus === c.id, off = (lanes.get(c.id) ?? 0) * gap, F = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`, P = (p: Point) => F(X(p) + off, Y(p) + off), bd = plan.board.at;
    let d = "", dots = "";
    for (const b of c.route.branches) {
      const v = c.devs.find((x) => x.id === b.dev)!, q = b.pts, k = q.length - 1, e = q[k];
      // Anfang am Verteiler und Ende am Bauteil rechtwinklig anschließen
      const flat = k > 0 && q[k].y === q[k - 1].y, flat0 = k > 0 && q[0].y === q[1].y, home = Math.hypot(q[0].x - bd.x, q[0].y - bd.y) <= site.grid;
      const mid = q.map(P); if (k > 0) mid[k] = flat ? F(X(v.at), Y(e) + off) : F(X(e) + off, Y(v.at)); if (home && k > 0) mid[0] = `${F(X(bd), Y(bd))}L${flat0 ? F(X(bd), Y(q[0]) + off) : F(X(q[0]) + off, Y(bd))}`;
      d += `M${mid.join("L")}L${F(X(v.at), Y(v.at))}`;
      if (b !== c.route.branches[0]) dots += `<circle cx="${X(b.pts[0]) + off}" cy="${Y(b.pts[0]) + off}" r="${on ? 3 : 2}" fill="${c.color}"/>`;
    }
    const cls = `el-cable${on ? " on" : focus ? " dim" : ""}`;
    o += `<g class="${cls}" data-circuit="${c.id}"><path d="${d}" class="el-hit"/>${on ? `<path d="${d}" stroke="${c.color}" stroke-width="9" stroke-opacity=".25"/>` : ""}<path d="${d}" stroke="${c.color}" stroke-width="${on ? w + 1.2 : w}"/>${dots}</g>`;
  }
  return o;
}

function devSvg(d: Dev, cls = ""): string {
  const c = circuitOf(d), col = cls.includes("ghost") ? "#ffb74d" : c?.color ?? (KIND[d.kind].role === "daten" ? "#b9c4d0" : "#eef1f4"), s = Math.max(SYM * view.s, M ? 15 : 17), rot = d.dir === undefined ? 0 : -d.dir;
  const w = d.dir === undefined || cls.includes("free") ? 0 : wallOff(d);
  const r = ((d.dir ?? 0) * Math.PI) / 180, px = X(d.at) + Math.cos(r) * w * view.s, py = Y(d.at) - Math.sin(r) * w * view.s, dim = focus && c?.id !== focus && !cls ? " dim" : "";
  // Text im Zeichen bleibt lesbar
  const g = symbol(d).replace(/<text x="([-.\d]+)" y="([-.\d]+)"/g, (_, x, y) => `<text transform="translate(${x} ${y}) rotate(${-rot})"`);
  return `<g class="el-dev ${cls}${dim}${sel === d.id ? " sel" : ""}" data-dev="${d.id}" transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${rot}) scale(${s.toFixed(2)})" style="--c:${col}"><circle cx="${d.dir === undefined ? 0 : 0.4}" r=".72" class="el-pick"/>${g}</g>`;
}
function wallOff(d: Dev): number { for (const w of site.walls) if (Math.abs((w.b.x - w.a.x) * (d.at.y - w.a.y) - (w.b.y - w.a.y) * (d.at.x - w.a.x)) / Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) < 40 && Math.min(w.a.x, w.b.x) - 1 <= d.at.x && d.at.x <= Math.max(w.a.x, w.b.x) + 1 && Math.min(w.a.y, w.b.y) - 1 <= d.at.y && d.at.y <= Math.max(w.a.y, w.b.y) + 1) return w.t / 2; return 0; }

function draw(): void {
  const W = host.clientWidth, H = host.clientHeight, st = 1000 * view.s * (view.s < 0.03 ? 5 : 1); let grid = "";
  for (let x = view.x % st; x < W; x += st) grid += `M${x.toFixed(1)} 0V${H}`;
  for (let y = view.y % st; y < H; y += st) grid += `M0 ${y.toFixed(1)}H${W}`;
  const small = M || view.s < 0.035;
  let o = `<path d="${grid}" class="el-grid"/>`;
  for (const r of site.rooms) o += `<rect x="${X(r)}" y="${Y({ x: r.x, y: r.y + r.h })}" width="${r.w * view.s}" height="${r.h * view.s}" class="el-room${ghostRoom === r.id ? " on" : ""}" data-room="${r.id}"/>`;
  for (const b of site.blocks) o += `<rect x="${X(b)}" y="${Y({ x: b.x, y: b.y + b.h })}" width="${b.w * view.s}" height="${b.h * view.s}" rx="3" class="el-block"/><text x="${X({ x: b.x + b.w / 2, y: 0 })}" y="${Y({ x: 0, y: b.y + b.h / 2 })}" class="el-blockname">${b.name}</text>`;
  for (const t of site.trays) o += pline(t.pts, "el-tray-o", `stroke-width="${Math.max(16, 900 * view.s)}"`) + pline(t.pts, "el-tray", `stroke-width="${Math.max(16, 900 * view.s) - 3}"`);
  o += wallsSvg() + (cables ? cablesSvg() : "");
  for (const r of site.rooms) { const c = { x: r.x + r.w * (r.type === "flur" ? 0.27 : 0.5), y: r.y + r.h * (r.type === "flur" ? 0.5 : big && r.w > 20000 ? 0.36 : r.type === "bad" || r.type === "hausarbeit" ? 0.3 : 0.31) }; o += `<text x="${X(c)}" y="${Y(c)}" class="el-roomname${small ? " s" : ""}"><tspan>${r.name}</tspan>${r.type === "flur" ? `<tspan class="m2" dx="8">${n(area(r))} m²</tspan>` : `<tspan class="m2" x="${X(c)}" dy="1.35em">${n(area(r))} m²</tspan>`}</text>`; }
  o += site.devs.map((d) => devSvg(d)).join("") + ghosts.map((d) => devSvg(d, "ghost")).join("") + (hover ? devSvg(hover, "ghost") + hoverDims(hover) : "");
  for (const d of site.devs) if (d.from && !focus) o += `<g class="el-from" transform="translate(${X(d.at) + (d.dir === 180 ? -58 : 0)} ${Y(d.at) + 26})"><rect x="-34" y="-9" width="68" height="18" rx="9"/><text>aus ${d.from === "klima" ? "Klima" : "Lüftung"}</text></g>`;
  if (!small && !focus) for (const d of site.devs) { const c = circuitOf(d); if (!c || KIND[d.kind].role !== "fest") continue; const r = ((d.dir ?? 90) * Math.PI) / 180, k = Math.max(SYM * view.s, 17) * 1.32 + wallOff(d) * view.s; o += `<text x="${X(d.at) + Math.cos(r) * k}" y="${Y(d.at) - Math.sin(r) * k}" class="el-tag" fill="${c.color}">${c.id}</text>`; }
  svg.innerHTML = o;
}
/** Maße zu den Ecken, solange ein Bauteil an der Maus hängt */
function hoverDims(d: Dev): string {
  const r = site.rooms.find((x) => x.id === d.room), s = r && sides(site, r).find((x) => x.dir === d.dir); if (!s) return "";
  const t = (d.at.x - s.a.x) * s.u.x + (d.at.y - s.a.y) * s.u.y, k = wallOff(d) + 30 / view.s, nr = (s.dir * Math.PI) / 180, at = (v: number) => ({ x: s.a.x + s.u.x * v + Math.cos(nr) * k, y: s.a.y + s.u.y * v + Math.sin(nr) * k });
  const lab = (a: number, b: number) => { const m = at((a + b) / 2); return pline([at(a), at(b)], "el-dim") + `<g transform="translate(${X(m)} ${Y(m)})" class="el-dimt"><rect x="-27" y="-10" width="54" height="20" rx="5"/><text>${n2(Math.abs(b - a) / 1000)} m</text></g>`; };
  return lab(0, t) + lab(t, s.len);
}
function fit(room?: Room): void {
  const xs = room ? [room.x, room.x + room.w] : site.walls.flatMap((w) => [w.a.x, w.b.x]), ys = room ? [room.y, room.y + room.h] : site.walls.flatMap((w) => [w.a.y, w.b.y]), W = host.clientWidth, H = host.clientHeight, m = room ? 0.62 : M ? 0.92 : 0.86;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  view.s = Math.min((W * m) / (x1 - x0), ((H - (M ? 20 : 40)) * m) / (y1 - y0)); view.x = W / 2 - ((x0 + x1) / 2) * view.s; view.y = H / 2 + ((y0 + y1) / 2) * view.s + (M ? 0 : 6); draw();
}
function zoom(f: number, cx = host.clientWidth / 2, cy = host.clientHeight / 2): void { view.x = cx - (cx - view.x) * f; view.y = cy - (cy - view.y) * f; view.s *= f; draw(); }

/* ---------------- Fenster an der Arbeitsstelle ---------------- */
let pop: HTMLElement | null = null;
function closePop(): void { pop?.remove(); pop = null; ghosts = []; ghostRoom = null; }
function openPop(title: string, icon: string, body: string, at?: { x: number; y: number; left?: number }, cls = ""): HTMLElement {
  pop?.remove();
  const e = document.createElement("div"); e.className = `el-pop ${cls}`; e.setAttribute("role", "dialog"); e.setAttribute("aria-label", title);
  e.innerHTML = `<header><span data-icon="${icon}" data-icon-size="20"></span><b>${esc(title)}</b><button type="button" class="el-x" aria-label="Schließen">×</button></header><div class="el-body">${body}</div>`;
  applyIcons(e); (M ? document.body : host).append(e); pop = e;
  e.querySelector(".el-x")!.addEventListener("click", () => { closePop(); sel = focus = null; draw(); });
  if (!M) { const W = host.clientWidth, H = host.clientHeight, w = e.offsetWidth, h = e.offsetHeight, p = at ?? { x: W - w - 24, y: 24 }; let x = p.x + 46; if (x + w > W - 12) x = (p.left ?? p.x) - w - 46; e.style.left = `${Math.max(12, Math.min(W - w - 12, x))}px`; e.style.top = `${Math.max(12, Math.min(H - h - 12, p.y - h / 3))}px`; }
  return e;
}
const btn = (id: string, t: string, cls = "") => `<button type="button" data-do="${id}" class="${cls}">${t}</button>`;
const bar3 = (name: string, val: string, lim: string, f: number, ok: boolean) => `<div class="el-meter${ok ? "" : " bad"}"><div><span>${name}</span><b>${val}</b><small>${lim}</small></div><i><u style="width:${Math.min(100, f * 100).toFixed(0)}%"></u></i></div>`;
function cableHtml(c: Circuit): string {
  const k = c.cable, why = { mindest: "Der übliche Mindestquerschnitt reicht.", belastbarkeit: "Dünner ginge nicht, das Kabel würde zu warm.", spannungsfall: "Dünner ginge nicht, dafür ist der Weg zu lang.", abschaltung: "Dünner ginge nicht, die Sicherung würde zu spät auslösen." }[k.reason];
  return `<div class="el-result${k.ok ? "" : " bad"}"><span class="el-swatch" style="background:${c.color}"></span><div><b>${c.cableName} mm²</b><small>Sicherung ${k.curve}${k.fuse}${c.rcd.startsWith("FI") ? ` · ${c.rcd}` : ""}</small></div><em>${k.ok ? "passt" : "reicht nicht"}</em></div>
  ${bar3("Kabel verträgt", `${n(k.iz)} A`, `nötig ${k.fuse} A`, k.fuse / k.iz, k.iz >= k.fuse)}${bar3("Spannungsfall", `${n(k.drop, 2)} %`, `erlaubt ${MAX_DROP} %`, k.drop / MAX_DROP, k.drop <= MAX_DROP)}${bar3("Strom bei Kurzschluss", `${n(k.ik, 0)} A`, `nötig ${k.ia} A`, k.ia / k.ik, k.ik >= k.ia)}
  <p class="el-why">${why} Weitester Weg <b>${n(c.route.far)} m</b>, möglich bis ${n(k.maxLength, 0)} m.</p>`;
}
const screen = (p: Point) => ({ x: X(p), y: Y(p) });

function selectDev(id: string): void {
  const d = site.devs.find((x) => x.id === id)!; sel = id; focus = d.circuit ?? null; setTool("select", false); draw();
  if (d.kind === "verteiler") { board(); return; }
  const c = circuitOf(d), r = site.rooms.find((x) => x.id === d.room), role = KIND[d.kind].role;
  const opts = (["steckdose", "steckdose2", "steckdose3"] as Kind[]).map((k) => `<option${k === d.kind ? " selected" : ""}>${KIND[k].name}</option>`).join("");
  const e = openPop(devName(d), role === "steckdose" ? "el-socket" : role === "licht" ? "el-lamp" : role === "schalter" ? "el-switch" : role === "daten" ? "el-lan" : "el-machine", `
    <div class="el-fields">${role === "steckdose" ? `<label>Art<select>${opts}</select></label>` : role === "fest" ? `<label>Leistung<span class="el-unit"><input inputmode="decimal" value="${watt(d) ? n(watt(d) / 1000) : "–"}" /><i>kW</i></span></label>` : `<label>Raum<select><option>${r?.name ?? ""}</option></select></label>`}
    <label>Höhe<span class="el-unit"><input inputmode="decimal" data-f="z" value="${n(height(d) / 10, 0)}" /><i>cm</i></span></label>
    ${c ? `<label class="wide">Stromkreis<select><option>${c.id} · ${esc(c.name)}</option><option>Neuer Stromkreis</option></select></label>` : ""}</div>
    ${d.from ? `<p class="el-note">Steht schon im Bereich ${d.from === "klima" ? "Klima" : "Lüftung"}. Leistung und Platz sind von dort übernommen.</p>` : ""}
    ${c ? cableHtml(c) : ""}<div class="el-acts">${d.dir !== undefined ? btn("wall", "Wand ansehen") : ""}${btn("ok", "Fertig", "primary")}</div>`, screen(d.at));
  e.querySelector('[data-do="wall"]')?.addEventListener("click", () => wallView(d));
  e.querySelector('[data-do="ok"]')!.addEventListener("click", () => { closePop(); sel = focus = null; draw(); });
  e.querySelector('[data-f="z"]')?.addEventListener("change", (ev) => { const v = parseFloat((ev.target as HTMLInputElement).value.replace(",", ".")); if (v >= 0) { d.z = v * 10; rebuild(); selectDev(id); } });
}
function rebuild(): void { plan = build(site); lanes = lanesOf(plan); tree(); draw(); }

function outfitPop(r: Room, level: Level = 1): void {
  ghostRoom = r.id; ghosts = outfit(site, r, level); if (M) fit(r); else draw();
  const w = need(r, level), k = (role: string) => ghosts.filter((d) => KIND[d.kind].role === role).length;
  const e = openPop(`${r.name} ausstatten`, "el-room", `<p class="el-sub">${n(area(r))} m² · orange ist die Vorschau im Plan</p>
    <div class="el-seg">${([1, 2, 3] as Level[]).map((l) => `<button type="button" data-l="${l}" aria-pressed="${l === level}">${LEVEL_NAME[l].replace(" (DIN 18015-2)", "")}</button>`).join("")}</div>
    <ul class="el-counts"><li><b>${w.sockets + w.media}</b> Steckdosen${w.media ? `<small>davon ${w.media} für PC und TV</small>` : ""}</li><li><b>${k("licht")}</b> Leuchten</li><li><b>${k("schalter")}</b> Schalter${w.light > 1 ? "<small>Serienschalter an der Tür</small>" : "<small>an der Türgriffseite</small>"}</li><li><b>${k("daten")}</b> Netzwerkdosen</li></ul>
    <p class="el-why">„Mindestens“ entspricht DIN 18015-2. Danach kannst du alles verschieben, ändern oder löschen.</p>
    <div class="el-acts">${btn("no", "Abbrechen")}${btn("ok", "Übernehmen", "primary")}</div>`, { x: X({ x: r.x + r.w, y: 0 }) - 10, left: X(r) + 20, y: Y({ x: 0, y: r.y + r.h / 2 }) });
  e.querySelectorAll<HTMLElement>("[data-l]").forEach((b) => b.addEventListener("click", () => outfitPop(r, Number(b.dataset.l) as Level)));
  e.querySelector('[data-do="no"]')!.addEventListener("click", () => { closePop(); draw(); });
  e.querySelector('[data-do="ok"]')!.addEventListener("click", () => { site.devs = site.devs.filter((d) => d.room !== r.id || KIND[d.kind].role === "fest"); site.devs.push(...ghosts); closePop(); rebuild(); setTool("select"); });
}

function calcPop(id = focus ?? plan.circuits.find((c) => c.cable.reason === "spannungsfall")?.id ?? plan.circuits[2].id): void {
  focus = id; draw(); const c = plan.circuits.find((x) => x.id === id)!;
  const e = openPop("Kabel berechnen", "calc", `<div class="el-fields"><label class="wide">Stromkreis<select data-f="c">${plan.circuits.map((x) => `<option value="${x.id}"${x.id === id ? " selected" : ""}>${x.id} · ${esc(x.name)}</option>`).join("")}</select></label>
    <label class="wide">Verlegung<select data-f="v">${(Object.keys(VERLEGEART) as Verlegeart[]).map((v) => `<option value="${v}"${v === site.verlegeart ? " selected" : ""}>${VERLEGEART[v]}</option>`).join("")}</select></label>
    <label>Kabel nebeneinander<input inputmode="numeric" data-f="g" value="${site.grouped}" /></label><label>Umgebung<span class="el-unit"><input inputmode="decimal" data-f="t" value="${site.temp}" /><i>°C</i></span></label></div>${cableHtml(c)}
    <div class="el-acts">${btn("ok", "Übernehmen", "primary")}</div>`);
  const upd = () => { const q = (f: string) => e.querySelector<HTMLInputElement>(`[data-f="${f}"]`)!.value; site.verlegeart = q("v") as Verlegeart; site.grouped = Math.max(1, Number(q("g")) || 1); site.temp = Number(q("t")) || 25; rebuild(); calcPop(q("c")); };
  e.querySelectorAll("[data-f]").forEach((x) => x.addEventListener("change", upd));
  e.querySelector('[data-do="ok"]')!.addEventListener("click", () => { closePop(); focus = null; draw(); });
}

let lamp = { lux: 300, lumen: 20000, eta: 0.85, wf: 0.8 };
function lightPop(r = site.rooms[0]): void {
  if (!big) lamp = { ...lamp, lumen: lamp.lumen === 20000 ? 2500 : lamp.lumen };
  const a = luminaires(lamp.lux, r.h / 1000, r.w / 1000, lamp.lumen, lamp.eta, lamp.wf); ghostRoom = r.id;
  ghosts = Array.from({ length: a.rows * a.cols }, (_, i) => ({ id: `g${i}`, kind: (big ? "hallenstrahler" : "leuchte") as Kind, room: r.id, at: { x: r.x + ((i % a.cols) + 0.5) * (r.w / a.cols), y: r.y + (Math.floor(i / a.cols) + 0.5) * (r.h / a.rows) } }));
  const hide = site.devs.filter((d) => d.room === r.id && KIND[d.kind].role === "licht"); site.devs = site.devs.filter((d) => !hide.includes(d)); cables = false; draw(); site.devs.push(...hide);
  const f = (k: string, l: string, v: number, u = "") => `<label>${l}<span class="el-unit"><input inputmode="decimal" data-f="${k}" value="${n(v, 2)}" /><i>${u}</i></span></label>`;
  const e = openPop("Licht berechnen", "el-light", `<p class="el-sub">${r.name} · ${n(area(r), 0)} m²</p><div class="el-fields"><label class="wide">Was wird hier gemacht?<select data-f="lux">${[[200, "Lager, grobe Montage"], [300, "Mittlere Montage"], [500, "Feine Montage, Schreibtisch"], [750, "Prüfen, sehr feine Arbeit"]].map(([v, t]) => `<option value="${v}"${v === lamp.lux ? " selected" : ""}>${t} (${v} Lux)</option>`).join("")}</select></label>${f("lumen", "Licht je Leuchte", lamp.lumen, "lm")}${f("eta", "Raum und Leuchte", lamp.eta)}</div>
    <div class="el-result"><span class="el-swatch" style="background:#ffd54a"></span><div><b>${a.rows * a.cols} Leuchten</b><small>${a.rows} Reihen mit je ${a.cols}</small></div><em>${n(a.lux, 0)} Lux</em></div>
    <p class="el-why">Mit 20 % Zuschlag für Staub und Alterung. Überschlag für Planung und Angebot, den Nachweis macht das Lichtprogramm des Herstellers.</p><div class="el-acts">${btn("no", "Abbrechen")}${btn("ok", "Übernehmen", "primary")}</div>`, { x: host.clientWidth * 0.62, y: host.clientHeight * 0.5 });
  const end = () => { closePop(); cables = true; draw(); };
  e.querySelectorAll<HTMLInputElement>("[data-f]").forEach((x) => x.addEventListener("change", () => { const v = parseFloat(x.value.replace(/\./g, "").replace(",", ".")); if (v > 0) (lamp as Record<string, number>)[x.dataset.f!] = v; lightPop(r); }));
  e.querySelector('[data-do="no"]')!.addEventListener("click", end);
  e.querySelector('[data-do="ok"]')!.addEventListener("click", () => { site.devs = site.devs.filter((d) => d.room !== r.id || KIND[d.kind].role !== "licht"); site.devs.push(...ghosts.map((d, i) => ({ ...d, id: `l${i}` }))); end(); rebuild(); });
}

function checkPop(): void {
  const c = plan.checks, bad = c.filter((x) => x.level === "fehler").length, hin = c.filter((x) => x.level === "hinweis").length;
  const e = openPop("Plan prüfen", "check", `<p class="el-sub">${bad ? `${bad} Fehler` : "Keine Fehler"} · ${hin} Hinweise · ${c.length - bad - hin} in Ordnung</p><ul class="el-checks">${c.map((x, i) => `<li class="${x.level}" data-i="${i}"><i>${x.level === "ok" ? "✓" : "!"}</i><div><b>${esc(x.title)}</b><span>${esc(x.text)}</span>${x.rule ? `<small>${x.rule}</small>` : ""}</div>${x.dev ? "<em>Zeigen</em>" : ""}</li>`).join("")}</ul>`, undefined, "wide");
  e.querySelectorAll<HTMLElement>("[data-i]").forEach((l) => l.addEventListener("click", () => { const d = c[Number(l.dataset.i)].dev; if (d) selectDev(d); }));
}

/* ---------------- Große Ansichten ---------------- */
let stop3d: (() => void) | null = null;
function sheet(title: string, sub: string, body: string, cls = ""): HTMLElement {
  closePop(); $("el-sheet")?.remove(); stop3d?.(); stop3d = null;
  const e = document.createElement("section"); e.id = "el-sheet"; e.className = `el-sheet ${cls}`; e.setAttribute("aria-label", title);
  e.innerHTML = `<header><h2>${esc(title)}</h2><span>${esc(sub)}</span><button type="button" class="el-back">Zurück zum Plan</button></header><div class="el-sheetbody">${body}</div>`;
  (M ? document.body : host).append(e); e.querySelector(".el-back")!.addEventListener("click", () => { stop3d?.(); stop3d = null; e.remove(); setTool("select"); });
  return e;
}

function wallView(d?: Dev): void {
  d ??= site.devs.find((x) => x.kind === "steckdose2" && x.room === "ku") ?? site.devs.find((x) => x.dir !== undefined && KIND[x.kind].role === "steckdose")!;
  const r = site.rooms.find((x) => x.id === d.room)!, ss = sides(site, r), s = ss.find((x) => x.dir === d.dir) ?? ss[0], H = site.ceiling, L = s.len, pos = (p: Point) => (p.x - s.a.x) * s.u.x + (p.y - s.a.y) * s.u.y;
  // von innen gesehen läuft die Wand nach links, deshalb gespiegelt
  const fx = (v: number) => L - v, on = site.devs.filter((x) => x.room === r.id && x.dir === s.dir), pad = 520, z = (v: number) => H - v, band = (y0: number, y1: number, t: string) => `<rect x="0" y="${z(y1)}" width="${L}" height="${y1 - y0}" class="wz"/><text x="${L + 60}" y="${z((y0 + y1) / 2)}" class="wt" dominant-baseline="middle">${t}</text>`;
  let o = `<rect x="0" y="0" width="${L}" height="${H}" class="wbg"/>` + band(ZONES.low[0] * 10, ZONES.low[1] * 10, "15–45 cm") + band(ZONES.mid[0] * 10, ZONES.mid[1] * 10, "100–130 cm") + band(H - ZONES.top[1] * 10, H - ZONES.top[0] * 10, "15–45 cm ab Decke");
  const vz: [number, number][] = [[100, 300], [L - 300, L - 100]]; let ops = "";
  for (const op of site.openings) {
    const w = site.walls.find((x) => x.id === op.wall)!, l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), c = { x: w.a.x + ((w.b.x - w.a.x) * op.at) / l, y: w.a.y + ((w.b.y - w.a.y) * op.at) / l }, t = pos(c), dd = Math.abs((c.x - s.a.x) * -s.u.y + (c.y - s.a.y) * s.u.x), par = Math.abs(((w.b.x - w.a.x) * s.u.x + (w.b.y - w.a.y) * s.u.y) / l);
    if (dd > 260 || t < 0 || t > L || par < 0.9) continue;
    const x = fx(t) - op.w / 2, sill = op.sill ?? 0; vz.push([x - 300, x - 100], [x + op.w + 100, x + op.w + 300]);
    ops += `<g class="wo"><rect x="${x}" y="${z(sill + op.h)}" width="${op.w}" height="${op.h}"/>${op.kind === "window" ? `<path d="M${x + op.w / 2} ${z(sill + op.h)}V${z(sill)}"/>` : `<circle cx="${x + 90}" cy="${z(1050)}" r="28"/>`}<text x="${x + op.w / 2}" y="${z(sill + op.h / 2)}">${op.kind === "window" ? "Fenster" : "Tür"}</text></g>`;
  }
  for (const [a, b] of vz) o += `<rect x="${Math.max(0, a)}" y="0" width="${b - Math.max(0, a)}" height="${H}" class="wz v"/>`;
  o += ops;
  // Kabel: oben waagerecht, dann senkrecht zum Bauteil
  const top = H - 300, by = new Map<Circuit, Dev[]>(); for (const x of on) { const c = circuitOf(x); if (c) by.set(c, [...(by.get(c) ?? []), x]); }
  [...by].forEach(([c, ds], i) => { const y = z(top - i * 34 + 40), xs = ds.map((x) => fx(besideWindow(site, x)?.t ?? pos(x.at))), a = xs.some((v) => v > L / 2) && !xs.some((v) => v < L / 2) ? L : 0; o += `<path d="M${a} ${y}H${a ? Math.min(...xs) : Math.max(...xs)}${ds.map((x) => { const q = besideWindow(site, x), px = fx(pos(x.at)); return q ? `M${fx(q.t)} ${y}V${z(height(x))}H${px}` : `M${px} ${y}V${z(height(x))}`; }).join("")}" stroke="${c.color}" class="wc"/>`; o += `<text x="${a ? L - 60 - i * 1000 : 60 + i * 1000}" y="${z(top + 40) - 24}" class="wt" text-anchor="${a ? "end" : "start"}" style="fill:${c.color}">${c.id} · ${c.cableName}</text>`; });
  for (const x of on) {
    const k = KIND[x.kind].sockets ?? 1, w = KIND[x.kind].role === "fest" ? 220 : 81 * k + 20, px = fx(pos(x.at)), py = z(height(x)), hl = x.id === d.id, cc = circuitOf(x)?.color ?? "#b9c4d0", role = KIND[x.kind].role;
    o += `<g class="wd${hl ? " on" : ""}" data-dev="${x.id}"><rect x="${px - w / 2}" y="${py - (role === "fest" ? 110 : 50)}" width="${w}" height="${role === "fest" ? 220 : 100}" rx="16" style="stroke:${cc}"/>` + (role === "steckdose" ? Array.from({ length: k }, (_, i) => `<circle cx="${px + (i - (k - 1) / 2) * 81}" cy="${py}" r="29"/>`).join("") : role === "schalter" ? `<path d="M${px - 30} ${py}H${px + 30}"/>` : "") + `</g>`;
    if (role === "fest") o += `<text x="${px}" y="${py + 190}" class="wt" text-anchor="middle">${esc(devName(x))}</text>`;
  }
  // Maßkette unten
  const xs = [0, ...on.filter((x) => height(x) < 700).map((x) => fx(pos(x.at))).sort((a, b) => a - b), L];
  for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 60) o += `<path d="M${xs[i - 1]} ${H + 150}H${xs[i]}M${xs[i - 1]} ${H + 105}v90M${xs[i]} ${H + 105}v90" class="wm"/><text x="${(xs[i] + xs[i - 1]) / 2}" y="${H + 255}" class="wt m" text-anchor="middle">${n2((xs[i] - xs[i - 1]) / 1000)}</text>`;
  const hz = fx(pos(d.at)); o += `<path d="M${hz + 170} ${z(0)}V${z(height(d))}M${hz + 125} ${z(0)}h90M${hz + 125} ${z(height(d))}h90" class="wm"/><text x="${hz + 235}" y="${z(height(d) / 2)}" class="wt m" dominant-baseline="middle">${n(height(d) / 10, 0)} cm</text>`;
  const e = sheet(`${r.name}: Wand von vorn`, `${n2(L / 1000)} m breit, ${n2(H / 1000)} m hoch`, `<div class="el-wallbox"><svg viewBox="${-120} ${-120} ${L + pad + (M ? 480 : 380)} ${H + 480}" class="el-wallsvg">${o}</svg></div><p class="el-legend"><i class="z"></i>Hier dürfen Kabel in der Wand liegen (DIN 18015-3)</p><p class="el-legend"><i class="d"></i>Bauteil antippen, um Art und Höhe zu ändern${M ? ". Zur Seite wischen zeigt die ganze Wand." : ""}</p>`);
  e.querySelectorAll<SVGElement>("[data-dev]").forEach((g) => g.addEventListener("click", () => wallView(site.devs.find((x) => x.id === g.dataset.dev))));
}

function board(): void {
  const p = plan, W = p.rows[0].reduce((s, m) => s + m.te, 0), maxL = Math.max(...p.load.l, 1), ph = (c: Circuit) => (c.phase === null ? "L1–L3" : `L${c.phase + 1}`);
  const rows = p.rows.map((r) => `<div class="bd-row${W > 14 ? " dense" : ""}" style="grid-template-columns:repeat(${W},1fr)">${r.map((m) => m.kind === "free" ? `<div class="bd-m free" style="grid-column:span ${m.te}">${m.label ? `<b>${m.label}</b><small>${m.sub}</small>` : ""}</div>` : `<div class="bd-m ${m.kind}" data-c="${m.circuit ?? ""}" style="grid-column:span ${m.te};--c:${m.color ?? "#8a95a3"}"><b>${m.kind === "ls" ? m.sub : m.label.replace("Haupt-schalter", "Hauptschalter")}</b><i></i><small>${m.kind === "ls" ? m.label : m.sub}</small></div>`).join("")}</div>`).join("");
  const list = p.circuits.map((c) => `<tr data-c="${c.id}"><td><span class="el-swatch" style="background:${c.color}"></span>${c.id}</td><td>${esc(c.name)}</td><td>${c.watt === null ? "Steckdosen" : c.watt < 1000 ? `${n(c.watt, 0)} W` : kw(c.watt)}</td><td>${c.cable.curve}${c.cable.fuse}</td><td>${c.cableName.replace("NYM-J ", "")}</td><td>${n(c.route.far, 0)} m</td><td>${n(c.cable.drop)} %</td><td>${ph(c)}</td><td>${c.rcd}</td></tr>`).join("");
  const load = `<div class="bd-load">${p.load.l.map((w, i) => `<div><span>L${i + 1}</span><i><u style="width:${((w / maxL) * 92).toFixed(0)}%"></u></i><b>${kw(w)}</b></div>`).join("")}<p>Angeschlossen ${kw(p.load.installed)}, gleichzeitig gerechnet ${n(site.g * 100, 0)} %: ${kw(p.load.used)}, höchstens ${n(p.load.amp, 0)} A von ${site.feeder.fuse} A.</p></div>`;
  const e = sheet(p.board.name ?? "Verteiler", `${p.rows.length} Reihen · ${n(p.free * 100, 0)} % Reserve · ${p.circuits.length} Stromkreise`, `<div class="bd"><div class="bd-box">${rows}</div>${load}</div><div class="bd-list"><table><thead><tr><th>Kreis</th><th>Versorgt</th><th>Leistung</th><th>Sicherung</th><th>Kabel mm²</th><th>Weg</th><th>Spannungs-<br>fall</th><th>Phase</th><th>Schutz</th></tr></thead><tbody>${list}</tbody></table></div>`, "split");
  e.querySelectorAll<HTMLElement>("[data-c]").forEach((x) => x.addEventListener("mouseenter", () => e.querySelectorAll<HTMLElement>("[data-c]").forEach((y) => y.classList.toggle("on", !!x.dataset.c && y.dataset.c === x.dataset.c))));
}

function bomView(): void {
  const b = bom(plan); let g = "";
  sheet("Stückliste", "Automatisch aus dem Plan gezählt", `<div class="el-bom">${b.map((r) => `${r.group !== g ? `${g ? "</tbody></table></div>" : ""}<div class="el-bomg"><h3>${(g = r.group)}</h3><table><tbody>` : ""}<tr><td>${esc(r.name)}${r.note ? `<small>${esc(r.note)}</small>` : ""}</td><td>${n(r.qty, 0)} ${r.unit}</td></tr>`).join("")}</tbody></table></div></div><div class="el-acts sticky">${btn("x", "Verschnitt: 10 %")}${btn("y", "Als Tabelle speichern")}${btn("z", "Ins Angebot übernehmen", "primary")}</div>`);
}
async function view3(inside = false): Promise<void> {
  if (!inside) { const e = sheet("3D-Ansicht", M ? "Ziehen dreht, zwei Finger zoomen" : "Ziehen dreht, Mausrad zoomt", `<div class="el-3d"></div>${M ? "" : `<div class="el-3dlist">${plan.circuits.map((c) => `<span><i style="background:${c.color}"></i>${c.id} ${esc(c.name)}</span>`).join("")}</div>`}`, "full"); stop3d = await show3d(e.querySelector<HTMLElement>(".el-3d")!, plan, lanes); (window as unknown as Record<string, unknown>).__ready = true; return; }
  // Handy: Dose mit der Kamera setzen (Kamerabild hier nachgestellt)
  site.devs = site.devs.filter((d) => d.room !== "bu"); const r = site.rooms.find((x) => x.id === "bu")!, all = outfit(site, r, 1).filter((d) => d.dir === 0 || d.dir === 90); site.devs.push(...all); plan = build(site);
  const e = document.createElement("section"); e.className = "el-cam"; e.innerHTML = `<div class="el-3d"></div><div class="el-camtop"><span class="el-camarea"></span><b>Büro</b><small>Kamerabild nachgestellt</small></div><div class="el-aim"><i></i></div><div class="el-camtip"><b>Steckdose 2-fach</b><span>30 cm hoch · 1,20 m bis zur Ecke</span></div><div class="el-campick">${[0, 1, 2, 3].map((i) => `<button type="button" aria-pressed="${i === 0}"><span data-icon="${["el-socket", "el-switch", "el-lamp", "el-lan"][i]}" data-icon-size="26"></span>${["Steckdose", "Schalter", "Leuchte", "Daten"][i]}</button>`).join("")}</div><button type="button" class="el-camset primary">Hier setzen</button>`;
  e.querySelector(".el-camarea")!.append(tradeIcon("elektro"), " Elektro"); applyIcons(e); document.body.append(e);
  stop3d = await show3d(e.querySelector<HTMLElement>(".el-3d")!, plan, lanes, { inside: { eye: [11300, 6900, 1550], to: [9000, 8900, 760], fov: 62 } });
}

/* ---------------- Werkzeuge ---------------- */
const PLACE: Record<string, Kind> = { steckdose2: "steckdose2", schalter: "schalter", leuchte: "leuchte", geraet: "geraet", lan: "lan", rauchmelder: "rauchmelder" };
const HINT: Record<string, string> = { select: M ? "Bauteil oder Kabel antippen." : "Bauteil oder Kabel antippen. Ziehen verschiebt die Ansicht, Mausrad zoomt.", outfit: "Raum antippen. Steckdosen, Schalter und Leuchten erscheinen als Vorschau." };
function setTool(t: string, clear = true): void {
  tool = t; hover = null; if (clear) { closePop(); sel = focus = null; }
  document.querySelectorAll<HTMLElement>("[data-el]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.el === t && !b.classList.contains("rb-cta"))));
  $("pl-hint").textContent = HINT[t] ?? (PLACE[t] ? "An die Wand fahren und klicken. Das Kabel legt sich danach von selbst." : HINT.select);
  $("pl-panel").innerHTML = helpFor(t); draw();
}
function run(t: string): void {
  if (t === "cables") { cables = !cables; draw(); return; }
  setTool(t); $("el-sheet")?.remove();
  const f: Record<string, () => void> = { calc: () => calcPop(), circuits: () => board(), light: () => lightPop(), wall: () => wallView(), "3d": () => void view3(), check: checkPop, board, bom: bomView }; f[t]?.();
}
function snapWall(kind: Kind, p: Point): Dev | null {
  const free = KIND[kind].role === "licht" || KIND[kind].role === "melder", r = site.rooms.find((q) => p.x >= q.x - 200 && p.x <= q.x + q.w + 200 && p.y >= q.y - 200 && p.y <= q.y + q.h + 200); if (!r) return null;
  if (free) return { id: `n${Date.now()}`, kind, room: r.id, at: p };
  let best: Dev | null = null, bd = Infinity;
  for (const s of sides(site, r)) { const t = Math.max(100, Math.min(s.len - 100, Math.round(((p.x - s.a.x) * s.u.x + (p.y - s.a.y) * s.u.y) / 50) * 50)), d = Math.abs((p.x - s.a.x) * -s.u.y + (p.y - s.a.y) * s.u.x); if (d < bd) { bd = d; best = { id: `n${Date.now()}`, kind, room: r.id, dir: s.dir, at: { x: s.a.x + s.u.x * t, y: s.a.y + s.u.y * t } }; } }
  return best;
}
let drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
const local = (e: PointerEvent | WheelEvent) => { const b = svg.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
svg.addEventListener("pointerdown", (e) => { const p = local(e); drag = { ...p, vx: view.x, vy: view.y, moved: false }; svg.setPointerCapture(e.pointerId); });
svg.addEventListener("pointermove", (e) => {
  const p = local(e);
  if (drag) { if (Math.hypot(p.x - drag.x, p.y - drag.y) > 5) drag.moved = true; if (drag.moved) { view.x = drag.vx + p.x - drag.x; view.y = drag.vy + p.y - drag.y; draw(); } return; }
  if (PLACE[tool]) { hover = snapWall(PLACE[tool], world(p.x, p.y)); draw(); }
});
svg.addEventListener("pointerup", (e) => {
  const d = drag; drag = null; if (!d || d.moved) return; const p = local(e);
  if (PLACE[tool]) { const v = snapWall(PLACE[tool], world(p.x, p.y)); if (v) { site.devs.push(v); hover = null; rebuild(); selectDev(v.id); } return; }
  const el = document.elementsFromPoint(e.clientX, e.clientY), hit = (k: string) => (el.map((x) => x.closest<SVGElement>(`[data-${k}]`)).find((x) => x && svg.contains(x)) as SVGElement | undefined)?.dataset[k];
  if (tool === "outfit") { const r = site.rooms.find((x) => x.id === hit("room")); if (r) outfitPop(r); return; }
  const v = hit("dev"), c = hit("circuit"); if (v) selectDev(v); else if (c) calcPop(c); else { closePop(); sel = focus = null; draw(); }
});
svg.addEventListener("wheel", (e) => { e.preventDefault(); const p = local(e); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y); }, { passive: false });

/* ---------------- Baum links, Bereiche oben ---------------- */
function tree(): void {
  const rooms = site.rooms.map((r) => { const d = site.devs.filter((x) => x.room === r.id && x.kind !== "verteiler"), so = d.reduce((s, x) => s + (KIND[x.kind].sockets ?? 0), 0), ok = !site.wohnung || so >= need(r, 1).sockets; return `<button type="button" class="mb-item" data-r="${r.id}"><span class="mb-dot ${ok ? "ok" : "warning"}"></span><span class="mb-name">${r.name}</span><span class="mb-detail">${so} Dosen · ${d.filter((x) => KIND[x.kind].role === "licht").length} Leuchten</span></button>`; }).join("");
  const cs = plan.circuits.map((c) => `<button type="button" class="mb-item" data-c="${c.id}"><span class="mb-dot" style="background:${c.color}"></span><span class="mb-name">${c.id} ${esc(c.name)}</span><span class="mb-detail">${c.cable.curve}${c.cable.fuse} · ${c.cableName.replace("NYM-J ", "")} mm² · ${n(c.route.far, 0)} m</span></button>`).join("");
  $("model-browser").innerHTML = `<div class="mb-head"><span class="mb-title" data-icon="tree" data-icon-size="15">Modellbrowser</span></div><div class="mb-root">${esc(site.name)}</div><div class="mb-folder" data-icon="building" data-icon-size="16">Räume<span class="mb-count">${site.rooms.length}</span></div>${rooms}<div class="mb-folder" data-icon="el-circuit" data-icon-size="16">Stromkreise<span class="mb-count">${plan.circuits.length}</span></div>${cs}`;
  applyIcons($("model-browser"));
  $("model-browser").querySelectorAll<HTMLElement>("[data-c]").forEach((b) => b.addEventListener("click", () => calcPop(b.dataset.c)));
  $("model-browser").querySelectorAll<HTMLElement>("[data-r]").forEach((b) => b.addEventListener("click", () => outfitPop(site.rooms.find((r) => r.id === b.dataset.r)!)));
}
// Bereichsleiste: nur nachgestellt, damit das Bild stimmt. Die echte baut der Hauptchat (src/plan/areaUi.ts).
const areas = $("el-areas"); areas.className = "pl-areas";
for (const t of TRADES) { const b = document.createElement("span"); b.className = `pl-area${t.id === "elektro" ? " on" : ""}`; b.dataset.area = t.id; b.append(tradeIcon(t.id), Object.assign(document.createElement("b"), { textContent: t.name })); areas.append(b); }

document.querySelectorAll<HTMLElement>("[data-el]").forEach((b) => b.addEventListener("click", () => run(b.dataset.el!)));
$("pl-zoom-in").addEventListener("click", () => zoom(1.25)); $("pl-zoom-out").addEventListener("click", () => zoom(0.8)); $("pl-fit").addEventListener("click", () => fit());
$("doc-title").textContent = `${site.name} — Leitungsplanung`; $("pl-status-scale").textContent = "Maßstab: gezeichnet in Millimetern"; $("status-aids").textContent = "Interner Entwurf, nicht veröffentlicht";
applyIcons(); setupRibbon(); tree(); setTool("select"); fit();
new ResizeObserver(() => { if (!pop) fit(); }).observe(host);
if (Q.has("kamera")) void view3(true);
