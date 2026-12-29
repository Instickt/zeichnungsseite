/**
 * Plan abfotografieren: Foto vom Papierplan → das Blatt wird gesucht (vier Ecken, von Hand verschiebbar) → gerade gezogen und
 * aufgehellt → als Grundriss ins Blatt. Danach geht es wie bei jedem Grundriss weiter (Maßstab, Wände erkennen oder nachfahren).
 * Alles läuft nur auf diesem Gerät.
 */
import { checkFresh } from "../fresh";
import type { Point } from "../viewport";
import type { LoadedImage } from "./background";
import type { Sheet } from "./paperSheet";
import { homography, imageDataToUrl } from "./photo";
import "./planPhoto.css";

/** Ergebnis: gerades Bild, „so“ = Bild unverändert nehmen, null = abgebrochen */
export type PhotoResult = LoadedImage | "so" | null;
export interface PhotoOptions { /** Foto kam über „Grundriss einfügen“: nur fragen, wenn sicher ein Blatt zu sehen ist */ ask?: boolean; /** Kamera bzw. Dateiauswahl noch einmal öffnen */ again?: () => void }

const MAX_PHOTO = 3000, NS = "http://www.w3.org/2000/svg";
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
};

async function readPhoto(file: File): Promise<ImageData> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_PHOTO / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  } catch { throw new Error("Dieses Foto lässt sich nicht öffnen. Bitte als JPG oder PNG aufnehmen."); }
  finally { URL.revokeObjectURL(url); }
}
function helper() {
  const w = new Worker(new URL("./paperWorker.ts", import.meta.url), { type: "module" });
  const run = <T>(m: unknown): Promise<T> => new Promise((resolve, reject) => {
    w.onmessage = (ev) => (ev.data.ok ? resolve(ev.data.result) : reject(new Error(ev.data.error)));
    w.onerror = () => { checkFresh(); reject(new Error("Das Foto konnte nicht gelesen werden.")); };
    w.postMessage(m);
  });
  return { run, end: () => w.terminate() };
}
const turned = (a: ImageData): ImageData => {
  const o = new ImageData(a.height, a.width), s = new Uint32Array(a.data.buffer), t = new Uint32Array(o.data.buffer);
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) t[x * a.height + a.height - 1 - y] = s[y * a.width + x];
  return o;
};

export async function straightenPhoto(file: File, opt: PhotoOptions = {}): Promise<PhotoResult> {
  const work = helper();
  try {
    if (!opt.ask) return await dialog(file, opt, work);
    const photo = await readPhoto(file), s = await work.run<Sheet>({ t: "photo", image: photo });
    // kein Blatt zu sehen oder schon ganz gerade (Scan, Bildschirmfoto): nichts fragen
    const c = s.corners, straight = [0, 1, 2, 3].every((i) => { const a = c[i], b = c[(i + 1) % 4], x = Math.abs(a.x - b.x), y = Math.abs(a.y - b.y); return Math.min(x, y) <= Math.max(x, y) * 0.004; });
    return s.sure < 0.9 || s.cut || straight ? "so" : await dialog(file, opt, work, { photo, s });
  } finally { work.end(); }
}

