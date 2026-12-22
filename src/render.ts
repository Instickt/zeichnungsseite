/** Zeichnet das Projekt (Skizze, Konturen, Bohrungen, Auswahl) auf die Zeichenfläche. */
import { drawDims2d, isRect, selectedDims } from "./dims2d";
import { arcRuns, circleOf, flatPoints, isArcEdge } from "./arcs";
import { svgEl, type DrawingCanvas } from "./canvas";
import type { Editor } from "./editor";
import { edgeLength, threadNominal } from "./measure";
import { edgeCount, edgeEnds, slotLength, type Slot } from "./model";
import { slotDir, slotName, slotOutline } from "./slot";
import { notchInnerMid, notchRect, partBox, rectPts, stepInnerLine, stepRect } from "./notch";
import { outerContour } from "./measure";
import { signedArea } from "./geometry";
import { cornerAt, outline, touchesArc } from "./corners";
import type { Point } from "./viewport";
import { isVertical, sectionLetter, symmetryMarks, viewDir } from "./refline";
import { REFLINE_LABEL } from "./model";
import { handleIndices, itemPoints } from "./tools";
import { sectionEnds } from "./refline";
import { discSection, discTopView, sectionOffset } from "./disc";
import { placedGrooves, placedKeyways } from "./shaftCuts";
import { coneLength, crossEdges, placeSegments, shaftOutline, threadSpan } from "./shaft";

