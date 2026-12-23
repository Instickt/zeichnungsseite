/** Bereich Elektro: kleine Fenster an der Arbeitsstelle und die großen Ansichten (Wand, Verteiler). Gerechnet wird in circuits.ts. */
import "./elektro.css";
import { applyIcons } from "../icons";
import { newId, type PlanPage } from "../plan/model";
import type { Point, Viewport } from "../viewport";
import { CURVES, MAX_DROP, RATINGS, SECTIONS, VERLEGEART, luminaires, type Curve, type Phases, type Verlegeart } from "./calc";
import { kw, roleOf, type Check, type Circuit, type Plan } from "./circuits";
import { cableAt, elState, elView, type ElView } from "./draw";
import { BASIS, KIND, LEVEL_NAME, ROOM_TYPE, ZONES, area, boxOf, devName, height, isHome, need, newElectro, watt, type Basis, type CircuitSet, type Dev, type ElDevice, type Kind, type Level, type Room, type RoomType } from "./model";
import { alongSide, besideWindow, outfit, sideOf, sides } from "./outfit";
import { innerPoint, isLink } from "./site";
import { settle } from "./store";
import { symbol } from "./symbols";
import { picked } from "./tool";
import { pointInPolygon } from "../plan/polygon";
import { feederOf, yearly } from "./feeder";
import { shopOn, tipsOf } from "./shop";

export interface ElEnv {
  host: HTMLElement; page(): PlanPage; vp(): Viewport; canEdit(): boolean; touch(): boolean;
  commit(label: string, fn: (g: PlanPage) => void, group?: object): void;
  selected(): string | null; select(id: string | null): void; setTool(t: "select" | "edev" | "elroom"): void; tool(): string;
  render(): void; toast(t: string, error?: boolean): void; help(id: string): void; zoomTo(P: Point[]): void;
  bom(): void; print(): void; sales(): void; view3d(): void; walls(): void;
}
export type Family = "steckdose" | "schalter" | "leuchte" | "geraet" | "daten" | "verteiler";
interface Tile { kind: Kind; text: string; more?: Partial<Dev> }
/** Leistungen sind übliche Vorgaben und im Fenster des Geräts änderbar */
const FAMILY: Record<Family, { title: string; tiles: Tile[] }> = {
  steckdose: { title: "Steckdose", tiles: [{ kind: "steckdose", text: "1-fach" }, { kind: "steckdose2", text: "2-fach" }, { kind: "steckdose3", text: "3-fach" }, { kind: "cee16", text: "CEE 16 A" }, { kind: "cee32", text: "CEE 32 A" }] },
  schalter: { title: "Schalter", tiles: [{ kind: "schalter", text: "Aus" }, { kind: "serien", text: "Serien" }, { kind: "wechsel", text: "Wechsel" }, { kind: "kreuz", text: "Kreuz" }, { kind: "taster", text: "Taster" }, { kind: "bewegung", text: "Bewegung" }] },
  leuchte: { title: "Leuchte", tiles: [{ kind: "leuchte", text: "Decke" }, { kind: "wandleuchte", text: "Wand" }, { kind: "langfeld", text: "Langfeld" }, { kind: "hallenstrahler", text: "Halle" }] },
  geraet: { title: "Gerät mit festem Stromkreis", tiles: [{ kind: "herd", text: "Herd" }, { kind: "geraet", text: "Geschirrspüler", more: { name: "Geschirrspüler", watt: 2200 } }, { kind: "geraet", text: "Waschmaschine", more: { name: "Waschmaschine", watt: 2300, z: 600 } }, { kind: "geraet", text: "Trockner", more: { name: "Trockner", watt: 2600, z: 600 } }, { kind: "wallbox", text: "Wallbox" }, { kind: "motor", text: "Maschine" }, { kind: "pv", text: "PV-Anlage" }, { kind: "speicher", text: "Speicher" }, { kind: "geraet", text: "Anderes" }] },
  daten: { title: "Daten und Melder", tiles: [{ kind: "lan", text: "Netzwerk" }, { kind: "wlan", text: "WLAN" }, { kind: "rauchmelder", text: "Rauchmelder" }] },
  verteiler: { title: "Verteiler", tiles: [{ kind: "verteiler", text: "Verteiler" }] },
};
export type Cmd = Family | "outfit" | "room" | "light" | "calc" | "wall" | "check" | "board" | "basis";
export interface ElUi { run(c: Cmd): void; changed(): void; tap(w: Point, tol: number): boolean; close(): boolean; roomDrawn(a: Point, b: Point): void; placed(d: Dev): void; /** Eintrag aus dem Modellbrowser */ pick(id: string): void; readonly open: boolean }

const n = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d }), n2 = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (s: string): number | null => { const t = s.trim().replace(/\s/g, ""), v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return t && Number.isFinite(v) ? v : null; };
const opt = (v: string | number, t: string, on: boolean) => `<option value="${v}"${on ? " selected" : ""}>${esc(t)}</option>`;
const field = (f: string, label: string, value: string, unit = "", cls = "", ph = "") => `<label class="${cls}">${label}<span class="el-unit"><input type="text" inputmode="decimal" autocomplete="off" data-f="${f}" value="${esc(value)}" placeholder="${ph}"/><i>${unit}</i></span></label>`;
const pickBox = (f: string, label: string, opts: string, cls = "") => `<label class="${cls}">${label}<select data-f="${f}">${opts}</select></label>`;
const btn = (id: string, t: string, cls = "") => `<button type="button" data-do="${id}" class="${cls}">${t}</button>`;
const meter = (name: string, val: string, lim: string, f: number, ok: boolean) => `<div class="el-meter${ok ? "" : " bad"}"><div><span>${name}</span><b>${val}</b><small>${lim}</small></div><i><u style="width:${Math.min(100, f * 100).toFixed(0)}%"></u></i></div>`;

