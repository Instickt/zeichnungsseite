/**
 * Abstände und Freigängigkeit. „Abstände“ sucht Stellen, an denen sich Teile näher kommen als gewünscht.
 * „Freigang“ bewegt ein Teil Schritt für Schritt und zeigt, bis wohin es frei läuft. Gerechnet wird mit dem CAD-Kern
 * an der genauen Form; geprüft wird an den gezeigten Stellungen, dazwischen nicht.
 */
import { Pop, button, field, h, numOf, select, type App } from "./app";
import { worldHoles } from "./holes";
import { moved, type Motion } from "./motion";
import { unitCenter, unitsOf } from "./solver";
import { cross, fmt, len, sub, tdir, type Pose, type V3 } from "./vec";
import type { AsmPart } from "./model";
import type { DistanceHit } from "./worker";

/** Überschneidungen darunter sind Rechenrauschen an aufliegenden Flächen (mm³) */
const TOUCH = 0.1;
export type PairState = "stößt an" | "liegt an" | "zu nah" | "ok";
export const stateOf = (x: { dist: number; volume: number }, min: number): PairState => (x.volume > TOUCH ? "stößt an" : x.dist < 1e-3 ? "liegt an" : x.dist < min - 1e-9 ? "zu nah" : "ok");

export function setupClear(app: App) {
  /* ---------- gemeinsam ---------- */
  /** Schraube, Mutter und Scheibe gehören eng in bzw. an ihre Bohrung: diese Paare zählen nicht */
  function screwed(a: AsmPart, b: AsmPart, holes = worldHoles(app.ctx())): boolean {
    const s = a.std ? a : b.std ? b : null, o = s === a ? b : a;
    if (!s) return false;
    const d = tdir(s.pose, [0, 0, 1]), on = (p: V3, dd: V3) => len(cross(d, dd)) < 1e-3 && len(cross(sub(p, s.pose.p), d)) < 0.2;
    if (o.std) return on(o.pose.p, tdir(o.pose, [0, 0, 1]));
    return holes.some((x) => x.part === o.id && on(x.p, x.d));
  }
  const near = async (parts: AsmPart[], pairs: [string, string][], limit: number, poses?: Map<string, Pose>) => {
    if (!pairs.length) return [];
    const used = new Set(pairs.flat());
    return (await app.client.request<{ hits: DistanceHit[] }>({ type: "distance", items: parts.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, key: p.geom, pose: poses?.get(p.id) ?? p.pose })), pairs, limit })).hits;
  };
  const nameOf = (id: string) => app.part(id)?.name ?? "?";
  const line = (x: DistanceHit) => (x.dist > 1e-3 ? { a: x.pa, b: x.pb, text: `${fmt(x.dist, 2)} mm` } : null);
  const RED = "#ff5b4f", YEL = "#ffd166";

  /* ---------- Abstände ---------- */
  let min = 2, scope = "alle", result: { hits: DistanceHit[]; skipped: number; min: number } | null = null;
  const dPop = new Pop(app.host, "asm-dist-pop", () => { result = null; app.setProbe(null); });
  function openDistances(): void {
    if (app.doc.parts.filter(app.visible).length < 2) { app.toast("Dafür braucht es mindestens zwei sichtbare Teile.", true); return; }
    result = null; scope = app.selected ? "teil" : "alle";
    dPop.show("Abstände prüfen"); drawDist(); app.uncover();
  }
  async function runDist(): Promise<void> {
    const parts = app.doc.parts.filter(app.visible), sel = scope === "teil" ? app.selected : null, holes = worldHoles(app.ctx());
    const pairs: [string, string][] = []; let skipped = 0;
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { if (sel && a.id !== sel && b.id !== sel) return; if (screwed(a, b, holes)) skipped++; else pairs.push([a.id, b.id]); }));
    await app.busy("Abstände werden gemessen …", async () => {
      for (const p of parts) await app.ensureGeom(p);
      const hits = await near(parts, pairs, min);
      if (!dPop.open) return;
      result = { hits: hits.filter((x) => stateOf(x, min) !== "ok").sort((a, b) => b.volume - a.volume || a.dist - b.dist), skipped, min };
      const first = result.hits.find((x) => stateOf(x, min) !== "liegt an");
      mark(first ?? null); drawDist(); app.uncover();
    });
  }
  function mark(x: DistanceHit | null): void {
    if (!x) { app.setProbe(null); return; }
    const c = stateOf(x, min) === "zu nah" ? YEL : stateOf(x, min) === "liegt an" ? "#7ee2a0" : RED;
    app.setProbe(line(x), new Map([[x.a, c], [x.b, c]]));
  }
  function drawDist(): void {
    const inp = h("input", { type: "text", id: "asm-dist-min", inputmode: "decimal", value: fmt(min, 2), autocomplete: "off" });
    const take = () => { const v = numOf(inp.value); if (Number.isFinite(v) && v > 0) min = v; };
    inp.addEventListener("change", take);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); take(); void runDist(); } });
    const kids: Node[] = [
      field("Mindestabstand", inp, "mm"),
      field("Prüfen", select("asm-dist-scope", [["alle", "alle sichtbaren Teile"], ...(app.selected ? [["teil", `nur „${nameOf(app.selected)}“`] as [string, string]] : [])], scope, (v) => { scope = v; })),
      h("div", { class: "asm-pop-row" }, button("Jetzt prüfen", () => { take(); void runDist(); }, { class: "primary", id: "asm-dist-run" })),
    ];
    if (result) {
      const r = result, bad = r.hits.filter((x) => stateOf(x, r.min) === "stößt an"), close = r.hits.filter((x) => stateOf(x, r.min) === "zu nah"), touch = r.hits.filter((x) => stateOf(x, r.min) === "liegt an");
      kids.push(h("p", { class: bad.length || close.length ? "asm-pop-warn" : "asm-ok", id: "asm-dist-sum", text: bad.length || close.length ? [bad.length ? `${bad.length}× stoßen Teile ineinander` : "", close.length ? `${close.length}× unter ${fmt(r.min, 2)} mm` : ""].filter(Boolean).join(", ") : `Überall mindestens ${fmt(r.min, 2)} mm Luft (aufliegende Teile ausgenommen).` }));
      const ul = h("ul", { class: "asm-pairs", id: "asm-dist-list" });
      for (const x of [...bad, ...close, ...touch]) {
        const st = stateOf(x, r.min);
        const b = button("", () => mark(x), { class: `asm-pair ${st === "zu nah" ? "near" : st === "liegt an" ? "touch" : "hit"}` });
        b.append(h("b", { text: st === "stößt an" ? "stößt ineinander" : st === "liegt an" ? "liegt an" : `${fmt(x.dist, 2)} mm` }), h("span", { text: `${nameOf(x.a)} ↔ ${nameOf(x.b)}` }));
        ul.append(h("li", {}, b));
      }
      kids.push(ul, h("p", { class: "asm-pop-note", text: `Zeile antippen zeigt die engste Stelle im Bild.${r.skipped ? ` ${r.skipped} Verschraubungs-Paare (Schraube, Mutter, Scheibe an ihrer Bohrung) sind ausgenommen.` : ""}` }));
    } else kids.push(h("p", { class: "asm-pop-note", text: "Sucht die engste Stelle zwischen je zwei Teilen und meldet alles, was näher ist als der Mindestabstand." }));
    dPop.body.replaceChildren(...kids);
  }

  /* ---------- Freigängigkeit ---------- */
  interface Shot { at: number; state: PairState | "geht nicht"; dist: number; hit: DistanceHit | null; poses: Map<string, Pose> | null }
  let mPart: string | null = null, how = "", from = -90, to = 90, shots: Shot[] = [], stop = false, running = false, base: Map<string, Pose> | null = null, cur = 0, mMin = 1;
  const mPop = new Pop(app.host, "asm-motion-pop", () => { stop = true; if (base) app.setPoses(base); base = null; shots = []; app.setProbe(null); });
  const motions = (id: string): [string, string, Motion][] => {
    const f = app.dof(id), ctx = app.ctx(), c = unitCenter(ctx, unitsOf(ctx).find((u) => u.some((p) => p.id === id))!), out: [string, string, Motion][] = [];
    if (f?.rot === 1 && f.axis) out.push(["turn", "drehen um die freie Achse", { kind: "turn", ...f.axis }]);
    if (f?.rot === 1 && f.axis && f.dof === 2) out.push(["push", "schieben entlang der freien Achse", { kind: "push", d: f.axis.d }]);
    if (!f || f.dof > 0) (["X", "Y", "Z"] as const).forEach((n, i) => {
      const d = [0, 0, 0].map((_, k) => (k === i ? 1 : 0)) as V3;
      if (!f || f.rot > 1) out.push([`turn${n}`, `drehen um ${n}`, { kind: "turn", p: c, d }]);
      if (!f || f.move > 0) out.push([`push${n}`, `schieben entlang ${n}`, { kind: "push", d }]);
    });
    // nur anbieten, was sich wirklich bewegen lässt
    const b = new Map(app.doc.parts.map((p) => [p.id, p.pose]));
    return out.filter(([, , m]) => { const k = m.kind === "turn" ? 0.03 : 1; return moved(ctx, app.cons(), id, b, m, k) || moved(ctx, app.cons(), id, b, m, -k); });
  };
  function openMotion(): void {
    const id = app.selected, p = id ? app.part(id) : null;
    if (!p) { app.toast("Erst das Teil antippen, das sich bewegen soll.", true); return; }
    if (unitsOf(app.ctx()).find((u) => u.some((x) => x.id === p.id))!.some((x) => x.fixed)) { app.toast(`„${p.name}“ ist fixiert oder gesperrt und bewegt sich nicht.`, true); return; }
    const m = motions(p.id);
    if (!m.length) { app.toast(`„${p.name}“ ist voll bestimmt – es gibt keine Bewegung zum Prüfen.`, true); return; }
    mPop.show(`Freigang: ${p.name}`);
    mPart = p.id; how = m[0][0]; range(m[0][2]); shots = []; cur = 0; stop = false;
    base = new Map(app.doc.parts.map((x) => [x.id, x.pose]));
    drawMotion(); app.uncover([p.id]);
  }
  const range = (m: Motion) => { [from, to] = m.kind === "turn" ? [-90, 90] : [-50, 50]; };
  const unitOf = (m: Motion) => (m.kind === "turn" ? "°" : " mm");
  async function runMotion(): Promise<void> {
    const id = mPart, m = id && motions(id).find((x) => x[0] === how)?.[2], start = base;
    if (!id || !m || !start || running) return;
    if (!(to > from)) { app.toast("„bis“ muss größer sein als „von“.", true); return; }
    running = true; stop = false; shots = [];
    const parts = app.doc.parts.filter(app.visible), ctx = app.ctx(), cons = app.cons(), holes = worldHoles(ctx), k = m.kind === "turn" ? Math.PI / 180 : 1;
    const isMoved = (x: Map<string, Pose>, q: string) => JSON.stringify(x.get(q)!.p.map((v) => v.toFixed(4))) !== JSON.stringify(start.get(q)!.p.map((v) => v.toFixed(4))) || Math.abs(x.get(q)!.q.reduce((s, v, i) => s + v * start.get(q)!.q[i], 0)) < 1 - 1e-9;
    const check = async (at: number, nearBy: Map<string, Pose>): Promise<Shot> => {
      const pos = moved(ctx, cons, id, start, m, at * k, nearBy);
      if (!pos) return { at, state: "geht nicht", dist: 0, hit: null, poses: null };
      const pairs: [string, string][] = [];
      parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { if (isMoved(pos, a.id) !== isMoved(pos, b.id) && !screwed(a, b, holes)) pairs.push([a.id, b.id]); }));
      const hits = (await near(parts, pairs, Math.max(mMin, 20), pos)).sort((a, b) => b.volume - a.volume || a.dist - b.dist);
      const worst = hits.find((x) => x.volume > TOUCH) ?? hits.find((x) => x.dist > 1e-3) ?? hits[0] ?? null;
      return { at, state: worst ? stateOf(worst, mMin) : "ok", dist: worst?.dist ?? Infinity, hit: worst, poses: pos };
    };
    try {
      for (const p of parts) await app.ensureGeom(p);
      const n = Math.min(36, Math.max(6, Math.ceil((to - from) / (m.kind === "turn" ? 5 : 2.5))));
      // von der jetzigen Stellung aus in beide Richtungen, damit mitbewegte Teile stetig folgen
      const ats = Array.from({ length: n + 1 }, (_, i) => Math.round((from + ((to - from) * i) / n) * 100) / 100);
      const order = [...ats.filter((x) => x >= 0).sort((a, b) => a - b), ...ats.filter((x) => x < 0).sort((a, b) => b - a)];
      let last = start;
      for (const at of order) {
        if (stop) return;
        if (at < 0 && order[order.indexOf(at) - 1] >= 0) last = start;
        const s = await check(at, last);
        if (stop) return;
        shots.push(s); shots.sort((a, b) => a.at - b.at);
        if (s.poses) { last = s.poses; }
        show(s); drawMotion();
      }
      // Grenze zwischen frei und Anstoß genauer einkreisen
      const free = (s: Shot) => s.state !== "stößt an" && s.state !== "geht nicht";
      for (const [a, b] of shots.slice(1).map((s, i): [Shot, Shot] => [shots[i], s]).filter(([x, y]) => free(x) !== free(y)).slice(0, 4)) {
        let ok = free(a) ? a : b, bad = free(a) ? b : a;
        for (let i = 0; i < 4 && !stop; i++) { const s = await check(Math.round(((ok.at + bad.at) / 2) * 100) / 100, ok.poses ?? start); if (free(s)) ok = s; else bad = s; shots.push(s); }
      }
      if (stop) return;
      shots.sort((a, b) => a.at - b.at);
    } catch (e) { app.toast(`Prüfung abgebrochen: ${(e as Error).message}`, true); }
    finally { running = false; }
    cur = shots.reduce((m2, s, i) => (Math.abs(s.at) < Math.abs(shots[m2].at) ? i : m2), 0);
    if (mPop.open) { show(shots[cur]); drawMotion(); }
  }
  function show(s: Shot | undefined): void {
    if (!s?.poses) { app.setProbe(null); return; }
    app.setPoses(s.poses);
    const c = s.state === "stößt an" ? RED : YEL;
    app.setProbe(s.hit && s.dist < 20 ? line(s.hit) : null, s.hit && (s.state === "stößt an" || s.state === "zu nah") ? new Map([[s.hit.a, c], [s.hit.b, c]]) : undefined);
  }
  /** Ergebnis in Worten: freie Bereiche und wo es anstößt */
  function words(u: string): string[] {
    const out: string[] = [], free = (s: Shot) => s.state !== "stößt an" && s.state !== "geht nicht";
    let i = 0;
    while (i < shots.length) {
      if (!free(shots[i])) { i++; continue; }
      let j = i; while (j + 1 < shots.length && free(shots[j + 1])) j++;
      const L = shots[i - 1], R = shots[j + 1];
      const why = (s: Shot | undefined) => (!s ? "" : s.state === "geht nicht" ? `, dann Anschlag durch Abhängigkeiten` : `, dann stößt „${nameOf(s.hit!.a)}“ an „${nameOf(s.hit!.b)}“`);
      out.push(`Frei von ${fmt(shots[i].at, 1)}${u} bis ${fmt(shots[j].at, 1)}${u}${R ? why(R) : ""}${L && !R ? ` (davor: ${why(L).replace(/^, dann /, "")})` : ""}.`);
      i = j + 1;
    }
    return out.length ? out : ["Im ganzen Bereich nicht frei."];
  }
  function drawMotion(): void {
    if (!mPart) return;
    const list = running ? [] : motions(mPart), m = list.find((x) => x[0] === how)?.[2], u = how.startsWith("turn") ? "°" : " mm";
    if (running) {
      pBar();
      return;
    }
    const num = (id: string, v: number, set: (x: number) => void) => { const i = h("input", { type: "text", id, inputmode: "decimal", value: fmt(v, 1), autocomplete: "off" }); i.addEventListener("change", () => { const x = numOf(i.value); if (Number.isFinite(x)) set(x); }); return i; };
    const unit = m ? unitOf(m).trim() : "";
    const kids: Node[] = [
      field("Bewegung", select("asm-motion-kind", list.map(([k, t]) => [k, t]), how, (v) => { how = v; const x = list.find((y) => y[0] === v); if (x) range(x[2]); shots = []; if (base) app.setPoses(base); app.setProbe(null); drawMotion(); })),
      h("div", { class: "asm-pop-row" }, field("von", num("asm-motion-from", from, (x) => { from = x; }), unit), field("bis", num("asm-motion-to", to, (x) => { to = x; }), unit)),
      field("Mindestabstand", num("asm-motion-min", mMin, (x) => { if (x > 0) mMin = x; }), "mm"),
      h("div", { class: "asm-pop-row" }, button(shots.length ? "Neu prüfen" : "Bewegung prüfen", () => void runMotion(), { class: "primary", id: "asm-motion-run" })),
    ];
    if (shots.length) {
      const s = shots[cur];
      const sl = h("input", { type: "range", id: "asm-motion-at", min: "0", max: String(shots.length - 1), value: String(cur), "aria-label": "Stellung" });
      sl.addEventListener("input", () => { cur = Number(sl.value); show(shots[cur]); now.textContent = text(shots[cur]); });
      const text = (x: Shot) => `${fmt(x.at, 1)}${u}: ${x.state === "stößt an" ? `stößt an – ${nameOf(x.hit!.a)} ↔ ${nameOf(x.hit!.b)}` : x.state === "geht nicht" ? "von den Abhängigkeiten verhindert" : Number.isFinite(x.dist) && x.dist > 1e-3 ? `${fmt(x.dist, 2)} mm Luft` : x.state === "liegt an" ? "gleitet anliegend" : "mehr als 20 mm Luft"}`;
      const now = h("p", { class: "asm-motion-now", id: "asm-motion-now", text: text(s) });
      kids.push(strip(), sl, now, ...words(u).map((t) => h("p", { class: "asm-motion-res", text: t })),
        h("p", { class: "asm-pop-note", text: `${shots.length} Stellungen geprüft. Grün = frei, gelb = unter ${fmt(mMin, 1)} mm, rot = stößt an, grau = von Abhängigkeiten verhindert. Mit dem Regler ansehen; beim Schließen steht das Teil wieder wie vorher.` }));
    } else kids.push(h("p", { class: "asm-pop-note", text: "Bewegt das Teil durch den Bereich und zeigt, wo es an andere Teile stößt. Zusammengehörige Verschraubungen zählen nicht mit." }));
    mPop.body.replaceChildren(...kids);
  }
  const strip = () => {
    const el = h("div", { class: "asm-strip", id: "asm-motion-strip", role: "img", "aria-label": "Verlauf der Bewegung" }), span = to - from || 1;
    shots.forEach((s, i) => { const a = i ? (shots[i - 1].at + s.at) / 2 : from, b = i < shots.length - 1 ? (s.at + shots[i + 1].at) / 2 : to; const seg = h("i"); seg.style.flex = String(Math.max(0.001, (b - a) / span)); seg.style.background = s.state === "stößt an" ? RED : s.state === "geht nicht" ? "#59616b" : s.state === "zu nah" ? YEL : "#43a047"; el.append(seg); });
    return el;
  };
  function pBar(): void {
    mPop.body.replaceChildren(h("p", { class: "asm-pop-note", id: "asm-motion-busy", text: `Stellung ${shots.length} geprüft …` }), strip(), h("div", { class: "asm-pop-row" }, button("Abbrechen", () => mPop.close(), { id: "asm-motion-stop" })));
  }
  return { openDistances, openMotion, get motionOpen() { return mPop.open; }, get running() { return running; }, get shots() { return shots; }, get result() { return result; } };
}
