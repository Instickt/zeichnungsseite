/**
 * Messen am 3D-Teil: angetippte Kanten und Flächen auswerten (exakt am Volumenkörper, nicht am Netz).
 * Ein Element: Art, Länge bzw. Fläche, Radius/Durchmesser, Lage. Zwei Elemente: kürzester Abstand,
 * Winkel, bei parallelen Ebenen der senkrechte Abstand, bei Kreisen/Zylindern der Achsabstand.
 */
export type MeasureEntity = { kind: "edge" | "face"; id: number };
type V = [number, number, number];

export interface EntityInfo {
  kind: "edge" | "face";
  /** z. B. „Gerade Kante“, „Kreiskante“, „Ebene Fläche“, „Zylinderfläche“ */
  type: string;
  /** Zeilen „Bezeichnung: Wert“ */
  lines: [string, string][];
  /** für Paar-Auswertung */
  dir?: V; // Richtung (Gerade) oder Normale (Ebene) oder Achse (Kreis/Zylinder)
  point?: V; // Punkt auf Gerade/Ebene oder Mittelpunkt
  role?: "line" | "plane" | "axis";
  /** Zylinderfläche: Radius in mm; innen = Bohrung (Flächennormale zeigt zur Achse) */
  radius?: number;
  internal?: boolean;
  /** Zylinderfläche geht ganz herum (360°) – nur dann ist ein Gewinde möglich */
  full?: boolean;
}
export interface MeasureResult { items: (EntityInfo | null)[]; pair: [string, string][] }

const f = (x: number, d = 3) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString("de-DE", { maximumFractionDigits: d });
const pt = (p: V) => `${f(p[0], 2)} / ${f(p[1], 2)} / ${f(p[2], 2)}`;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const v3 = (q: { x: number; y: number; z: number }): V => [q.x, q.y, q.z];
const dirName = (d: V) => {
  const ax = ["x", "y", "z"];
  for (let i = 0; i < 3; i++) if (Math.abs(Math.abs(d[i]) - 1) < 1e-6) return `${d[i] > 0 ? "+" : "−"}${ax[i]}`;
  return `${f(d[0], 3)} / ${f(d[1], 3)} / ${f(d[2], 3)}`;
};

/** Winkel zwischen zwei Richtungen ohne Vorzeichen (0…90°). */
export function lineAngle(a: V, b: V): number {
  const c = Math.min(1, Math.abs(dot(unit(a), unit(b))));
  return (Math.acos(c) * 180) / Math.PI;
}

export function measureInfo(shape: any, entities: MeasureEntity[], oc: any, dist: (a: unknown, b: unknown) => number, surf: (s: unknown) => { area: number; centerOfMass: V; delete?: () => void }): MeasureResult {
  const find = (e: MeasureEntity) => (e.kind === "edge" ? shape.edges : shape.faces).find((x: any) => x.hashCode === e.id) ?? null;
  const objs = entities.map(find);
  const items = objs.map((o, i) => (o ? describe(o, entities[i].kind, oc, surf, shape) : null));
  const pair: [string, string][] = [];
  if (objs.length === 2 && objs[0] && objs[1] && items[0] && items[1]) {
    const [a, b] = items as EntityInfo[];
    pair.push(["Kürzester Abstand", `${f(dist(objs[0], objs[1]))} mm`]);
    if (a.dir && b.dir) {
      const ang = lineAngle(a.dir, b.dir);
      // Winkel zwischen Ebenen = Winkel der Normalen; Gerade zu Ebene = 90° − Winkel zur Normalen
      const mixed = (a.role === "plane") !== (b.role === "plane") && (a.role === "plane" || b.role === "plane");
      const shown = mixed ? 90 - ang : ang;
      const label = a.role === "plane" && b.role === "plane" ? "Winkel zwischen den Flächen"
        : mixed ? ((a.role === "axis" || b.role === "axis") ? "Winkel Achse zu Fläche" : "Winkel Kante zu Fläche")
        : a.role === "axis" && b.role === "axis" ? "Winkel zwischen den Achsen" : "Winkel";
      pair.push([label, `${f(shown, 2)}°`]);
      const parallel = Math.abs(ang) < 1e-6 || Math.abs(ang - 180) < 1e-6;
      if (parallel && a.point && b.point) {
        const d = sub(b.point, a.point);
        if (a.role === "plane" && b.role === "plane") pair.push(["Abstand der parallelen Ebenen", `${f(Math.abs(dot(d, unit(a.dir))))} mm`]);
        else if (a.role !== "plane" && b.role !== "plane") pair.push([a.role === "axis" && b.role === "axis" ? "Achsabstand" : "Abstand der Parallelen", `${f(len(cross(d, unit(a.dir))))} mm`]);
      }
      if (a.role === "axis" && b.role === "axis" && a.point && b.point) pair.push(["Abstand der Mittelpunkte", `${f(len(sub(b.point, a.point)))} mm`]);
    }
    if (a.point && b.point) {
      const d = sub(b.point, a.point);
      pair.push(["Δx / Δy / Δz (Bezugspunkte)", `${f(d[0], 2)} / ${f(d[1], 2)} / ${f(d[2], 2)} mm`]);
    }
  }
  return { items, pair };
}

