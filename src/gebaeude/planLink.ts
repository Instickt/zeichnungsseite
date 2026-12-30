/** Verknüpfung mit dem Leitungsplan, Seite der Gebäudeplanung: legt das Gebäude für den Leitungsplan ab und holt Leitungen und Geräte von dort */
import { askPlan, forget, onNews, put, readHouseOut, readPlanOut, type PlanOut, type Seen } from "../houseBridge";
import { Viewport } from "../viewport";
import { button, closeWin, el, hold, openWin, toast, winOpen } from "./dom";
import { applyDevs, houseOut, linkKind, revOf, type Pics } from "./linkOut";
import { liveSession } from "./liveUi";
import type { House } from "./model";
import { Plan2 } from "./plan2d";
import { idbSet, KEY, S } from "./store";

let on = false, seen: Seen = {}, lastRev = "", pics: Pics = new Map(), other: PlanOut | null = null, busy = false, forId = "", outAt = 0, fresh = false;
const paused = (): boolean => !!liveSession() || document.body.classList.contains("share-previewing");

/* ---------- Gebäude → Leitungsplan ---------- */
/** Grundriss mit Räumen und Möbeln als blasses Bild unter den Leitungsplan */
function drawPics(plan: Plan2, h: House): void {
  pics = new Map(); for (const s of h.storeys) {
    let b = plan.box(h, s.id); if (!b) continue; if (s.id === h.ground) for (const z of h.zones) if (z.storey === s.id) for (const p of z.pts) b = { x0: Math.min(b.x0, Math.max(p.x, b.x0 - 15000)), x1: Math.max(b.x1, Math.min(p.x, b.x1 + 15000)), y0: Math.min(b.y0, Math.max(p.y, b.y0 - 15000)), y1: Math.max(b.y1, Math.min(p.y, b.y1 + 15000)) };
    const m = 700, W = b.x1 - b.x0 + 2 * m, H = b.y1 - b.y0 + 2 * m, k = Math.max(10, Math.max(W, H) / 2400), w = Math.round(W / k), hh = Math.round(H / k), c = document.createElement("canvas"); c.width = w; c.height = hh; const vp = new Viewport(); vp.minScale = 1e-4; vp.maxScale = 10; vp.setSize(w, hh); vp.scale = 1 / k; vp.center = { x: b.x0 - m + (w * k) / 2, y: b.y1 + m - (hh * k) / 2 };
    // Geräte zeichnet der Leitungsplan selbst
    plan.draw(c.getContext("2d")!, { ...h, items: h.items.filter((i) => !linkKind(h, i)), lines: [], dims: [], labels: [] }, { storey: s.id, sel: new Set(), room: null, hover: null, bad: new Set(), opts: { ...S.opts, grid: false, dims: false, below: false, lines: false, roof: false, items: true, floor: true, stamps: true }, images: new Map(), ghost: null, paper: true }, vp, 1);
    pics.set(s.id, { url: c.toDataURL("image/jpeg", 0.86), x: b.x0 - m, y: b.y1 + m, k, w, h: hh });
  }
}
let draw: Plan2 | null = null;
async function push(): Promise<void> {
  if (!on || paused() || forId !== S.h.id || !draw) return; const rev = revOf(S.h); if (rev !== lastRev) { drawPics(draw, S.h); lastRev = rev; }
  S.h.link = outAt = Date.now(); await idbSet(KEY, S.text()); await put("haus", { ...houseOut(S.h, seen, pics), at: outAt });
}
const later = hold(() => { void push(); }, 900);
/** nach jedem Speichern: dem Leitungsplan den neuen Stand geben */
export const linkChanged = (): void => { if (forId !== S.h.id || (on && !paused() && S.h.link !== undefined && S.h.link !== outAt)) { void check(); return; } if (on) later(); };