export function renderProject(canvas: DrawingCanvas, editor: Editor, fmt: (mm: number) => string): void {
  const g = canvas.contentLayer;
  g.replaceChildren();
  const vp = canvas.viewport;
  const sp = (p: Point) => vp.toScreen(p);
  const ptsAttr = (pts: Point[]) => pts.map((p) => { const s = sp(p); return `${s.x.toFixed(2)},${s.y.toFixed(2)}`; }).join(" ");
  const sel = editor.selection;
  const isSel = (id: string) => editor.isSelected(id);
  const flags = (it: { id: string; locked?: boolean; group?: string }) => (isSel(it.id) ? " selected" : "") + (it.locked ? " is-locked" : "") + (it.group ? " in-group" : "");

  // 1. Skizze (unterste Ebene, grau)
  const sketchG = svgEl("g", { class: "sketch-layer" });
  for (const st of editor.project.sketch) {
    sketchG.append(svgEl("polyline", { points: ptsAttr(st.points), class: "sketch-stroke" + flags(st), "data-id": st.id }));
  }
  g.append(sketchG);

  // Welle: eigene Darstellung, Platten-Elemente werden ausgeblendet
  if (editor.project.part === "shaft") {
    renderShaft(g, editor, sp, ptsAttr, fmt);
    return;
  }
  if (editor.project.part === "disc") {
    renderDisc(g, editor, sp, ptsAttr, fmt);
    return;
  }
  // 2. Geometrie
  for (const s of editor.project.shapes) {
    const cls = `shape origin-${s.origin}` + flags(s);
    if (s.kind === "contour") {
      const tag = s.closed ? "polygon" : "polyline";
      g.append(svgEl(tag, { points: ptsAttr(outline(s).pts), class: cls + (s.construction ? " construction" : ""), "data-id": s.id }));
      const flat = flatPoints(s), round = circleOf(s), alone = s.id === sel && editor.selected.length === 1;
      const okAll = s.edgeStatus.every((e) => e === "confirmed");
      // offene Züge und Hilfsgeometrie nur beschriften, wenn sie ausgewählt sind
      const labelled = s.origin === "user" && (s.closed && !s.construction ? true : s.id === sel);
      const text = (x: number, y: number, ok: boolean, value: string, anchor = "middle") => {
        const t = svgEl("text", { x, y, class: `dim-label ${ok ? "dim-ok" : "dim-est"}`, "text-anchor": anchor, "dominant-baseline": "middle" });
        t.textContent = (ok ? "" : "≈ ") + value;
        g.append(t);
      };
      if (labelled && (round || s.ellipse) && (!alone || (s.ellipse && Math.abs(s.ellipse.rot % 180) > 1e-9))) {
        const m = sp(round ? round.c : s.ellipse!.center);
        text(m.x, m.y, okAll, round ? `Ø ${fmt(2 * round.r)}` : `Ellipse ${fmt(s.ellipse!.w)} × ${fmt(s.ellipse!.h)}`);
      }
      if (labelled && !round && !s.ellipse) for (const run of arcRuns(s)) {
        // Radius innen neben der Bogenmitte (außen stehen die Maßlinien)
        const m = sp(run.mid), c = sp(run.geo.c), l = Math.hypot(m.x - c.x, m.y - c.y) || 1;
        if (run.geo.r * Math.abs(run.geo.sweep) * vp.scale < 14) continue;
        const ux = (m.x - c.x) / l, uy = (m.y - c.y) / l;
        text(m.x - ux * 12, m.y - uy * 14, run.edges.every((i) => s.edgeStatus[i] === "confirmed"), `R ${fmt(run.geo.r)}`, ux > 0.4 ? "end" : ux < -0.4 ? "start" : "middle");
      }
      if (labelled && !round && !s.ellipse && !(s.id === sel && editor.selected.length === 1 && isRect(s))) {
        // Maßbeschriftung je Kante (beim allein gewählten Rechteck stehen stattdessen Breite/Höhe als Maßlinien), außen neben der Kante
        const orient = !s.closed || signedArea(flat) >= 0 ? -1 : 1; // Welt gegen Uhrzeigersinn -> im Bild (y gespiegelt) im Uhrzeigersinn: außen = links der Laufrichtung
        for (let i = 0; i < edgeCount(s); i++) {
          if (isArcEdge(s, i)) continue;
          const [a, b] = edgeEnds(s, i);
          const A = sp(a), B = sp(b);
          const len = Math.hypot(B.x - A.x, B.y - A.y);
          if (len < 30) continue; // zu kurz zum Beschriften
          // Normale in Bildschirmkoordinaten (y nach unten) nach außen
          const nx = ((B.y - A.y) / len) * orient, ny = (-(B.x - A.x) / len) * orient;
          const vertical = Math.abs(nx) > Math.abs(ny);
          const outside = vertical ? (nx > 0 ? "start" : "end") : "middle";
          const inside = vertical ? (nx > 0 ? "end" : "start") : "middle";
          const mx = (A.x + B.x) / 2 + nx * (vertical ? 8 : 14), my = (A.y + B.y) / 2 + ny * 14;
          const ok = s.edgeStatus[i] === "confirmed";
          const t = svgEl("text", { x: mx, y: vertical ? (A.y + B.y) / 2 : my, class: `dim-label ${ok ? "dim-ok" : "dim-est"}`, "text-anchor": outside, "dominant-baseline": "middle" });
          t.textContent = (ok ? "" : "≈ ") + fmt(edgeLength(s, i));
          g.append(t);
          if (s.id === sel) {
            const n = svgEl("text", { x: (A.x + B.x) / 2 - nx * (vertical ? 8 : 12), y: (A.y + B.y) / 2 - ny * 12, class: "edge-num", "text-anchor": inside, "dominant-baseline": "middle" });
            n.textContent = `K${i + 1}`;
            g.append(n);
          }
        }
      }
      if (s.closed && s.origin === "user" && s.thickness != null && editor.project.part === "plate") {
        // eigene Dicke dieses Teils mittig anschreiben
        const cx = s.points.reduce((a, q) => a + q.x, 0) / s.points.length, cy = s.points.reduce((a, q) => a + q.y, 0) / s.points.length;
        const c = sp({ x: cx, y: cy });
        // etwas unter die Mitte, damit es nicht auf dem Kantenmaß der Platte liegt (das steht oft auf halber Höhe)
        const t = svgEl("text", { x: c.x, y: c.y + 22, class: "dim-label dim-ok contour-thick", "text-anchor": "middle", "dominant-baseline": "middle" });
        t.textContent = `Höhe ${fmt(s.thickness)}`;
        g.append(t);
      }
      if (s.closed && s.origin === "user" && !round && !s.ellipse) {
        // Fasen/Radien: gedachte scharfe Ecke gestrichelt, Beschriftung daneben
        const cx = s.points.reduce((a, q) => a + q.x, 0) / s.points.length, cy = s.points.reduce((a, q) => a + q.y, 0) / s.points.length;
        s.points.forEach((p, i) => {
          const k = cornerAt(s, i);
          if ((!k && s.id !== sel) || touchesArc(s, i)) return;
          const q = sp(p);
          const c0 = sp({ x: cx, y: cy });
          const dx = q.x - c0.x, dy = q.y - c0.y, l = Math.hypot(dx, dy) || 1;
          const lx = q.x + (dx / l) * 16, ly = q.y + (dy / l) * 16;
          const parts: string[] = [];
          if (s.id === sel) parts.push(`E${i + 1}`);
          if (k) parts.push(`${k.type === "chamfer" ? "Fase" : "R"} ${k.size !== null ? fmt(k.size) : "fehlt"}`);
          const t = svgEl("text", { x: lx, y: ly, class: `corner-label ${k && k.size === null ? "dim-est" : "dim-ok"}`, "text-anchor": dx >= 0 ? "start" : "end", "dominant-baseline": "middle" });
          t.textContent = parts.join(" ");
          g.append(t);
        });
      }
      if (s.id === sel && editor.selected.length === 1 && !s.locked) {
        for (const i of handleIndices(s)) {
          const q = sp(s.points[i]);
          g.append(svgEl("circle", { cx: q.x, cy: q.y, r: 6, class: "handle" }));
        }
      }
    } else if (s.kind === "notch") {
      const oc = outerContour(editor.project);
      if (!oc) continue;
      const box = partBox(oc);
      const r = notchRect(box, s);
      g.append(svgEl("polygon", { points: ptsAttr(rectPts(r)), class: cls + " notch", "data-id": s.id }));
      const okW = s.widthStatus === "confirmed", okL = s.lengthStatus === "confirmed";
      const m = sp(notchInnerMid(box, s));
      const t = svgEl("text", { x: m.x + 6, y: m.y - 6, class: `dim-label ${okW && okL ? "dim-ok" : "dim-est"}` });
      t.textContent = `Nut ${okW ? "" : "≈ "}${fmt(s.width)} × ${okL ? "" : "≈ "}${fmt(s.length)}` + (s.depthType === "blind" ? (s.depth !== null ? ` · tief ${fmt(s.depth)}` : " · Tiefe fehlt") : "");
      g.append(t);
    } else if (s.kind === "step") {
      const oc = outerContour(editor.project);
      if (!oc) continue;
      const box = partBox(oc);
      g.append(svgEl("polygon", { points: ptsAttr(rectPts(stepRect(box, s))), class: cls + " plate-step", "data-id": s.id }));
      const [a, b] = stepInnerLine(box, s);
      const A = sp(a), B = sp(b);
      g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "shape" }));
      const ok = s.widthStatus === "confirmed";
      const m = sp({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const t = svgEl("text", { x: m.x + 6, y: m.y - 6, class: `dim-label ${ok && s.depth !== null ? "dim-ok" : "dim-est"}` });
      t.textContent = `Absatz ${ok ? "" : "≈ "}${fmt(s.width)}` + (s.depth !== null ? ` · tief ${fmt(s.depth)}` : " · Tiefe fehlt");
      g.append(t);
    } else if (s.kind === "slot") {
      g.append(svgEl("polygon", { points: ptsAttr(slotOutline(s)), class: cls, "data-id": s.id }));
      const a = sp(s.start), b = sp(s.end);
      const d = slotDir(s);
      const e = (s.width / 2) * vp.scale + 6;
      // Mittellinien: längs durch beide Rundungen und quer durch jeden Mittelpunkt
      g.append(svgEl("path", {
        d: `M${a.x - d.x * e} ${a.y + d.y * e}L${b.x + d.x * e} ${b.y - d.y * e}` +
          `M${a.x - d.y * e} ${a.y - d.x * e}L${a.x + d.y * e} ${a.y + d.x * e}` +
          `M${b.x - d.y * e} ${b.y - d.x * e}L${b.x + d.y * e} ${b.y + d.x * e}`,
        class: "centerline",
      }));
      const okW = s.widthStatus === "confirmed", okL = s.lengthStatus === "confirmed";
      const t = svgEl("text", { x: b.x + e * 0.7 + 4, y: Math.min(a.y, b.y) - e * 0.7 - 4, class: `dim-label ${okW && okL ? "dim-ok" : "dim-est"}` });
      t.textContent = `${slotName(s)} ${okW ? "" : "≈ "}${fmt(s.width)} × ${okL ? "" : "≈ "}${fmt(slotLength(s))}` + (s.depthType === "blind" ? (s.depth !== null ? ` · tief ${fmt(s.depth)}` : " · Tiefe fehlt") : "");
      g.append(t);
    } else {
      const c = sp(s.center);
      const r = (s.diameter / 2) * vp.scale;
      g.append(svgEl("circle", { cx: c.x, cy: c.y, r, class: cls, "data-id": s.id }));
      let outer = r;
      if (s.counterbore?.diameter) {
        const rc = (s.counterbore.diameter / 2) * vp.scale;
        outer = Math.max(outer, rc);
        g.append(svgEl("circle", { cx: c.x, cy: c.y, r: rc, class: cls }));
      }
      const nom = s.thread ? threadNominal(s.thread.designation) : null;
      if (nom !== null && nom > s.diameter) {
        const rn = (nom / 2) * vp.scale;
        outer = Math.max(outer, rn);
        // Dreiviertelkreis (schmal) für den Gewinde-Nenndurchmesser
        const a0 = (100 * Math.PI) / 180, a1 = (370 * Math.PI) / 180;
        g.append(svgEl("path", { d: `M${c.x + rn * Math.cos(a0)} ${c.y - rn * Math.sin(a0)} A${rn} ${rn} 0 1 0 ${c.x + rn * Math.cos(a1)} ${c.y - rn * Math.sin(a1)}`, class: "thread-arc" }));
      }
      const e = outer + 6;
      g.append(svgEl("path", { d: `M${c.x - e} ${c.y}H${c.x + e}M${c.x} ${c.y - e}V${c.y + e}`, class: "centerline" }));
      const ok = s.diameterStatus === "confirmed";
      const t = svgEl("text", { x: c.x + outer * 0.75 + 4, y: c.y - outer * 0.75 - 4, class: `dim-label ${ok ? "dim-ok" : "dim-est"}` });
      const kind = s.thread ? (s.thread.designation || "Gewinde") + " · Kernloch " : "";
      t.textContent = kind + (ok ? "Ø " : "≈ Ø ") + fmt(s.diameter) + (s.depthType === "blind" ? (s.depth !== null ? ` · tief ${fmt(s.depth)}` : " · Tiefe fehlt") : "");
      g.append(t);
    }
  }
  renderRefLines(g, editor, sp, ptsAttr);
  renderBadges(g, editor, sp);
  // allein gewähltes Element: Größe und Abstände vom Nullpunkt, per Doppelklick änderbar
  const dims = selectedDims(editor, 22 / vp.scale);
  if (dims.length) drawDims2d(g, editor, vp, dims, !editor.findItem(editor.selection)?.locked);
}

