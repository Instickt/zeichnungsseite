/**
 * DXF-Import für die 2D-Platte – läuft vollständig im Browser, die Datei verlässt den Rechner nicht.
 *
 * Übernommen wird nur, was eindeutig in der Datei steht:
 * - geschlossene Linienzüge → Konturen (äußere = Platte, innere = Ausschnitte)
 * - Kreise → Durchgangsbohrungen (Tiefe/Gewinde stehen nicht in einer 2D-Draufsicht)
 * - Langlöcher aus zwei Halbkreisen und zwei parallelen Linien → Nut, durchgehend
 * - Bögen, die tangential zwei Linien verbinden → Eckenradius
 * - andere Bögen und ganze Ellipsen bleiben echte Bögen bzw. Ellipsen
 * - Linien mit Mittellinien-Linientyp oder auf Mittellinien-Layern → Mittellinien
 * Bemaßungen, Texte, Schraffuren, verdeckte Kanten und Rahmen/Schriftfeld werden ausgelassen und gezählt.
 * Die Materialstärke steht in einer DXF-Draufsicht nicht – sie bleibt leer.
 */
import { flatPoints, makeEllipse } from "./arcs";
import DxfParser from "dxf-parser";
import { emptyProject, makeContour, makeHole, makeRefLine, makeSlot, type Contour, type Corner, type Hole, type Project, type RefLine, type Slot } from "./model";
import type { Point } from "./viewport";

export interface DxfSummary {
  contours: number;
  openContours: number;
  holes: number;
  slots: number;
  centerLines: number;
  radii: number;
  /** Ausgelassenes, Art → Anzahl */
  skipped: Record<string, number>;
  /** Hinweise, die der Nutzer prüfen sollte */
  notes: string[];
  unit: string;
}

export class DxfImportError extends Error {}

type Seg = { k: "line"; a: Point; b: Point } | { k: "arc"; c: Point; r: number; a0: number; sweep: number /* >0 gegen Uhrzeiger */ };
type Circle = { c: Point; r: number };

const UNITS: Record<number, [number, string]> = { 1: [25.4, "Zoll"], 2: [304.8, "Fuß"], 4: [1, "mm"], 5: [10, "cm"], 6: [1000, "m"], 14: [100, "dm"] };
const DEG = Math.PI / 180;

const isCenterType = (lt: string, layer: string) => /CENTER|MITTE|DASHDOT|PHANTOM|STRICHPUNKT|ACAD_ISO0?(4|5|8|9|10|11|12|13|14|15)W100/i.test(lt) || /mittel|center|achse|axis|symm/i.test(layer);
const isHiddenType = (lt: string, layer: string) => /HIDDEN|DASHED|VERDECKT|ACAD_ISO0?(2|3)W100/i.test(lt) || /verdeckt|hidden/i.test(layer);
const isNoteLayer = (layer: string) => /^(bema|dim|maß|mass|text|rahmen|frame|schriftfeld|title|border|defpoints)/i.test(layer);

/** Bogen aus drei Punkten (für transformierte Bögen) */
function arcFrom3(p0: Point, pm: Point, p1: Point): Seg | null {
  const ax = p0.x, ay = p0.y, bx = pm.x, by = pm.y, cx = p1.x, cy = p1.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-12) return { k: "line", a: p0, b: p1 };
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const c = { x: ux, y: uy }, r = Math.hypot(ax - ux, ay - uy);
  const ang = (p: Point) => Math.atan2(p.y - uy, p.x - ux);
  const a0 = ang(p0), am = ang(pm), a1 = ang(p1);
  const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccw = norm(am - a0) < norm(a1 - a0);
  const sweep = ccw ? norm(a1 - a0) : -norm(a0 - a1);
  return { k: "arc", c, r, a0, sweep: Math.abs(sweep) < 1e-9 ? 2 * Math.PI : sweep };
}
const arcPt = (s: Extract<Seg, { k: "arc" }>, t: number): Point => ({ x: s.c.x + s.r * Math.cos(s.a0 + s.sweep * t), y: s.c.y + s.r * Math.sin(s.a0 + s.sweep * t) });

