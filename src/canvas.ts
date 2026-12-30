/**
 * Zeichenfläche: SVG-Element mit Raster, Ansichtssteuerung (Zoom/Verschieben)
 * und einheitlicher Behandlung von Maus, Stift und Touch (Pointer Events).
 */
import { Viewport, gridStep, type Point } from "./viewport";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Schnittstelle, die später jedes Zeichenwerkzeug erfüllt. */
export interface ToolHandler {
  onDown(world: Point, ev: PointerEvent): void;
  onMove(world: Point, ev: PointerEvent): void;
  onUp(world: Point, ev: PointerEvent): void;
  /** Wird aufgerufen, wenn eine Geste (z. B. Zwei-Finger-Zoom) die Aktion abbricht. */
  onCancel(): void;
  /** Nur die laufende Fingerbewegung verwerfen (Zoom beginnt), schon gesetzte Punkte bleiben. Fehlt = `onCancel`. */
  onAbort?(): void;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export class DrawingCanvas {
  readonly svg: SVGSVGElement;
  readonly viewport = new Viewport();
  readonly gridLayer: SVGGElement;
  readonly contentLayer: SVGGElement;
  readonly overlayLayer: SVGGElement;

  showGrid = true;
  /** mm pro Einheit des Rasters (1 = mm, 10 = cm, 25,4 = Zoll) */
  gridUnitMm = 1;
  /** Aktives Werkzeug; null = nur Ansicht verschieben */
  tool: ToolHandler | null = null;

  /** Wird nach jeder Ansichtsänderung aufgerufen (zum Neuzeichnen der Inhalte). */
  onViewChange: () => void = () => {};
  /**
   * Gesetzt = beim Verschieben und beim Zoomen mit zwei Fingern wird nur das fertige Bild bewegt (`t` = Verschiebung für
   * eigene Ebenen) und erst beim Loslassen oder nach kurzem Stillstand neu gezeichnet. So läuft es auch bei großen Plänen flüssig.
   */
  onGlide: ((t: string) => void) | null = null;
  /** auch das Mausrad bewegt erst das fertige Bild: lohnt sich nur bei Plänen mit vielen Teilen, sonst wird gleich scharf gezeichnet */
  glideWheel = false;
  /** Mausposition in mm, oder null wenn außerhalb. */
  onCursor: (world: Point | null) => void = () => {};

  private pointers = new Map<number, Point>();
  /** „locked“: Plan steht fest, zwei Finger drehen in 3D; „open“: ein Finger schiebt den Plan statt zu zeichnen */
  hold: "locked" | "open" | null = null;
  onTwist: () => void = () => {};
  private twist: { from: number; done: boolean } | null = null;
  private mode: "none" | "tool" | "pan" | "gesture" | "ctrl" = "none";
  /** Strg + linke Taste: Ziehen verschiebt die Ansicht (Laptop ohne mittlere Maustaste); ohne Ziehen bleibt es ein Strg + Klick */
  private ctrlDown: { p: Point; ev: PointerEvent } | null = null;
  private lastPan: Point | null = null;
  private gestureStart: { dist: number; mid: Point } | null = null;
  /** Lage der Zeichenfläche im Fenster, kurz gemerkt: Nachmessen bei jeder Bewegung bremst große Zeichnungen */
  private box: { left: number; top: number; until: number } | null = null;
  private frame = 0;
  /** Ansicht, für die der Inhalt zuletzt gezeichnet wurde */
  private drawn: { center: Point; scale: number; width: number; height: number } | null = null;
  private gliding = 0;

  constructor(private host: HTMLElement) {
    this.svg = svgEl("svg", { class: "drawing-svg", role: "img", "aria-label": "Zeichenfläche" });
    this.gridLayer = svgEl("g", { class: "layer-grid" });
    this.contentLayer = svgEl("g", { class: "layer-content" });
    this.overlayLayer = svgEl("g", { class: "layer-overlay" });
    this.svg.append(this.gridLayer, this.contentLayer, this.overlayLayer);
    host.append(this.svg);

    new ResizeObserver(() => this.resize()).observe(host);
    for (const t of ["scroll", "resize"]) window.addEventListener(t, () => { this.box = null; }, { capture: true, passive: true });
    this.resize();
    this.bindEvents();
  }

  resize(): void {
    this.box = null;
    const r = this.host.getBoundingClientRect();
    // Linke obere Ecke festhalten, damit die Zeichnung beim Ändern der
    // Fenstergröße (z. B. mehrzeiliger Hinweistext) nicht springt.
    const topLeft = this.viewport.toWorld({ x: 0, y: 0 });
    this.viewport.setSize(Math.max(r.width, 1), Math.max(r.height, 1));
    const after = this.viewport.toWorld({ x: 0, y: 0 });
    this.viewport.center = {
      x: this.viewport.center.x + (topLeft.x - after.x),
      y: this.viewport.center.y + (topLeft.y - after.y),
    };
    this.svg.setAttribute("width", String(this.viewport.width));
    this.svg.setAttribute("height", String(this.viewport.height));
    this.render();
  }

  render(): void {
    if (this.frame) { cancelAnimationFrame(this.frame); this.frame = 0; }
    if (this.gliding) { clearTimeout(this.gliding); this.gliding = 0; this.shift(""); }
    this.renderGrid();
    this.onViewChange();
    const { center, scale, width, height } = this.viewport;
    this.drawn = { center: { ...center }, scale, width, height };
  }
  private shift(t: string): void {
    for (const g of [this.contentLayer, this.overlayLayer]) if (t) g.setAttribute("transform", t); else g.removeAttribute("transform");
    this.onGlide?.(t);
  }
  /** Ansicht wurde mit Maus oder Fingern verschoben: fertiges Bild mitbewegen statt alles neu zu zeichnen */
  glide(): void {
    const d = this.drawn, vp = this.viewport, k = d ? vp.scale / d.scale : 0;
    // beim Zoomen wachsen Schrift und Linien kurz mit, deshalb nach einem Stück wieder richtig zeichnen
    if (!this.onGlide || !d || d.width !== vp.width || d.height !== vp.height || k > 1.35 || k < 0.74) return this.render();
    const o = vp.toScreen(d.center), x = o.x - (vp.width / 2) * k, y = o.y - (vp.height / 2) * k;
    clearTimeout(this.gliding);
    this.gliding = window.setTimeout(() => this.render(), 160);
    this.renderGrid();
    this.shift(`translate(${x.toFixed(2)} ${y.toFixed(2)})${Math.abs(k - 1) > 1e-6 ? ` scale(${k.toFixed(5)})` : ""}`);
  }
  /** Beim Verschieben und Zoomen höchstens einmal je Bild zeichnen (zwei Finger melden sich doppelt so oft) */
  private renderSoon(full = false): void {
    this.full ||= full;
    this.frame ||= requestAnimationFrame(() => { this.frame = 0; const f = this.full; this.full = false; if (f) this.render(); else this.glide(); });
  }
  private full = false;

  zoomBy(factor: number): void {
    this.viewport.zoomAt({ x: this.viewport.width / 2, y: this.viewport.height / 2 }, factor);
    this.render();
  }

  /** Aktueller Rasterabstand in mm (auch fürs Einrasten verwendet). */
  currentGridStep(): number {
    return gridStep(this.viewport.scale, 12, this.gridUnitMm);
  }

  private renderGrid(): void {
    const g = this.gridLayer;
    g.replaceChildren();
    if (!this.showGrid) return;
    const vp = this.viewport;
    const step = this.currentGridStep();
    const major = step * 10;
    const r = vp.visibleWorldRect();
    const minor: string[] = [];
    const majorD: string[] = [];
    const x0 = Math.floor(r.minX / step) * step;
    for (let x = x0; x <= r.maxX; x += step) {
      const sx = vp.toScreen({ x, y: 0 }).x;
      const seg = `M${sx.toFixed(1)} 0V${vp.height}`;
      (isMultiple(x, major) ? majorD : minor).push(seg);
    }
    const y0 = Math.floor(r.minY / step) * step;
    for (let y = y0; y <= r.maxY; y += step) {
      const sy = vp.toScreen({ x: 0, y }).y;
      const seg = `M0 ${sy.toFixed(1)}H${vp.width}`;
      (isMultiple(y, major) ? majorD : minor).push(seg);
    }
    g.append(
      svgEl("path", { d: minor.join(""), class: "grid-minor" }),
      svgEl("path", { d: majorD.join(""), class: "grid-major" }),
    );
    // Ursprung (0|0) als kleines Achsenkreuz
    const o = vp.toScreen({ x: 0, y: 0 });
    g.append(
      svgEl("path", {
        d: `M${o.x - 12} ${o.y}H${o.x + 12}M${o.x} ${o.y - 12}V${o.y + 12}`,
        class: "grid-origin",
      }),
    );
  }

  private localPoint(ev: PointerEvent | WheelEvent): Point {
    const now = performance.now();
    if (!this.box || now > this.box.until || ev.type === "pointerdown") { const r = this.svg.getBoundingClientRect(); this.box = { left: r.left, top: r.top, until: now + 300 }; }
    return { x: ev.clientX - this.box.left, y: ev.clientY - this.box.top };
  }

  /** Werkzeug zum freien Zeichnen: Sobald ein Stift benutzt wird, zeichnet nur er, der Finger verschiebt den Plan */
  penDraws = false;
  /** Der Stift wurde beim Zeichnen zum ersten Mal erkannt */
  onPen: () => void = () => {};
  private penSeen = false;
  private penDown: number | null = null;
  /** Der Stift setzt auf: Eine aufgelegte Hand oder ein laufendes Verschieben zählt nicht mehr */
  private startPen(id: number): void {
    if (this.mode === "tool") this.abortTool();
    this.pointers.clear(); this.mode = "none"; this.lastPan = null; this.gestureStart = null; this.twist = null;
    this.svg.classList.remove("panning");
    this.penDown = id;
    if (!this.penSeen) { this.penSeen = true; this.onPen(); }
  }

  private abortTool(): void {
    if (this.tool?.onAbort) this.tool.onAbort();
    else this.tool?.onCancel();
  }

  private bindEvents(): void {
    const svg = this.svg;
    svg.addEventListener("pointerdown", (ev) => {
      // Maß angeklickt (Doppelklick ändert es): kein Werkzeug, keine Auswahl
      if ((ev.target as Element | null)?.closest?.(".dimx.is-edit")) return;
      if (this.penDraws && ev.pointerType === "pen") this.startPen(ev.pointerId);
      else if (this.penDown !== null && ev.pointerType === "touch") return; // Handballen, während der Stift zeichnet
      svg.setPointerCapture(ev.pointerId);
      const p = this.localPoint(ev);
      this.pointers.set(ev.pointerId, p);

      if (this.pointers.size >= 2) {
        // Zwei Finger: laufende Werkzeug-Aktion abbrechen, Zoom/Verschieben starten
        if (this.mode === "tool") this.abortTool();
        this.mode = "gesture";
        this.gestureStart = this.gestureInfo();
        this.twist = this.hold === "locked" ? { from: this.turnOf(), done: false } : null;
        return;
      }
      const wantsPan = ev.button === 1 || (ev.button === 0 && ev.shiftKey && ev.pointerType === "mouse") || !this.tool || this.hold === "open" || (this.penDraws && this.penSeen && ev.pointerType === "touch");
      if (wantsPan) {
        this.mode = "pan";
        this.lastPan = p;
        svg.classList.add("panning");
        return;
      }
      if (ev.button !== 0) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.pointerType === "mouse") {
        this.mode = "ctrl";
        this.ctrlDown = { p, ev };
        return;
      }
      this.mode = "tool";
      this.tool?.onDown(this.viewport.toWorld(p), ev);
    });

    svg.addEventListener("pointermove", (ev) => {
      const p = this.localPoint(ev);
      this.onCursor(this.viewport.toWorld(p));
      if (!this.pointers.has(ev.pointerId)) {
        // Hover ohne gedrückte Taste
        if (this.mode === "none" && this.tool) this.tool.onMove(this.viewport.toWorld(p), ev);
        return;
      }
      this.pointers.set(ev.pointerId, p);
      if (this.mode === "gesture" && this.twist) {
        if (this.pointers.size < 2 || this.twist.done) return;
        const a = this.turnOf() - this.twist.from;
        if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.3) { this.twist.done = true; this.onTwist(); }
      } else if (this.mode === "gesture" && this.pointers.size >= 2 && this.gestureStart) {
        const now = this.gestureInfo();
        this.viewport.panBy(now.mid.x - this.gestureStart.mid.x, now.mid.y - this.gestureStart.mid.y);
        if (this.gestureStart.dist > 0) this.viewport.zoomAt(now.mid, now.dist / this.gestureStart.dist);
        this.gestureStart = now;
        this.renderSoon();
      } else if (this.mode === "ctrl" && this.ctrlDown) {
        if (Math.hypot(p.x - this.ctrlDown.p.x, p.y - this.ctrlDown.p.y) > 4) {
          this.mode = "pan";
          this.viewport.panBy(p.x - this.ctrlDown.p.x, p.y - this.ctrlDown.p.y);
          this.lastPan = p;
          this.ctrlDown = null;
          svg.classList.add("panning");
          this.renderSoon();
        }
      } else if (this.mode === "pan" && this.lastPan) {
        this.viewport.panBy(p.x - this.lastPan.x, p.y - this.lastPan.y);
        this.lastPan = p;
        this.renderSoon();
      } else if (this.mode === "tool") {
        this.tool?.onMove(this.viewport.toWorld(p), ev);
      }
    });