/** Kennzeichen für fixierte Elemente (Schloss) und Gruppen (Rahmen um die ausgewählte Gruppe). */
function renderBadges(g: SVGGElement, editor: Editor, sp: (p: Point) => Point): void {
  const groupsShown = new Set<string>();
  for (const it of editor.allItems()) {
    if (!it.locked && !(it.group && editor.isSelected(it.id))) continue;
    const pts = itemPoints(editor, it).map(sp);
    if (!pts.length) continue;
    const x1 = Math.max(...pts.map((q) => q.x)), y0 = Math.min(...pts.map((q) => q.y));
    if (it.locked) {
      const x = x1 + 4, y = y0 - 16;
      const b = svgEl("g", { class: "lock-badge", transform: `translate(${x} ${y})` });
      b.append(svgEl("rect", { x: 0, y: 5, width: 10, height: 8, rx: 1 }), svgEl("path", { d: "M2 5V3a3 3 0 0 1 6 0v2" }));
      g.append(b);
    }
    if (it.group && editor.isSelected(it.id) && !groupsShown.has(it.group)) {
      groupsShown.add(it.group);
      const members = editor.allItems().filter((m) => m.group === it.group).flatMap((m) => itemPoints(editor, m)).map(sp);
      const X0 = Math.min(...members.map((q) => q.x)) - 8, X1 = Math.max(...members.map((q) => q.x)) + 8;
      const Y0 = Math.min(...members.map((q) => q.y)) - 8, Y1 = Math.max(...members.map((q) => q.y)) + 8;
      g.append(svgEl("rect", { x: X0, y: Y0, width: X1 - X0, height: Y1 - Y0, class: "group-frame" }));
      const t = svgEl("text", { x: X0 + 2, y: Y0 - 4, class: "group-label" });
      t.textContent = `Gruppe ${editor.groupNumber(it.group)}`;
      g.append(t);
    }
  }
}