export function parseDxf(text: string, title = ""): { project: Project; summary: DxfSummary } {
  if (/^AC10\d\d/.test(text.slice(0, 6))) throw new DxfImportError("Das ist eine DWG-Datei. Bitte im CAD-Programm als DXF speichern (z. B. „Speichern unter → DXF“) und diese Datei öffnen.");
  let dxf: ReturnType<DxfParser["parseSync"]>;
  try { dxf = new DxfParser().parseSync(text); } catch (e) { throw new DxfImportError(`Die DXF-Datei ließ sich nicht lesen (${(e as Error).message}).`); }
  if (!dxf) throw new DxfImportError("Die DXF-Datei ist leer oder beschädigt.");
  const code = Number(dxf.header?.["$INSUNITS"] ?? 0);
  const notes: string[] = [];
  let [k, unit] = UNITS[code] ?? [1, "mm"];
  if (!UNITS[code]) notes.push("Die Datei nennt keine Einheit – Werte wurden als Millimeter gelesen. Bitte ein bekanntes Maß prüfen.");
  if (code === 1 || code === 2) notes.push(`Die Datei ist in ${unit} angelegt – alle Werte wurden in mm umgerechnet.`);

  const segs: Seg[] = [], circles: Circle[] = [], ellipses: { c: Point; w: number; h: number; rot: number }[] = [], centerLines: [Point, Point][] = [];
  const skipped: Record<string, number> = {};
  const skip = (what: string) => { skipped[what] = (skipped[what] ?? 0) + 1; };
  type Tf = (p: Point) => Point;
  const scaleOf = (tf: Tf) => { const o = tf({ x: 0, y: 0 }), u = tf({ x: 1, y: 0 }), v = tf({ x: 0, y: 1 }); return { sx: Math.hypot(u.x - o.x, u.y - o.y), sy: Math.hypot(v.x - o.x, v.y - o.y) }; };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (entities: any[], tf: Tf, depth: number, parentLayer: string) => {
    for (const e of entities ?? []) {
      if (e.visible === false || e.inPaperSpace) continue;
      const layer: string = e.layer === "0" && parentLayer ? parentLayer : (e.layer ?? "");
      const lt: string = e.lineType ?? "";
      const mir = (e.extrusionDirectionZ ?? e.extrusionDirection?.z ?? 1) < 0;
      const ocs: Tf = mir ? (p) => tf({ x: -p.x, y: p.y }) : tf;
      switch (e.type) {
        case "DIMENSION": skip("Bemaßungen"); continue;
        case "TEXT": case "MTEXT": case "ATTDEF": case "ATTRIB": skip("Texte"); continue;
        case "HATCH": case "SOLID": skip("Schraffuren/Flächen"); continue;
        case "POINT": continue;
        case "INSERT": {
          const b = dxf!.blocks?.[e.name];
          if (!b || depth > 6) { skip("Blöcke"); continue; }
          const bp = b.position ?? { x: 0, y: 0 }, rot = (e.rotation ?? 0) * DEG, xs = e.xScale ?? 1, ys = e.yScale ?? 1;
          const cs = Math.cos(rot), sn = Math.sin(rot);
          const nx = Math.max(1, e.columnCount ?? 1), ny = Math.max(1, e.rowCount ?? 1);
          for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
            const ox = i * (e.columnSpacing ?? 0), oy = j * (e.rowSpacing ?? 0);
            const inner: Tf = (p) => { const x = (p.x - bp.x) * xs + ox, y = (p.y - bp.y) * ys + oy; return ocs({ x: e.position.x + x * cs - y * sn, y: e.position.y + x * sn + y * cs }); };
            walk(b.entities, inner, depth + 1, layer);
          }
          continue;
        }
      }
      if (isNoteLayer(layer)) { skip(`Elemente auf Layer „${layer}“`); continue; }
      const hidden = isHiddenType(lt, layer), center = isCenterType(lt, layer);
      if (hidden) { skip("verdeckte Kanten"); continue; }
      const addLine = (a: Point, b: Point) => {
        const A = ocs(a), B = ocs(b);
        if (Math.hypot(A.x - B.x, A.y - B.y) < 1e-6) return;
        if (center) centerLines.push([A, B]); else segs.push({ k: "line", a: A, b: B });
      };
      const addArc = (c: Point, r: number, a0: number, a1: number) => {
        if (center) { skip("Mittellinien-Bögen"); return; }
        let sw = a1 - a0; while (sw <= 0) sw += 2 * Math.PI;
        const p = (a: number) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
        const s = arcFrom3(ocs(p(a0)), ocs(p(a0 + sw / 2)), ocs(p(a0 + sw)));
        if (s) segs.push(s);
      };
      const bulgeSeg = (p: Point, q: Point, bulge: number) => {
        if (!bulge || Math.abs(bulge) < 1e-9) { addLine(p, q); return; }
        const th = 4 * Math.atan(bulge), ch = Math.hypot(q.x - p.x, q.y - p.y);
        if (ch < 1e-9) return;
        const r = ch / (2 * Math.sin(Math.abs(th) / 2));
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, h = r * Math.cos(th / 2);
        const nx = -(q.y - p.y) / ch, ny = (q.x - p.x) / ch;
        const s = Math.sign(bulge);
        const c = { x: mx + nx * h * s, y: my + ny * h * s };
        // Mittelpunkt des Bogens
        const am = Math.atan2(p.y - c.y, p.x - c.x) + th / 2;
        const m = { x: c.x + Math.abs(r) * Math.cos(am), y: c.y + Math.abs(r) * Math.sin(am) };
        if (center) { skip("Mittellinien-Bögen"); return; }
        const sg = arcFrom3(ocs(p), ocs(m), ocs(q)); if (sg) segs.push(sg);
      };
      switch (e.type) {
        case "LINE": addLine(e.vertices[0], e.vertices[1]); break;
        case "ARC": addArc(e.center, e.radius, e.startAngle, e.endAngle); break;
        case "CIRCLE": {
          const sc = scaleOf(ocs);
          if (Math.abs(sc.sx - sc.sy) > 1e-6 * sc.sx) { skip("verzerrte Kreise"); break; }
          if (center) { skip("Mittellinien-Kreise (Lochkreise)"); break; }
          circles.push({ c: ocs(e.center), r: e.radius * sc.sx });
          break;
        }
        case "LWPOLYLINE": case "POLYLINE": {
          const vs = (e.vertices ?? []).filter((v: { x?: number }) => typeof v.x === "number");
          if (e.is3dPolygonMesh || e.is3dPolyline && vs.some((v: { z?: number }) => Math.abs(v.z ?? 0) > 1e-9)) { skip("3D-Polylinien"); break; }
          for (let i = 0; i + 1 < vs.length; i++) bulgeSeg(vs[i], vs[i + 1], vs[i].bulge ?? 0);
          if (e.shape && vs.length > 2) bulgeSeg(vs[vs.length - 1], vs[0], vs[vs.length - 1].bulge ?? 0);
          break;
        }
        case "ELLIPSE": {
          const full = Math.abs(Math.abs((e.endAngle ?? 2 * Math.PI) - (e.startAngle ?? 0)) - 2 * Math.PI) < 1e-4;
          const sc = scaleOf(ocs), m = e.majorAxisEndPoint;
          if (center || !full || !m || !(e.axisRatio > 0) || Math.abs(sc.sx - sc.sy) > 1e-6 * sc.sx) { skip(full ? "Ellipsen" : "Ellipsenbögen"); break; }
          const c = tf(e.center), q = tf({ x: e.center.x + m.x, y: e.center.y + m.y }), a = Math.hypot(q.x - c.x, q.y - c.y);
          ellipses.push({ c, w: 2 * a, h: 2 * a * e.axisRatio, rot: ((Math.atan2(q.y - c.y, q.x - c.x) / DEG) % 180 + 180) % 180 });
          break;
        }
        case "SPLINE": skip("Splines (Freiformkurven)"); break;
        default: skip(`sonstige (${e.type})`);
      }
    }
  };
  walk(dxf.entities, (p) => ({ x: p.x, y: p.y }), 0, "");

  // Einheit anwenden
  const S = (p: Point): Point => ({ x: p.x * k, y: p.y * k });
  for (const s of segs) { if (s.k === "line") { s.a = S(s.a); s.b = S(s.b); } else { s.c = S(s.c); s.r *= k; } }
  for (const c of circles) { c.c = S(c.c); c.r *= k; }
  for (const e of ellipses) { e.c = S(e.c); e.w *= k; e.h *= k; }
  for (const l of centerLines) { l[0] = S(l[0]); l[1] = S(l[1]); }

  // Größe für Toleranzen
  const all: Point[] = [...segs.flatMap((s) => (s.k === "line" ? [s.a, s.b] : [s.c])), ...circles.map((c) => c.c), ...ellipses.map((e) => e.c)];
  if (!all.length) throw new DxfImportError("In der DXF wurden keine Linien, Bögen oder Kreise gefunden, die sich übernehmen lassen.");
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const tol = Math.max(1e-4, diag * 1e-6, 0.002);
  const close = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) <= tol;

  // Vollkreise aus Bögen (zwei Halbkreise usw.) werden unten über die Ketten erkannt.
  const ends = (s: Seg): [Point, Point] => (s.k === "line" ? [s.a, s.b] : [arcPt(s, 0), arcPt(s, 1)]);
  const rev = (s: Seg): Seg => (s.k === "line" ? { k: "line", a: s.b, b: s.a } : { ...s, a0: s.a0 + s.sweep, sweep: -s.sweep });
  // geschlossene Einzelbögen (360°) = Kreise
  for (let i = segs.length - 1; i >= 0; i--) { const s = segs[i]; if (s.k === "arc" && Math.abs(Math.abs(s.sweep) - 2 * Math.PI) < 1e-6) { circles.push({ c: s.c, r: s.r }); segs.splice(i, 1); } }
  // doppelte Segmente entfernen (häufig bei exportierten Zeichnungen)
  const key = (s: Seg) => { const [a, b] = ends(s); const r = (n: number) => Math.round(n / tol); const p = [r(a.x), r(a.y), r(b.x), r(b.y)]; const q = [p[2], p[3], p[0], p[1]]; return `${s.k}|${(p < q ? p : q).join(",")}|${s.k === "arc" ? Math.round(s.r / tol) : ""}`; };
  const seen = new Set<string>(); let dup = 0;
  for (let i = segs.length - 1; i >= 0; i--) { const kk = key(segs[i]); if (seen.has(kk)) { segs.splice(i, 1); dup++; } else seen.add(kk); }
  if (dup) notes.push(`${dup} doppelt übereinanderliegende Linien wurden zusammengefasst.`);

  // Ketten bilden
  const used = new Array(segs.length).fill(false);
  const chains: { segs: Seg[]; closed: boolean }[] = [];
  const findNext = (p: Point): number => {
    for (let i = 0; i < segs.length; i++) if (!used[i]) { const [a, b] = ends(segs[i]); if (close(a, p) || close(b, p)) return i; }
    return -1;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const chain: Seg[] = [segs[i]];
    // vorwärts
    for (;;) {
      const end = ends(chain[chain.length - 1])[1];
      if (close(end, ends(chain[0])[0]) && chain.length > 1) break;
      const j = findNext(end); if (j < 0) break;
      used[j] = true; const s = segs[j]; chain.push(close(ends(s)[0], end) ? s : rev(s));
    }
    const closed = chain.length > 1 && close(ends(chain[chain.length - 1])[1], ends(chain[0])[0]);
    if (!closed) for (;;) { // rückwärts
      const start = ends(chain[0])[0];
      const j = findNext(start); if (j < 0) break;
      used[j] = true; const s = segs[j]; chain.unshift(close(ends(s)[1], start) ? s : rev(s));
    }
    chains.push({ segs: chain, closed: chain.length > 1 && close(ends(chain[chain.length - 1])[1], ends(chain[0])[0]) });
  }

  const contours: Contour[] = [], slots: Slot[] = [];
  let radii = 0;
  const dirOf = (s: Seg, atEnd: boolean): Point => {
    if (s.k === "line") { const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y); return { x: (s.b.x - s.a.x) / l, y: (s.b.y - s.a.y) / l }; }
    const a = s.a0 + (atEnd ? s.sweep : 0), sg = Math.sign(s.sweep);
    return { x: -Math.sin(a) * sg, y: Math.cos(a) * sg };
  };
  const tangent = (u: Point, v: Point) => u.x * v.x + u.y * v.y > Math.cos(0.5 * DEG);
  const lineX = (a: Point, da: Point, b: Point, db: Point): Point | null => {
    const den = da.x * db.y - da.y * db.x; if (Math.abs(den) < 1e-12) return null;
    const t = ((b.x - a.x) * db.y - (b.y - a.y) * db.x) / den; return { x: a.x + da.x * t, y: a.y + da.y * t };
  };

  for (const ch of chains) {
    const n = ch.segs.length;
    // Vollkreis aus Bögen
    if (ch.closed && ch.segs.every((s) => s.k === "arc")) {
      const a0 = ch.segs[0] as Extract<Seg, { k: "arc" }>;
      if (ch.segs.every((s) => s.k === "arc" && close(s.c, a0.c) && Math.abs(s.r - a0.r) <= tol)) { circles.push({ c: a0.c, r: a0.r }); continue; }
    }
    // Langloch: Linie, Halbkreis, Linie, Halbkreis
    if (ch.closed && n === 4) {
      const arcs = ch.segs.filter((s): s is Extract<Seg, { k: "arc" }> => s.k === "arc");
      const lines = ch.segs.filter((s) => s.k === "line");
      if (arcs.length === 2 && lines.length === 2 && ch.segs[0].k !== ch.segs[1].k && arcs.every((a) => Math.abs(Math.abs(a.sweep) - Math.PI) < 1e-3) && Math.abs(arcs[0].r - arcs[1].r) <= tol) {
        const s = makeSlot(arcs[0].c, arcs[1].c, 2 * arcs[0].r, "through", "user");
        s.widthStatus = s.lengthStatus = s.positionStatus = "confirmed";
        slots.push(s); continue;
      }
    }
    // Punkte und Ecken: Linie liefert ihren Startpunkt; ein tangentialer Bogen zwischen zwei Linien
    // wird zur Ecke (Schnittpunkt der Linien) mit Radius, der Start der Folgelinie entfällt dann.
    const fillet = ch.segs.map((s, i) => {
      if (s.k !== "arc") return null;
      const prev = ch.closed || i > 0 ? ch.segs[(i - 1 + n) % n] : null, next = ch.closed || i < n - 1 ? ch.segs[(i + 1) % n] : null;
      if (prev?.k !== "line" || next?.k !== "line" || Math.abs(s.sweep) >= Math.PI - 1e-3) return null;
      if (!tangent(dirOf(prev, true), dirOf(s, false)) || !tangent(dirOf(s, true), dirOf(next, false))) return null;
      return lineX(prev.a, dirOf(prev, true), next.b, dirOf(next, false));
    });
    // Krümmung (tan(Winkel/4)) des Stücks, das am jeweiligen Punkt beginnt
    const P: Point[] = [], C: (Corner | null)[] = [], B: number[] = [];
    const push = (p: Point, c: Corner | null = null) => { const last = P[P.length - 1]; if (last && close(last, p)) { if (c) C[C.length - 1] = c; return; } P.push(p); C.push(c); B.push(0); };
    for (let i = 0; i < n; i++) {
      const s = ch.segs[i];
      if (s.k === "line") { if (!fillet[(i - 1 + n) % n] || (!ch.closed && i === 0)) push(s.a); continue; }
      const x = fillet[i];
      if (x) { push(x, { type: "radius", size: Math.round(s.r * 1e6) / 1e6 }); radii++; continue; }
      // echter Bogen; bei nur zwei Stücken geteilt, damit die Kontur mindestens drei Punkte hat
      const parts = Math.abs(s.sweep) > Math.PI * 1.01 || (ch.closed && n < 3) ? 2 : 1;
      for (let t = 0; t < parts; t++) { push(arcPt(s, t / parts)); B[B.length - 1] = Math.tan(s.sweep / parts / 4); }
    }
    if (!ch.closed) { const last = ch.segs[n - 1]; push(last.k === "line" ? last.b : arcPt(last, 1)); }
    if (ch.closed && P.length > 1 && close(P[0], P[P.length - 1])) { P.pop(); C.pop(); B.pop(); }
    // kollineare Zwischenpunkte entfernen
    const Q: Point[] = [], D: (Corner | null)[] = [], K: number[] = [];
    const m = P.length;
    for (let i = 0; i < m; i++) {
      if (ch.closed || (i > 0 && i < m - 1)) {
        const a = P[(i - 1 + m) % m], b = P[i], c = P[(i + 1) % m];
        const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        const dotp = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
        if (!C[i] && !B[i] && !B[(i - 1 + m) % m] && Math.abs(cross) <= tol * Math.hypot(c.x - a.x, c.y - a.y) && dotp > 0) continue;
      }
      Q.push(P[i]); D.push(C[i]); K.push(B[i]);
    }
    if (Q.length < 2 || (ch.closed && Q.length < 3)) continue;
    const ct = makeContour(Q, ch.closed, "user");
    ct.edgeStatus = ct.edgeStatus.map(() => "confirmed");
    if (ch.closed && D.some(Boolean)) ct.corners = D;
    if (K.some(Boolean)) ct.bulges = K.slice(0, ct.edgeStatus.length);
    contours.push(ct);
  }

  for (const e of ellipses) {
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    const c = makeEllipse({ center: { x: r(e.c.x), y: r(e.c.y) }, w: r(e.w), h: r(e.h), rot: r(e.rot) });
    c.edgeStatus = c.edgeStatus.map(() => "confirmed");
    contours.push(c);
  }
  for (const c of contours) if (c.closed) c.positionStatus = "confirmed";

  // Bohrungen; konzentrische Kreise → eine Bohrung (kleinster Ø) mit Hinweis
  circles.sort((a, b) => a.r - b.r);
  const holes: Hole[] = [];
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  for (const c of circles) {
    const same = holes.find((h) => close(h.center, c.c));
    if (same) {
      if (Math.abs(same.diameter - 2 * c.r) <= tol) continue;
      same.note = `${same.note ? same.note + " " : ""}Konzentrischer Kreis Ø ${String(round(2 * c.r)).replace(".", ",")} mm in der DXF – Senkung oder Gewinde? Bitte prüfen und ggf. eintragen.`;
      continue;
    }
    const h = makeHole({ x: round(c.c.x), y: round(c.c.y) }, round(2 * c.r), "user");
    h.diameterStatus = "confirmed"; h.positionStatus = "confirmed";
    holes.push(h);
  }
  // 3/4-Bögen um Bohrungen (Gewindedarstellung) – stecken als offene Konturen um eine Bohrung
  for (let i = contours.length - 1; i >= 0; i--) {
    const c = contours[i];
    if (c.closed) continue;
    const hole = holes.find((h) => (c.bulges || c.points.length > 2) && flatPoints(c).every((p) => Math.abs(Math.hypot(p.x - h.center.x, p.y - h.center.y) - Math.hypot(c.points[0].x - h.center.x, c.points[0].y - h.center.y)) <= Math.max(tol, 0.01)));
    if (hole) {
      const d = 2 * Math.hypot(c.points[0].x - hole.center.x, c.points[0].y - hole.center.y);
      hole.note = `${hole.note ? hole.note + " " : ""}Teilkreis Ø ${String(round(d)).replace(".", ",")} mm in der DXF (übliche Gewinde-Darstellung) – Gewinde bitte selbst eintragen.`;
      contours.splice(i, 1);
    }
  }

  const reflines: RefLine[] = centerLines.map(([a, b]) => makeRefLine("center", { x: round(a.x), y: round(a.y) }, { x: round(b.x), y: round(b.y) }));
  // Werte runden
  for (const c of contours) if (!c.ellipse) c.points = c.points.map((p) => ({ x: round(p.x), y: round(p.y) }));
  for (const s of slots) { s.start = { x: round(s.start.x), y: round(s.start.y) }; s.end = { x: round(s.end.x), y: round(s.end.y) }; s.width = round(s.width); }

  const closedN = contours.filter((c) => c.closed).length, openN = contours.length - closedN;
  if (openN) notes.push(`${openN} offene Linienzüge (nicht geschlossen) – als offene Kontur übernommen. Lücken bitte schließen oder Überflüssiges löschen.`);
  if (closedN > 1) {
    // mehrere Außenkonturen, die nicht ineinander liegen → vermutlich mehrere Ansichten oder Rahmen
    const area = (c: Contour) => Math.abs(flatPoints(c).reduce((s, p, i, f) => { const q = f[(i + 1) % f.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
    const inPoly = (p: Point, poly: Point[]) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r; } return r; };
    const closedC = contours.filter((c) => c.closed).sort((a, b) => area(b) - area(a));
    const tops = closedC.filter((c, i) => !closedC.slice(0, i).some((o) => inPoly(c.points[0], flatPoints(o))));
    if (tops.length > 1) notes.push(`${tops.length} getrennte Außenkonturen gefunden – vermutlich mehrere Ansichten oder ein Rahmen. Für die Platte bitte nur die Draufsicht behalten und den Rest löschen.`);
  }
  notes.push("Die Materialstärke steht nicht in der DXF – bitte oben links bei „Höhe“ eintragen.");

  const project = emptyProject();
  project.part = "plate";
  project.meta.title = title;
  project.shapes = [...contours, ...holes, ...slots];
  project.lines = reflines;
  return { project, summary: { contours: closedN, openContours: openN, holes: holes.length, slots: slots.length, centerLines: reflines.length, radii, skipped, notes, unit } };
}

/** Kurztext für die Meldung nach dem Import */
export function summaryText(s: DxfSummary): string {
  const got = [
    s.contours && `${s.contours} Kontur${s.contours > 1 ? "en" : ""}`,
    s.holes && `${s.holes} Bohrung${s.holes > 1 ? "en" : ""}`,
    s.slots && `${s.slots} Langl${s.slots > 1 ? "öcher" : "och"}`,
    s.radii && `${s.radii} Eckenradi${s.radii > 1 ? "en" : "us"}`,
    s.centerLines && `${s.centerLines} Mittellinie${s.centerLines > 1 ? "n" : ""}`,
    s.openContours && `${s.openContours} offene Linienzüge`,
  ].filter(Boolean).join(", ");
  const sk = Object.entries(s.skipped).map(([k, n]) => `${n} ${k}`).join(", ");
  return `Übernommen: ${got || "nichts"}.${sk ? ` Ausgelassen: ${sk}.` : ""}`;
}