function describe(o: any, kind: "edge" | "face", oc: any, surf: (s: unknown) => { area: number; centerOfMass: V; delete?: () => void }, shape?: any): EntityInfo {
  if (kind === "edge") {
    const g = o.geomType as string;
    const L = o.length as number;
    const s = v3(o.startPoint), e = v3(o.endPoint);
    const closed = len(sub(s, e)) < 1e-7;
    if (g === "LINE") {
      const d = unit(sub(e, s));
      return { kind, type: "Gerade Kante", role: "line", dir: d, point: s, lines: [["Länge", `${f(L)} mm`], ["Richtung", dirName(d)], ["Anfang", pt(s)], ["Ende", pt(e)]] };
    }
    if (g === "CIRCLE") {
      const ad = new oc.BRepAdaptor_Curve(o.wrapped);
      const c = ad.Circle();
      const r = c.Radius() as number;
      const loc = c.Location(), ax = c.Axis().Direction();
      const center: V = [loc.X(), loc.Y(), loc.Z()], axis: V = [ax.X(), ax.Y(), ax.Z()];
      c.delete?.(); ad.delete?.();
      const angle = (L / r) * 180 / Math.PI;
      const lines: [string, string][] = [["Radius", `R ${f(r)} mm`], ["Durchmesser", `Ø ${f(2 * r)} mm`], [closed ? "Umfang" : "Bogenlänge", `${f(L)} mm`]];
      if (!closed) lines.push(["Öffnungswinkel", `${f(angle, 2)}°`]);
      lines.push(["Mittelpunkt", pt(center)], ["Achse", dirName(unit(axis))]);
      return { kind, type: closed ? "Kreiskante (Vollkreis)" : "Kreisbogen", role: "axis", dir: unit(axis), point: center, lines };
    }
    return { kind, type: g === "ELLIPSE" ? "Ellipsenkante" : "Freiformkante", lines: [["Länge", `${f(L)} mm`], ["Anfang", pt(s)], ["Ende", pt(e)]] };
  }
  // Fläche
  const g = o.geomType as string;
  const sp = surf(o);
  const area = sp.area, cm = sp.centerOfMass;
  sp.delete?.();
  if (g === "PLANE") {
    const n = unit(v3(o.normalAt()));
    return { kind, type: "Ebene Fläche", role: "plane", dir: n, point: cm, lines: [["Fläche", `${f(area, 2)} mm²`], ["Normale", dirName(n)], ["Flächenschwerpunkt", pt(cm)]] };
  }
  if (g === "CYLINDRE") {
    const ad = new oc.BRepAdaptor_Surface(o.wrapped, false);
    const cy = ad.Cylinder();
    const r = cy.Radius() as number;
    const ax = cy.Axis(), d = ax.Direction(), l = ax.Location();
    const axis: V = unit([d.X(), d.Y(), d.Z()]), p0: V = [l.X(), l.Y(), l.Z()];
    cy.delete?.(); ad.delete?.();
    const range = (fc: any) => { let a = Infinity, b = -Infinity; for (const e of fc.edges) for (const q of [e.startPoint, e.endPoint]) { const t = dot(sub(v3(q), p0), axis); a = Math.min(a, t); b = Math.max(b, t); } return [a, b]; };
    let [t0, t1] = range(o);
    // Ein runder Körper besteht oft aus zwei halben Zylinderflächen: alle Flächen mit gleicher Achse, gleichem Radius
    // und gleichem Bereich zusammenzählen – zusammen ergeben sie die ganze Mantelfläche.
    let total = area;
    for (const fc of shape?.faces ?? []) {
      if (fc === o || fc.hashCode === o.hashCode || fc.geomType !== "CYLINDRE") continue;
      const a2 = new oc.BRepAdaptor_Surface(fc.wrapped, false), c2 = a2.Cylinder();
      const r2 = c2.Radius() as number, x2 = c2.Axis(), d2 = x2.Direction(), l2 = x2.Location();
      const dir2: V = unit([d2.X(), d2.Y(), d2.Z()]), q2: V = [l2.X(), l2.Y(), l2.Z()];
      c2.delete?.(); a2.delete?.();
      if (Math.abs(r2 - r) > 1e-6 || Math.abs(Math.abs(dot(dir2, axis)) - 1) > 1e-6) continue;
      const w = sub(q2, p0), al = dot(w, axis);
      if (len(sub(w, [axis[0] * al, axis[1] * al, axis[2] * al])) > 1e-6) continue;
      const [b0, b1] = range(fc);
      if (Math.abs(b0 - t0) > 1e-6 || Math.abs(b1 - t1) > 1e-6) continue;
      const sp2 = surf(fc); total += sp2.area; sp2.delete?.();
    }
    const full = t1 > t0 && total >= 0.99 * 2 * Math.PI * r * (t1 - t0);
    return { kind, type: "Zylinderfläche (Bohrung/Rundung)", full, role: "axis", dir: axis, point: p0, radius: r, internal: o.orientation === "backward", lines: [["Radius", `R ${f(r)} mm`], ["Durchmesser", `Ø ${f(2 * r)} mm`], ["Fläche", `${f(area, 2)} mm²`], ["Achse", dirName(axis)], ["Punkt auf der Achse", pt(p0)]] };
  }
  const names: Record<string, string> = { CONE: "Kegelfläche (Senkung/Fase)", SPHERE: "Kugelfläche", TORUS: "Torusfläche (Verrundung)", BSPLINE_SURFACE: "Freiformfläche", REVOLUTION_SURFACE: "Drehfläche", EXTRUSION_SURFACE: "Prismenfläche" };
  return { kind, type: names[g] ?? "Fläche", lines: [["Fläche", `${f(area, 2)} mm²`], ["Flächenschwerpunkt", pt(cm)]] };
}