function renderShaft(g: SVGGElement, editor: Editor, sp: (p: Point) => Point, ptsAttr: (pts: Point[]) => string, fmt: (mm: number) => string): void {
  const placed = placeSegments(editor.project.shaft);
  if (!placed.length) return;
  const grooves = placedGrooves(editor.project.shaft, placed), keyways = placedKeyways(editor.project.shaft, placed);
  g.append(svgEl("polygon", { points: ptsAttr(shaftOutline(placed, grooves)), class: "shape shaft-outline" }));
  for (const e of crossEdges(placed, grooves)) {
    const a = sp({ x: e.x, y: e.r }), b = sp({ x: e.x, y: -e.r });
    g.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "shape" }));
  }
  // Passfedernut (liegt vorn) und Beschriftung der Einstiche unter der Welle
  for (const k of keyways) {
    const pts = slotOutline({ start: { x: k.x0 + k.w / 2, y: 0 }, end: { x: k.x1 - k.w / 2, y: 0 }, width: k.w } as Slot);
    g.append(svgEl("polygon", { points: ptsAttr(pts), class: "shape shaft-key" }));
    const m = sp({ x: (k.x0 + k.x1) / 2, y: -k.w / 2 });
    const t = svgEl("text", { x: m.x, y: m.y + 16, class: "dim-label dim-ok", "text-anchor": "middle" });
    t.textContent = `Nut ${fmt(k.w)} × ${fmt(k.x1 - k.x0)} · t ${fmt(k.depth)}`;
    g.append(t);
  }
  grooves.forEach((q, i) => {
    const m = sp({ x: (q.x0 + q.x1) / 2, y: -q.r });
    const t = svgEl("text", { x: m.x, y: m.y + 18 + (i % 2) * 14, class: "dim-label dim-ok", "text-anchor": "middle" });
    t.textContent = `Einstich ${fmt(q.x1 - q.x0)} × Ø ${fmt(q.rg * 2)}`;
    g.append(t);
  });
  const L = placed[placed.length - 1].x1;
  const c0 = sp({ x: 0, y: 0 }), c1 = sp({ x: L, y: 0 });
  // Innenbohrungen verdeckt (gestrichelt)
  for (const b of editor.project.shaft.bores ?? []) {
    if (b.diameter === null || (!b.through && b.depth === null)) continue;
    const X = (q: number) => (b.side === "left" ? q : L - q);
    const end = b.through ? L : Math.min(b.depth as number, L);
    const rb = b.diameter / 2;
    let start = 0;
    const seg = (a0: number, y0: number, a1: number, y1: number) => {
      for (const sg of [1, -1]) {
        const A = sp({ x: X(a0), y: y0 * sg }), B = sp({ x: X(a1), y: y1 * sg });
        g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "shaft-bore" }));
      }
    };
    const sk = b.sink;
    if (sk?.type === "flat" && sk.diameter && sk.depth && sk.diameter > b.diameter) { seg(0, sk.diameter / 2, sk.depth, sk.diameter / 2); seg(sk.depth, sk.diameter / 2, sk.depth, rb); start = sk.depth; }
    else if (sk?.type === "cone" && sk.diameter && sk.angle && sk.diameter > b.diameter) { const d = coneLength(sk.diameter, b.diameter, sk.angle); seg(0, sk.diameter / 2, d, rb); start = d; }
    seg(start, rb, end, rb);
    if (!b.through) { const A = sp({ x: X(end), y: rb }), B = sp({ x: X(end), y: -rb }); g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "shaft-bore" })); }
  }
  g.append(svgEl("path", { d: `M${c0.x - 12} ${c0.y}H${c1.x + 12}`, class: "centerline" }));
  for (const s of placed) {
    // Platzhalter (Wert fehlt) gestrichelt hervorheben
    if (s.placeholder) {
      const tl = sp({ x: s.x0, y: s.r }), br = sp({ x: s.x1, y: -s.r });
      g.append(svgEl("rect", { x: tl.x, y: tl.y, width: br.x - tl.x, height: br.y - tl.y, class: "shaft-missing" }));
    }
    const top = sp({ x: (s.x0 + s.x1) / 2, y: s.r });
    const th = s.seg.thread;
    const d = th?.designation.trim() ? th.designation.trim() : s.seg.diameter !== null ? `Ø ${fmt(s.seg.diameter)}` : "Ø fehlt";
    const span = threadSpan(s);
    if (th && span) {
      if (th.minor !== null && th.minor < s.r * 2) {
        for (const y of [th.minor / 2, -th.minor / 2]) {
          const a = sp({ x: span.x0, y }), b = sp({ x: span.x1, y });
          g.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "thread-arc" }));
        }
      }
      if (span.end !== null) {
        const a = sp({ x: span.end, y: s.r }), b = sp({ x: span.end, y: -s.r });
        g.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "shape" }));
      }
    }
    const l = s.seg.length !== null ? fmt(s.seg.length) : "Länge fehlt";
    const t1 = svgEl("text", { x: top.x, y: top.y - 22, class: `dim-label ${s.seg.diameter !== null ? "dim-ok" : "dim-est"}`, "text-anchor": "middle" });
    t1.textContent = `A${s.index + 1}: ${d}`;
    const t2 = svgEl("text", { x: top.x, y: top.y - 8, class: `dim-label ${s.seg.length !== null ? "dim-ok" : "dim-est"}`, "text-anchor": "middle" });
    t2.textContent = l;
    g.append(t1, t2);
  }
}