export function setupElectro(env: ElEnv): ElUi {
  let pop: HTMLElement | null = null, sheet: HTMLElement | null = null, sheetNo = "";
  /** zeichnet das offene Fenster nach einer Änderung (auch von anderen) neu */
  let again: (() => void) | null = null, sheetAgain: (() => void) | null = null, group: object = {}, shown: string | null = null, picking: ((r: Room) => void) | null = null, level: Level = 1;
  /** Zeitpunkt, zu dem das Fenster neu aufging */
  let fresh = -1e4;
  let moved: { back: { center: Point; scale: number }; to: Point & { scale: number } } | null = null;
  const view = (): ElView | null => elView(env.page()), rooms = () => view()?.site.rooms ?? [], basis = (): Basis => env.page().electro?.basis ?? BASIS.wohnung;
  const change = (label: string, fn: (g: PlanPage) => void) => { if (!env.canEdit()) { env.toast("Hier kannst du nur ansehen."); return; } env.commit(label, (g) => { g.electro ??= newElectro(); fn(g); settle(g); }, group); };

  /* ---------------- Fenster ---------------- */
  function shut(redraw = true): void {
    pop?.remove(); pop = null; again = null; picking = null; shown = null; group = {};
    elState.ghosts = []; elState.hidden = new Set(); elState.room = null; elState.focus = null;
    const vp = env.vp();
    if (moved && vp.center.x === moved.to.x && vp.center.y === moved.to.y && vp.scale === moved.to.scale) { vp.center = moved.back.center; vp.scale = moved.back.scale; }
    moved = null;
    if (redraw) env.render();
  }
  /** Handy und Tablet: rückt den Plan so, dass die bearbeitete Stelle neben dem Fenster frei liegt. Beim Schließen geht es zurück. */
  function reveal(e: HTMLElement, at: Point | undefined, place: boolean): void {
    const vp = env.vp(), host = env.host.getBoundingClientRect(), box = e.getBoundingClientRect(), wide = box.width < host.width * 0.6, m = 30;
    const W = (wide ? box.left - host.left : host.width) - 2 * m, top = host.top > 0 ? m : host.top + m, H = (wide ? host.height : box.top - host.top) - top - m;
    const all = view()?.site.rooms ?? [], pts = place ? all.flatMap((r) => r.pts) : elState.room ? (all.find((r) => r.id === elState.room)?.pts ?? []) : at ? [at] : all.flatMap((r) => r.pts);
    if (!pts.length || W < 60 || H < 60) return;
    const S = pts.map((p) => vp.toScreen(p)), x0 = Math.min(...S.map((p) => p.x)), x1 = Math.max(...S.map((p) => p.x)), y0 = Math.min(...S.map((p) => p.y)), y1 = Math.max(...S.map((p) => p.y));
    if (x0 >= m && x1 <= m + W && y0 >= top && y1 <= top + H) return;
    // wer zum Setzen hineingezoomt hat, behält seinen Ausschnitt
    if (pts.length > 1 && !elState.room && (x1 - x0 > host.width || y1 - y0 > host.height)) return;
    const back = moved?.back ?? { center: { ...vp.center }, scale: vp.scale }, f = Math.min(1, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0)), c = vp.toWorld({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
    vp.scale = Math.max(vp.minScale, vp.scale * f);
    const s = vp.toScreen(c); vp.panBy(m + W / 2 - s.x, top + H / 2 - s.y);
    moved = { back, to: { ...vp.center, scale: vp.scale } }; env.render();
  }
  /** `at` = Stelle im Plan, neben der das Fenster stehen soll */
  function show(title: string, icon: string, body: string, at?: Point & { left?: number }, cls = ""): HTMLElement {
    const old = pop, keep = old && old.dataset.title === title ? { left: old.style.left, top: old.style.top, tr: old.style.translate, scroll: old.querySelector(".el-body")!.scrollTop } : null;
    const act = document.activeElement as HTMLElement | null, foc = old && act && old.contains(act) ? act.dataset.f : null;
    const e = document.createElement("div"); e.className = `el-pop ${cls}`; e.id = "el-pop"; e.dataset.title = title; e.setAttribute("role", "dialog"); e.setAttribute("aria-label", title);
    e.innerHTML = `<header><span data-icon="${icon}" data-icon-size="20"></span><b>${esc(title)}</b><button type="button" class="el-x" aria-label="Schließen">×</button></header><div class="el-body">${body}</div>`;
    applyIcons(e); old?.remove(); (env.touch() ? document.body : env.host).append(e); pop = e;
    e.addEventListener("pointerdown", (ev) => ev.stopPropagation()); e.addEventListener("wheel", (ev) => ev.stopPropagation());
    e.querySelector(".el-x")!.addEventListener("click", done);
    if (!env.canEdit()) e.querySelectorAll<HTMLInputElement>(".el-body :is(input, select)").forEach((x) => { if (x.dataset.f !== "c" && x.dataset.f !== "r") x.disabled = true; });
    if (keep) { e.style.left = keep.left; e.style.top = keep.top; e.style.translate = keep.tr; e.querySelector(".el-body")!.scrollTop = keep.scroll; if (foc) e.querySelector<HTMLElement>(`[data-f="${foc}"]`)?.focus({ preventScroll: true }); }
    else if (!env.touch()) {
      const W = env.host.clientWidth, H = env.host.clientHeight, w = e.offsetWidth, hh = e.offsetHeight, p = at ? env.vp().toScreen(at) : { x: W - w - 66, y: 24 + hh / 3 };
      let x = p.x + 46; if (x + w > W - 12) x = (at?.left !== undefined ? env.vp().toScreen({ x: at.left, y: at.y }).x : p.x) - w - 46;
      e.style.left = `${Math.max(12, Math.min(W - w - 12, x))}px`; e.style.top = `${Math.max(12, Math.min(H - hh - 12, p.y - hh / 3))}px`;
    }
    else {
      fresh = performance.now();
      if (!sheet) reveal(e, at, cls === "place");
    }
    // der Finger, der das Fenster geöffnet hat, darf darin nicht gleich etwas auslösen
    const rest = fresh + 320 - performance.now();
    if (env.touch() && rest > 0) { e.style.pointerEvents = "none"; setTimeout(() => { e.style.pointerEvents = ""; }, rest); }
    return e;
  }
  const done = () => { const t = env.tool(); shut(false); if (t !== "select") env.setTool("select"); env.select(null); env.render(); };
  const on = (e: HTMLElement, f: string, fn: (v: string) => void) => e.querySelector<HTMLInputElement>(`[data-f="${f}"]`)?.addEventListener("change", (ev) => fn((ev.target as HTMLInputElement).value));
  const click = (e: HTMLElement, id: string, fn: () => void) => e.querySelector(`[data-do="${id}"]`)?.addEventListener("click", fn);
  const bad = () => { env.toast("Bitte eine Zahl eingeben.", true); again?.(); };

  /** beim ersten Mal: Wohnung oder Betrieb, davon hängen Vorgaben und Prüfung ab */
  function begin(then: () => void): void {
    if (!env.page().calibration) { env.toast("Bitte zuerst den Maßstab festlegen. Dann stimmen Längen und Kabel.", true); return; }
    if (env.page().electro) { then(); return; }
    if (!env.canEdit()) { env.toast("Hier kannst du nur ansehen."); return; }
    const e = show("Was planst du?", "el-board", `<div class="el-start"><button type="button" data-use="wohnung"><span data-icon="building" data-icon-size="34"></span><b>Wohnung oder Haus</b><small>Kabel in der Wand, Ausstattung und Prüfung nach DIN 18015</small></button><button type="button" data-use="betrieb"><span data-icon="el-machine" data-icon-size="34"></span><b>Halle oder Betrieb</b><small>Kabel auf Rinnen und an der Wand, Maschinen und CEE</small></button></div><p class="el-why">Das setzt nur die Vorgaben. Unter „Zuleitung“ kannst du später alles ändern.</p>`);
    e.querySelectorAll<HTMLElement>("[data-use]").forEach((b) => b.addEventListener("click", () => { const use = b.dataset.use as Basis["use"]; shut(false); env.commit("Elektro beginnen", (g) => { g.electro = newElectro(use); }); then(); }));
  }

  /* ---------------- Setzen ---------------- */
  function place(f: Family): void {
    if (!env.canEdit()) { env.toast("Hier kannst du nur ansehen."); return; }
    const F = FAMILY[f], cur = F.tiles.find((t) => t.kind === picked.kind && t.more?.name === picked.more.name) ?? F.tiles[f === "steckdose" ? 1 : f === "geraet" && basis().use === "betrieb" ? Math.max(0, F.tiles.findIndex((t) => t.kind === "motor")) : 0];
    picked.kind = cur.kind; picked.more = { ...cur.more };
    // eine alte Meldung darf die Stelle zum Setzen nicht verdecken
    const old = document.getElementById("toast"); if (old) old.hidden = true;
    env.select(null); env.setTool("edev"); env.help(f === "verteiler" ? "el-board-set" : "el-place");
    const paint = () => {
      const e = show(F.title, ICON[f], `<div class="el-tiles">${F.tiles.map((t, i) => `<button type="button" data-t="${i}" aria-pressed="${t.kind === picked.kind && t.more?.name === picked.more.name}"><svg viewBox="-1.25 -.85 2.5 1.7" aria-hidden="true">${symbol({ kind: t.kind, name: t.more?.name })}</svg>${t.text}</button>`).join("")}</div>
        <div class="el-fields">${field("z", "Höhe über Boden", n(height({ kind: picked.kind, z: picked.more.z }) / 10, 0), "cm")}${KIND[picked.kind].role === "fest" && !/^cee/.test(picked.kind) || KIND[picked.kind].role === "licht" ? field("w", "Leistung", n((picked.more.watt ?? KIND[picked.kind].watt ?? 0) / (KIND[picked.kind].role === "licht" ? 1 : 1000), 2), KIND[picked.kind].role === "licht" ? "W" : "kW") : ""}</div>
        <p class="el-sub">Jetzt im Plan ${env.touch() ? "antippen" : "klicken"}. Du kannst mehrere nacheinander setzen.</p><div class="el-acts">${btn("ok", "Fertig", "primary")}</div>`, undefined, "place");
      e.querySelectorAll<HTMLElement>("[data-t]").forEach((b) => b.addEventListener("click", () => { const t = F.tiles[Number(b.dataset.t)]; picked.kind = t.kind; picked.more = { ...t.more }; paint(); }));
      on(e, "z", (v) => { const x = num(v); if (x === null || x < 0) return bad(); picked.more.z = x * 10; });
      on(e, "w", (v) => { const x = num(v); if (x === null || x <= 0) return bad(); picked.more.watt = Math.round(x * (KIND[picked.kind].role === "licht" ? 1 : 1000)); });
      const row = e.querySelector<HTMLElement>(".el-tiles")!, sel = row.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (sel) row.scrollLeft = sel.offsetLeft - row.offsetLeft - (row.clientWidth - sel.offsetWidth) / 2;
      click(e, "ok", done); again = paint;
    };
    paint();
  }
  const ICON: Record<Family, string> = { steckdose: "el-socket", schalter: "el-switch", leuchte: "el-lamp", geraet: "el-machine", daten: "el-lan", verteiler: "el-board" };
  function placed(d: Dev): void {
    const had = env.page().elements.some((e) => e.type === "edev" && e.kind === "verteiler");
    if (d.kind === "verteiler" && had) { env.toast("Auf diesem Blatt gibt es schon einen Verteiler. Zieh ihn an die neue Stelle oder lege für eine Unterverteilung ein eigenes Blatt an.", true); return; }
    const { room: _r, from: _f, open: _o, id: _i, ...rest } = d, e: ElDevice = { ...rest, id: newId("e"), type: "edev" }; if (e.dir === undefined) delete e.dir;
    group = {}; change(`${devName(d)} setzen`, (g) => { g.elements.push(e); g.layers.elektro = { visible: true, locked: false }; });
    if (d.kind === "verteiler") { env.toast("Verteiler gesetzt. Kabel und Sicherungen werden ab jetzt mitgerechnet."); done(); }
    else if (!had && env.page().elements.filter((x) => x.type === "edev").length === 1) env.toast("Sobald ein Verteiler im Plan steht, legen sich die Kabel von selbst.");
  }

  /* ---------------- Bauteil und Stromkreis ---------------- */
  function cableHtml(c: Circuit): string {
    const k = c.cable, why = { mindest: "Der übliche Mindestquerschnitt reicht.", belastbarkeit: "Dünner ginge nicht, das Kabel würde zu warm.", spannungsfall: "Dünner ginge nicht, dafür ist der Weg zu lang.", abschaltung: "Dünner ginge nicht, die Sicherung würde zu spät auslösen." }[k.reason];
    return `<div class="el-result${k.ok ? "" : " bad"}"><span class="el-swatch" style="background:${c.color}"></span><div><b>${c.cableName} mm²</b><small>Sicherung ${k.curve}${k.fuse}${c.rcd.startsWith("FI") ? ` · ${c.rcd}` : ""}</small></div><em>${k.ok ? "passt" : "reicht nicht"}</em></div>
    ${meter("Kabel verträgt", `${n(k.iz)} A`, `nötig ${k.fuse} A`, k.fuse / k.iz, k.iz >= k.fuse)}${meter("Spannungsfall", `${n(k.drop, 2)} %`, `erlaubt ${MAX_DROP} %`, k.drop / MAX_DROP, k.drop <= MAX_DROP)}${meter("Strom bei Kurzschluss", `${n(k.ik, 0)} A`, `nötig ${k.ia} A`, k.ia / k.ik, k.ik >= k.ia)}
    <p class="el-why">${k.ok ? why : "Weg kürzen, Verteiler näher setzen oder die Leistung aufteilen."} Weitester Weg <b>${n(c.route.far)} m</b>, möglich bis ${n(k.maxLength, 0)} m.${c.open ? " Die Leistung fehlt noch, gerechnet ist mit der vollen Sicherung." : ""}</p>`;
  }
  const KINDS: Partial<Record<string, Kind[]>> = { steckdose: ["steckdose", "steckdose2", "steckdose3"], schalter: ["schalter", "serien", "wechsel", "kreuz", "taster", "bewegung"], licht: ["leuchte", "wandleuchte", "langfeld", "hallenstrahler"], daten: ["lan", "wlan"] };
  function devPop(id: string, wall = false): void {
    const v = view(), d = v?.devs.get(id); if (!v || !d) { shut(); return; }
    if (shown !== id) shut(false); shown = id;
    const c = v.byDev.get(id), role = KIND[d.kind].role, link = isLink(id), kinds = link ? undefined : KINDS[role], elId = link ? id.slice(5) : id, cee = /^cee/.test(d.kind);
    elState.focus = c?.no ?? null;
    const same = v.plan?.circuits.filter((x) => x.role === c?.role || roleOf([d]) === x.role) ?? [];
    const e = show(devName(d), role === "steckdose" || cee ? "el-socket" : role === "licht" ? "el-lamp" : role === "schalter" ? "el-switch" : role === "daten" ? "el-lan" : role === "melder" ? "el-smoke" : role === "verteiler" ? "el-board" : "el-machine", `
      <div class="el-fields">${kinds ? pickBox("kind", "Art", kinds.map((k) => opt(k, KIND[k].name, k === d.kind)).join("")) : role === "melder" || cee || link ? "" : `<label>Name<input type="text" maxlength="60" autocomplete="off" data-f="name" value="${esc(devName(d))}"/></label>`}
      ${role === "fest" && !cee ? field("kw", "Leistung", d.open ? "" : n(watt(d) / 1000, 2), "kW", "", "offen") : role === "licht" ? field("w", "Leistung", n(watt(d), 0), "W") : ""}
      ${role === "fest" && !cee ? pickBox("ph", "Anschluss", opt(1, "230 V", (d.phases ?? KIND[d.kind].phases) === 1) + opt(3, "400 V Drehstrom", (d.phases ?? KIND[d.kind].phases) === 3)) : ""}
      ${link ? "" : field("z", "Höhe über Boden", n(height(d) / 10, 0), "cm")}
      ${c ? pickBox("c2", "Stromkreis", same.map((x) => opt(x.no, `${x.id} · ${x.name}`, x.no === c.no)).join("") + opt("neu", "Neuer Stromkreis", false), "wide") : ""}</div>
      ${link ? `<p class="el-note">Steht schon im Bereich ${d.from === "klima" ? "Klima" : d.from === "heizung" ? "Heizung" : "Lüftung"}. Verschieben und löschen kannst du es dort. Die Leistung steht auf dem Typenschild.</p>` : ""}
      ${role === "verteiler" ? `<p class="el-sub">${v.plan?.circuits.length ?? 0} Stromkreise hängen hier dran.</p>` : !c && role !== "daten" ? `<p class="el-note">Noch kein Verteiler im Plan. Sobald er steht, wird das Kabel gerechnet.</p>` : ""}
      ${c ? cableHtml(c) : ""}<div class="el-acts">${link || !env.canEdit() ? "" : btn("del", "Löschen")}${role === "verteiler" ? btn("board", "Verteiler ansehen") : d.dir !== undefined && d.room ? btn("wall", "Wand ansehen") : ""}${btn("ok", "Fertig", "primary")}</div>`, d.at);
    const set = (label: string, fn: (x: ElDevice) => void) => change(label, (g) => { const x = g.elements.find((y) => y.id === elId); if (x?.type === "edev") fn(x); });
    const own = (label: string, fn: (x: { watt?: number; phases?: Phases; circuit?: number }) => void) => (link ? change(label, (g) => { fn((g.electro!.links[elId] ??= {})); }) : set(label, fn));
    on(e, "kind", (k) => set("Art ändern", (x) => { x.kind = k as Kind; }));
    on(e, "name", (t) => set("Name ändern", (x) => { if (t.trim()) x.name = t.trim(); else delete x.name; }));
    on(e, "kw", (t) => { const w = num(t); if (w === null || w <= 0) return bad(); own("Leistung ändern", (x) => { x.watt = Math.round(w * 1000); }); });
    on(e, "w", (t) => { const w = num(t); if (w === null || w <= 0) return bad(); own("Leistung ändern", (x) => { x.watt = Math.round(w); }); });
    on(e, "ph", (t) => own("Anschluss ändern", (x) => { x.phases = Number(t) as Phases; }));
    on(e, "z", (t) => { const h = num(t); if (h === null || h < 0) return bad(); set("Höhe ändern", (x) => { x.z = Math.round(h * 10); }); });
    on(e, "c2", (t) => own("Stromkreis ändern", (x) => { const used = new Set(v.plan!.circuits.map((y) => y.no)); let k = 1; while (used.has(k)) k++; x.circuit = t === "neu" ? k : Number(t); }));
    click(e, "del", () => { shut(false); env.select(null); change(`${devName(d)} löschen`, (g) => { g.elements = g.elements.filter((x) => x.id !== elId); }); });
    click(e, "wall", () => wallView(id)); click(e, "board", board); click(e, "ok", done);
    again = () => devPop(id); if (!wall) env.render();
  }

  function calcPop(no?: number): void {
    const v = view(), p = v?.plan; if (!p?.circuits.length) { needBoard(); return; }
    const c = p.circuits.find((x) => x.no === no) ?? p.circuits.find((x) => !x.cable.ok) ?? p.circuits.find((x) => x.cable.reason === "spannungsfall") ?? p.circuits[0], own = env.page().electro?.circuits[c.no] ?? {};
    if (pop?.dataset.title !== "Kabel berechnen") shut(false); elState.focus = c.no; env.help("el-calc");
    const e = show("Kabel berechnen", "calc", `<div class="el-fields">${pickBox("c", "Stromkreis", p.circuits.map((x) => opt(x.no, `${x.id} · ${x.name}`, x.no === c.no)).join(""), "wide")}
      ${pickBox("v", "So liegt das Kabel", (Object.keys(VERLEGEART) as Verlegeart[]).map((k) => opt(k, VERLEGEART[k], k === c.set.verlegeart)).join(""), "wide")}
      ${pickBox("y", "Kabelart", opt("", "NYM-J, im Gebäude", !own.cable) + opt("NYY-J", "NYY-J, draußen oder in Erde", !!own.cable), "wide")}${field("g", "Kabel nebeneinander", String(c.set.grouped), "Stück")}${field("t", "Umgebung", n(c.set.temp, 0), "°C")}
      ${pickBox("f", "Sicherung", opt("", "automatisch", !own.fuse) + RATINGS.filter((x) => x <= 63).map((x) => opt(x, `${x} A`, own.fuse === x)).join(""))}${pickBox("q", "Querschnitt", opt("", "automatisch", !own.section) + SECTIONS.map((x) => opt(x, `${n(x)} mm²`, own.section === x)).join(""))}
      ${pickBox("k", "Auslösung", (["B", "C"] as Curve[]).map((x) => opt(x, CURVES[x], x === c.cable.curve)).join(""), "wide")}</div>${cableHtml(c)}${own.cable ? `<p class="el-note">In Erde mindestens 60 cm tief, unter Einfahrten 80 cm, mit Warnband darüber. Für Kabel in Erde gilt eine eigene Tabelle, gerechnet ist wie oben gewählt.</p>` : ""}
      <div class="el-acts">${env.canEdit() && Object.keys(own).length ? btn("auto", "Zurücksetzen") : ""}${env.canEdit() ? btn("all", "Verlegung für alle") : ""}${btn("ok", "Fertig", "primary")}</div>`);
    const set = (label: string, fn: (x: CircuitSet) => void) => change(label, (g) => { const x = (g.electro!.circuits[c.no] ??= {}); fn(x); for (const k of Object.keys(x) as (keyof CircuitSet)[]) if (x[k] === undefined) delete x[k]; if (!Object.keys(x).length) delete g.electro!.circuits[c.no]; });
    on(e, "c", (t) => calcPop(Number(t)));
    on(e, "v", (t) => set("Verlegung ändern", (x) => { x.verlegeart = t as Verlegeart; }));
    on(e, "y", (t) => set("Kabelart ändern", (x) => { x.cable = t ? "NYY-J" : undefined; }));
    on(e, "g", (t) => { const k = num(t); if (!k || k < 1) return bad(); set("Häufung ändern", (x) => { x.grouped = Math.round(k); }); });
    on(e, "t", (t) => { const k = num(t); if (k === null || k > 40) { env.toast("Die Tabelle reicht bis 40 °C.", true); again?.(); return; } set("Temperatur ändern", (x) => { x.temp = k; }); });
    on(e, "f", (t) => set("Sicherung ändern", (x) => { x.fuse = t ? Number(t) : undefined; })); on(e, "q", (t) => set("Querschnitt ändern", (x) => { x.section = t ? Number(t) : undefined; })); on(e, "k", (t) => set("Auslösung ändern", (x) => { x.curve = t as Curve; }));
    click(e, "auto", () => change("Stromkreis zurücksetzen", (g) => { delete g.electro!.circuits[c.no]; }));
    click(e, "all", () => { change("Verlegung für alle übernehmen", (g) => { Object.assign(g.electro!.basis, c.set); for (const x of Object.values(g.electro!.circuits)) { delete x.verlegeart; delete x.grouped; delete x.temp; } for (const [k, x] of Object.entries(g.electro!.circuits)) if (!Object.keys(x).length) delete g.electro!.circuits[k]; }); env.toast("Gilt jetzt für alle Stromkreise."); });
    click(e, "ok", done); again = () => calcPop(c.no); env.render();
  }
  function needBoard(): void {
    const e = show("Erst der Verteiler", "el-board", `<p class="el-sub">Kabel, Sicherungen und Stückliste rechnen sich ab dem Verteiler. Setz ihn an die Stelle, an der er hängen soll.</p><div class="el-acts">${btn("set", "Verteiler setzen", "primary")}</div>`);
    click(e, "set", () => place("verteiler"));
  }

  function feederHtml(p: Plan): string {
    const f = feederOf(p), b = p.site.basis;
    return `<div class="el-result${f.ok === false ? " bad" : ""}"><span class="el-swatch" style="background:#8fb7e8"></span><div><b>Zuleitung ${n(b.feederSection)} mm²</b><small>Schutzleiter ${n(f.pe)} mm² · Potentialausgleich ${n(f.pa)} mm²</small></div><em>${f.ok === null ? "bitte prüfen" : f.ok ? "passt" : "zu dünn"}</em></div>
    ${f.iz === null ? `<p class="el-why">Die Tabelle im Programm reicht bis 25 mm².</p>` : meter("Zuleitung verträgt", `${n(f.iz, 0)} A`, `nötig ${n(b.feederFuse, 0)} A`, b.feederFuse / f.iz, !!f.ok)}${meter("Belegt", `${n(p.load.amp, 0)} A`, `erlaubt ${n(b.feederFuse, 0)} A`, p.load.amp / b.feederFuse, p.load.amp <= b.feederFuse)}
    <p class="el-why">${f.ok === false ? (f.need ? `Nötig sind mindestens <b>${n(f.need)} mm²</b>. ` : "Nötig sind mehr als 25 mm². ") : ""}Kurzschluss am Verteiler etwa <b>${n(f.ik)} kA</b>${f.breaking ? `, Automaten mit ${f.breaking} kA reichen` : ", bitte genau planen"}. An den Potentialausgleich kommen Fundamenterder, Wasser, Gas, Heizung und Antenne.</p>`;
  }
  function yearHtml(p: Plan): string {
    const y = yearly(p); return `<p class="el-why">${y ? `Rund <b>${n(y.kwh, 0)} kWh</b> und <b>${n(y.euro, 0)} €</b> im Jahr, gerechnet mit ${kw(p.load.used)} gleichzeitiger Leistung${p.source ? ", ohne den eigenen Strom" : ""}.` : "Stunden und Preis eintragen, dann stehen hier die Kosten."}</p>`;
  }
  function basisPop(): void {
    const b = basis(), v = view(); if (pop?.dataset.title !== "Zuleitung und Vorgaben") shut(false); env.help("el-basis");
    const e = show("Zuleitung und Vorgaben", "el-circuit", `<p class="el-note">Das sind Vorgaben zum Ändern. Zuleitung und Schleifenimpedanz bitte messen oder beim Netzbetreiber erfragen.</p><div class="el-fields">
      ${pickBox("use", "Gebäude", opt("wohnung", "Wohnung oder Haus", b.use === "wohnung") + opt("betrieb", "Halle oder Betrieb", b.use === "betrieb"), "wide")}
      ${field("feederLength", "Zuleitung Länge", n(b.feederLength), "m")}${field("feederSection", "Querschnitt", n(b.feederSection), "mm²")}${field("feederFuse", "Vorsicherung", n(b.feederFuse, 0), "A")}${field("zv", "Schleifenimpedanz", n(b.zv, 2), "Ω")}
      ${field("g", "Gleichzeitig an", n(b.g * 100, 0), "%")}${field("ceiling", "Raumhöhe", n2((v?.site.ceiling ?? 2500) / 1000), "m")}</div>${v?.plan ? feederHtml(v.plan) : ""}<h4 class="el-h">Strom im Jahr</h4><div class="el-fields">${field("hours", "Volllast im Jahr", b.hours ? n(b.hours, 0) : "", "h", "", "offen")}${field("price", "Strompreis", b.price ? n(b.price * 100, 2) : "", "ct/kWh", "", "offen")}</div>${v?.plan ? yearHtml(v.plan) : ""}
      <div class="el-acts">${env.canEdit() && v?.plan ? btn("renew", "Stromkreise neu einteilen") : ""}${btn("ok", "Fertig", "primary")}</div>`);
    on(e, "use", (t) => change("Gebäudeart ändern", (g) => { const k = g.electro!.basis; g.electro!.basis = { ...BASIS[t as Basis["use"]], feederLength: k.feederLength, feederSection: k.feederSection, feederFuse: k.feederFuse, zv: k.zv, ceiling: k.ceiling, ...(k.hours ? { hours: k.hours } : {}), ...(k.price ? { price: k.price } : {}) }; }));
    const lim: Record<string, [number, number, number]> = { feederLength: [0, 1000, 1], feederSection: [1.5, 500, 1], feederFuse: [10, 1000, 1], zv: [0.01, 3, 1], g: [5, 100, 0.01], ceiling: [1.5, 50, 1000], hours: [1, 8760, 1], price: [0.1, 500, 0.01] };
    for (const [k, [lo, hi, f]] of Object.entries(lim)) on(e, k, (t) => { if (!t.trim() && (k === "hours" || k === "price")) { change("Vorgaben ändern", (g) => { delete g.electro!.basis[k]; }); return; } const x = num(t); if (x === null || x < lo || x > hi) { env.toast(`Bitte einen Wert zwischen ${n(lo, 2)} und ${n(hi)} eingeben.`, true); again?.(); return; } change("Vorgaben ändern", (g) => { (g.electro!.basis as unknown as Record<string, number>)[k] = x * f; }); });
    click(e, "renew", () => { change("Stromkreise neu einteilen", (g) => { for (const x of g.elements) if (x.type === "edev") delete x.circuit; for (const x of Object.values(g.electro!.links)) delete x.circuit; g.electro!.circuits = {}; }); env.toast("Neu eingeteilt. Eigene Angaben zu einzelnen Stromkreisen sind zurückgesetzt. „Rückgängig“ holt alles zurück."); });
    click(e, "ok", done); again = basisPop;
  }

  /* ---------------- Räume ---------------- */
  function noRooms(): void {
    env.help("el-room");
    const e = show("Noch kein Raum", "el-room", `<p class="el-sub">Räume erkennt das Programm von selbst, sobald Wände rundherum stehen. Liegt nur ein Grundriss darunter, zieh die Räume einfach auf.</p><div class="el-acts">${btn("walls", "Wände zeichnen")}${btn("draw", "Raum aufziehen", "primary")}</div>`);
    click(e, "walls", () => { shut(false); env.walls(); }); click(e, "draw", () => drawRoom());
  }
  function drawRoom(): void { shut(false); env.select(null); env.help("el-room"); env.setTool("elroom"); }
  function roomDrawn(a: Point, b: Point): void {
    const id = newId("r"), x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), pts = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    env.setTool("select"); group = {};
    change("Raum aufziehen", (g) => { g.electro!.rooms.push({ id, name: `Raum ${g.electro!.rooms.length + 1}`, type: basis().use === "betrieb" ? "halle" : "sonstiges", at: innerPoint(pts), pts }); });
    outfitPop(id);
  }
  const roomSel = (id: string) => pickBox("r", "Raum", rooms().map((r) => opt(r.id, r.name, r.id === id)).join(""), "wide");
  /** Name und Art merken; gefundene Räume bekommen dabei einen festen Eintrag */
  function keepRoom(r: Room, fn: (s: { name: string; type: RoomType }) => void): string {
    const st = env.page().electro?.rooms.find((x) => x.id === r.id), id = st ? r.id : newId("r");
    change("Raum benennen", (g) => { let s = g.electro!.rooms.find((x) => x.id === id); if (!s) { s = { id, name: r.name, type: r.type, at: innerPoint(r.pts) }; g.electro!.rooms.push(s); } fn(s); });
    return id;
  }
  const inRoom = (r: Room) => view()!.site.devs.filter((d) => d.room === r.id && !isLink(d.id) && !/^(fest|verteiler)$/.test(KIND[d.kind].role));
  function outfitPop(id?: string): void {
    const v = view(); if (!v?.site.rooms.length) { noRooms(); return; }
    const r = v.site.rooms.find((x) => x.id === id) ?? v.site.rooms.find((x) => !v.site.devs.some((d) => d.room === x.id && KIND[d.kind].role === "steckdose")) ?? v.site.rooms[0];
    if (pop?.dataset.title !== "Raum ausstatten") shut(false); env.help("el-outfit");
    const old = inRoom(r), G = outfit(v.site, r, level), w = need(r, level), k = (role: string) => G.filter((d) => KIND[d.kind].role === role).length;
    elState.room = r.id; elState.ghosts = G; elState.hidden = new Set(old.map((d) => d.id)); picking = (x) => outfitPop(x.id);
    const mine = v.site.rooms.filter((x) => !(x.guess && x.type === "sonstiges"));
    const e = show("Raum ausstatten", "el-room", `<div class="el-fields">${roomSel(r.id)}<label>Name<input type="text" maxlength="60" autocomplete="off" data-f="name" value="${esc(r.name)}"/></label>${pickBox("type", "Was ist das?", (Object.keys(ROOM_TYPE) as RoomType[]).map((t) => opt(t, ROOM_TYPE[t], t === r.type)).join(""))}</div>
      <div class="el-seg">${([1, 2, 3] as Level[]).map((l) => `<button type="button" data-l="${l}" aria-pressed="${l === level}">${LEVEL_NAME[l].replace(" (DIN 18015-2)", "")}</button>`).join("")}</div>
      <ul class="el-counts"><li><b>${w.sockets + w.media}</b> ${w.sockets + w.media === 1 ? "Steckdose" : "Steckdosen"}${w.media ? `<small>davon ${w.media} für PC und TV</small>` : ""}</li><li><b>${k("licht")}</b> ${k("licht") === 1 ? "Leuchte" : "Leuchten"}</li><li><b>${k("schalter")}</b> Schalter</li><li><b>${k("daten")}</b> ${k("daten") === 1 ? "Netzwerkdose" : "Netzwerkdosen"}</li></ul>
      <p class="el-why">${n(area(r))} m². Orange ist die Vorschau. „Mindestens“ folgt DIN 18015-2.${old.length ? ` Die ${old.length} vorhandenen Dosen, Schalter und Leuchten in diesem Raum werden ersetzt.` : ""}</p>
      ${env.canEdit() ? `<div class="el-acts">${r.own ? btn("del", "Raum löschen") : ""}${mine.length > 1 ? btn("all", `Alle ${mine.length} Räume`) : ""}${btn("ok", "Übernehmen", "primary")}</div>` : ""}`, { x: boxOf(r.pts).x + boxOf(r.pts).w, left: boxOf(r.pts).x, y: innerPoint(r.pts).y });
    on(e, "r", outfitPop); on(e, "name", (t) => { if (t.trim()) outfitPop(keepRoom(r, (s) => { s.name = t.trim(); })); }); on(e, "type", (t) => outfitPop(keepRoom(r, (s) => { s.type = t as RoomType; })));
    e.querySelectorAll<HTMLElement>("[data-l]").forEach((b) => b.addEventListener("click", () => { level = Number(b.dataset.l) as Level; outfitPop(r.id); }));
    const fill = (list: Room[]) => {
      const site = v.site, add = list.flatMap((x) => outfit(site, x, level)), gone = new Set(list.flatMap((x) => inRoom(x).map((d) => d.id)));
      shut(false); change(list.length > 1 ? "Räume ausstatten" : `${r.name} ausstatten`, (g) => { g.elements = g.elements.filter((x) => !gone.has(x.id)); for (const { room: _r, from: _f, open: _o, ...d } of add) { const x: ElDevice = { ...d, id: newId("e"), type: "edev" }; if (x.dir === undefined) delete x.dir; g.elements.push(x); } g.layers.elektro = { visible: true, locked: false }; });
      env.toast(view()?.plan ? `${add.length} Bauteile gesetzt, Kabel und Sicherungen sind gerechnet.` : `${add.length} Bauteile gesetzt. Jetzt fehlt noch der Verteiler.`);
      if (!view()?.plan) needBoard();
    };
    click(e, "ok", () => fill([r])); click(e, "all", () => fill(mine));
    click(e, "del", () => { shut(false); change("Raum löschen", (g) => { g.electro!.rooms = g.electro!.rooms.filter((x) => x.id !== r.id); }); });
    again = () => outfitPop(r.id); env.render();
  }

  const lamp = { lux: 0, lumen: 0, eta: 0.85, wf: 0.8, watt: 0 };
  function lightPop(id?: string): void {
    const v = view(); if (!v?.site.rooms.length) { noRooms(); return; }
    const r = v.site.rooms.find((x) => x.id === id) ?? [...v.site.rooms].sort((a, b) => area(b) - area(a))[0], home = isHome(v.site), big = !home && area(r) > 150, kind: Kind = home ? "leuchte" : big ? "hallenstrahler" : "langfeld", b = boxOf(r.pts), m2 = area(r);
    if (!lamp.lux || elState.room !== r.id) Object.assign(lamp, home ? { lux: r.type === "arbeiten" ? 500 : r.type === "flur" || r.type === "schlafen" ? 100 : 200, lumen: 2000, watt: 20 } : big ? { lux: 300, lumen: 20000, watt: 140 } : { lux: r.type === "arbeiten" ? 500 : 200, lumen: 6000, watt: 50 });
    if (pop?.dataset.title !== "Licht berechnen") shut(false); env.help("el-light");
    // Rechnung mit der echten Fläche, Raster im umschließenden Rechteck
    const f = Math.sqrt((b.w * b.h) / 1e6 / m2), a = luminaires(lamp.lux, b.h / 1000 / f, b.w / 1000 / f, lamp.lumen, lamp.eta, lamp.wf);
    const pts = Array.from({ length: a.rows * a.cols }, (_, i) => ({ x: b.x + ((i % a.cols) + 0.5) * (b.w / a.cols), y: b.y + (Math.floor(i / a.cols) + 0.5) * (b.h / a.rows) })).filter((q) => pointInPolygon(q, r.pts));
    const lux = (pts.length * lamp.lumen * lamp.eta * lamp.wf) / m2, old = v.site.devs.filter((d) => d.room === r.id && KIND[d.kind].role === "licht");
    elState.room = r.id; elState.hidden = new Set(old.map((d) => d.id)); elState.ghosts = pts.map((at, i) => ({ id: `g${i}`, kind, at, room: r.id })); picking = (x) => lightPop(x.id);
    const works: [number, string][] = home ? [[100, "Flur, Schlafen"], [200, "Wohnen, Bad, Küche"], [300, "Küche hell, Werken"], [500, "Schreibtisch"]] : [[100, "Flur, Lager mit Personen"], [200, "Lager, grobe Montage"], [300, "Mittlere Montage"], [500, "Schreibtisch, feine Montage"], [750, "Prüfen, sehr feine Arbeit"]];
    const e = show("Licht berechnen", "el-light", `<div class="el-fields">${roomSel(r.id)}${pickBox("lux", "Was wird hier gemacht?", works.map(([x, t]) => opt(x, `${t} (${x} Lux)`, x === lamp.lux)).join(""), "wide")}${field("lumen", "Licht je Leuchte", n(lamp.lumen, 0), "lm")}${field("watt", "Leistung je Leuchte", n(lamp.watt, 0), "W")}${field("eta", "Wirkungsgrad Raum", n(lamp.eta, 2))}${field("wf", "Wartungsfaktor", n(lamp.wf, 2))}</div>
      <div class="el-result${lux < lamp.lux * 0.97 ? " bad" : ""}"><span class="el-swatch" style="background:#ffd54a"></span><div><b>${pts.length} ${pts.length === 1 ? "Leuchte" : "Leuchten"}</b><small>${a.rows} ${a.rows === 1 ? "Reihe" : "Reihen"} mit je ${a.cols} auf ${n(m2, 0)} m²</small></div><em>${n(lux, 0)} Lux</em></div>
      <p class="el-why">Überschlag für Planung und Angebot. Lichtstrom und Leistung stehen im Datenblatt der Leuchte. ${home ? "Für Wohnräume gibt es keine Vorschrift, die Helligkeit ist ein Vorschlag." : "Den Nachweis macht das Lichtprogramm des Herstellers."}${old.length ? ` Die ${old.length} vorhandenen Leuchten werden ersetzt.` : ""}</p>${env.canEdit() ? `<div class="el-acts">${btn("no", "Abbrechen")}${btn("ok", "Übernehmen", "primary")}</div>` : ""}`, { x: b.x + b.w, left: b.x, y: b.y + b.h / 2 });
    on(e, "r", lightPop); on(e, "lux", (t) => { lamp.lux = Number(t); lightPop(r.id); });
    for (const [k, hi] of [["lumen", 1e6], ["watt", 5000], ["eta", 1], ["wf", 1]] as const) on(e, k, (t) => { const x = num(t); if (x === null || x <= 0 || x > hi) return bad(); if (k === "lumen" && x < 100) { env.toast("Lichtstrom bitte in Lumen eingeben.", true); return; } lamp[k] = x; lightPop(r.id); });
    click(e, "no", done);
    click(e, "ok", () => { const gone = new Set(old.map((d) => d.id)); shut(false); change("Leuchten setzen", (g) => { g.elements = g.elements.filter((x) => !gone.has(x.id)); for (const at of pts) g.elements.push({ id: newId("e"), type: "edev", kind, at, watt: Math.round(lamp.watt) }); g.layers.elektro = { visible: true, locked: false }; }); });
    again = () => lightPop(r.id); env.render();
  }

  /* ---------------- Prüfen ---------------- */
  function checkPop(): void {
    const v = view(), c: Check[] = v?.plan?.checks ?? []; if (!v?.plan) { needBoard(); return; }
    if (pop?.dataset.title !== "Plan prüfen") shut(false); env.help("el-check");
    const f = c.filter((x) => x.level === "fehler").length, h = c.filter((x) => x.level === "hinweis").length;
    const e = show("Plan prüfen", "check", `<p class="el-sub">${f ? `${f} Fehler` : "Keine Fehler"} · ${h} ${h === 1 ? "Hinweis" : "Hinweise"} · ${c.length - f - h} in Ordnung</p><ul class="el-checks">${c.map((x, i) => `<li class="${x.level}"><button type="button" data-i="${i}"${x.dev || x.room ? "" : " disabled"}><i>${x.level === "ok" ? "✓" : "!"}</i><span><b>${esc(x.title)}</b>${esc(x.text)}${x.rule ? `<small>${esc(x.rule)}</small>` : ""}</span>${x.dev || x.room ? "<em>Zeigen</em>" : ""}</button></li>`).join("")}</ul><p class="el-why">Planungshilfe. Prüfung und Freigabe macht die Elektrofachkraft.</p>`, undefined, "wide");
    e.querySelectorAll<HTMLElement>("[data-i]").forEach((b) => b.addEventListener("click", () => { const x = c[Number(b.dataset.i)]; if (x.room) outfitPop(x.room); else if (x.dev) { const d = v.devs.get(x.dev); if (d) env.zoomTo([{ x: d.at.x - 3000, y: d.at.y - 2500 }, { x: d.at.x + 3000, y: d.at.y + 2500 }]); goto(x.dev); } }));
    again = checkPop; env.render();
  }
  /** Bauteil auswählen und sein Fenster öffnen; Geräte aus anderen Bereichen haben kein eigenes Element */
  function goto(id: string): void { shut(false); if (isLink(id)) { env.select(null); devPop(id); } else { env.select(null); env.select(id); if (!pop) devPop(id); } }

  /* ---------------- Große Ansichten ---------------- */
  function openSheet(key: string, title: string, sub: string, body: string, cls: string, redo: () => void): HTMLElement {
    const top = sheet?.querySelector(".el-sheetbody")?.scrollLeft ?? 0, same = sheetNo === key;
    sheet?.remove(); sheetNo = key; sheetAgain = redo;
    const e = document.createElement("section"); e.id = "el-sheet"; e.className = `el-sheet ${cls}`; e.setAttribute("aria-label", title);
    e.innerHTML = `<header><h2>${esc(title)}</h2><span>${esc(sub)}</span><button type="button" class="el-back" id="el-back">Zurück zum Plan</button></header><div class="el-sheetbody">${body}</div>`; applyIcons(e);
    (env.touch() ? document.body : env.host).append(e); sheet = e; if (same) e.querySelector(".el-sheetbody")!.scrollLeft = top;
    e.addEventListener("pointerdown", (ev) => ev.stopPropagation()); e.addEventListener("wheel", (ev) => ev.stopPropagation());
    e.querySelector(".el-back")!.addEventListener("click", () => { closeSheet(); done(); });
    if (!env.touch()) pop?.remove(); return e;
  }
  function closeSheet(): boolean { if (!sheet) return false; sheet.remove(); sheet = null; sheetNo = ""; sheetAgain = null; return true; }

  function wallView(id?: string): void {
    const v = view(); if (!v) return;
    const d = (id && v.devs.get(id)) || v.site.devs.find((x) => x.room && x.dir !== undefined && KIND[x.kind].role === "steckdose"), s = d && sideOf(v.site, d), r = d && v.site.rooms.find((x) => x.id === d.room);
    if (!d || !s || !r) { env.toast("Setz zuerst ein Bauteil an die Wand eines Raums."); return; }
    shut(false); env.help("el-wall");
    const site = v.site, H = site.ceiling, L = s.len, all = sides(site, r), at = all.findIndex((x) => x.dir === s.dir && Math.abs(x.a.x - s.a.x) + Math.abs(x.a.y - s.a.y) < 1), zones = isHome(site);
    // von innen gesehen läuft die Wand nach links, deshalb gespiegelt
    const fx = (t: number) => L - t, z = (h: number) => H - h, onIt = site.devs.filter((x) => { if (x.room !== r.id || x.dir === undefined) return false; const q = sideOf(site, x); return !!q && Math.abs(q.a.x - s.a.x) + Math.abs(q.a.y - s.a.y) < 1; });
    const band = (a: number, b: number, t: string) => `<rect x="0" y="${z(b)}" width="${L}" height="${b - a}" class="wz"/><text x="${L + 60}" y="${z((a + b) / 2)}" class="wt" dominant-baseline="middle">${t}</text>`;
    let o = `<rect x="0" y="0" width="${L}" height="${H}" class="wbg"/>`, ops = "";
    if (zones) {
      o += band(ZONES.low[0] * 10, ZONES.low[1] * 10, "15–45 cm") + band(ZONES.mid[0] * 10, ZONES.mid[1] * 10, "100–130 cm") + band(H - ZONES.top[1] * 10, H - ZONES.top[0] * 10, "15–45 cm ab Decke");
      const vz: [number, number][] = [[100, 300], [L - 300, L - 100]];
      for (const w of [...s.doors, ...s.wins]) { const a = fx(w.to), b = fx(w.from); vz.push([a - 300, a - 100], [b + 100, b + 300]); }
      for (const [a, b] of vz) { const x0 = Math.max(0, a), x1 = Math.min(L, b); if (x1 > x0) o += `<rect x="${x0}" y="0" width="${x1 - x0}" height="${H}" class="wz v"/>`; }
    }
    for (const w of s.wins) ops += `<g class="wo"><rect x="${fx(w.to)}" y="${z(w.sill + w.h)}" width="${w.to - w.from}" height="${w.h}"/><path d="M${fx((w.from + w.to) / 2)} ${z(w.sill + w.h)}V${z(w.sill)}"/><text x="${fx((w.from + w.to) / 2)}" y="${z(w.sill + w.h / 2)}">Fenster</text></g>`;
    for (const w of s.doors) { const hh = site.openings.find((x) => x.kind === "door" && Math.abs(alongSide(s, x.at) - (w.from + w.to) / 2) < 5)?.h ?? 2010; ops += `<g class="wo"><rect x="${fx(w.to)}" y="${z(hh)}" width="${w.to - w.from}" height="${hh}"/><circle cx="${w.latch > 0 ? fx(w.to) + 90 : fx(w.from) - 90}" cy="${z(1050)}" r="28"/><text x="${fx((w.from + w.to) / 2)}" y="${z(hh / 2)}">Tür</text></g>`; }
    o += ops;
    const by = new Map<Circuit, Dev[]>(); for (const x of onIt) { const c = v.byDev.get(x.id); if (c) by.set(c, [...(by.get(c) ?? []), x]); }
    // lange Hallenwand: nur der untere Teil, sonst wird alles winzig
    const long = L > 9000, cut = long ? Math.max(0, H - Math.max(3000, ...onIt.map((x) => height(x) + 900))) : 0;
    const pos = (x: Dev) => fx(alongSide(s, x.at)), top = Math.min(site.routeZ, H - 150);
    [...by].forEach(([c, ds], i) => { const y = z(top - i * 34 + 40), xs = ds.map((x) => fx(besideWindow(site, x)?.t ?? alongSide(s, x.at))), a = xs.some((q) => q > L / 2) && !xs.some((q) => q < L / 2) ? L : 0; o += `<path d="M${a} ${y}H${a ? Math.min(...xs) : Math.max(...xs)}${ds.map((x) => { const q = besideWindow(site, x), px = pos(x); return q ? `M${fx(q.t)} ${y}V${z(height(x))}H${px}` : `M${px} ${y}V${z(height(x))}`; }).join("")}" stroke="${c.color}" class="wc"/><text x="${long && ds[0] ? pos(ds[0]) + 60 : a ? L - 60 - i * 1000 : 60 + i * 1000}" y="${Math.max(z(top + 40) - 24, cut ? cut + 170 + i * 170 : 0)}" class="wt" text-anchor="${a && !long ? "end" : "start"}" style="fill:${c.color}">${c.id} · ${c.cableName}</text>`; });
    for (const x of onIt) {
      const role = KIND[x.kind].role, k = KIND[x.kind].sockets ?? 1, big = role === "fest" || role === "verteiler", w = role === "verteiler" ? 420 : big ? 220 : 81 * k + 20, hh = role === "verteiler" ? 600 : big ? 220 : 100, px = pos(x), py = z(height(x)), col = v.byDev.get(x.id)?.color ?? "#b9c4d0";
      o += `<g class="wd${x.id === d.id ? " on" : ""}" data-dev="${esc(x.id)}" tabindex="0" role="button" aria-label="${esc(devName(x))}"><rect x="${px - Math.max(w, 260) / 2}" y="${py - Math.max(hh, 260) / 2}" width="${Math.max(w, 260)}" height="${Math.max(hh, 260)}" class="wh"/><rect x="${px - w / 2}" y="${py - hh / 2}" width="${w}" height="${hh}" rx="16" style="stroke:${col}"/>${role === "steckdose" ? Array.from({ length: k }, (_, i) => `<circle cx="${px + (i - (k - 1) / 2) * 81}" cy="${py}" r="29"/>`).join("") : role === "schalter" ? `<path d="M${px - 30} ${py}H${px + 30}"/>` : ""}</g>`;
      if (big) o += `<text x="${px}" y="${py + hh / 2 + (long ? 160 : 90)}" class="wt" text-anchor="middle">${esc(devName(x))}</text>`;
    }
    const xs = [0, ...onIt.filter((x) => long || height(x) < 700).map(pos).sort((a, b) => a - b), L];
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 60) { const w = xs[i] - xs[i - 1], y = H + 255 + (w < 300 && i % 2 ? 90 : 0); o += `<path d="M${xs[i - 1]} ${H + 150}H${xs[i]}M${xs[i - 1]} ${H + 105}v90M${xs[i]} ${H + 105}v90" class="wm"/><text x="${(xs[i] + xs[i - 1]) / 2}" y="${y}" class="wt m" text-anchor="middle">${n2(w / 1000)}</text>`; }
    const hx = pos(d), hs = hx > L - 700 ? -1 : 1, hw = 170 + (KIND[d.kind].role === "verteiler" ? 100 : 0); o += `<path d="M${hx + hs * hw} ${z(0)}V${z(height(d))}M${hx + hs * hw - 45} ${z(0)}h90M${hx + hs * hw - 45} ${z(height(d))}h90" class="wm"/><text x="${hx + hs * (hw + 65)}" y="${z(height(d) / 2)}" class="wt m" dominant-baseline="middle" text-anchor="${hs > 0 ? "start" : "end"}">${n(height(d) / 10, 0)} cm</text>`;
    const e = openSheet(`wall-${r.id}-${at}`, `${r.name}: Wand von vorn`, `${n2(L / 1000)} m breit, ${n2(H / 1000)} m hoch`, `<div class="el-wallbox"><svg viewBox="-120 ${cut - 120} ${L + 1000} ${H - cut + 520}" class="el-wallsvg${long ? " long" : ""}" style="--ratio:${((L + 1000) / (H - cut + 520)).toFixed(3)}">${o}</svg></div><div class="el-walllegend">${zones ? `<p class="el-legend"><i class="z"></i>Hier dürfen Kabel in der Wand liegen (DIN 18015-3)</p>` : ""}<p class="el-legend"><i class="d"></i>Bauteil antippen, um Art und Höhe zu ändern${env.touch() || long ? `. Zur Seite ${env.touch() ? "wischen" : "schieben"} zeigt die ganze Wand.` : ""}</p><div class="el-acts">${btn("prev", "Vorige Wand")}${btn("next", "Nächste Wand")}</div></div>`, "wall", () => wallView(d.id));
    // lange Hallenwand: groß genug zum Lesen, das gewählte Bauteil steht in der Mitte
    const wb = e.querySelector<HTMLElement>(".el-wallbox")!, sv = wb.querySelector("svg")!;
    if (wb.scrollWidth > wb.clientWidth + 4) wb.scrollLeft = (sv.clientWidth * (pos(d) + 120)) / (L + 1000) - wb.clientWidth / 2;
    const step = (k: number) => { for (let i = 1; i <= all.length; i++) { const q = all[(at + k * i + all.length * i) % all.length], x = site.devs.find((y) => { const m = y.room === r.id ? sideOf(site, y) : null; return !!m && m !== s && Math.abs(m.a.x - q.a.x) + Math.abs(m.a.y - q.a.y) < 1; }); if (x) { wallView(x.id); return; } } env.toast("An den anderen Wänden hängt noch nichts."); };
    click(e, "prev", () => step(-1)); click(e, "next", () => step(1));
    e.querySelectorAll<SVGElement>("[data-dev]").forEach((g) => { const go = () => { const q = g.dataset.dev!; wallView(q); devPop(q, true); if (pop && !env.touch()) { pop.style.left = ""; pop.style.right = "24px"; pop.style.top = "70px"; } }; g.addEventListener("click", go); g.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); }); });
  }

  function shopHtml(p: Plan): string {
    if (!shopOn()) return "";
    return `<h4 class="el-h">Passend dazu im Shop</h4><div class="el-shop">${tipsOf(p).map((t) => `<a href="${esc(t.url)}" target="_blank" rel="noopener"><span data-icon="${t.icon}" data-icon-size="24"></span><span><b>${esc(t.title)}</b><small>${esc(t.text)}</small></span></a>`).join("")}</div><p class="el-legend">Die Kabel aus dem Plan legt „Warenkorb“ mit der richtigen Länge bereit.</p>`;
  }
  function board(): void {
    const v = view(), p = v?.plan; if (!p) { needBoard(); return; }
    shut(false); env.help("el-board");
    const W = p.rows[0].reduce((s, m) => s + m.te, 0), maxL = Math.max(...p.load.l, 1), ph = (c: Circuit) => (c.phase === null ? "L1–L3" : `L${c.phase + 1}`);
    const rows = p.rows.map((r) => `<div class="bd-row${W > 14 ? " dense" : ""}" style="grid-template-columns:repeat(${W},1fr)">${r.map((m) => (m.kind === "free" ? `<div class="bd-m free" style="grid-column:span ${m.te}">${m.label ? `<b>${m.label}</b><small>${m.sub}</small>` : ""}</div>` : `<div class="bd-m ${m.kind}" data-c="${m.circuit ?? ""}" style="grid-column:span ${m.te};--c:${m.color ?? "#8a95a3"}"><b>${m.kind === "ls" ? m.sub : m.label}</b><i></i><small>${m.kind === "ls" ? m.label : m.sub}</small></div>`)).join("")}</div>`).join("");
    const list = p.circuits.map((c) => `<tr data-c="${c.id}" data-no="${c.no}" tabindex="0"><td><span class="el-swatch" style="background:${c.color}"></span>${c.id}</td><td>${esc(c.name)}</td><td>${c.open ? "offen" : c.watt === null ? (c.role === "steckdose" ? "Steckdosen" : "voll") : c.watt < 1000 ? `${n(c.watt, 0)} W` : kw(c.watt)}</td><td>${c.cable.curve}${c.cable.fuse}</td><td>${c.cableName.replace("NYM-J ", "").replace("NYY-J", "NYY")}</td><td>${n(c.route.far, 0)} m</td><td class="${c.cable.ok ? "" : "bad"}">${n(c.cable.drop)} %</td><td>${ph(c)}</td><td>${c.rcd}</td></tr>`).join("");
    const load = `<div class="bd-load">${p.load.l.map((w, i) => `<div><span>L${i + 1}</span><i><u style="width:${((w / maxL) * 92).toFixed(0)}%"></u></i><b>${kw(w)}</b></div>`).join("")}<p>Angeschlossen ${kw(p.load.installed)}, gleichzeitig gerechnet ${n(p.site.basis.g * 100, 0)} %: ${kw(p.load.used)}, höchstens ${n(p.load.amp, 0)} A von ${n(p.site.basis.feederFuse, 0)} A.${p.source ? ` Einspeisung ${kw(p.source)}.` : ""} Steckdosenkreise zählen dabei mit je 1,5 kW.</p></div>`;
    const e = openSheet("board", p.board.name ?? "Verteiler", `${p.rows.length} Reihen · ${n(p.free * 100, 0)} % Reserve · ${p.circuits.length} Stromkreise`, `<div class="bd"><div class="bd-box">${rows}</div>${load}</div><div class="bd-list"><table><thead><tr><th>Kreis</th><th>Versorgt</th><th>Leistung</th><th>Sicherung</th><th>Kabel mm²</th><th>Weg</th><th>Spannungs-<br>fall</th><th>Phase</th><th>Schutz</th></tr></thead><tbody>${list}</tbody></table><p class="el-legend">Zeile antippen öffnet die Kabelberechnung.</p><div class="el-acts">${btn("basis", "Zuleitung")}${btn("print", "Drucken")}${btn("bom", "Stückliste")}${btn("sales", "Ins Angebot", "primary")}</div>${shopHtml(p)}</div>`, "split", board);
    const mark = (c: string) => e.querySelectorAll<HTMLElement>("[data-c]").forEach((y) => y.classList.toggle("on", !!c && y.dataset.c === c));
    e.querySelectorAll<HTMLElement>("[data-c]").forEach((x) => { x.addEventListener("mouseenter", () => mark(x.dataset.c!)); x.addEventListener("click", () => mark(x.dataset.c!)); });
    e.querySelectorAll<HTMLElement>("[data-no]").forEach((x) => { const go = () => { closeSheet(); calcPop(Number(x.dataset.no)); }; x.addEventListener("click", go); x.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); }); });
    click(e, "basis", () => { closeSheet(); basisPop(); }); click(e, "print", () => { closeSheet(); done(); env.print(); }); click(e, "bom", () => { closeSheet(); done(); env.bom(); }); click(e, "sales", () => { closeSheet(); done(); env.sales(); });
  }

  return {
    get open() { return !!pop || !!sheet; },
    run(c) {
      closeSheet(); if (env.tool() !== "select" && !(c in FAMILY)) env.setTool("select"); env.select(null); shut();
      begin(() => { if (c in FAMILY) place(c as Family); else ({ outfit: () => outfitPop(), room: drawRoom, light: () => { lamp.lux = 0; lightPop(); }, calc: () => calcPop(), wall: () => wallView(), check: checkPop, board, basis: basisPop } as Record<string, () => void>)[c](); });
    },
    changed() {
      const id = env.selected(), sel = env.page().elements.find((e) => e.type === "edev" && e.id === id);
      if (sel && env.tool() === "select") { if (shown !== sel.id) { if (!sheet) devPop(sel.id); } else again?.(); }
      else if (shown && !isLink(shown)) { shut(); }
      else again?.();
      if (sheet) { const p = pop, a = again, s = shown; sheetAgain?.(); if (p && s) { devPop(s, true); again = a; if (pop && !env.touch()) { pop.style.left = ""; pop.style.right = "24px"; pop.style.top = "70px"; } } }
    },
    tap(w, tol) {
      const v = view(); if (!v) return false;
      if (picking) { const r = v.site.rooms.find((x) => pointInPolygon(w, x.pts)); if (r) { picking(r); return true; } }
      const l = v.site.devs.find((d) => isLink(d.id) && Math.hypot(d.at.x - w.x, d.at.y - w.y) * env.vp().scale < tol * 2); if (l && v.plan) { devPop(l.id); return true; }
      const c = cableAt(v, env.vp(), w, tol); if (c) { calcPop(c.no); return true; }
      if (pop) { shut(); return false; }
      return false;
    },
    close() { if (closeSheet()) { done(); return true; } if (pop) { done(); return true; } return false; },
    pick(id) { closeSheet(); if (env.tool() !== "select") env.setTool("select"); env.select(null); shut(false); begin(() => { if (id.startsWith("circuit:")) calcPop(Number(id.slice(8))); else outfitPop(id.slice(5)); }); },
    roomDrawn, placed,
  };
}
