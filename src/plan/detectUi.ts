/**
 * „Aus Grundriss zeichnen“: erkennt Wände, Türen und Fenster im Grundriss der aktuellen Ebene und zeigt sie
 * zuerst als gelbe Vorschau. Gefragt wird nur nach der Wandhöhe; gezeichnet wird erst nach „Übernehmen“
 * (ein Rückgängig-Schritt). Die Erkennung läuft nur auf diesem Gerät.
 */
import { checkFresh } from "../fresh";
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { areaFrame, areaPx, BIG_PLAN, bgArea, cutBackground, cutPixels, isCut, wholeBackground, type Area } from "./detectArea";
import { DOOR_DEFAULT, openingGeo, outlineOf, pointInPolygon } from "./building";
import { buildDetected, type DetectedPlan } from "./detectBuild";
import type { PlanEditor } from "./editor";
import { activeLevel, formatHeight, hasLevels, levelBackground, levelOfElement } from "./levels";
import type { Detect3d } from "./detect3d";
import { newId, type Background, type Opening, type PlanElement, type PlanPage, type Wall } from "./model";
import { imageDataToUrl, loadImageData } from "./photo";
import type { DetectInput, DetectResult } from "./planDetect";
import { formatPlanNumber, parsePlanLength } from "./units";
import { inkOf, traceWall, type Ink } from "./wallTrace";

export interface DetectEnv {
  host: HTMLElement;
  editor: PlanEditor;
  viewport: () => Viewport;
  toast: (t: string, k?: "info" | "error") => void;
  render: () => void;
  /** nur die Hilfslinien darüber neu zeichnen */
  renderOver: () => void;
  draw: (g: SVGGElement, e: PlanElement, page: PlanPage) => void;
  /** Hochgeladener Grundriss ohne Maßstab? */
  scaleMissing: () => boolean;
  /** Dateiauswahl für den Grundriss öffnen */
  pickPlan: () => void;
  startScale: () => void;
  /** Vorschau-Werkzeug an bzw. zurück zur Auswahl; false = gerade nicht erlaubt (nur ansehen) */
  start: () => boolean;
  stop: () => void;
  /** zurück zur Auswahl (vor der Nachfrage) */
  idle: () => void;
  /** ganzen Grundriss zeigen */
  fit: () => void;
  /** laufende Meldung wegnehmen (sie läge sonst über der Vorschau) */
  quiet: () => void;
  isTouch: () => boolean;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
};
interface Part { area: Area; px: { x: number; y: number; w: number; h: number }; url: string; mm: number }
/** mehr Wände hat kein Geschoss: dann stimmt der Maßstab nicht oder es ist kein Grundriss */
const MAX_WALLS = 1500;
const inArea = (w: Wall, a: Area): boolean => { const n = w.points.length, x = w.points.reduce((s, q) => s + q.x, 0) / n, y = w.points.reduce((s, q) => s + q.y, 0) / n; return x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1; };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function runDetect(inp: DetectInput): Promise<DetectResult> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./planDetectWorker.ts", import.meta.url), { type: "module" });
    const end = () => w.terminate();
    w.onmessage = (ev) => { end(); if (ev.data.ok) resolve(ev.data.result); else reject(new Error(ev.data.error)); };
    w.onerror = () => { checkFresh(); end(); reject(new Error("Die Erkennung konnte nicht gestartet werden.")); };
    w.postMessage(inp, [inp.data.buffer]);
  });
}