/** Scheibe: Draufsicht (Mitte 0,0) und rechts daneben der Schnitt A–A. */
function renderDisc(g: SVGGElement, editor: Editor, sp: (p: Point) => Point, ptsAttr: (pts: Point[]) => string, fmt: (mm: number) => string): void {
  const p = editor.project;
  const d = p.disc;
  const label = (q: Point, text: string, ok: boolean, dy = 0) => {
    const s = sp(q);
    const t = svgEl("text", { x: s.x, y: s.y + dy, class: `dim-label ${ok ? "dim-ok" : "dim-est"}`, "text-anchor": "middle" });
    t.textContent = text;
    g.append(t);
  };
  const cls = { thick: "shape", thin: "thread-arc", hidden: "shaft-bore", center: "centerline" } as const;
  if (d.outerDiameter === null) {
    const c = sp({ x: 0, y: 0 }), e = sp({ x: 50, y: 0 });
    g.append(svgEl("circle", { cx: c.x, cy: c.y, r: e.x - c.x, class: "shaft-missing" }));
    label({ x: 0, y: 50 }, "Außendurchmesser fehlt", false, -10);
  }
  for (const sh of discTopView(d)) {
    if (sh.k === "circle") {
      const c = sp(sh.c), e = sp({ x: sh.c.x + sh.r, y: sh.c.y });
      g.append(svgEl("circle", { cx: c.x, cy: c.y, r: Math.abs(e.x - c.x), class: cls[sh.s], fill: "none" }));
    } else g.append(svgEl(sh.closed ? "polygon" : "polyline", { points: ptsAttr(sh.pts), class: cls[sh.s] + (sh.s === "thick" && sh.closed ? " disc-face" : ""), fill: "none" }));
  }
  const R = (d.outerDiameter ?? 100) / 2;
  if (d.outerDiameter !== null) label({ x: 0, y: R }, `Ø ${fmt(d.outerDiameter)}`, true, -10);
  label({ x: 0, y: -R }, "Draufsicht", true, 22);
  const sec = discSection(p);
  const ox = sectionOffset(d, sec);
  if (!sec) {
    label({ x: ox + R, y: 0 }, p.meta.thickness === null ? "Schnitt A–A: Dicke fehlt" : "Schnitt A–A", false);
    return;
  }
  const S = (x: number, z: number): Point => ({ x: ox + sec.xl + x, y: z - sec.t / 2 });
  for (const pg of sec.material) {
    const d0 = pg.map((ring) => "M" + ring.slice(0, -1).map(([x, z]) => { const q = sp(S(x, z)); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join("L") + "Z").join("");
    g.append(svgEl("path", { d: d0, class: "shape disc-section", "fill-rule": "evenodd" }));
  }
  for (const sh of sec.lines) if (sh.k === "poly") g.append(svgEl("polyline", { points: ptsAttr(sh.pts.map((q) => S(q.x, q.y))), class: cls[sh.s], fill: "none" }));
  label({ x: ox + sec.xl, y: sec.t / 2 }, "Schnitt A–A", true, -26);
  label({ x: ox + sec.xl, y: sec.t / 2 }, `Dicke ${fmt(sec.t)}`, true, -10);
}

/** Mittellinien, Symmetrielinien und Schnittverläufe der Platte. */
function renderRefLines(g: SVGGElement, editor: Editor, sp: (p: Point) => Point, ptsAttr: (pts: Point[]) => string): void {
  const p = editor.project;
  for (const l of p.lines ?? []) {
    const sel = (editor.isSelected(l.id) ? " selected" : "") + (l.locked ? " is-locked" : "");
    // Schnittverlauf folgt immer der aktuellen Kontur (automatisch über das ganze Teil verlängert)
    const [ea, eb] = l.type === "section" ? sectionEnds(p, l) : [l.a, l.b];
    const A = sp(ea), B = sp(eb);
    // breite, unsichtbare Trefferfläche zum Antippen
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "refline-hit", "data-id": l.id }));
    if (l.type === "section") {
      g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "refline refline-section" + sel, "data-id": l.id }));
      const L = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
      const v = viewDir(l);
      const vs = { x: v.x, y: -v.y }; // Bildschirm: y nach unten
      const letter = sectionLetter(p, l);
      for (const [E, dir] of [[A, 1], [B, -1]] as const) {
        g.append(svgEl("line", { x1: E.x, y1: E.y, x2: E.x + u.x * dir * 14, y2: E.y + u.y * dir * 14, class: "refline-end" + sel }));
        const tip = { x: E.x + vs.x * 22, y: E.y + vs.y * 22 };
        g.append(svgEl("line", { x1: E.x, y1: E.y, x2: tip.x, y2: tip.y, class: "refline-arrow" + sel }));
        g.append(svgEl("polygon", { points: `${tip.x},${tip.y} ${tip.x - vs.x * 8 + vs.y * 4},${tip.y - vs.y * 8 - vs.x * 4} ${tip.x - vs.x * 8 - vs.y * 4},${tip.y - vs.y * 8 + vs.x * 4}`, class: "refline-head" + sel }));
        const t = svgEl("text", { x: tip.x + vs.x * 12, y: tip.y + vs.y * 12 + 5, class: "refline-letter" + sel, "text-anchor": "middle" });
        t.textContent = letter;
        g.append(t);
      }
      void isVertical;
    } else {
      g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "centerline refline" + sel, "data-id": l.id }));
      if (l.type === "symmetry") {
        for (const [a, b] of symmetryMarks(A, B, 12, 4)) g.append(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "refline-sym" + sel }));
      }
    }
    void ptsAttr; void REFLINE_LABEL;
  }
}

