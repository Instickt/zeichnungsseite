/** Zeichen der Ebenen auf der Zeichenfläche und im Export: freie Enden anderer Ebenen und senkrechte Stücke. */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { formatHeight, freePorts, portMarker, levelOfElement, looseEnds, risersOf, type LooseEnd } from "./levels";
import type { PlanPage } from "./model";

const fmtLen = (mm: number) => `${(mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

function tag(g: SVGGElement, P: Point, text: string, color: string, cls: string, dx = 16, dy = -16): void {
  const t = svgEl("text", { x: P.x + dx, y: P.y + dy, class: `pl-label pl-level-tag ${cls}`, style: `fill:${color}` });
  t.textContent = text;
  g.append(t);
}

/** Senkrechtes Stück als Kreis mit Doppelpfeil. */
function riserGlyph(g: SVGGElement, P: Point, color: string, id: string): void {
  const grp = svgEl("g", { transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)})`, class: "pl-riser", "data-riser": id });
  grp.append(svgEl("circle", { r: 9, fill: "#fff", stroke: color, "stroke-width": 2.5 }));
  grp.append(svgEl("path", { d: "M0 -5 L-3 -1.5 M0 -5 L3 -1.5 M0 -5 V5 M0 5 L-3 1.5 M0 5 L3 1.5", stroke: color, "stroke-width": 1.8, fill: "none", "stroke-linecap": "round" }));
  g.append(grp);
}

export interface LevelMarkOptions {
  /** freie Enden anderer Ebenen hervorheben (zum Weiterzeichnen) */
  highlight: boolean;
  /** Gebäude mit mehreren Geschossen: freie Enden von nebenan und Namen der Blätter */
  floors?: { ends: LooseEnd[]; name: (page: string) => string };
}