/* ---------- Leitungsplan → Gebäude ---------- */
/** übernommene Änderungen: „Rückgängig“ nimmt nur die eigene Arbeit zurück, nie die aus dem Leitungsplan */
let ops: ((h: House) => void)[] = [];
async function pull(): Promise<void> {
  if (!on || busy || paused() || S.dragging) return; busy = true;
  try {
    const p = await readPlanOut(S.h.id); if (!p || !on || paused() || S.dragging || p.id !== S.h.id) return; if (other && p.at === other.at) return; other = p;
    const lines = JSON.stringify(p.lines) !== JSON.stringify(S.h.lines), r = applyDevs(S.h, p, seen, fresh), quiet = r.n.names, n = r.n.add + r.n.change + r.n.remove, news = fresh || JSON.stringify(r.seen) !== JSON.stringify(seen); seen = r.seen; fresh = false; if (lines) S.h.lines = p.lines;
    if (n) { r.run(S.h); ops.push(r.run); S.adopt(S.h); } else if (lines) S.tell("haus"); if (n || news) later();
    if (n > quiet || lines) { const w: string[] = []; if (r.n.add) w.push(`${r.n.add} neu`); if (r.n.change > quiet) w.push(`${r.n.change - quiet} geändert`); if (r.n.remove) w.push(`${r.n.remove} entfernt`); toast(`Aus dem Leitungsplan übernommen: ${[n > quiet ? `Geräte ${w.join(", ")}` : "", lines ? `${p.lines.length} ${p.lines.length === 1 ? "Leitung" : "Leitungen"}` : ""].filter(Boolean).join(" und ")}.`); }
    if (winOpen("gb-link-win")) openPlanLink();
  } finally { busy = false; }
}
/** gehört zu diesem Gebäude schon ein Leitungsplan? */
async function check(): Promise<void> {
  const id = S.h.id; forId = id; on = false; other = null; seen = {}; lastRev = ""; const o = await readHouseOut(id); if (S.h.id !== id || !o) return;
  // ein älterer Stand wurde geöffnet: Was dort fehlt, wurde nicht gelöscht. Beide Seiten werden dann zusammengelegt.
  on = true; outAt = o.at; fresh = S.h.link !== o.at; seen = fresh ? {} : o.seen ?? {}; await pull(); later();
}

/* ---------- Fenster ---------- */
export function openPlanLink(): void {
  if (paused()) { toast("Im gemeinsamen Raum ruht die Verknüpfung. Sie geht nach dem Verlassen weiter.", true); return; }
  if (!S.h.walls.length) { toast("Zeichne zuerst einen Raum, dann kannst du darin Leitungen planen.", true); return; }
  const go = button(on ? "Im Leitungsplan weiterarbeiten" : "In den Leitungsplan übernehmen", () => { void (async () => { go.disabled = true; on = true; forId = S.h.id; try { await push(); await askPlan(S.h.id); location.href = "./planung.html"; } catch { go.disabled = false; toast("Der Browser konnte das Gebäude nicht ablegen (Speicher voll oder privates Fenster).", true); } })(); }, { cls: "primary", icon: "pipe" });
  const n = S.h.items.filter((i) => linkKind(S.h, i)).length, st = el("div", { class: "gb-facts" }, el("p", {}, el("b", { text: String(S.h.lines.length) }), el("span", { text: S.h.lines.length === 1 ? "Leitung" : "Leitungen" })), el("p", {}, el("b", { text: String(n) }), el("span", { text: n === 1 ? "Gerät" : "Geräte" })), el("p", {}, el("b", { text: String(S.h.storeys.length) }), el("span", { text: S.h.storeys.length === 1 ? "Geschoss" : "Geschosse" })));
  openWin("gb-link-win", "Mit dem Leitungsplan verbunden planen", [
    el("p", { text: on ? "Gebäude und Leitungsplan sind verknüpft. Was du hier änderst, ist dort sofort zu sehen, und umgekehrt." : "Klima, Heizung, Kanäle und Rohre planst du im Leitungsplan mitten in deinem Haus. Leitungen und Geräte von dort erscheinen hier im Grundriss, in 3D und in der Kollisionsprüfung." }), on ? st : null!, go,
    ...(on ? [button("Verknüpfung lösen", () => { void forget(S.h.id).then(() => { on = false; other = null; seen = {}; S.h.lines = []; delete S.h.link; for (const i of S.h.items) delete i.planId; S.tell("haus"); closeWin("gb-link-win"); toast("Verknüpfung gelöst. Die Geräte bleiben stehen, die Leitungen stehen nur noch im Leitungsplan."); }); }, { icon: "delete" })] : []),
    el("p", { class: "help", text: "Alles bleibt auf diesem Gerät. Wände, Türen und Fenster änderst du hier, Leitungen im Leitungsplan, Geräte in beiden." }),
  ].filter(Boolean), { cls: "gb-win-small" });
}
export function setupPlanLink(o: { ready: Promise<unknown>; plan: Plan2 }): void {
  draw = o.plan; const m0 = S.mark, r0 = S.rebase; S.mark = () => (liveSession() ? m0() : ops.length); S.rebase = (h, from) => { if (liveSession()) return r0(h, from); for (const f of ops.slice(from)) f(h); return h; };
  // „Aus Gebäudeplanung“ im Leitungsplan führt hierher und gleich wieder zurück
  void o.ready.then(check).then(() => { if (location.hash === "#leitungsplan") { history.replaceState(null, "", location.pathname + location.search); openPlanLink(); } });
  onNews("plan", (id, gone) => { if (id && id !== S.h.id) return; if (gone) { on = false; other = null; seen = {}; return; } if (forId !== S.h.id) void check(); else void pull(); });
}