    const end = (ev: PointerEvent) => {
      if (ev.pointerId === this.penDown) this.penDown = null;
      if (!this.pointers.has(ev.pointerId)) return;
      const p = this.localPoint(ev);
      this.pointers.delete(ev.pointerId);
      if (this.frame || this.gliding) this.render(); // letzten Stand sofort zeigen
      if (this.mode === "ctrl" && this.ctrlDown && ev.type === "pointerup" && this.tool) {
        // nicht gezogen: normaler Strg + Klick (z. B. mehrere auswählen)
        const w = this.viewport.toWorld(this.ctrlDown.p);
        this.tool.onDown(w, this.ctrlDown.ev);
        this.tool.onUp(this.viewport.toWorld(p), ev);
      } else if (this.mode === "tool" && ev.type === "pointerup") {
        this.tool?.onUp(this.viewport.toWorld(p), ev);
      } else if (this.mode === "tool") {
        this.abortTool();
      }
      if (this.pointers.size === 0) {
        this.mode = "none";
        this.lastPan = null;
        this.ctrlDown = null;
        this.gestureStart = null;
        this.twist = null;
        svg.classList.remove("panning");
      } else if (this.mode === "gesture" && this.pointers.size === 1 && !this.twist) {
        // Nach Zwei-Finger-Geste mit einem Finger weiter verschieben
        this.mode = "pan";
        this.lastPan = [...this.pointers.values()][0];
      }
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    svg.addEventListener("pointerleave", () => {
      if (this.pointers.size === 0) this.onCursor(null);
    });

    svg.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const p = this.localPoint(ev);
        // Trackpad-Pinch liefert ctrlKey; normales Mausrad zoomt ebenfalls
        const factor = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
        this.viewport.zoomAt(p, factor);
        this.renderSoon(!this.glideWheel);
      },
      { passive: false },
    );
  }

  private turnOf(): number { const [a, b] = [...this.pointers.values()]; return Math.atan2(b.y - a.y, b.x - a.x); }
  private gestureInfo(): { dist: number; mid: Point } {
    const [a, b] = [...this.pointers.values()];
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
}

function isMultiple(v: number, step: number): boolean {
  const r = Math.abs(v / step - Math.round(v / step));
  return r < 1e-6;
}