function dialog(file: File, opt: PhotoOptions, work: ReturnType<typeof helper>, known?: { photo: ImageData; s: Sheet }): Promise<PhotoResult> {
  return new Promise((resolve) => {
    let photo: ImageData | null = known?.photo ?? null, flat: ImageData | null = null, corners: Point[] = [], sheet: Sheet | null = null, busy = "", error = "", closed = false;
    let v = { s: 1, x: 0, y: 0 }, grab: { i: number; id: number; dx: number; dy: number } | null = null;
    const pic = h("canvas", { class: "pp-pic" }), svg = document.createElementNS(NS, "svg"), lens = h("canvas", { class: "pp-lens", width: "256", height: "256" });
    svg.setAttribute("class", "pp-over");
    const stage = h("div", { class: "pp-stage" }, pic, svg, lens), title = h("strong", { id: "pp-title" }), text = h("span", { id: "pp-text" }), acts = h("div", { class: "pp-acts" }), bar = h("div", { class: "pl-detect-bar", "aria-hidden": "true" });
    const x = h("button", { type: "button", id: "pp-close", "aria-label": "Schließen", text: "×" });
    const d = h("dialog", { class: "pp-dialog", id: "pl-photo-dialog", "aria-labelledby": "pp-head" }, h("header", {}, h("h2", { id: "pp-head", text: "Plan abfotografieren" }), x), stage, h("div", { class: "pp-foot", role: "status" }, title, text, bar, acts));
    // am Handy füllt es den ganzen Bildschirm, da gibt es nichts zu verschieben
    if (document.documentElement.classList.contains("m")) d.setAttribute("data-no-drag", "");
    lens.hidden = true;
    const finish = (r: PhotoResult) => { if (closed) return; closed = true; size.disconnect(); d.close(); d.remove(); resolve(r); };
    x.addEventListener("click", () => finish(null));
    d.addEventListener("cancel", (e) => { e.preventDefault(); finish(null); });
    d.addEventListener("keydown", (e) => e.stopPropagation());

    const S = (p: Point) => ({ x: p.x * v.s + v.x, y: p.y * v.s + v.y });
    const show = (p: Point) => { const q = S(p); return { x: Math.max(14, Math.min(stage.clientWidth - 14, q.x)), y: Math.max(14, Math.min(stage.clientHeight - 14, q.y)) }; };
    const paint = (im: ImageData) => { pic.width = im.width; pic.height = im.height; pic.getContext("2d")!.putImageData(im, 0, 0); };
    const place = (w: number, hh: number) => { const m = 22, W = stage.clientWidth, H = stage.clientHeight, s = Math.min((W - 2 * m) / w, (H - 2 * m) / hh); return { s, x: (W - w * s) / 2, y: (H - hh * s) / 2 }; };
    function draw(): void {
      const im = flat ?? photo;
      if (im) { v = place(im.width, im.height); pic.style.transform = `matrix(${v.s},0,0,${v.s},${v.x},${v.y})`; }
      const W = stage.clientWidth, H = stage.clientHeight;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      if (flat || !corners.length) svg.innerHTML = "";
      else {
        const Q = corners.map(S).map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`);
        svg.innerHTML = `<path class="pp-dim" fill-rule="evenodd" d="M0 0H${W}V${H}H0ZM${Q.join("L")}Z"/><polygon class="pp-frame" points="${Q.join(" ")}"/>` + corners.map(show).map((c) => `<g class="pp-corner"><circle cx="${c.x}" cy="${c.y}" r="21"/><circle cx="${c.x}" cy="${c.y}" r="10"/></g>`).join("");
      }
    }
    const button = (id: string, label: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text: label, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
    function say(): void {
      bar.hidden = !busy;
      const again = opt.again ? [button("pp-again", "Neues Foto", () => { finish(null); opt.again!(); })] : [];
      if (busy) { title.textContent = busy; text.textContent = "Alles bleibt auf deinem Gerät."; acts.replaceChildren(); }
      else if (error) { title.textContent = "Das hat nicht geklappt"; text.textContent = error; acts.replaceChildren(...again, button("pp-cancel", "Schließen", () => finish(null))); }
      else if (flat) {
        title.textContent = "Steht der Plan richtig herum?"; text.textContent = "Danach trägst du ein Maß ein, das du kennst.";
        acts.replaceChildren(button("pp-back", "Zurück", () => { flat = null; paint(photo!); say(); draw(); }), button("pp-turn", "Drehen", () => { flat = turned(flat!); paint(flat); draw(); }), button("pp-ok", "Übernehmen", () => finish({ dataUrl: imageDataToUrl(flat!), widthPx: flat!.width, heightPx: flat!.height, source: "image" }), true));
      } else {
        const lost = sheet?.cut, sure = !!sheet && sheet.sure > 0;
        title.textContent = lost ? "Ein Stück vom Blatt fehlt im Foto" : !sure ? "Der Blattrand ist nicht sicher zu sehen" : opt.ask ? "Das ist ein Foto vom Plan. Gerade ausrichten?" : "Blatt gefunden. Passt der Rahmen?";
        text.textContent = lost ? "Am besten noch einmal mit allen vier Ecken fotografieren." : sure ? "Wenn nicht, zieh die weißen Punkte auf die Ecken." : "Zieh die vier Punkte auf die Ecken vom Blatt.";
        acts.replaceChildren(...(opt.ask ? [button("pp-as-is", "So lassen", () => finish("so"))] : again), button("pp-straight", "Gerade ausrichten", () => void straighten(), true));
      }
    }
    async function straighten(): Promise<void> {
      const c = corners, turn = (i: number) => { const p = c[i], q = c[(i + 1) % 4], r = c[(i + 2) % 4]; return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x); };
      if (![0, 1, 2, 3].every((i) => turn(i) > 0)) { title.textContent = "Die vier Punkte liegen über Kreuz"; text.textContent = "Zieh jeden Punkt auf seine Ecke."; return; }
      busy = "Das Blatt wird gerade gezogen …"; say();
      try {
        const out = await work.run<ImageData>({ t: "flat", corners: c });
        if (closed) return;
        // das Blatt dreht sich sichtbar in die gerade Lage
        const w = out.width, hh = out.height, end = place(w, hh), from = c.map(S), rect = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: hh }, { x: 0, y: hh }], to = rect.map((p) => ({ x: p.x * end.s + end.x, y: p.y * end.s + end.y }));
        paint(out); svg.innerHTML = "";
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise<void>((done) => {
          const t0 = performance.now(), step = () => {
            if (closed) return done();
            const q = Math.min(1, Math.max(0, (performance.now() - t0) / 650)), e = q * q * (3 - 2 * q), m = homography(rect, from.map((p, i) => ({ x: p.x + (to[i].x - p.x) * e, y: p.y + (to[i].y - p.y) * e })));
            pic.style.transform = `matrix3d(${[m[0], m[3], 0, m[6], m[1], m[4], 0, m[7], 0, 0, 1, 0, m[2], m[5], 0, m[8]].join()})`;
            if (q < 1) requestAnimationFrame(step); else done();
          };
          step();
        });
        flat = out;
      } catch { error = "Das Blatt ließ sich nicht gerade ziehen. Bitte noch einmal fotografieren."; }
      busy = ""; say(); draw();
    }
    function glass(p: Point | null): void {
      lens.hidden = !p;
      if (!p) return;
      const g = lens.getContext("2d")!, w = 128 / (3.2 * v.s), left = S(p).x < stage.clientWidth / 2;
      lens.style.left = left ? "auto" : "12px"; lens.style.right = left ? "12px" : "auto";
      g.fillStyle = "#111"; g.fillRect(0, 0, 256, 256);
      g.drawImage(pic, p.x - w / 2, p.y - w / 2, w, w, 0, 0, 256, 256);
      g.strokeStyle = "#5fd068"; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 92); g.lineTo(128, 164); g.moveTo(92, 128); g.lineTo(164, 128); g.stroke();
    }
    const pos = (e: PointerEvent) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    svg.addEventListener("pointerdown", (e) => {
      if (busy || flat || grab || e.button || !corners.length) return;
      const q = pos(e), n = corners.map((c, i) => { const s = show(c); return { i, s, d: Math.hypot(s.x - q.x, s.y - q.y) }; }).sort((a, b) => a.d - b.d)[0];
      if (n.d > 40) return;
      grab = { i: n.i, id: e.pointerId, dx: n.s.x - q.x, dy: n.s.y - q.y }; svg.setPointerCapture(e.pointerId); e.preventDefault();
    });
    svg.addEventListener("pointermove", (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const q = pos(e), p = { x: Math.max(0, Math.min(photo!.width, (q.x + grab.dx - v.x) / v.s)), y: Math.max(0, Math.min(photo!.height, (q.y + grab.dy - v.y) / v.s)) };
      corners[grab.i] = p;
      if (sheet!.cut || !sheet!.sure) { sheet = { corners, sure: 1 }; say(); }
      draw(); glass(p);
    });
    const up = (e: PointerEvent) => { if (grab?.id === e.pointerId) { grab = null; glass(null); } };
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
    const size = new ResizeObserver(() => { if (!busy) draw(); });

    document.body.append(d);
    d.showModal();
    size.observe(stage);
    const ready = (s: Sheet) => { sheet = s; corners = s.corners.map((p) => ({ ...p })); };
    if (known) { paint(known.photo); ready(known.s); say(); draw(); return; }
    busy = "Das Blatt wird gesucht …"; say();
    void (async () => {
      try {
        photo = await readPhoto(file);
        if (closed) return;
        paint(photo); draw();
        ready(await work.run<Sheet>({ t: "photo", image: photo }));
      } catch (e) { error = (e as Error).message; }
      if (closed) return;
      busy = ""; say(); draw();
    })();
  });
}