export function setupDetectUi(env: DetectEnv) {
  const { editor } = env;
  let found: DetectedPlan | null = null;
  let height: number | null = null;
  let off = new Set<string>();
  /** Vorschau ohne Rücksicht auf schon gezeichnete Wände und Zahl dieser Wände (zum Ersetzen) */
  let whole: DetectedPlan | null = null, fresh: DetectedPlan | null = null, old = 0, replace = false;
  let source = { page: "", level: "", asset: "" };
  /** falscher Maßstab, der gerade neu festgelegt wird */
  let wrong: number | null = null;
  let runNo = 0, busy = false;
  /** Rahmen für „Nur ein Bereich“, solange er gezogen wird */
  let frame: ReturnType<typeof areaFrame> | null = null;
  /** erkannter Bereich und das dazu ausgeschnittene Bild (null = ganzer Plan) */
  let part: Part | null = null, hideRest = true;
  /** schräge Vorschau (null = Ansicht von oben) */
  let tilted: Detect3d | null = null;
  let tiltNo = 0;
  /** Wände selbst nachfahren: dunkle Linien des Bildes, seine Lage im Plan und der Strich, der gerade gezogen wird */
  let trace: { ink: Ink; at: Point; mm: number; path: Point[]; added: string[] } | null = null;

  const pop = h("div", { class: "pl-bld-pop pl-detect-pop", id: "pl-detect-pop", role: "dialog", "aria-label": "Aus Grundriss zeichnen" });
  pop.hidden = true;
  env.host.append(pop);

  const bgNow = () => levelBackground(editor.page, activeLevel(editor.page));
  const same = () => source.page === editor.page.id && source.level === activeLevel(editor.page).id && source.asset === bgNow()?.bg.assetId;
  const button = (id: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };

  /** Nach dem Festlegen des Maßstabs: einmal anbieten, nie von selbst loslegen. Bei großen Plänen geht auch nur ein Bereich. */
  function offer(): void {
    const cb = bgNow();
    if (busy || found || frame || editor.page.kind === "photo" || !cb) return;
    const big = Math.max(cb.bg.widthPx, cb.bg.heightPx) * cb.mmPerPx >= BIG_PLAN, cut = isCut(cb.bg);
    const no = button("pl-detect-no", big ? "Schließen" : "Nein", () => (pop.hidden = true));
    pop.replaceChildren(h("h4", { text: "Wände, Türen und Fenster zeichnen lassen?" }),
      h("p", { class: "pl-bld-pop-help", text: big ? "Der Plan ist groß. Brauchst du nur eine Halle oder ein paar Räume, nimm einen Bereich. Alles bleibt auf deinem Gerät." : "Das Programm sucht sie im Grundriss und zeigt sie dir zuerst gelb. Alles bleibt auf deinem Gerät." }),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-yes", big && !cut ? "Ganzer Plan" : "Ja, erkennen", () => void run(), true),
        ...(big ? [button("pl-detect-part", "Nur ein Bereich", chooseArea)] : [no])),
      button("pl-detect-trace", traceName(), () => void startTrace()),
      ...(cut ? [button("pl-detect-whole", "Ganzen Plan wieder zeigen", showWhole)] : []), ...(big ? [no] : []));
    pop.style.translate = "";
    pop.dataset.state = "offer";
    pop.hidden = false;
  }
  /** Knopf „Aus Grundriss zeichnen“: große oder zugeschnittene Pläne fragen erst nach, sonst geht es gleich los */
  function begin(): void {
    const cb = bgNow();
    if (cb && !busy && !found && editor.page.kind !== "photo" && !env.scaleMissing() && (isCut(cb.bg) || Math.max(cb.bg.widthPx, cb.bg.heightPx) * cb.mmPerPx >= BIG_PLAN)) { if (frame) cancel(); env.idle(); offer(); return; }
    void run();
  }
  /** Hintergrund der gerade gezeigten Ebene ändern */
  function setBg(pg: PlanPage, f: (b: Background, mm: number) => Background): void {
    const l = activeLevel(pg), cb = levelBackground(pg, l);
    if (!cb) return;
    const next = f(cb.bg, cb.mmPerPx);
    if (cb.own) l.background = next; else pg.background = next;
  }
  function showWhole(): void {
    pop.hidden = true;
    editor.commit("Ganzen Plan wieder zeigen", (p) => setBg(p.pages.find((x) => x.id === p.activePageId)!, wholeBackground));
    env.fit();
    env.toast("Der ganze Plan ist wieder da. Maßstab und Zeichnung sind geblieben.");
  }

  /** Rahmen über den Plan legen: nur dieser Bereich wird erkannt */
  function chooseArea(): void {
    const cb = bgNow();
    if (!cb || busy || !env.start()) return;
    source = { page: editor.page.id, level: activeLevel(editor.page).id, asset: cb.bg.assetId };
    const all = bgArea(cb.bg, cb.mmPerPx), size = () => { const a = frame!.area; return `${formatPlanNumber(Math.round((a.x1 - a.x0) / 100) * 100, "m")} × ${formatPlanNumber(Math.round((a.y1 - a.y0) / 100) * 100, "m")} m`; };
    const label = h("p", { class: "pl-detect-sum", id: "pl-area-size" });
    frame = areaFrame(all, { viewport: env.viewport, isTouch: env.isTouch, changed: () => { label.textContent = size(); env.renderOver(); } });
    label.textContent = size();
    const rest = h("input", { type: "checkbox", id: "pl-area-hide" });
    rest.checked = hideRest;
    rest.addEventListener("change", () => (hideRest = rest.checked));
    pop.style.translate = "";
    pop.dataset.state = "area";
    pop.replaceChildren(h("h4", { text: "Welchen Bereich brauchst du?" }), label,
      h("p", { class: "pl-bld-pop-help", text: "Rahmen an den Ecken ziehen, in der Mitte verschieben." }),
      h("label", { class: "pl-detect-swap", for: "pl-area-hide" }, rest, h("span", { text: "Danach nur diesen Bereich zeigen" })),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-area-ok", "Erkennen", () => { const a = frame!.area; frame = null; void run(a); }, true), button("pl-area-cancel", "Abbrechen", cancel)));
    pop.hidden = false;
    env.fit();
    showBox(all.x0, all.x1, all.y0, all.y1);
    env.render();
  }
  const traceName = () => (env.isTouch() ? "Mit dem Finger nachfahren" : "Selbst nachfahren");
  /** Wände selbst nachfahren – allein oder zusätzlich zu den erkannten */
  async function startTrace(): Promise<void> {
    const page = editor.page, cb = bgNow(), url = cb && editor.assets[cb.bg.assetId];
    if (busy || !cb || !url) return;
    if (env.scaleMissing()) { env.toast("Bitte zuerst den Maßstab festlegen. Sonst stimmen die Längen nicht.", "error"); env.startScale(); return; }
    const more = !!found;
    if (more) height = typedHeight() ?? height;
    if (!env.start()) return;
    busy = true;
    const no = ++runNo;
    source = { page: page.id, level: activeLevel(page).id, asset: cb.bg.assetId };
    flat();
    try {
      const img = await loadImageData(url), ink = inkOf(img.data, img.width, img.height);
      if (no !== runNo) return;
      busy = false;
      if (!same()) { cancel(); return; }
      if (!more) { found = whole = fresh = { walls: [], openings: [], unsure: new Set(), skipped: 0 }; old = 0; replace = false; off = new Set(); part = null; }
      trace = { ink, at: { x: cb.bg.x ?? 0, y: cb.bg.y ?? 0 }, mm: (cb.mmPerPx * cb.bg.widthPx) / img.width, path: [], added: [] };
    } catch {
      if (no !== runNo) return;
      cancel();
      env.toast("Der Grundriss konnte nicht gelesen werden.", "error");
      return;
    }
    env.quiet();
    showTrace();
    const a = part?.area ?? bgArea(cb.bg, cb.mmPerPx);
    showBox(a.x0, a.x1, a.y0, a.y1);
    env.render();
  }
  function showTrace(): void {
    const back = button("pl-trace-back", "Letzte zurück", () => {
      const id = trace?.added.pop();
      if (!id) return;
      for (const d of new Set([found!, whole!, fresh!])) d.walls = d.walls.filter((w) => w.id !== id);
      off.delete(id);
      refresh();
    });
    pop.style.translate = "";
    pop.dataset.state = "trace";
    pop.replaceChildren(h("h4", { text: env.isTouch() ? "Fahr mit dem Finger an der Wand entlang" : "Zieh mit der Maus an der Wand entlang" }),
      h("p", { class: "pl-detect-sum", id: "pl-detect-sum", text: summary() }),
      h("p", { class: "pl-bld-pop-help", text: `Grob reicht. Die Wand rastet auf der Linie im Plan ein und wird genauso dick. Türen kannst du überfahren. ${env.isTouch() ? "Mit zwei Fingern zoomst du." : ""}` }),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-trace-ok", "Fertig gezeichnet", endTrace, true), back),
      button("pl-detect-cancel", "Verwerfen", cancel));
    pop.hidden = false;
    traceState();
  }
  function traceState(): void {
    if (!trace) return;
    (document.getElementById("pl-trace-back") as HTMLButtonElement).disabled = !trace.added.length;
    (document.getElementById("pl-trace-ok") as HTMLButtonElement).disabled = !activeWalls().length;
  }
  function endTrace(): void {
    trace = null;
    showResult();
    fitBeside();
    env.render();
    void showTilted();
  }
  /** Strich fertig: daraus eine gerade Wand machen */
  function traced(path: Point[]): void {
    const t = trace!, px = (q: Point): Point => ({ x: (q.x - t.at.x) / t.mm, y: (t.at.y - q.y) / t.mm });
    const P = traceWall(t.ink, path.map(px), t.mm, activeWalls().map((w) => w.points.map(px)), 22 / (env.viewport().scale * t.mm));
    if (!P) { env.toast("Zieh etwas länger an der Wand entlang."); return; }
    const wall: Wall = { id: newId("wand"), type: "wall", shape: "rect", points: P.map((q) => ({ x: t.at.x + q.x * t.mm, y: t.at.y - q.y * t.mm })), height: null };
    for (const d of new Set([found!, whole!, fresh!])) d.walls.push(wall);
    t.added.push(wall.id);
    env.quiet();
    refresh();
  }
  function hideOffer(): void { if (pop.dataset.state === "offer") pop.hidden = true; }

  async function run(area: Area | null = null): Promise<void> {
    if (busy) return;
    const page = editor.page;
    if (page.kind === "photo") { env.toast("Das geht nur mit einem Grundriss, nicht mit einem Foto des Raums.", "error"); return; }
    const cb = bgNow();
    if (!cb) { env.toast("Bitte zuerst den Grundriss auswählen. Danach den Maßstab festlegen, dann geht es los."); env.pickPlan(); return; }
    if (env.scaleMissing()) { env.toast("Bitte zuerst den Maßstab festlegen. Sonst stimmen die Längen nicht.", "error"); env.startScale(); return; }
    const url = editor.assets[cb.bg.assetId];
    if (!url) { env.toast("Der Grundriss ist noch nicht ganz geladen. Bitte gleich noch einmal versuchen.", "error"); return; }
    if (!env.start()) return;
    frame = null;
    part = null;
    env.fit();
    busy = true;
    const no = ++runNo;
    source = { page: page.id, level: activeLevel(page).id, asset: cb.bg.assetId };
    pop.style.translate = "";
    pop.dataset.state = "busy";
    pop.replaceChildren(h("h4", { text: "Grundriss wird gelesen …" }), h("div", { class: "pl-detect-bar", "aria-hidden": "true" }),
      h("p", { class: "pl-bld-pop-help", text: "Das dauert ein paar Sekunden und läuft nur auf deinem Gerät." }),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-cancel", "Abbrechen", cancel)));
    pop.hidden = false;
    try {
      const img = await loadImageData(url);
      // Maßstab gilt für die eingetragene Bildgröße
      const mmPerPx = (cb.mmPerPx * cb.bg.widthPx) / img.width;
      let at = { x: cb.bg.x ?? 0, y: cb.bg.y ?? 0 }, look = { width: img.width, height: img.height, data: img.data }, cut: Part | null = null;
      if (area) {
        const px = areaPx(area, bgArea(cb.bg, cb.mmPerPx), img.width, img.height), data = cutPixels(img, px);
        cut = { area, px, url: imageDataToUrl(new ImageData(new Uint8ClampedArray(data), px.w, px.h)), mm: mmPerPx };
        at = { x: at.x + px.x * mmPerPx, y: at.y - px.y * mmPerPx };
        look = { width: px.w, height: px.h, data };
      }
      const size = `${formatPlanNumber(img.width * mmPerPx, "m")} × ${formatPlanNumber(img.height * mmPerPx, "m")} m`;
      const r = await runDetect({ ...look, mmPerPx });
      if (no !== runNo) return;
      busy = false;
      if (!same()) { cancel(); return; }
      if (r.scaleHint) { wrongScale(size); return; }
      const lv = activeLevel(editor.page).id;
      const here = editor.page.elements.filter((e): e is Wall => e.type === "wall" && levelOfElement(editor.page, e).id === lv && (!area || inArea(e, area)));
      const all = buildDetected(r, at, mmPerPx, [], newId), d = here.length ? buildDetected(r, at, mmPerPx, here, newId) : all;
      // deutlich mehr alte Wände als erkannte: wahrscheinlich ein früherer Lauf, der Möbel mitgezeichnet hat
      const messy = all.walls.length > 0 && here.length > 200 && here.length > all.walls.length * 5;
      if (all.walls.length > MAX_WALLS) {
        cancel();
        env.toast(`Der Plan lässt sich so nicht sicher lesen. Stimmt der Maßstab? Das ganze Bild wäre damit ${size} groß.`, "error");
        return;
      }
      if (!d.walls.length && !(all.walls.length && here.length > all.walls.length * 1.5)) {
        cancel();
        if (d.skipped) { env.toast("Alle erkannten Wände sind auf dieser Ebene schon gezeichnet.", "error"); return; }
        pop.replaceChildren(h("h4", { text: `In diesem ${area ? "Bereich" : "Bild"} wurden keine Wände sicher erkannt` }),
          h("p", { class: "pl-bld-pop-help", text: `Du kannst sie selbst nachfahren, das geht schnell. Stimmt der Maßstab? Das ganze Bild ist damit ${size} groß.` }),
          h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-trace", traceName(), () => void startTrace(), true), button("pl-detect-no", "Schließen", () => (pop.hidden = true))));
        pop.dataset.state = "offer";
        pop.hidden = false;
        return;
      }
      part = cut;
      whole = all; fresh = d; old = here.length; replace = messy || !d.walls.length;
      found = replace ? all : d;
      off = new Set();
      env.quiet();
      showResult();
      fitBeside();
      env.render();
      void showTilted();
    } catch (e) {
      if (no !== runNo) return;
      busy = false;
      cancel();
      env.toast((e as Error).message || "Der Grundriss konnte nicht gelesen werden.", "error");
    }
  }

  /** Maßstab um eine Kommastelle daneben: sagen, statt Tausende falscher Wände zu zeichnen */
  function wrongScale(size: string): void {
    cancel();
    pop.replaceChildren(h("h4", { text: "Der Maßstab passt nicht" }),
      h("p", { class: "pl-bld-pop-help", text: `Mit dem jetzigen Maßstab wäre das ganze Bild ${size} groß. Vermutlich ist beim Eintragen das Komma verrutscht oder die Einheit falsch (cm statt m).` }),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-rescale", "Maßstab neu festlegen", () => { pop.hidden = true; wrong = bgNow()?.mmPerPx ?? null; env.startScale(); }, true), button("pl-detect-no", "Schließen", () => (pop.hidden = true))));
    pop.dataset.state = "offer";
    pop.hidden = false;
  }

  function freeRoom(): { l: number; r: number; t: number; b: number } {
    const c = env.host.getBoundingClientRect();
    // Ausgangslage des Fensters (auch wenn es verschoben wurde)
    const w = pop.offsetWidth, top = c.height - pop.offsetHeight - 8;
    return env.isTouch() ? { l: 14, r: c.width - 14, t: 78, b: top - 14 } : { l: w + 34, r: c.width - 24, t: 84, b: c.height - 24 };
  }
  /** Ansicht schräg kippen (oder zurück nach oben) */
  async function showTilted(): Promise<void> {
    const f = found, cb = bgNow(), url = cb && editor.assets[cb.bg.assetId];
    if (!f || !cb || !url || tilted) return;
    const no = ++tiltNo;
    const b = part ? part.area : bgArea(cb.bg, cb.mmPerPx);
    try {
      const v = await (await import("./detect3d")).openDetect3d({ host: env.host, plan: f, off, room: freeRoom, onTap: tapId,
        image: { url: part?.url ?? url, minX: b.x0, maxX: b.x1, minY: b.y0, maxY: b.y1 } });
      if (no !== tiltNo || found !== f) { v.close(); return; }
      tilted = v;
      v.setHeight(typedHeight());
    } catch { /* kein 3D auf diesem Gerät: es bleibt bei der Ansicht von oben */ }
    viewButton();
  }
  function flat(): void { tiltNo++; tilted?.close(); tilted = null; viewButton(); }
  function viewButton(): void {
    const b = document.getElementById("pl-detect-view");
    if (b) b.textContent = tilted ? "Von oben ansehen" : "Schräg ansehen";
  }
  /** gerade eingetippte Höhe in mm (null = leer oder noch nicht lesbar) */
  function typedHeight(): number | null {
    const t = (document.getElementById("pl-detect-height") as HTMLInputElement | null)?.value ?? "";
    const r = t.trim() ? parsePlanLength(t, "m") : null;
    return r?.ok ? r.mm : null;
  }

  /** Vorschau neben (PC) bzw. über (Handy) dem Fenster ganz zeigen */
  function fitBeside(): void {
    const P = found!.walls.flatMap((w) => w.points), xs = P.map((q) => q.x), ys = P.map((q) => q.y);
    showBox(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys));
  }
  function showBox(x0: number, x1: number, y0: number, y1: number): void {
    const vp = env.viewport(), room = freeRoom();
    if (room.r - room.l < 120 || room.b - room.t < 80) return;
    vp.scale = Math.max(vp.minScale, Math.min(vp.maxScale, (room.r - room.l) / (x1 - x0), (room.b - room.t) / (y1 - y0)));
    vp.center = { x: (x0 + x1) / 2 - ((room.l + room.r) / 2 - vp.width / 2) / vp.scale, y: (y0 + y1) / 2 + ((room.t + room.b) / 2 - vp.height / 2) / vp.scale };
  }

  const activeWalls = () => found!.walls.filter((w) => !off.has(w.id));
  const activeOpenings = () => found!.openings.filter((o) => !off.has(o.id) && !off.has(o.wallId));
  const summary = () => { const O = activeOpenings(), d = O.filter((o) => o.kind === "door").length; return `${count(activeWalls().length, "Wand", "Wände")}, ${count(d, "Tür", "Türen")}, ${count(O.length - d, "Fenster", "Fenster")}`; };

  function showResult(): void {
    const inp = h("input", { id: "pl-detect-height", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 2,80" });
    if (height !== null) inp.value = (height / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    const err = h("div", { class: "field-error", role: "alert", id: "pl-detect-err" });
    const ok = () => {
      if (!inp.value.trim()) { err.textContent = "Bitte die Höhe der Wände eingeben."; inp.focus(); return; }
      const r = parsePlanLength(inp.value, "m");
      if (!r.ok) { err.textContent = r.error; inp.focus(); return; }
      if (!activeWalls().length) { err.textContent = "Es ist keine Wand mehr ausgewählt."; return; }
      apply(r.mm);
    };
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); ok(); } else if (e.key === "Escape") { e.preventDefault(); cancel(); } });
    inp.addEventListener("input", () => { err.textContent = ""; tilted?.setHeight(typedHeight()); });
    inp.addEventListener("change", () => tilted?.setHeight(typedHeight()));
    const unsure = found!.unsure.size;
    const box = h("input", { type: "checkbox", id: "pl-detect-replace" });
    box.checked = replace;
    box.addEventListener("change", () => {
      replace = box.checked;
      if (!replace && !fresh!.walls.length) { cancel(); env.toast("Alle erkannten Wände sind auf dieser Ebene schon gezeichnet."); return; }
      height = typedHeight() ?? height;
      found = replace ? whole : fresh;
      off = new Set();
      flat();
      showResult();
      env.render();
      void showTilted();
    });
    const swap = h("label", { class: "pl-detect-swap", for: "pl-detect-replace" }, box, h("span", { text: old === 1 ? "Die vorhandene Wand auf dieser Ebene ersetzen" : `Die ${old.toLocaleString("de-DE")} vorhandenen Wände auf dieser Ebene ersetzen` }));
    pop.replaceChildren(h("h4", { text: "Vorschau – noch nicht gezeichnet" }),
      h("p", { class: "pl-detect-sum", id: "pl-detect-sum", text: summary() }),
      ...(unsure ? [h("p", { class: "pl-bld-pop-help pl-detect-unsure", text: `${count(unsure, "Lücke", "Lücken")} mit „?“: im Plan ist kein Türzeichen zu sehen. Bitte prüfen.` })] : []),
      ...(old ? [swap] : []),
      ...(found!.skipped ? [h("p", { class: "pl-bld-pop-help", text: `${count(found!.skipped, "Wand war", "Wände waren")} schon gezeichnet.` })] : []),
      h("p", { class: "pl-bld-pop-help", text: "Stimmt etwas nicht? Im Plan antippen: Tür → Fenster → weglassen, Wand → weglassen." }),
      h("label", { class: "pl-bld-pop-field", for: "pl-detect-height" }, h("span", { text: "Wie hoch sind die Wände? (in m)" }), inp),
      err, h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-ok", "Übernehmen", ok, true), button("pl-detect-cancel", "Verwerfen", cancel)),
      h("div", { class: "pl-bld-pop-actions" }, button("pl-detect-view", "Von oben ansehen", () => { if (tilted) flat(); else void showTilted(); }), button("pl-detect-more", "Wand nachfahren", () => void startTrace())));
    pop.dataset.state = "result";
    pop.hidden = false;
    // am Handy nicht gleich die Tastatur über die Vorschau legen
    if (!env.isTouch()) inp.focus();
  }

  function apply(mm: number): void {
    if (!found || !same()) { cancel(); env.toast("Der Grundriss hat sich geändert. Bitte noch einmal erkennen lassen.", "error"); return; }
    const walls = activeWalls(), opens = activeOpenings(), text = summary(), swap = replace && old > 0, cut = part && hideRest ? part : null, only = part?.area;
    const cutId = cut ? newId("bild") : "";
    if (cut) editor.assets[cutId] = cut.url;
    height = mm;
    const level = hasLevels(editor.page) ? activeLevel(editor.page).id : null;
    editor.commit("Aus Grundriss zeichnen", (p) => {
      const pg = p.pages.find((x) => x.id === p.activePageId)!;
      if (swap) {
        const lv = activeLevel(pg).id, gone = new Set(pg.elements.filter((e) => e.type === "wall" && levelOfElement(pg, e).id === lv && (!only || inArea(e, only))).map((e) => e.id));
        pg.elements = pg.elements.filter((e) => !gone.has(e.id) && !(e.type === "opening" && gone.has(e.wallId)));
      }
      for (const e of [...walls.map((w) => ({ ...w, height: mm })), ...opens]) pg.elements.push(level ? { ...e, level } : e);
      pg.layers.gebaeude = { visible: true, locked: false };
      if (cut) setBg(pg, (b, mm) => {
        // Bildpunkte des geladenen Bildes in die eingetragene Bildgröße umrechnen
        const f = cut.mm / mm;
        return cutBackground(b, cutId, { x: cut.px.x * f, y: cut.px.y * f, w: cut.px.w * f, h: cut.px.h * f }, mm);
      });
    });
    finish();
    if (cut) env.fit();
    env.toast(`${text} gezeichnet, Wandhöhe ${formatHeight(mm).replace("+", "")}. Maße aus dem Bild – bitte an einem Maß prüfen.`);
  }
  function finish(): void {
    runNo++;
    busy = false;
    flat();
    found = null;
    frame = null;
    part = null;
    trace = null;
    pop.hidden = true;
    env.stop();
    env.render();
  }
  function cancel(): void { finish(); }

  function tap(w: Point): void {
    if (!found) return;
    for (const o of found.openings) {
      const wall = found.walls.find((x) => x.id === o.wallId)!;
      if (off.has(wall.id)) continue;
      const g = openingGeo(o, wall);
      if (!g) continue;
      // mit dem Finger etwas großzügiger
      const r = Math.max(g.width / 2, 16 / env.viewport().scale), mid = { x: g.at.x + (g.n.x * g.depth) / 2, y: g.at.y + (g.n.y * g.depth) / 2 };
      const along = Math.abs((w.x - mid.x) * g.u.x + (w.y - mid.y) * g.u.y), across = Math.abs((w.x - mid.x) * g.n.x + (w.y - mid.y) * g.n.y);
      if (along > r || across > Math.max(g.depth / 2, 14 / env.viewport().scale)) continue;
      tapId(o.id);
      return;
    }
    // die dünnste getroffene Wand (an Ecken liegen zwei übereinander)
    const tol = 8 / env.viewport().scale;
    const near = (P: Point[]) => { const u = { x: P[1].x - P[0].x, y: P[1].y - P[0].y }, v = { x: P[3].x - P[0].x, y: P[3].y - P[0].y }, U = Math.hypot(u.x, u.y), V = Math.hypot(v.x, v.y); const a = ((w.x - P[0].x) * u.x + (w.y - P[0].y) * u.y) / U, b = ((w.x - P[0].x) * v.x + (w.y - P[0].y) * v.y) / V; return a >= -tol && a <= U + tol && b >= -tol && b <= V + tol; };
    const hit = found.walls.find((x) => pointInPolygon(w, outlineOf(x))) ?? found.walls.find((x) => near(x.points));
    if (hit) tapId(hit.id);
  }
  /** Tür → Fenster → weglassen → Tür; Wand: weglassen und zurück */
  function tapId(id: string): void {
    const o = found?.openings.find((x) => x.id === id);
    if (o) {
      found!.unsure.delete(id);
      if (off.has(id)) { off.delete(id); setKind(o, "door"); } else if (o.kind === "door") setKind(o, "window"); else off.add(id);
    } else if (off.has(id)) off.delete(id); else off.add(id);
    tilted?.refresh();
    refresh();
  }
  function setKind(o: Opening, k: "door" | "window"): void {
    o.kind = k;
    o.height = k === "door" ? DOOR_DEFAULT.height : null;
    o.sill = k === "door" ? 0 : null;
  }
  function refresh(): void {
    const s = document.getElementById("pl-detect-sum");
    if (s) s.textContent = summary();
    const u = pop.querySelector(".pl-detect-unsure");
    if (u && !found!.unsure.size) u.remove();
    traceState();
    env.render();
  }

  let down: Point | null = null;
  const TAP_HINT = "Gelbe Vorschau: Falsch erkanntes im Plan antippen (Tür → Fenster → weglassen, Wand → weglassen). Dann Wandhöhe eintragen und „Übernehmen“.";
  const tool = {
    get hint(): string { return trace ? "An der Wand entlang ziehen, sie rastet auf der Linie im Plan ein. Antippen lässt eine Wand weg." : TAP_HINT; },
    onDown(w: Point): void { if (frame) frame.onDown(w); else down = w; if (trace) trace.path = [w]; },
    onMove(w: Point): void { frame?.onMove(w); if (trace?.path.length) { trace.path.push(w); env.renderOver(); } },
    onUp(w: Point): void {
      frame?.onUp();
      const path = trace?.path ?? [];
      if (trace) trace.path = [];
      if (down && path.length && Math.hypot(w.x - down.x, w.y - down.y) * env.viewport().scale >= 10) { down = null; traced([...path, w]); env.render(); return; }
      if (down && Math.hypot(w.x - down.x, w.y - down.y) * env.viewport().scale < 10) tap(w);
      down = null;
    },
    onCancel(): void { frame?.onUp(); down = null; if (trace) trace.path = []; },
    overlay(g: SVGGElement): void {
      frame?.overlay(g);
      if (!found) return;
      const vp = env.viewport(), page: PlanPage = { ...editor.page, elements: [...found.walls, ...found.openings] };
      const poly = (P: Point[], a: Record<string, string | number>) => g.append(svgEl("polygon", { points: P.map((q) => { const s = vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" "), ...a }));
      for (const w of found.walls) poly(w.points, off.has(w.id)
        ? { fill: "none", stroke: "#8a8f98", "stroke-width": 1.2, "stroke-dasharray": "3 4", class: "pl-detect-off" }
        : { fill: "rgba(255,205,30,0.92)", stroke: "#e08a00", "stroke-width": 2, class: "pl-detect-wall" });
      const grp = svgEl("g", { class: "pl-bld-preview pl-detect-open" });
      for (const o of activeOpenings()) env.draw(grp, o, page);
      g.append(grp);
      for (const o of activeOpenings()) if (found.unsure.has(o.id)) {
        const geo = openingGeo(o, found.walls.find((x) => x.id === o.wallId)!)!;
        const s = vp.toScreen({ x: geo.at.x + (geo.n.x * geo.depth) / 2, y: geo.at.y + (geo.n.y * geo.depth) / 2 });
        g.append(svgEl("circle", { cx: s.x, cy: s.y, r: 9, fill: "#d9480f" }));
        const t = svgEl("text", { x: s.x, y: s.y + 4.5, "text-anchor": "middle", "font-size": 13, "font-weight": 700, fill: "#fff" });
        t.textContent = "?";
        g.append(t);
      }
      if (trace && trace.path.length > 1) g.append(svgEl("polyline", { points: trace.path.map((q) => { const s = vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" "), fill: "none", stroke: "#3f8ff0", "stroke-width": 9, "stroke-opacity": 0.6, "stroke-linecap": "round", "stroke-linejoin": "round", class: "pl-trace-line" }));
    },
  };

  return {
    tool, run, begin, offer, hideOffer,
    /** Werkzeug wurde gewechselt: Vorschau verwerfen */
    leave(): void { if (frame) { frame = null; pop.hidden = true; } if (busy || found) { runNo++; busy = false; const had = !!found; flat(); found = null; part = null; trace = null; pop.hidden = true; if (had) env.toast("Vorschau verworfen – es wurde nichts gezeichnet."); } },
    escape(): boolean { if (busy || found || frame) { cancel(); return true; } if (!pop.hidden) { pop.hidden = true; return true; } return false; },
    /** Ebene oder Blatt gewechselt */
    check(): void {
      if ((busy || found || frame) && !same()) cancel();
      // nach „Maßstab neu festlegen“ gleich wieder anbieten
      const cb = bgNow();
      if (wrong !== null && cb && cb.mmPerPx !== wrong) { wrong = null; setTimeout(offer, 0); }
    },
    get preview() { return found; },
    get tracing() { return !!trace; },
    get area() { return frame?.area ?? null; },
    get view() { return tilted; },
  };
}
