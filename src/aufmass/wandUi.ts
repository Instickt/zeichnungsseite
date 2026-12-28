/**
 * Wand für Wand: Maße vom Laser eintippen, von jeder Wand ein Foto, Raumecken im Foto zeigen, dann Fenster, Türen und Geräte antippen.
 * Jedes Foto gilt für sich allein. Beim Umdrehen kann deshalb nichts verrutschen, und man darf zwischen den Wänden herumlaufen.
 */
import type { DeviceKind } from "../plan/model";
import { openingsIn, frontOf, type OpeningBox } from "./openings";
import { emptySurvey, type Survey } from "./survey";
import type { Shape } from "./shape";
import { v3, type V3 } from "./geo";
import { between, clash, facingWall, placeRooms, type Place, type Plot } from "./haus";
import { guide } from "./guide";
import { fmt, parseM } from "./text";
import { cornerOf, cornerOfTwo, diagonalOf, edgeOf, lengthSeen, middle, onWall, placeOn, project, roomOf, solve, tiltOf, viewOf, type Mark, type Photo, type Pose, type Pt, type Solved, type Tilt, type WallSize } from "./wandfoto";

type Attrs = Record<string, string>;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, a: Attrs = {}, ...c: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const S = (tag: string, a: Attrs, text = ""): SVGElement => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
const btn = (text: string, fn: () => void, cls = "", id = "") => { const b = h("button", { type: "button", class: `au-b ${cls}`, ...(id ? { id } : {}) }, text); b.addEventListener("click", fn); return b; };
const row = (...b: HTMLElement[]) => h("div", { class: "au-row" }, ...b);
const num = (id: string, value: string, label: string, hint = "offen") => { const i = h("input", { id, type: "text", inputmode: "decimal", value, placeholder: hint, autocomplete: "off" }); return { i, el: h("label", { class: "au-num" }, h("span", { text: label }), i, h("em", { text: "m" })) }; };
const comma = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3, useGrouping: false });

/** längste Seite des behaltenen Fotos (Bildpunkte) */
const KEEP = 1800;
const K_DIMS = "bkbcadx.aufmass.wandmass";
type ItemKind = "window" | "door" | "geraet" | "loch";
/** Lage auf der Wand (mm): x ab ihrer linken Ecke, z über dem Boden */
interface Item { kind: ItemKind; x0: number; x1: number; z0: number; z1: number; /** vom Programm vorgeschlagen, noch nicht bestätigt */ maybe?: boolean }
interface WallShot { img: HTMLCanvasElement; ph: Photo; marks: Mark[]; got: Solved; ready: boolean; items: Item[]; looked: boolean; /** gezeichnete Wand statt Foto: Maße werden eingetippt */ drawn?: boolean }
const NAMES: Record<ItemKind, string> = { window: "Fenster", door: "Tür", geraet: "Gerät", loch: "Durchbruch" };
const START: Record<ItemKind, [number, number, number]> = { window: [1200, 1300, 900], door: [900, 2050, 0], geraet: [850, 300, 2000], loch: [70, 70, 2000] };

export interface WallHost { box: HTMLElement; close(): void; back(): void; done(s: Survey, then: "plan" | "3d"): void; /** gemeinsamer Raum: Stand zeigen */ share(s: Survey): void; /** gleich mit der Kamera in diesen Raum: Standort zeigen, dann die Leitung */ go?(s: Survey): void }