export function drawLevelMarks(g: SVGGElement, page: PlanPage, levelId: string, vp: Viewport, o: LevelMarkOptions): void {
  for (const r of risersOf(page)) {
    if (r.length < 1) continue; // geht auf gleicher Höhe weiter
    // auf der Ebene der Fortsetzung: Anschluss von unten/oben
    if (r.toLevel.id === levelId) {
      const P = vp.toScreen(r.point);
      riserGlyph(g, P, r.line.color, r.line.id);
      tag(g, P, `↕ von ${r.fromLevel.name} (${formatHeight(r.fromLevel.height)}) · ${fmtLen(r.length)} senkrecht`, r.line.color, "pl-riser-tag");
    }
    // auf der Ebene der fortgesetzten Leitung: Hinweis, wo es weitergeht
    if (r.fromLevel.id === levelId) {
      const P = vp.toScreen(r.point);
      riserGlyph(g, P, r.from.color, r.from.id);
      tag(g, P, `↕ weiter auf ${r.toLevel.name} (${formatHeight(r.toLevel.height)}) · ${fmtLen(r.length)} senkrecht`, r.from.color, "pl-riser-tag");
    }
  }
  const seen = new Set<string>();
  for (const e of o.floors ? page.elements : []) {
    if ((e.type !== "pipe" && e.type !== "duct") || !e.floors || levelOfElement(page, e).id !== levelId || page.layers[e.type === "duct" ? "kanaele" : e.kind === "kondensat" ? "kondensat" : "rohre"]?.visible === false) continue;
    for (const [f, p] of [[e.floors.start, e.points[0]], [e.floors.end, e.points[e.points.length - 1]]] as const) {
      const key = `${Math.round(p.x)}|${Math.round(p.y)}`; if (!f || seen.has(key)) continue; seen.add(key); // Begleitleitungen liegen auf derselben Bahn
      riserGlyph(g, vp.toScreen(p), e.color, e.id);
      tag(g, vp.toScreen(p), `${f.dz > 0 ? "↑" : "↓"} ${o.floors!.name(f.page)} · ${fmtLen(Math.abs(f.dz))} senkrecht`, e.color, "pl-riser-tag");
    }
  }
  if (!o.highlight) return;
  const ends = [...looseEnds(page, levelId), ...(o.floors?.ends ?? [])];
  const dots = ends.map((le) => vp.toScreen(le.point));
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  for (const [i, le] of ends.entries()) {
    const P = dots[i];
    const grp = svgEl("g", { class: "pl-loose-end", "data-loose": `${le.id}|${le.atStart ? "a" : "e"}` });
    grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: 16, class: "pl-loose-pulse", fill: "none", stroke: le.line.color, "stroke-width": 3 }));
    grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: 7, fill: le.line.color, stroke: "#fff", "stroke-width": 2 }));
    // Schild mit Pfeil schräg oben am Ende; am rechten Rand nach links geklappt, damit nichts abgeschnitten wird
    const lv = le.floor ? le.level : levelOfElement(page, le.line);
    const line1 = le.floor ? `Leitung im ${lv.name}` : `Leitung aus ${lv.name}`, line2 = "hier weiterzeichnen";
    const boxW = Math.max(line1.length * 7.4, line2.length * 6.2) + 16, boxH = 36;
    // Lage des Schilds: rechts oben, links oben, rechts unten, links unten – die erste, die im Bild bleibt
    // und weder ein anderes freies Ende noch ein anderes Schild verdeckt
    const hit = (r: { x: number; y: number; w: number; h: number }) =>
      r.x < 4 || r.y < 4 || r.x + r.w > vp.width - 4 || r.y + r.h > vp.height - 4 ||
      dots.some((d, j) => j !== i && d.x > r.x - 18 && d.x < r.x + r.w + 18 && d.y > r.y - 18 && d.y < r.y + r.h + 18) ||
      placed.some((q) => r.x < q.x + q.w + 4 && q.x < r.x + r.w + 4 && r.y < q.y + q.h + 4 && q.y < r.y + r.h + 4);
    const options = [[1, -1], [-1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const A = { x: P.x + sx * 46, y: P.y + sy * 40 };
      const rect = { x: sx > 0 ? A.x : A.x - boxW, y: sy < 0 ? A.y - boxH : A.y, w: boxW, h: boxH };
      return { A, rect };
    });
    const { A, rect } = options.find((o) => !hit(o.rect)) ?? options[0];
    placed.push(rect);
    const L = Math.hypot(P.x - A.x, P.y - A.y), ux = (P.x - A.x) / L, uy = (P.y - A.y) / L;
    const T = { x: P.x - ux * 12, y: P.y - uy * 12 };
    grp.append(svgEl("line", { x1: A.x, y1: A.y, x2: T.x - ux * 6, y2: T.y - uy * 6, stroke: "#e65100", "stroke-width": 2.5 }));
    grp.append(svgEl("polygon", { points: `${T.x},${T.y} ${T.x - ux * 10 - uy * 5},${T.y - uy * 10 + ux * 5} ${T.x - ux * 10 + uy * 5},${T.y - uy * 10 - ux * 5}`, fill: "#e65100" }));
    const bx = rect.x, by = rect.y;
    grp.append(svgEl("rect", { x: bx, y: by, width: boxW, height: boxH, rx: 6, fill: "#fff8f0", stroke: "#e65100", "stroke-width": 1.5, class: "pl-loose-box" }));
    const t1 = svgEl("text", { x: bx + 8, y: by + 15, class: "pl-loose-tag" });
    t1.textContent = line1;
    const t2 = svgEl("text", { x: bx + 8, y: by + 29, class: "pl-loose-sub" });
    t2.textContent = line2;
    grp.append(t1, t2);
    g.append(grp);
  }
}

/** Freie Abgänge von Formteilen (T-Stück, Abzweig …): kleiner Kreis mit „+“ zum Weiterzeichnen. */
export function drawFittingPorts(g: SVGGElement, page: PlanPage, levelId: string, vp: Viewport): void {
  for (const fp of freePorts(page, levelId)) {
    const { fitting, port } = fp;
    const P = vp.toScreen(portMarker(fp, vp.scale)), S = vp.toScreen(port.point);
    if (Math.hypot(P.x - S.x, P.y - S.y) > 9) g.append(svgEl("line", { x1: S.x, y1: S.y, x2: P.x, y2: P.y, stroke: fitting.color, "stroke-width": 1.5, "stroke-dasharray": "2 2" }));
    const grp = svgEl("g", { class: "pl-port", "data-port": `${fitting.id}|${port.index}`, transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)})` });
    grp.append(svgEl("circle", { r: 7.5, fill: "#fff", stroke: fitting.color, "stroke-width": 2 }));
    grp.append(svgEl("path", { d: "M-3.5 0 H3.5 M0 -3.5 V3.5", stroke: fitting.color, "stroke-width": 1.8, "stroke-linecap": "round" }));
    const t = svgEl("title", {});
    t.textContent = "Abgang: antippen und von hier weiterzeichnen";
    grp.append(t);
    g.append(grp);
  }
}