export function openWalls(host: WallHost): { stop(): void } {
  const { box } = host; let outside = false, /** so viele Wände drinnen: Wer nur durch eine Wand geht, braucht nicht den ganzen Raum */ part: 1 | 2 | 4 = 4, square = true, L: (number | null)[] = [null, null, null, null], height: number | null = null, diag: number | null = null, shots: (WallShot | null)[] = [null, null, null, null], stream: MediaStream | null = null, off: (() => void) | null = null;
  try { const o = JSON.parse(localStorage.getItem(K_DIMS) ?? "null") as { L: number[]; height: number; diag: number | null; square: boolean; outside: boolean; part?: number } | null; if (o && Array.isArray(o.L)) { L = [0, 1, 2, 3].map((i) => (o.L[i] > 0 ? o.L[i] : null)); height = o.height > 0 ? o.height : null; diag = o.diag ?? null; square = o.square !== false; outside = !!o.outside; part = o.part === 1 || o.part === 2 ? o.part : 4; } } catch { /* egal */ }
  /** Alle Räume; der gerade offene steht in den Variablen oben und kommt beim Wechseln mit `keepRoom` zurück in die Liste */
  interface Room { name: string; put: Place | null; part: 1 | 2 | 4; square: boolean; L: (number | null)[]; height: number | null; diag: number | null; shots: (WallShot | null)[] }
  let rooms: Room[] = [], cur = 0, name = "Raum 1", put: Place | null = null;
  const keepRoom = () => { rooms[cur] = { name, put, part, square, L: [...L], height, diag, shots }; };
  const openRoom = (k: number) => { cur = k; ({ name, put, part, square, height, diag, shots } = rooms[k]); L = [...rooms[k].L]; };
  const fresh = (): (WallShot | null)[] => [null, null, null, null];
  const ptsOf = (o: Room): V3[] => roomOf(o.square ? [o.L[0] ?? 0, o.L[1] ?? 0] : o.L.map((x) => x ?? 0), o.square ? null : o.diag ?? 0)!;
  /** ganzes Haus, nur bei ganzen Räumen */
  const plots = (): Plot[] => { keepRoom(); return rooms.map((o) => ({ pts: ptsOf(o), put: o.put })); };
  const count = () => (outside ? 1 : part), single = () => count() === 1, lenOf = (i: number): number => (square && !outside ? L[i % 2] : L[i]) ?? 0, /** Wand gegenüber der Kamera ist so weit weg, wie die nächste lang ist; das weiß man nur beim ganzen Raum */ deepOf = (i: number) => (count() === 4 ? lenOf(i + 1) : undefined), size = (i: number): WallSize => ({ len: lenOf(i), height: height ?? 2500 });
  const keep = () => { if (cur) return; try { localStorage.setItem(K_DIMS, JSON.stringify({ L, height, diag, square, outside, part })); } catch { /* voll */ } };
  const corners = () => (single() ? [v3(0, 0, 0), v3(L[0] ?? 0, 0, 0)] : part === 2 ? cornerOfTwo(L[0] ?? 0, L[1] ?? 0, square ? null : diag ?? 0) : roomOf(square ? [L[0] ?? 0, L[1] ?? 0] : L.map((x) => x ?? 0), square ? null : diag ?? 0));
  const quiet = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; off?.(); off = null; };
  const head = (title: string, back: () => void) => { const b = h("button", { type: "button", class: "au-x", id: "wf-back", "aria-label": "Zurück" }, "‹"), x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); b.addEventListener("click", () => { quiet(); back(); }); x.addEventListener("click", () => { if ((shots.some(Boolean) || rooms.length > 1) && !box.querySelector("#wf-leave")) { leave(); return; } quiet(); host.close(); }); return h("header", {}, b, h("h2", { text: title }), x); };
  const show = (cls: string, ...c: Node[]) => { box.className = `au-start ${cls}`; box.replaceChildren(...c); box.scrollTop = 0; };
  function leave(): void { const old = [...box.childNodes], cls = box.className; show("wf", h("header", {}, h("h2", { text: "Wirklich beenden?" })), h("p", { class: "au-p", id: "wf-leave", text: "Fotos, weitere Räume und alles, was du eingetragen hast, gehen verloren. Die Maße vom ersten Raum bleiben gespeichert." }), row(btn("Beenden", () => { quiet(); host.close(); }, "", "wf-quit"), btn("Weiter messen", () => { box.className = cls; box.replaceChildren(...old); }, "primary", "wf-stay"))); }

  /* ---------- Grundriss mit Wandnummern ---------- */
  function plan(on = -1, tap?: (i: number) => void): SVGElement {
    const P = single() ? null : corners(), n = count(), svg = S("svg", { class: "wf-plan", viewBox: "0 0 320 210", role: "img", "aria-label": outside ? "Hauswand von vorn" : single() ? "Wand von vorn" : "Raum von oben mit Wandnummern" });
    const name = (i: number, x: number, y: number) => { const g = S("g", { class: `wf-no${i === on ? " on" : ""}${shots[i]?.ready ? " ok" : ""}` }); g.append(S("circle", { cx: `${x}`, cy: `${y}`, r: "15" }), S("text", { x: `${x}`, y: `${y + 5}` }, shots[i]?.ready ? "✓" : `${i + 1}`)); if (tap) g.addEventListener("click", () => tap(i)); return g; };
    if (single()) { svg.append(S("rect", { class: "wf-w on", x: "40", y: "40", width: "240", height: "120" }), S("text", { class: "wf-l", x: "160", y: "184" }, L[0] ? fmt(L[0]) : "Länge"), S("text", { class: "wf-l", x: "160", y: "30" }, height ? `Höhe ${fmt(height)}` : "Höhe"), name(0, 160, 100)); return svg; }
    const Q = P ?? roomOf([5000, 4000], null)!.slice(0, n === 2 ? 3 : 4), xs = Q.map((p) => p.x), ys = Q.map((p) => p.y), x0 = Math.min(...xs), y1 = Math.max(...ys), k = Math.min(210 / (Math.max(...xs) - x0), 130 / (y1 - Math.min(...ys))), ox = 160 - ((Math.max(...xs) - x0) * k) / 2, oy = 105 - ((y1 - Math.min(...ys)) * k) / 2, T = Q.map((p) => ({ x: ox + (p.x - x0) * k, y: oy + (y1 - p.y) * k })), m = { x: T.reduce((s, p) => s + p.x, 0) / T.length, y: T.reduce((s, p) => s + p.y, 0) / T.length };
    svg.append(S("path", { class: "wf-room", d: `M${T.map((p) => `${p.x} ${p.y}`).join("L")}${n === 4 ? "Z" : ""}` }));
    if (!square || (on < 0 && n === 4)) svg.append(S("path", { class: "wf-diag", d: `M${T[0].x} ${T[0].y}L${T[2].x} ${T[2].y}` }));
    T.slice(0, n).forEach((a, i) => {
      const b = T[(i + 1) % T.length], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, l = Math.hypot(c.x - m.x, c.y - m.y) || 1, n = { x: (c.x - m.x) / l, y: (c.y - m.y) / l }; svg.append(S("path", { class: `wf-w${i === on ? " on" : ""}${shots[i]?.ready ? " ok" : ""}`, d: `M${a.x} ${a.y}L${b.x} ${b.y}` }));
      const t = S("text", { class: "wf-l", x: `${c.x + n.x * 27}`, y: `${c.y + n.y * 17 + 5}` }, P ? fmt(lenOf(i)) : ""); svg.append(t, name(i, c.x - n.x * 22, c.y - n.y * 22));
    });
    return svg;
  }

  /** Draufsicht auf alle Räume; `plus` = freie Wände zum Anhängen, `ghost` = Raum, der gerade dazukommt */
  function house(tap?: (k: number) => void, plus?: (to: number, wall: number) => void, ghost?: { pts: V3[]; bad: boolean }): SVGElement {
    const R = plots(), H = placeRooms(R), all = [...H.flat(), ...(ghost?.pts ?? [])], xs = all.map((p) => p.x), ys = all.map((p) => p.y), pad = plus ? 34 : 14, x0 = Math.min(...xs), y1 = Math.max(...ys), k = Math.min((320 - 2 * pad) / (Math.max(...xs) - x0), (210 - 2 * pad) / (y1 - Math.min(...ys))), ox = 160 - ((Math.max(...xs) - x0) * k) / 2, oy = 105 - ((y1 - Math.min(...ys)) * k) / 2, at = (p: { x: number; y: number }) => ({ x: ox + (p.x - x0) * k, y: oy + (y1 - p.y) * k });
    const svg = S("svg", { class: "wf-plan wf-house", viewBox: "0 0 320 210", role: "img", "aria-label": `Draufsicht mit ${R.length === 1 ? "einem Raum" : `${R.length} Räumen`}` }), path = (P: V3[]) => `M${P.map(at).map((p) => `${p.x} ${p.y}`).join("L")}Z`;
    H.forEach((P, i) => {
      const g = S("g", { class: `wf-hr${i === cur && !plus ? " on" : ""}`, "data-room": `${i + 1}` }), m = at(middle(P)), wide = (Math.max(...P.map((p) => p.x)) - Math.min(...P.map((p) => p.x))) * k; g.append(S("path", { d: path(P) }), S("text", { x: `${m.x}`, y: `${m.y + 5}`, "font-size": `${Math.max(8, Math.min(14, wide / (rooms[i].name.length * 0.62)))}` }, rooms[i].name)); if (tap) g.addEventListener("click", () => tap(i)); svg.append(g);
    });
    if (ghost) svg.append(S("path", { class: `wf-ghost${ghost.bad ? " bad" : ""}`, d: path(ghost.pts) }));
    if (plus) H.forEach((P, i) => between(R, i).forEach((used, w) => { if (used !== null) return; const a = at(P[w]), b = at(P[(w + 1) % P.length]), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, x = (a.x + b.x) / 2 + ((b.y - a.y) / l) * 17, y = (a.y + b.y) / 2 - ((b.x - a.x) / l) * 17, g = S("g", { class: "wf-plus", "data-plus": `${i + 1}-${w + 1}`, role: "button", "aria-label": `An ${rooms[i].name}, Wand ${w + 1}` }); g.append(S("circle", { class: "hit", cx: `${x}`, cy: `${y}`, r: "20" }), S("circle", { cx: `${x}`, cy: `${y}`, r: "12" }), S("path", { d: `M${x - 5} ${y}h10M${x} ${y - 5}v10` })); g.addEventListener("click", () => plus(i, w)); svg.append(g); }));
    return svg;
  }
  /* ---------- Nächsten Raum anhängen ---------- */
  /** Zwei Räume, die ineinander liegen (etwa nach neuen Maßen vom ersten Raum) */
  function overlap(): string { const H = placeRooms(plots()); for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) if (clash(H[i], H[j])) return `„${rooms[i].name}“ und „${rooms[j].name}“`; return ""; }
  function where(): void {
    quiet(); show("wf", head("Nächster Raum", overview), h("p", { class: "au-q", text: "An welcher Wand liegt er?" }), h("div", { class: "wf-pic wf-pic-big" }, house(undefined, (to, wall) => attach(to, wall))), h("p", { class: "au-p", text: "Tippe auf das Plus an der Wand, hinter der es weitergeht." }));
  }
  /** Maße und Lage eines angehängten Raums; `edit` = er steht schon */
  function attach(to: number, wall: number, edit = false): void {
    quiet(); if (!edit) keepRoom(); const j = facingWall(wall), a = j % 2 ? 1 : 0, old = edit ? rooms[cur] : null, host = ptsOf(rooms[to]), hostLen = Math.hypot(host[(wall + 1) % 4].x - host[wall].x, host[(wall + 1) % 4].y - host[wall].y);
    const A = num("wf-r-a", comma(old ? old.L[a]! : Math.round(hostLen)), "Länge an dieser Wand"), B = num("wf-r-b", old ? comma(old.L[1 - a]!) : "", "Tiefe, von der Wand weg"), Z = num("wf-r-h", comma((old ?? rooms[to]).height ?? 2500), "Höhe bis zur Decke"), G = num("wf-r-gap", comma(old?.put?.gap ?? 120), "Dicke der Wand dazwischen"), V = num("wf-r-shift", comma(Math.abs(old?.put?.shift ?? 0)), "Versatz"), n = h("input", { type: "text", id: "wf-r-name", autocomplete: "off", value: old?.name ?? `Raum ${rooms.length + 1}`, maxlength: "24" });
    let right = (old?.put?.shift ?? 0) >= 0; const pic = h("div", { class: "wf-pic" }), note = h("p", { class: "au-p", id: "wf-r-note", role: "status" });
    const mm = (f: { i: HTMLInputElement }) => { const v = Number(f.i.value.trim().replace(",", ".")); return f.i.value.trim() && v >= 0 ? v * 1000 : null; };
    const dir = h("div", { class: "wf-parts wf-two", role: "group", "aria-label": "Versatz wohin?" }, ...([[true, "Nach rechts"], [false, "Nach links"]] as const).map(([v, text]) => { const b = h("button", { type: "button", id: v ? "wf-r-right" : "wf-r-left", "aria-pressed": String(right === v) }, text); b.addEventListener("click", () => { right = v; for (const c of dir.children) c.setAttribute("aria-pressed", String(c === b)); paint(); }); return b; }));
    /** gelesene Maße, null = es fehlt noch etwas */
    const read = (): Room | null => { const x = parseM(A.i.value), y = parseM(B.i.value), z = parseM(Z.i.value), g = mm(G), v = mm(V); if (!x || !y || !z || x < 300 || y < 300 || z < 1000 || g === null || g > 1500 || v === null) return null; const M: (number | null)[] = [null, null, null, null]; M[a] = x; M[1 - a] = y; return { name: n.value.trim() || `Raum ${edit ? cur + 1 : rooms.length + 1}`, put: { to, wall, shift: right ? v : -v, gap: g }, part: 4, square: true, L: M, height: z, diag: null, shots: old && old.L[0] === M[0] && old.L[1] === M[1] && old.height === z ? old.shots : fresh() }; };
    /** Räume mit dem neuen, dazu ob er einen anderen überschneidet */
    const tryIt = (o: Room) => { const list = edit ? rooms.map((x, i) => (i === cur ? o : x)) : [...rooms, o], P = placeRooms(list.map((x) => ({ pts: ptsOf(x), put: x.put }))), k = edit ? cur : list.length - 1, bad = P.flatMap((q, i) => P.slice(i + 1).map((w, d) => [i, i + 1 + d, clash(q, w)] as const)).find((x) => x[2]) ?? null, l = o.put!.shift, apart = l >= hostLen || l + o.L[a]! <= 0; return { me: P[k], bad: bad ? list[bad[0] === k ? bad[1] : bad[0]].name : null, apart }; };
    const paint = () => { const o = read(), x = o && tryIt(o); note.className = "au-p"; note.textContent = ""; if (x?.bad || x?.apart) { note.classList.add("wf-bad"); note.textContent = x.bad ? `Der Raum überschneidet „${x.bad}“. Prüfe Maße und Versatz.` : "So liegt der Raum nicht mehr an der Wand. Der Versatz ist zu groß."; } pic.replaceChildren(house(undefined, undefined, x ? { pts: x.me, bad: !!x.bad || x.apart } : undefined)); };
    for (const f of [A, B, Z, G, V]) { f.i.addEventListener("input", paint); f.i.addEventListener("change", paint); }
    const go = btn(edit ? "Übernehmen" : "Raum anhängen", () => { const o = read(), x = o && tryIt(o); if (!o || !x) { note.className = "au-p wf-bad"; note.textContent = "Bitte Länge, Tiefe und Höhe in Metern eintragen."; note.scrollIntoView({ block: "nearest" }); return; } if (x.bad || x.apart) { paint(); note.scrollIntoView({ block: "nearest" }); return; } if (edit) rooms[cur] = o; else rooms.push(o); openRoom(edit ? cur : rooms.length - 1); host_share(); overview(); }, "primary", "wf-r-go");
    const child = edit && rooms.some((x) => x.put?.to === cur), del = edit && !child ? [btn("Raum entfernen", () => { const k = cur; rooms.splice(k, 1); for (const x of rooms) if (x.put && x.put.to > k) x.put = { ...x.put, to: x.put.to - 1 }; openRoom(Math.min(to, rooms.length - 1)); host_share(); overview(); }, "", "wf-r-del")] : [];
    show("wf", head(edit ? name : `Raum an Wand ${wall + 1} von ${rooms[to].name}`, edit ? overview : where), pic, h("label", { class: "au-num wf-name" }, h("span", { text: "Name" }), n), A.el, B.el, Z.el, G.el, V.el, dir, h("p", { class: "au-p", text: `Der Versatz zählt ab dem linken Ende der Wand, wenn du in „${rooms[to].name}“ davorstehst. Bei 0 beginnen beide Räume dort.` }), note, row(...del, go)); paint();
  }
  const host_share = () => host.share(build());

  /* ---------- 1. Maße ---------- */
  function dims(): void {
    quiet(); const pic = h("div", { class: "wf-pic" }), note = h("p", { class: "au-p au-mode", id: "wf-note", role: "status" }); note.hidden = true;
    const more = rooms.length > 1, way = (o: boolean, g: "raum" | "geraet", title: string, text: string) => { const b = h("button", { type: "button", class: `au-card${outside === o ? " on" : ""}`, "data-side": o ? "aussen" : "innen", "aria-pressed": String(outside === o) }, guide(g), h("b", { text: title }), h("span", { text })); b.addEventListener("click", () => { if (outside !== o) { outside = o; shots = [null, null, null, null]; dims(); } }); return b; };
    const F = outside ? [num("wf-l0", L[0] ? comma(L[0]) : "", "Breite der Hauswand")] : part === 1 ? [num("wf-l0", L[0] ? comma(L[0]) : "", "Breite der Wand")] : part === 2 ? [0, 1].map((i) => num(`wf-l${i}`, L[i] ? comma(L[i]!) : "", `Wand ${i + 1}`)) : square ? [num("wf-l0", L[0] ? comma(L[0]) : "", "Länge (Wand 1)"), num("wf-l1", L[1] ? comma(L[1]) : "", "Breite (Wand 2)")] : [0, 1, 2, 3].map((i) => num(`wf-l${i}`, L[i] ? comma(L[i]!) : "", `Wand ${i + 1}`)), H = num("wf-h", height ? comma(height) : "", outside ? "Höhe bis zur Dachkante" : "Höhe bis zur Decke"), D = num("wf-d", diag ? comma(diag) : "", square ? "Diagonale nachgemessen" : part === 2 ? "Vom freien Ende der Wand 1 zum freien Ende der Wand 2" : "Diagonale, von links an Wand 1 schräg gegenüber", square ? "freiwillig" : "offen");
    const check = h("p", { class: "au-p", id: "wf-check" }), box_ = h("input", { type: "checkbox", id: "wf-square" }); box_.checked = square; box_.addEventListener("change", () => { read(); square = box_.checked; if (!square && part === 4) { L[2] ??= L[0]; L[3] ??= L[1]; } shots = [null, null, null, null]; dims(); });
    const read = () => { F.forEach((f, i) => { const v = parseM(f.i.value); if (v !== L[i]) { L[i] = v; shots = [null, null, null, null]; } }); const z = parseM(H.i.value); if (z !== height) { height = z; shots = [null, null, null, null]; } if (!single()) diag = parseM(D.i.value); };
    const paint = () => {
      read(); keep(); note.hidden = true; pic.replaceChildren(plan(-1)); check.className = "au-p"; check.textContent = "";
      if (single() || !square || !L[0] || !L[1]) return; const want = diagonalOf(L[0], L[1]);
      if (diag === null) { check.textContent = `Kontrolle: Bei rechten Winkeln muss die Diagonale ${fmt(want)} sein.`; return; }
      const d = Math.abs(diag - want), ok = d <= Math.max(20, want * 0.004); check.classList.add(ok ? "wf-good" : "wf-bad"); check.textContent = ok ? `Passt: ${fmt(want)} gerechnet, ${fmt(diag)} gemessen.` : `Passt nicht: ${fmt(want)} gerechnet, ${fmt(diag)} gemessen. Miss Länge und Breite nach, oder der Raum ist nicht rechtwinklig.`;
    };
    for (const f of [...F, H, D]) { f.i.addEventListener("input", paint); f.i.addEventListener("change", paint); }
    const tell = (t: string) => { note.textContent = t; note.hidden = false; note.scrollIntoView({ block: "nearest" }); };
    const go = btn(outside ? "Weiter zum Foto" : "Weiter", () => {
      read(); const need = single() ? 1 : square ? 2 : part;
      if (L.slice(0, need).some((x) => !x || x < 300) || !height || height < 1000) { tell(single() ? "Bitte Breite und Höhe in Metern eintragen." : "Bitte alle Wände und die Höhe in Metern eintragen."); return; }
      if (!single() && !square && !diag) { tell("Bitte die Diagonale eintragen. Ohne sie steht die Form des Raums nicht fest."); return; }
      if (!corners()) { tell("Die Maße passen nicht zusammen. Bitte Wände und Diagonale nachmessen."); return; }
      keep(); if (outside) camera(0); else overview();
    }, "primary", "wf-go");
    show("wf", head(more ? name : "Wand für Wand", more ? () => { /* angefangene Änderungen verwerfen, sonst fehlt dem Raum ein Maß */ openRoom(cur); overview(); } : host.back), ...(more ? [] : [h("p", { class: "au-q", text: "Wo misst du?" })]), ...(more ? [] : [h("div", { class: "au-pick" }, way(false, "raum", "Innen", "Raum oder einzelne Wände"), way(true, "geraet", "Außen", "Eine Hauswand"))]),
      ...(outside || more ? [] : [h("div", { class: "wf-parts", role: "group", "aria-label": "Wie viele Wände brauchst du?" }, ...([[1, "Eine Wand"], [2, "Zwei Wände"], [4, "Ganzer Raum"]] as const).map(([n, text]) => { const b = h("button", { type: "button", id: `wf-part-${n}`, "aria-pressed": String(part === n) }, text); b.addEventListener("click", () => { if (part === n) return; read(); part = n; shots = [null, null, null, null]; keep(); dims(); }); return b; }))]),
      pic, h("p", { class: "au-p", text: outside ? "Miss die Hauswand mit Laser oder Maßband." : part === 1 ? "Genügt, wenn die Leitung nur durch diese Wand geht, zum Beispiel direkt zum Außengerät." : part === 2 ? "Die zwei Wände stoßen in einer Ecke aneinander. Wand 1 ist links von der Ecke, Wand 2 rechts." : "Miss mit dem Laser. Wand 1 suchst du dir aus, danach geht es rechts herum weiter." }), ...F.map((f) => f.el), H.el,
      ...(single() ? [] : [h("label", { class: "au-check" }, box_, h("span", { text: part === 2 ? "Die Ecke ist rechtwinklig" : "Alle Ecken sind rechtwinklig" })), ...(part === 2 && square ? [] : [D.el, check])]), note, row(go));
    paint();
  }

  /* ---------- 2. Übersicht ---------- */
  function overview(): void {
    quiet(); const n = count(), next = [0, 1, 2, 3].slice(0, n).find((i) => !shots[i]?.ready), list = h("div", { class: "wf-list" }), any = shots.some((x) => x?.ready);
    for (let i = 0; i < n; i++) { const s = shots[i], b = h("button", { type: "button", class: `wf-item${s?.ready ? " ok" : ""}`, "data-wall": `${i + 1}` }, h("b", { text: outside ? "Hauswand" : `Wand ${i + 1}` }), h("span", { text: s?.ready ? (s.items.length ? s.items.map((x) => NAMES[x.kind]).join(", ") : "Foto fertig, nichts markiert") : "Antippen: Fenster, Tür oder Gerät eintragen" }), h("em", { text: fmt(lenOf(i)) })); b.addEventListener("click", () => (s?.ready ? items(i) : s ? align(i) : drawn(i))); list.append(b); }
    const out = (then: "plan" | "3d") => () => { quiet(); host.done(build(), then); };
    show("wf", head(outside ? "Hauswand" : single() ? "Deine Wand" : rooms.length > 1 ? name : "Deine Wände", () => (cur ? (keepRoom(), openRoom(0), overview()) : dims())), ...(rooms.length > 1 ? [h("div", { class: "wf-pic" }, house((k) => { keepRoom(); openRoom(k); overview(); })), h("p", { class: "au-p", text: "Tippe einen Raum an, um seine Wände zu öffnen." })] : []), h("div", { class: "wf-pic" }, plan(next ?? -1, (i) => (shots[i]?.ready ? items(i) : drawn(i)))),
      ...(host.go ? [row(btn("Weiter mit der Kamera", () => { quiet(); host.go!(build()); }, "primary", "wf-cam-go")), h("p", { class: "au-p", text: "Du zeigst, wo du stehst, und ziehst dann die Leitung." })] : []),
      ...(next !== undefined ? [row(btn(outside ? "Hauswand fotografieren" : `Wand ${next + 1} fotografieren`, () => camera(next), host.go ? "" : "primary", "wf-next"))] : []), list,
      ...(next !== undefined && !any ? [h("p", { class: "au-p", text: "Tippe eine Wand an und trag Fenster, Türen oder Geräte mit Maßen ein. Mit einem Foto kannst du sie auch einfach anzeigen." })] : []),
      ...(!outside && part === 4 ? [...(overlap() ? [h("p", { class: "au-p wf-bad", id: "wf-overlap", text: `${overlap()} überschneiden sich. Prüfe Maße und Versatz.` })] : []), row(...(put ? [btn("Maße und Lage", () => { keepRoom(); attach(put!.to, put!.wall, true); }, "", "wf-r-edit")] : []), btn("Nächsten Raum anhängen", () => { keepRoom(); where(); }, "", "wf-add-room"))] : []),
      row(btn("Plan ansehen (2D)", out("plan"), next === undefined && !host.go ? "primary" : "", "wf-plan-go"), btn("3D-Ansicht", out("3d"), "", "wf-3d-go")));
  }
  /** Aufmaß daraus, wie es auch die anderen Wege liefern */
  function build(): Survey {
    const s = emptySurvey(outside ? "Außen" : name), stamp = Date.now().toString(36); keepRoom(); let holes = 0, dev = 0;
    const full = !outside && part === 4, R = full ? plots() : [], H = full ? placeRooms(R) : [corners()!]; if (full) s.rooms = rooms.map((o, i) => ({ ...(i ? { id: `r${i}${stamp}` } : s.rooms[0]), name: o.name, floor: 0 }));
    s.shapes = H.map((P, n) => {
      const o = full ? rooms[n] : rooms[cur], r = s.rooms[full ? n : 0].id, at = single() ? v3((L[0] ?? 0) / 2, -3000, 0) : part === 2 ? middle([P[0], P[2]]) : middle(P), boxes: OpeningBox[] = [], thick = full && R.length > 1 ? between(R, n) : null;
      const x: Shape = { id: `e${n || ""}${stamp}`, room: r, pts: P, height: o.height, typed: true, at, ...(thick?.some((v) => v !== null) ? { thick } : {}), ...(single() ? { wall: true, open: true } : part === 2 ? { open: true, ...(square ? { right: [null, true, null] } : {}) } : { ...(o.square ? { right: [true, true, true, true] } : {}) }), openings: boxes };
      o.shots.slice(0, count()).forEach((w, i) => w?.ready && w.items.forEach((q0, k) => {
        const cx = (q0.x0 + q0.x1) / 2, id = `f${n}${i}${k}${stamp}`;
        if (q0.kind === "window" || q0.kind === "door") { boxes.push({ wall: i, kind: q0.kind, x0: q0.x0, x1: q0.x1, z0: q0.kind === "door" ? 0 : q0.z0, z1: q0.z1 }); return; }
        const q = placeOn(x, i, cx, q0.kind === "loch" ? (q0.z0 + q0.z1) / 2 : q0.z0), surf = { kind: "wand" as const, n: q.n };
        if (q0.kind === "loch") s.holes.push({ id: `h${id}`, n: ++holes, p: q.p, surf, thickness: thick?.[i] ?? null, room: r });
        else { const kind: DeviceKind = outside ? "aussengeraet" : "wandgeraet"; s.devices.push({ id: `d${id}`, kind, label: `${outside ? "AG" : "WG"} ${++dev}`, p: q.p, surf, room: r }); }
      }));
      return x;
    });
    s.scaled = true; s.rough = true; s.fit = false; return s;
  }

  /* ---------- Wand ohne Foto: gerade von vorn gezeichnet, mit einem Raster alle 50 cm ---------- */
  function drawn(i: number): void {
    const s = size(i), k = Math.min(1400 / s.len, 1000 / s.height), m = 70, c = h("canvas"), g = c.getContext("2d", { willReadFrequently: true })!, W = Math.round(s.len * k), Z = Math.round(s.height * k), far = 10_000; c.width = W + 2 * m; c.height = Z + 2 * m;
    g.fillStyle = "#1b222b"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#dcd8cf"; g.fillRect(m, m, W, Z); g.fillStyle = "#8a6238"; g.fillRect(0, m + Z, c.width, m);
    for (let mm = 500; mm < Math.max(s.len, s.height); mm += 500) { g.fillStyle = mm % 1000 ? "rgba(0, 0, 0, .07)" : "rgba(0, 0, 0, .17)"; if (mm < s.len) g.fillRect(m + mm * k - 1, m, 2, Z); if (mm < s.height) g.fillRect(m, m + Z - mm * k - 1, W, 2); }
    const ph: Photo = { w: c.width, h: c.height, tilt: null }; shots[i] = { img: c, ph, marks: [], got: { pose: { yaw: 0, pitch: 0, roll: 0, at: v3(s.len / 2, -far, s.height / 2), f: k * far }, off: 0, sure: true }, ready: true, items: [], looked: true, drawn: true }; items(i);
  }

  /* ---------- 3. Foto ---------- */
  function camera(i: number): void {
    quiet(); const s = size(i), v = h("video", { class: "wf-video", playsinline: "", muted: "" }); v.muted = true; v.playsInline = true;
    let tilt: Tilt | null = null; const turn = (e: DeviceOrientationEvent) => { if (e.beta !== null && e.gamma !== null) { tilt = tiltOf(e.beta, e.gamma, screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0); level.hidden = false; level.style.transform = `rotate(${(-tilt.roll).toFixed(1)}deg)`; level.classList.toggle("ok", Math.abs(tilt.roll) < 1.5); } };
    const level = h("i", { class: "wf-level", "aria-hidden": "true", hidden: "" }), file = h("input", { type: "file", accept: "image/*", id: "wf-file", class: "wf-file" }), note = h("p", { class: "au-p wf-cam-note", id: "wf-cam-note", role: "status" });
    const deep = deepOf(i) ?? 0, fits = !deep || s.len < (deep - 400) * 1.25;
    note.textContent = fits ? (s.len > 3000 ? "Handy quer halten. Geh so weit zurück, dass du die Ecken der Wand siehst." : "Geh so weit zurück, dass du die Ecken der Wand siehst.") : "Handy quer halten. Passt die Wand nicht ganz drauf, genügen eine Ecke und die Kanten.";
    file.addEventListener("change", () => { const f = file.files?.[0]; if (f) void createImageBitmap(f, { imageOrientation: "from-image" }).then((b) => take(b, b.width, b.height, null)).catch(() => { note.textContent = "Dieses Bild lässt sich nicht öffnen. Bitte ein JPG oder PNG nehmen."; }); });
    const take = (img: CanvasImageSource, w: number, hh: number, t: Tilt | null) => { const k = Math.min(1, KEEP / Math.max(w, hh)), c = h("canvas"); c.width = Math.round(w * k); c.height = Math.round(hh * k); c.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0, c.width, c.height); quiet(); const ph: Photo = { w: c.width, h: c.height, tilt: t }; shots[i] = { img: c, ph, marks: [], got: solve(ph, s, [], null, deepOf(i)), ready: false, /* schon Eingetipptes bleibt */ items: shots[i]?.drawn ? shots[i]!.items : [], looked: !!shots[i]?.items.length && !!shots[i]?.drawn }; align(i); };
    const shoot = h("button", { type: "button", class: "wf-shoot", id: "wf-shoot", "aria-label": "Foto aufnehmen" }); shoot.disabled = true; shoot.addEventListener("click", () => take(v, v.videoWidth, v.videoHeight, tilt));
    const gal = btn("Aus Galerie", () => file.click(), "", "wf-gallery");
    show("wf wf-full", head(outside ? `Hauswand · ${fmt(s.len)}` : `Wand ${i + 1} · ${fmt(s.len)}`, outside ? dims : overview), h("div", { class: "wf-stage" }, v, level), note, h("div", { class: "wf-shoot-row" }, gal, shoot, btn("Ohne Foto", () => (shots[i]?.drawn ? items(i) : drawn(i)), "", "wf-no-photo")), file);
    let gone = false; off = () => { gone = true; window.removeEventListener("deviceorientation", turn); };
    const fail = (t: string) => { note.textContent = t; };
    void (async () => {
      try {
        // iPhone: Bewegungssensor muss direkt beim Antippen erlaubt werden. Ohne ihn geht es auch, dann mit drei Ecken
        const ask = (window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)?.requestPermission; if (ask) await ask.call(window.DeviceOrientationEvent).catch(() => "denied");
        window.addEventListener("deviceorientation", turn);
        if (!navigator.mediaDevices?.getUserMedia) { fail("Hier ist keine Kamera verfügbar. Nimm ein Foto aus der Galerie."); return; }
        const m = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (gone) { m.getTracks().forEach((t) => t.stop()); return; } stream = m; v.srcObject = m; await v.play().catch(() => {}); shoot.disabled = false;
      } catch { if (!gone) fail("Die Kamera ist nicht freigegeben. Erlaube sie im Browser oder nimm ein Foto aus der Galerie."); }
    })();
  }

  /* ---------- Bühne: Foto mit Zeichnung darüber ---------- */
  interface Grab { at: Pt; move(p: Pt): void }
  /** Foto, so groß es passt. Gezogen wird mit Abstand zum Finger, eine Lupe zeigt die Stelle vergrößert */
  function stage(w: WallShot, grabs: () => Grab[], drop: () => void, tap?: (p: Pt) => void, /** Antippen bestätigt einen Griff, der schon richtig sitzt */ press = false) {
    const svg = S("svg", { class: "wf-over", viewBox: `0 0 ${w.ph.w} ${w.ph.h}` }), lens = h("canvas", { class: "wf-lens", width: "260", height: "260" }), el = h("div", { class: "wf-stage wf-photo" }), inner = h("div", { class: "wf-inner" }); lens.hidden = true; w.img.className = "wf-img"; inner.append(w.img, svg); el.append(inner, lens);
    const fit = () => { const k = Math.min(el.clientWidth / w.ph.w, el.clientHeight / w.ph.h) || 0.2; inner.style.width = `${w.ph.w * k}px`; inner.style.height = `${w.ph.h * k}px`; svg.style.setProperty("--k", `${1 / k}`); svg.dataset.k = `${k}`; };
    const ro = new ResizeObserver(() => { fit(); }); ro.observe(el); requestAnimationFrame(fit);
    const pt = (e: PointerEvent): Pt => { const r = inner.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * w.ph.w, y: ((e.clientY - r.top) / r.height) * w.ph.h }; };
    let on: { g: Grab; dx: number; dy: number; id: number } | null = null, down: Pt | null = null, moved = false;
    const look = (p: Pt) => { const c = lens.getContext("2d")!, z = 5 * (Number(svg.dataset.k) || 0.25), n = 130 / z, r = inner.getBoundingClientRect(), e = el.getBoundingClientRect(); c.fillStyle = "#000"; c.fillRect(0, 0, 260, 260); c.drawImage(w.img, p.x - n, p.y - n, 2 * n, 2 * n, 0, 0, 260, 260); c.strokeStyle = "#ffd166"; c.lineWidth = 3; c.beginPath(); c.moveTo(130, 70); c.lineTo(130, 118); c.moveTo(130, 142); c.lineTo(130, 190); c.moveTo(70, 130); c.lineTo(118, 130); c.moveTo(142, 130); c.lineTo(190, 130); c.stroke(); lens.hidden = false; const left = r.left - e.left + (p.x / w.ph.w) * r.width > e.width / 2; lens.style.left = left ? "8px" : "auto"; lens.style.right = left ? "auto" : "8px"; };
    inner.addEventListener("pointerdown", (e) => { if (!e.isPrimary) return; const p = pt(e), k = Number(svg.dataset.k) || 0.25; down = p; moved = false; let best = 44 / k; for (const g of grabs()) { const d = Math.hypot(g.at.x - p.x, g.at.y - p.y); if (d < best) { best = d; on = { g, dx: g.at.x - p.x, dy: g.at.y - p.y, id: e.pointerId }; } } inner.setPointerCapture(e.pointerId); if (on) { e.preventDefault(); look(on.g.at); } });
    inner.addEventListener("pointermove", (e) => { if (!down) return; const p = pt(e), k = Number(svg.dataset.k) || 0.25; if (!moved && Math.hypot(p.x - down.x, p.y - down.y) * k < 5) return; moved = true; if (on && e.pointerId === on.id) { const q = { x: Math.max(0, Math.min(w.ph.w, p.x + on.dx)), y: Math.max(0, Math.min(w.ph.h, p.y + on.dy)) }; on.g.move(q); look(q); } });
    const up = (e: PointerEvent) => { const was = on, d = down; on = null; down = null; lens.hidden = true; if (was && !moved && press && e.type === "pointerup") was.g.move(was.g.at); if (was && (moved || press)) drop(); else if (d && !moved && e.type === "pointerup") tap?.(d); };
    inner.addEventListener("pointerup", up); inner.addEventListener("pointercancel", up); return { el, svg };
  }
  const line = (a: Pt, b: Pt, cls: string) => S("path", { class: cls, d: `M${a.x} ${a.y}L${b.x} ${b.y}` });
  /** Stück einer Wandkante, das vor der Kamera liegt, im Bild */
  function shown(pose: Pose, ph: Photo, s: WallSize, k: number): Pt[] { const [a, b] = edgeOf(s, k), out: Pt[] = []; for (let i = 0; i <= 40; i++) { const t = i / 40, p = project(pose, ph, v3(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t)); if (p && Math.abs(p.x) < 6 * ph.w && Math.abs(p.y) < 6 * ph.h) out.push(p); } return out; }

  /* ---------- 4. Raumecken zeigen ---------- */
  function align(i: number): void {
    quiet(); const w = shots[i]!, s = size(i), deep = deepOf(i), hint = h("p", { class: "au-p wf-hint", id: "wf-hint", role: "status" }), ok = btn("Passt, weiter", () => { w.ready = true; items(i); }, "primary", "wf-ok");
    const same = (a: Mark, b: Mark) => ("corner" in a ? "corner" in b && a.corner === b.corner : "edge" in b && a.edge === b.edge), inside = (p: Pt) => p.x > -4 && p.y > -4 && p.x < w.ph.w + 4 && p.y < w.ph.h + 4;
    // Ecken knapp neben dem Bild bleiben am Rand greifbar, blass gezeichnet: Sie sind auf dem Foto nicht zu sehen, oder die Lage stimmt noch nicht
    const rim = (p: Pt): Pt => ({ x: Math.max(w.ph.w * 0.05, Math.min(w.ph.w * 0.95, p.x)), y: Math.max(w.ph.h * 0.05, Math.min(w.ph.h * 0.95, p.y)) });
    const put = (m: Mark) => { const j = w.marks.findIndex((x) => same(x, m)); if (j < 0) w.marks.push(m); else w.marks[j] = m; w.got = solve(w.ph, s, w.marks, w.got.pose, deep); paint(); };
    /** Griffe: gezeigte Stellen, dazu die gerechneten Ecken im Bild und je Kante eine Stelle, falls ihre Ecken fehlen */
    const grips = (): { m: Mark; set: boolean; away?: boolean }[] => {
      const out: { m: Mark; set: boolean; away?: boolean }[] = w.marks.map((m) => ({ m, set: true })), have = (m: Mark) => out.some((x) => same(x.m, m));
      for (let c = 0; c < 4; c++) { const m0: Mark = { corner: c, at: { x: 0, y: 0 } }; if (have(m0)) continue; const p = project(w.got.pose, w.ph, cornerOf(s, c)); if (p && inside(p)) out.push({ m: { corner: c, at: p }, set: false }); else if (w.marks.length && p) out.push({ m: { corner: c, at: rim(p) }, set: false, away: true }); else if (w.marks.length === 0) out.push({ m: { corner: c, at: { x: w.ph.w * (c === 1 || c === 2 ? 0.9 : 0.1), y: w.ph.h * (c >= 2 ? 0.12 : 0.88) } }, set: false }); }
      for (let e = 0; e < 4; e++) { const m0: Mark = { edge: e, at: { x: 0, y: 0 } }; if (have(m0)) continue; const ends = [e, (e + 1) % 4], both = ends.every((c) => out.some((x) => !x.away && "corner" in x.m && x.m.corner === c)); if (both) continue; const P = shown(w.got.pose, w.ph, s, e).filter(inside); if (P.length > 2) out.push({ m: { edge: e, at: P[P.length >> 1] }, set: false }); }
      return out;
    };
    const st = stage(w, () => grips().map(({ m }) => ({ at: m.at, move: (at) => put({ ...m, at }) })), () => paint(), undefined, true);
    function paint(): void {
      const { svg } = st, k = 1 / (Number(svg.dataset.k) || 0.25), G = grips(), seen = w.got.sure ? lengthSeen(w.ph, s, w.marks, w.got.pose) : null, wrong = !!seen && Math.abs(seen / s.len - 1) > 0.07, good = w.got.sure && !wrong && w.got.off <= 60; svg.replaceChildren();
      for (let e = 0; e < 4; e++) { const P = shown(w.got.pose, w.ph, s, e); if (P.length > 1 && w.marks.length) { svg.append(S("path", { class: "wf-edge-b", d: `M${P.map((p) => `${p.x} ${p.y}`).join("L")}` }), S("path", { class: `wf-edge${good ? " ok" : ""}`, d: `M${P.map((p) => `${p.x} ${p.y}`).join("L")}` })); } }
      for (const { m, set, away } of G) { const g = S("g", { class: `wf-grip${set ? " set" : ""}${away ? " away" : ""}${"edge" in m ? " edge" : ""}`, "data-grip": "corner" in m ? `e${m.corner}` : `k${m.edge}` }); if ("corner" in m) g.append(S("circle", { cx: `${m.at.x}`, cy: `${m.at.y}`, r: `${17 * k}` }), S("circle", { class: "dot", cx: `${m.at.x}`, cy: `${m.at.y}`, r: `${3 * k}` })); else g.append(S("rect", { x: `${m.at.x - 11 * k}`, y: `${m.at.y - 11 * k}`, width: `${22 * k}`, height: `${22 * k}`, rx: `${4 * k}` }), S("circle", { class: "dot", cx: `${m.at.x}`, cy: `${m.at.y}`, r: `${3 * k}` })); svg.append(g); }
      ok.disabled = !w.got.sure; hint.className = "au-p wf-hint"; const need = w.ph.tilt ? "zwei" : "drei";
      if (!w.got.sure) { hint.textContent = w.marks.length ? "Gut. Zieh den nächsten gelben Punkt auf seine Raumecke. Sitzt er schon richtig, tippe ihn nur an." : `Zieh die gelben Punkte auf die Ecken der Wand. Es genügen ${need}${w.ph.tilt ? ", zum Beispiel die beiden oben" : ""}. Verdeckte Ecken lässt du weg.`; return; }
      if (wrong) { hint.classList.add("wf-bad"); hint.textContent = `Auf dem Foto sieht die Wand eher ${fmt(Math.round(seen! / 100) * 100)} lang aus, eingetippt sind ${fmt(s.len)}. Ist es die richtige Wand, und sitzen die Punkte?`; }
      else if (w.got.off > 60) { hint.classList.add("wf-bad"); hint.textContent = `Die Punkte passen noch nicht ganz zusammen (${Math.round(w.got.off / 10)} cm). Schau nach, ob jeder auf der richtigen Ecke sitzt.`; }
      else { hint.classList.add("wf-good"); hint.textContent = "Liegen die grünen Linien genau auf den Kanten der Wand? Dann passt es. Sonst zieh einen Punkt nach."; }
    }
    show("wf wf-full", head(outside ? "Ecken der Hauswand" : `Wand ${i + 1}: Ecken zeigen`, () => camera(i)), st.el, hint, row(btn("Neues Foto", () => camera(i), "", "wf-again"), ok)); requestAnimationFrame(() => requestAnimationFrame(paint)); off = watch(st.el, paint);
  }
  /** neu zeichnen, wenn das Handy gedreht wird */
  const watch = (el: HTMLElement, f: () => void) => { const r = new ResizeObserver(() => requestAnimationFrame(f)); r.observe(el); return () => r.disconnect(); };

  /* ---------- 5. Fenster, Türen und Geräte ---------- */
  function items(i: number): void {
    quiet(); const w = shots[i]!, s = size(i), pose = w.got.pose, im = w.drawn ? "an der Wand" : "im Foto", leaveWall = () => { if (w.drawn && !w.items.length) shots[i] = null; overview(); }, side = h("div", { class: "wf-side" }), P = (x: number, z: number) => project(pose, w.ph, v3(x, 0, z));
    if (!w.looked) { w.looked = true; try { w.items.push(...suggest(w, s)); } catch { /* ohne Vorschlag weiter */ } }
    let sel = w.items.findIndex((o) => o.maybe);
    const clamp = (o: Item) => { const q = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)); o.x0 = q(o.x0, 0, s.len); o.x1 = q(o.x1, 0, s.len); o.z0 = q(o.kind === "door" ? 0 : o.z0, 0, s.height); o.z1 = q(o.z1, 0, s.height); if (o.x1 < o.x0) [o.x0, o.x1] = [o.x1, o.x0]; if (o.z1 < o.z0) [o.z0, o.z1] = [o.z1, o.z0]; };
    const fixed = (o: Item) => o.kind === "geraet" || o.kind === "loch";
    const shift = (o: Item, x: number, z: number) => { const a = o.x1 - o.x0, b = o.z1 - o.z0; o.x0 = Math.max(0, Math.min(s.len - a, x - a / 2)); o.x1 = o.x0 + a; o.z0 = o.kind === "door" ? 0 : Math.max(0, Math.min(s.height - b, z - b / 2)); o.z1 = o.z0 + b; };
    /** Aus dem Foto kommen volle Zentimeter, genauer ist es nicht. Getippte Maße bleiben auf den Millimeter */
    const cm = (o?: Item) => { if (o) for (const k of ["x0", "x1", "z0", "z1"] as const) o[k] = Math.round(o[k] / 10) * 10; };
    const grabs = (): Grab[] => {
      const o = w.items[sel], out: Grab[] = []; if (!o) return out;
      const c = P((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2); if (c) out.push({ at: c, move: (q) => { const m = onWall(pose, w.ph, q); if (m) { shift(o, m.x, m.z); o.maybe = false; paint(); } } });
      if (!fixed(o)) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { const q0 = P(a ? o.x1 : o.x0, b ? o.z1 : o.z0); if (q0) out.push({ at: q0, move: (q) => { const m = onWall(pose, w.ph, q); if (!m) return; const X = Math.max(0, Math.min(s.len, m.x)), Z = Math.max(0, Math.min(s.height, m.z)); if (a) o.x1 = Math.max(o.x0 + 100, X); else o.x0 = Math.min(o.x1 - 100, X); if (b) o.z1 = Math.max(o.z0 + 100, Z); else if (o.kind !== "door") o.z0 = Math.min(o.z1 - 100, Z); o.maybe = false; paint(); } }); }
      return out;
    };
    const st = stage(w, grabs, () => { cm(w.items[sel]); paint(); fields(); }, (p) => { const m = onWall(pose, w.ph, p); if (!m) return; const hit = w.items.findIndex((o) => m.x > o.x0 - 60 && m.x < o.x1 + 60 && m.z > o.z0 - 60 && m.z < o.z1 + 60); if (hit !== sel) { sel = hit; paint(); fields(); } });
    function paint(): void {
      const { svg } = st, k = 1 / (Number(svg.dataset.k) || 0.25); svg.replaceChildren();
      for (let e = 0; e < 4; e++) { const Q = shown(pose, w.ph, s, e); if (Q.length > 1) svg.append(S("path", { class: "wf-edge ok thin", d: `M${Q.map((p) => `${p.x} ${p.y}`).join("L")}` })); }
      w.items.forEach((o, j) => {
        const C = [P(o.x0, o.z0), P(o.x1, o.z0), P(o.x1, o.z1), P(o.x0, o.z1)]; if (C.some((c) => !c)) return; const Q = C as Pt[], g = S("g", { class: `wf-obj ${o.kind}${j === sel ? " on" : ""}${o.maybe ? " maybe" : ""}` });
        g.append(S("path", { d: `M${Q.map((p) => `${p.x} ${p.y}`).join("L")}Z` })); if (j === sel && !fixed(o)) Q.forEach((p) => g.append(S("circle", { class: "h", cx: `${p.x}`, cy: `${p.y}`, r: `${10 * k}` })));
        const c = P((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2)!; g.append(S("text", { x: `${c.x}`, y: `${c.y + 5 * k}`, "font-size": `${14 * k}` }, o.maybe ? `${NAMES[o.kind]}?` : NAMES[o.kind]));
        if (j === sel) { const l = P(0, (o.z0 + o.z1) / 2), a = P(o.x0, (o.z0 + o.z1) / 2); if (l && a) { g.append(line(l, a, "wf-dim")); g.append(S("text", { class: "wf-dim-t", x: `${(l.x + a.x) / 2}`, y: `${(l.y + a.y) / 2 - 6 * k}`, "font-size": `${13 * k}` }, fmt(o.x0))); } }
        svg.append(g);
      });
    }
    function fields(): void {
      const o = w.items[sel];
      if (!o) { side.replaceChildren(h("p", { class: "au-p", id: "wf-items-note", text: w.items.length ? "Tippe etwas an, um es zu ändern, oder füge mehr dazu." : `Was ist auf dieser Wand? Füge es dazu und zieh es ${im} an seine Stelle${w.drawn ? " oder tippe die Maße ein" : ""}.` }), h("div", { class: "au-grid" }, ...(["window", "door", "geraet", "loch"] as const).map((k) => btn(k === "geraet" ? (outside ? "Außengerät" : "Wandgerät") : NAMES[k], () => insert(k), "", `wf-add-${k}`))), row(btn(outside ? "Hauswand fertig" : `Wand ${i + 1} fertig`, () => { w.items = w.items.filter((x) => !x.maybe); host.share(build()); leaveWall(); }, "primary", "wf-wall-ok"), ...(w.drawn ? [btn("Lieber Foto", () => camera(i), "", "wf-photo")] : []))); return; }
      const door = o.kind === "door", fix = fixed(o), F = [...(fix ? [] : [num("wf-w", comma(Math.round(o.x1 - o.x0)), "Breite"), num("wf-hh", comma(Math.round(o.z1 - o.z0)), "Höhe")]), num("wf-x", comma(Math.round(fix ? (o.x0 + o.x1) / 2 : o.x0)), fix ? "Mitte von links" : "Von links"), ...(door ? [] : [num("wf-z", comma(Math.round(o.kind === "loch" ? (o.z0 + o.z1) / 2 : o.z0)), "Vom Boden")])];
      for (const f of F) f.i.addEventListener("change", () => {
        const t = f.i.value.trim().replace(",", "."), v = f.i.id === "wf-x" || f.i.id === "wf-z" ? (t !== "" && Number(t) >= 0 ? Number(t) * 1000 : null) : parseM(f.i.value); if (v === null) return; const a = o.x1 - o.x0, b = o.z1 - o.z0; o.maybe = false;
        if (f.i.id === "wf-w") o.x1 = o.x0 + v; else if (f.i.id === "wf-hh") o.z1 = o.z0 + v; else if (f.i.id === "wf-x") { o.x0 = fix ? v - a / 2 : v; o.x1 = o.x0 + a; } else { o.z0 = o.kind === "loch" ? v - b / 2 : v; o.z1 = o.z0 + b; } clamp(o); paint();
      });
      const del = btn(o.maybe ? "Nein, weg damit" : "Entfernen", () => { w.items.splice(sel, 1); sel = w.items.findIndex((x) => x.maybe); paint(); fields(); }, "", "wf-del"), yes = btn(o.maybe ? "Stimmt" : "Fertig", () => { o.maybe = false; sel = w.items.findIndex((x) => x.maybe); paint(); fields(); }, "primary", "wf-item-ok");
      side.replaceChildren(h("p", { class: "au-p", id: "wf-items-note", text: o.maybe ? `Ist das ${door ? "eine Tür" : "ein Fenster"}? Zieh die Ecken nach, wenn es nicht genau passt.` : fix ? `Zieh es ${im} an seine Stelle oder tippe das Maß ein.` : `Zieh die Ecken ${im} genau hin oder tippe das gemessene Maß ein.` }), h("div", { class: "wf-fields" }, ...F.map((f) => f.el)), row(del, yes));
    }
    function insert(k: ItemKind): void {
      const [a0, b0, z0] = START[k], a = k === "geraet" && outside ? 900 : a0, b = k === "geraet" && outside ? 700 : b0, z = k === "geraet" && outside ? 400 : z0, c = onWall(pose, w.ph, { x: w.ph.w / 2, y: w.ph.h / 2 }) ?? { x: s.len / 2, z: 1200 }, o: Item = { kind: k, x0: 0, x1: Math.min(a, s.len), z0: 0, z1: Math.min(b, s.height) };
      shift(o, Math.max(0, Math.min(s.len, c.x)), z + b / 2); cm(o); w.items.push(o); sel = w.items.length - 1; paint(); fields();
    }
    show("wf wf-full", head(outside ? "Hauswand: Was ist drauf?" : `Wand ${i + 1}: Was ist drauf?`, () => (w.drawn ? leaveWall() : align(i))), st.el, side); fields(); requestAnimationFrame(() => requestAnimationFrame(paint)); off = watch(st.el, paint);
  }
  /** Fenster und Türen im Foto suchen: nur ein Vorschlag, der bestätigt werden muss */
  function suggest(w: WallShot, s: WallSize): Item[] {
    const k = Math.min(1, 720 / Math.max(w.ph.w, w.ph.h)), c = h("canvas"); c.width = Math.round(w.ph.w * k); c.height = Math.round(w.ph.h * k); const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(w.img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data, px = new Uint8Array(c.width * c.height); for (let j = 0; j < px.length; j++) px[j] = (d[j * 4] * 77 + d[j * 4 + 1] * 150 + d[j * 4 + 2] * 29) >> 8;
    const { view, fov } = viewOf(w.got.pose, c.width, c.height, px, w.ph); return openingsIn(frontOf(v3(0, 0, 0), v3(s.len, 0, 0), s.height, [view], fov)).map((o) => ({ kind: o.kind, x0: Math.max(0, o.x0), x1: Math.min(s.len, o.x1), z0: o.z0, z1: Math.min(s.height, o.z1), maybe: true })).map((o) => ({ ...o, x0: Math.round(o.x0 / 10) * 10, x1: Math.round(o.x1 / 10) * 10, z0: Math.round(o.z0 / 10) * 10, z1: Math.round(o.z1 / 10) * 10 }));
  }
  dims(); return { stop: quiet };
}
