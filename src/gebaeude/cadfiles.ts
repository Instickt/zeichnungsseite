/**
 * Austausch mit Architektur- und Statikprogrammen: IFC4 (Bauteile in 3D mit Geschossen, Räumen und Öffnungen) und
 * DXF (Grundriss als Linien). Einrichtung geht als einfacher Quader hinein, eigene Bauteile mit ihrer echten Form.
 */
import { defOf, itemName } from "./catalog";
import { swingPolys } from "./clash";
import { axis, dist, faceZ, floorHoles, isStair, itemQuad, itemWorld, level, onWall, openingQuad, outerWalls, roofDrop, roofFaces, roofWorld, stair, subtract, underRoof, wallTop } from "./geo";
import { parseMat } from "./materials";
import { ZONE, above, clearHeight, elevation, storeyOf, wallLen, type House, type Item, type Wall } from "./model";
import { openingName } from "./openings";
import { WALL_TYPES } from "./wallTypes";
import { footOf } from "./plan2d";
import { unpackTriangles } from "../ownPartMesh";
import type { Point } from "../viewport";

type P3 = [number, number, number];
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
/** gleichbleibende Kennung: Ein zweiter Export ergibt dieselben Bauteile, damit andere Programme sie wiedererkennen */
export function guid(text: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9, out = "";
  for (let i = 0; i < 22; i++) {
    for (const c of `${i}${text}`) { a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0; b = (Math.imul(b, 31) + c.charCodeAt(0) + (a >>> 7)) >>> 0; }
    out += B64[i ? (a ^ b) & 63 : (a ^ b) & 3];
  }
  return out;
}
export function ifcText(s: string): string {
  let out = "", wide = "";
  const flush = () => { if (wide) out += `\\X2\\${wide}\\X0\\`; wide = ""; };
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 126 || c < 32) wide += c.toString(16).toUpperCase().padStart(4, "0"); else { flush(); out += s[i] === "'" ? "''" : s[i] === "\\" ? "\\\\" : s[i]; } }
  flush(); return `'${out}'`;
}
const r = (v: number): string => { const t = String(Math.round(v * 1000) / 1000); return /[.e]/.test(t) ? t : `${t}.`; };

/** Wandkante für den Austausch: an Ecken bis zur Außenkante verlängert, damit kein Loch bleibt */
export function wallShape(h: House, w: Wall, outer: boolean): { s0: number; s1: number; top: [number, number][] } {
  const u = axis(w).u, ext = (p: Point) => { let e = 0; for (const q of h.walls) if (q !== w && q.storey === w.storey && q.type !== "trenner" && (dist(q.a, p) < 2 || dist(q.b, p) < 2) && Math.abs(axis(q).u.x * u.y - axis(q).u.y * u.x) > 0.05) e = Math.max(e, q.t / 2); return e; };
  const s0 = -ext(w.a), s1 = wallLen(w) + ext(w.b), cap = w.h === undefined && above(h, w.storey) ? clearHeight(h, w.storey) : Infinity;
  const side = [w.t / 2, -w.t / 2].map((o) => wallTop(h, w, outer, onWall(w, s0, o), onWall(w, s1, o), underRoof(h, w.storey)));
  // die niedrigere Seite zählt, sonst sticht die Wand durch die Dachhaut
  const low = Math.min(...side[0].map((p) => p[1])) <= Math.min(...side[1].map((p) => p[1])) ? side[0] : side[1];
  return { s0, s1, top: low.map(([s, z]) => [s + s0, Math.min(z, cap)]) };
}

export function toIfc(h: House, now = new Date()): string {
  const L: string[] = []; let n = 0;
  const e = (t: string): string => { L.push(`#${++n}=${t};`); return `#${n}`; }, set = (a: string[]) => `(${a.join(",")})`;
  const pt = (...v: number[]) => e(`IFCCARTESIANPOINT((${v.map(r).join(",")}))`), dirs = new Map<string, string>(), dir = (...v: number[]) => { const k = v.map((x) => { const t = String(Math.round(x * 1e9) / 1e9); return /[.]/.test(t) && !/e/.test(t) ? t : /e/.test(t) ? "0." : `${t}.`; }).join(","); let d = dirs.get(k); if (!d) { d = e(`IFCDIRECTION((${k}))`); dirs.set(k, d); } return d; };
  const Z = dir(0, 0, 1), X = dir(1, 0, 0), O = pt(0, 0, 0), world = e(`IFCAXIS2PLACEMENT3D(${O},${Z},${X})`), nr = (h.north * Math.PI) / 180;
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-2,${world},${dir(Math.sin(nr), Math.cos(nr))})`), body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const units = e(`IFCUNITASSIGNMENT(${set([e("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)"), e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)"), e("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)"), e("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)")])})`);
  const id = (x: string) => `'${guid(`${h.id}/${x}`)}'`, name = h.meta.name || "Gebäude";
  const project = e(`IFCPROJECT(${id("projekt")},$,${ifcText(name)},${h.meta.note ? ifcText(h.meta.note) : "$"},$,$,$,${set([ctx])},${units})`);
  const place = (rel: string, p: P3, u: Point = { x: 1, y: 0 }) => e(`IFCLOCALPLACEMENT(${rel},${e(`IFCAXIS2PLACEMENT3D(${pt(...p)},${Z},${dir(u.x, u.y, 0)})`)})`);
  const styles = new Map<string, string>();
  const paint = (solid: string, color: string, clear = 0): string => {
    const k = `${color}${clear}`; let s = styles.get(k);
    if (!s) { const c = [1, 3, 5].map((i) => r(parseInt(color.slice(i, i + 2), 16) / 255)).join(","); s = e(`IFCSURFACESTYLE($,.BOTH.,(${e(`IFCSURFACESTYLERENDERING(${e(`IFCCOLOURRGB($,${c})`)},${r(clear)},$,$,$,$,$,$,.NOTDEFINED.)`)}))`); styles.set(k, s); }
    e(`IFCSTYLEDITEM(${solid},(${s}),$)`); return solid;
  };
  const line = (P: number[][]) => { const q = P.map((p) => pt(...p)); return e(`IFCPOLYLINE(${set([...q, q[0]])})`); };
  const profile = (P: Point[], holes: Point[][] = []) => { const o = line(P.map((p) => [p.x, p.y])); return holes.length ? e(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${o},${set(holes.map((H) => line(H.map((p) => [p.x, p.y]))))})`) : e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${o})`); };
  const up = (P: Point[], z: number, d: number, holes: Point[][] = []) => e(`IFCEXTRUDEDAREASOLID(${profile(P, holes)},${e(`IFCAXIS2PLACEMENT3D(${pt(0, 0, z)},${Z},${X})`)},${Z},${r(d)})`);
  const box = (x0: number, x1: number, y0: number, y1: number, z: number, d: number) => up([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], z, d);
  const faces = (V: P3[], T: number[][]) => e(`IFCTRIANGULATEDFACESET(${e(`IFCCARTESIANPOINTLIST3D((${V.map((v) => `(${v.map(r).join(",")})`).join(",")}))`)},$,.T.,(${T.map((t) => `(${t.map((i) => i + 1).join(",")})`).join(",")}),$)`);
  const shape = (S: string[], kind = "SweptSolid") => e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','${kind}',${set(S)})`)}))`);
  const joinTo = (whole: string, parts: string[], k: string) => { if (parts.length) e(`IFCRELAGGREGATES(${id(`agg-${k}`)},$,$,$,${whole},${set(parts)})`); };
  const color = (m: string) => parseMat(m).color;

  const p0 = place("$", [0, 0, 0]), site = e(`IFCSITE(${id("grundstueck")},$,${ifcText("Grundstück")},$,$,${p0},$,$,.ELEMENT.,(${Math.trunc(h.lat)},${Math.trunc((h.lat % 1) * 60)},0),$,$,$,$)`), pb = place(p0, [0, 0, 0]);
  const building = e(`IFCBUILDING(${id("haus")},$,${ifcText(name)},$,$,${pb},$,$,.ELEMENT.,$,$,${h.meta.address ? e(`IFCPOSTALADDRESS($,$,$,$,(${ifcText(h.meta.address)}),$,$,$,$,$)`) : "$"})`);
  joinTo(project, [site], "projekt"); joinTo(site, [building], "grundstueck"); const floors: string[] = [], byType = new Map<string, string[]>();

  for (const s of h.storeys) {
    const ps = place(pb, [0, 0, elevation(h, s.id)]), st = e(`IFCBUILDINGSTOREY(${id(s.id)},$,${ifcText(s.name)},$,$,${ps},$,$,.ELEMENT.,${r(elevation(h, s.id))})`), inside: string[] = [], spaces: string[] = [], lv = level(h, s.id), outer = outerWalls(lv); floors.push(st);
    for (const w of lv.walls) {
      if (w.type === "trenner") continue;
      const { u } = axis(w), pw = place(ps, [w.a.x, w.a.y, 0], u), { s0, s1, top } = wallShape(h, w, outer.has(w.id)), P = [{ x: s0, y: 0 }, { x: s1, y: 0 }, ...[...top].reverse().map(([x, z]) => ({ x, y: z }))];
      const solid = e(`IFCEXTRUDEDAREASOLID(${profile(P)},${e(`IFCAXIS2PLACEMENT3D(${pt(0, w.t / 2, 0)},${dir(0, -1, 0)},${X})`)},${Z},${r(w.t)})`);
      const wall = e(`IFCWALL(${id(w.id)},$,${ifcText(WALL_TYPES[w.type]?.name ?? "Wand")},$,$,${pw},${shape([paint(solid, color(outer.has(w.id) ? h.ext : h.int))])},$,.STANDARD.)`); inside.push(wall); byType.set(w.type, [...(byType.get(w.type) ?? []), wall]);
      for (const o of h.openings) {
        if (o.wall !== w.id) continue;
        const po = place(pw, [o.s, 0, o.sill]), hole = e(`IFCOPENINGELEMENT(${id(`loch-${o.id}`)},$,${ifcText(openingName(o))},$,$,${po},${shape([box(-o.w / 2, o.w / 2, -w.t / 2 - 50, w.t / 2 + 50, 0, o.h)])},$,.OPENING.)`); e(`IFCRELVOIDSELEMENT(${id(`rv-${o.id}`)},$,$,$,${wall},${hole})`);
        if (o.kind === "durchgang") continue;
        const win = o.kind === "fenster", solidO = paint(box(-o.w / 2, o.w / 2, -35, 35, 0, o.h), win ? "#a9cfe0" : o.color ?? "#f4f4f1", win ? 0.6 : 0), base = `${id(o.id)},$,${ifcText(openingName(o))},$,$,${place(po, [0, 0, 0])},${shape([solidO])},$,${r(o.h)},${r(o.w)}`;
        const fill = e(win ? `IFCWINDOW(${base},.WINDOW.,$,$)` : `IFCDOOR(${base},${o.kind === "tor" ? ".GATE." : ".DOOR."},$,$)`); inside.push(fill); e(`IFCRELFILLSELEMENT(${id(`rf-${o.id}`)},$,$,$,${hole},${fill})`);
      }
    }
    if (s.slab > 0) lv.outline.flatMap((P) => subtract(P, floorHoles(h, s.id))).forEach((g, i) => inside.push(e(`IFCSLAB(${id(`decke-${s.id}-${i}`)},$,${ifcText(s === h.storeys[0] ? "Bodenplatte" : "Decke")},$,$,${ps},${shape([paint(up(g[0], -s.slab, s.slab, g.slice(1)), "#c9c8c3")])},$,${s === h.storeys[0] ? ".BASESLAB." : ".FLOOR."})`)));
    for (const q of lv.rooms) {
      const H = clearHeight(h, s.id), sp = e(`IFCSPACE(${id(`${s.id}-${q.key}`)},$,${ifcText(q.name)},$,$,${ps},${shape([paint(up(q.pts, 0, H, q.holes), "#cfe3ea", 0.85)])},${ifcText(q.name)},.ELEMENT.,.INTERNAL.,$)`); spaces.push(sp);
      const Q = e(`IFCELEMENTQUANTITY(${id(`menge-${s.id}-${q.key}`)},$,'Qto_SpaceBaseQuantities',$,$,(${e(`IFCQUANTITYAREA('NetFloorArea',$,$,${r(q.area)},$)`)},${e(`IFCQUANTITYLENGTH('NetPerimeter',$,$,${r(q.perimeter)},$)`)},${e(`IFCQUANTITYLENGTH('Height',$,$,${r(H)},$)`)}))`); e(`IFCRELDEFINESBYPROPERTIES(${id(`rp-${s.id}-${q.key}`)},$,$,$,(${sp}),${Q})`);
    }
    for (const f of h.roofs) if (f.storey === s.id) {
      const S = roofFaces(f).filter((x) => x.pts.length > 2).map((x) => {
        const k = x.pts.length, d = roofDrop(f, x), W = x.pts.map((p) => ({ q: roofWorld(f, p), z: faceZ(x, p) })), V: P3[] = [...W.map(({ q, z }): P3 => [q.x, q.y, z]), ...W.map(({ q, z }): P3 => [q.x, q.y, z - d])], T: number[][] = [];
        for (let i = 1; i < k - 1; i++) T.push([0, i, i + 1], [k, k + i + 1, k + i]);
        for (let i = 0; i < k; i++) { const j = (i + 1) % k; T.push([i, k + i, k + j], [i, k + j, j]); }
        return paint(faces(V, T), color(f.mat));
      });
      if (S.length) inside.push(e(`IFCROOF(${id(f.id)},$,'Dach',$,$,${ps},${shape(S, "Tessellation")},$,.${{ sattel: "GABLE_ROOF", walm: "HIP_ROOF", krueppel: "HIPPED_GABLE_ROOF", zelt: "PAVILION_ROOF", pult: "SHED_ROOF", mansarde: "MANSARD_ROOF", flach: "FLAT_ROOF" }[f.kind]}.)`));
    }
    for (const it of h.items) if (it.storey === s.id) { const x = item(it, ps); if (x) inside.push(x); }
    for (const z of h.zones) if (z.storey === s.id && z.type !== "grundstueck") {
      const Zn = ZONE[z.type], S = Zn.line ? z.pts.slice(1).map((b, i) => { const a = z.pts[i], l = dist(a, b) || 1, t = z.type === "hecke" ? 300 : 30, q = { x: (-(b.y - a.y) / l) * t, y: ((b.x - a.x) / l) * t }; return up([{ x: a.x - q.x, y: a.y - q.y }, { x: b.x - q.x, y: b.y - q.y }, { x: b.x + q.x, y: b.y + q.y }, { x: a.x + q.x, y: a.y + q.y }], z.z, z.h); }) : [up(z.pts, z.type === "pool" ? z.z - z.h : z.z, z.h)];
      inside.push(e(`IFCBUILDINGELEMENTPROXY(${id(z.id)},$,${ifcText(z.name || Zn.name)},$,$,${ps},${shape(S.map((q) => paint(q, z.type === "pool" ? "#4aa9c6" : color(z.mat))))},$,$)`));
    }
    joinTo(st, spaces, `raeume-${s.id}`); if (inside.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${id(`in-${s.id}`)},$,$,$,${set(inside)},${st})`);
  }
  joinTo(building, floors, "haus");
  for (const [t, W] of byType) { const T = WALL_TYPES[t]; if (!T?.layers.length) continue; const l = T.layers.map((x) => e(`IFCMATERIALLAYER(${e(`IFCMATERIAL(${ifcText(x.name)},$,$)`)},${r(x.t)},$,$,$,$,$)`)); e(`IFCRELASSOCIATESMATERIAL(${id(`mat-${t}`)},$,$,$,${set(W)},${e(`IFCMATERIALLAYERSET(${set(l)},${ifcText(T.name)},$)`)})`); }

  function item(it: Item, ps: string): string | null {
    const d = defOf(h, it.def); if (d.person) return null; const a = (it.rot * Math.PI) / 180, p = place(ps, [it.x, it.y, it.z], { x: Math.cos(a), y: Math.sin(a) }), c = /^#[0-9a-f]{6}$/i.test(it.c?.[0] || d.c[0] || "") ? it.c?.[0] || d.c[0] : "#b8b8b4", base = `${id(it.id)},$,${ifcText(itemName(h, it))},$,$,${p}`;
    if (isStair(it.def)) { const S = stair(it); return e(`IFCSTAIR(${base},${shape(S.treads.map((t) => paint(up(t.pts, t.z - S.rise, S.rise), c)))},$,.NOTDEFINED.)`); }
    const own = h.parts.find((x) => `part:${x.id}` === it.def); let S = "", kind = "SweptSolid";
    if (own) { const v = unpackTriangles(own.tri), at = new Map<string, number>(), V: P3[] = [], T: number[][] = []; for (let i = 0; i + 8 < v.length; i += 9) { const t = [0, 3, 6].map((k) => { const q: P3 = [(v[i + k] * it.w) / own.w, (v[i + k + 1] * it.d) / own.d, (v[i + k + 2] * it.h) / own.h], key = q.map((x) => Math.round(x * 100)).join(); let j = at.get(key); if (j === undefined) { j = V.push(q) - 1; at.set(key, j); } return j; }); if (new Set(t).size === 3) T.push(t); } if (T.length) { S = faces(V, T); kind = "Tessellation"; } }
    S ||= box(-it.w / 2, it.w / 2, -it.d / 2, it.d / 2, 0, it.h); const sh = shape([paint(S, c)], kind);
    return own || d.dev || d.edev || d.cat === "eigene" ? e(`IFCBUILDINGELEMENTPROXY(${base},${sh},$,$)`) : e(`IFCFURNITURE(${base},${sh},$,$)`);
  }
  const file = ifcText(`${name}.ifc`);
  return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", `FILE_NAME(${file},'${now.toISOString().slice(0, 19)}',(${ifcText(h.meta.author)}),(''),'bkbCAD X','bkbCAD X','');`, "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;", ...L, "ENDSEC;", "END-ISO-10303-21;", ""].join("\r\n");
}

/* ---------- DXF ---------- */
const dxfText = (s: string): string => [...s.replace(/[\r\n]+/g, " ")].map((c) => (c.charCodeAt(0) > 126 ? `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}` : c)).join("");
const layerName = (s: string): string => s.replace(/ä/gi, "AE").replace(/ö/gi, "OE").replace(/ü/gi, "UE").replace(/ß/g, "SS").replace(/[^A-Za-z0-9_-]+/g, "_").toUpperCase().slice(0, 20) || "GESCHOSS";
const LAYERS: [string, number][] = [["WAND", 7], ["OEFFNUNG", 5], ["ANSCHLAG", 8], ["RAUM", 3], ["TREPPE", 6], ["EINRICHTUNG", 9], ["AUSSEN", 94], ["DACH", 1], ["MASS", 2], ["LEITUNG", 4]];
/** Grundrisse aller Geschosse an derselben Stelle, je Geschoss eigene Ebenen; Einheit Millimeter */
export function toDxf(h: House): string {
  const o: (string | number)[] = [], p = (...v: (string | number)[]) => { o.push(...v); }, ns = new Map<string, string>(); for (const s of h.storeys) { const b = layerName(s.name); let k = b, i = 2; while ([...ns.values()].includes(k)) k = `${b}_${i++}`; ns.set(s.id, k); }
  const f = (v: number) => String(Math.round(v * 1000) / 1000), poly = (P: Point[], l: string, shut = true) => { if (P.length < 2) return; p(0, "POLYLINE", 8, l, 66, 1, 70, shut ? 1 : 0, 10, 0, 20, 0, 30, 0); for (const q of P) p(0, "VERTEX", 8, l, 10, f(q.x), 20, f(q.y), 30, 0); p(0, "SEQEND", 8, l); };
  const text = (q: Point, t: string, l: string, size = 200) => p(0, "TEXT", 8, l, 10, f(q.x), 20, f(q.y), 30, 0, 40, size, 1, dxfText(t), 72, 1, 11, f(q.x), 21, f(q.y), 31, 0);
  p(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 0, "ENDSEC", 0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LTYPE", 70, 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "", 72, 65, 73, 0, 40, 0, 0, "ENDTAB", 0, "TABLE", 2, "LAYER", 70, ns.size * LAYERS.length);
  for (const k of ns.values()) for (const [l, c] of LAYERS) p(0, "LAYER", 2, `${k}_${l}`, 70, 0, 62, c, 6, "CONTINUOUS"); p(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  for (const s of h.storeys) {
    const k = ns.get(s.id)!, lv = level(h, s.id), W = new Map(lv.walls.map((w) => [w.id, w])), O = h.openings.filter((x) => W.has(x.wall)), quads = O.map((x) => openingQuad(W.get(x.wall)!, x, 1));
    // Mauerwerk mit ausgesparten Öffnungen, so wie es im Plan steht
    for (const g of lv.solid) { const near = quads; for (const piece of subtract(g[0], [...g.slice(1), ...near])) for (const ring of piece) poly(ring, `${k}_WAND`); }
    for (const x of O) { const w = W.get(x.wall)!; poly(openingQuad(w, x), `${k}_OEFFNUNG`); if (x.kind === "fenster") poly([onWall(w, x.s - x.w / 2), onWall(w, x.s + x.w / 2)], `${k}_OEFFNUNG`, false); if (x.kind === "tuer") for (const q of swingPolys(w, x)) poly(q, `${k}_ANSCHLAG`); }
    for (const q of lv.rooms) { text({ x: q.center.x, y: q.center.y + 60 }, q.name, `${k}_RAUM`); text({ x: q.center.x, y: q.center.y - 240 }, `${q.area.toFixed(2).replace(".", ",")} m\u00B2`, `${k}_RAUM`, 160); }
    for (const it of h.items) if (it.storey === s.id && !defOf(h, it.def).person) { if (isStair(it.def)) { for (const t of stair(it).treads) poly(t.pts.map((q) => itemWorld(it, q)), `${k}_TREPPE`); continue; } const F = footOf(h, it).map((x) => ("pts" in x ? x.pts.map(([a, b]): Point => ({ x: a, y: b })) : Array.from({ length: 20 }, (_, i) => ({ x: x.x + Math.cos((i * Math.PI) / 10) * x.a, y: x.y + Math.sin((i * Math.PI) / 10) * x.b })))).filter((x) => x.length > 2); if (F.length && F.length < 60) for (const x of F) poly(x.map((q) => itemWorld(it, q)), `${k}_EINRICHTUNG`); else poly(itemQuad(it), `${k}_EINRICHTUNG`); }
    for (const z of h.zones) if (z.storey === s.id) poly(z.pts, `${k}_AUSSEN`, !ZONE[z.type].line);
    for (const x of h.roofs) if (x.storey === s.id) for (const q of roofFaces(x)) poly(q.pts.map((v) => roofWorld(x, v)), `${k}_DACH`);
    for (const d of h.dims) if (d.storey === s.id) { const l = dist(d.a, d.b) || 1, q = { x: (-(d.b.y - d.a.y) / l) * d.off, y: ((d.b.x - d.a.x) / l) * d.off }, a = { x: d.a.x + q.x, y: d.a.y + q.y }, b = { x: d.b.x + q.x, y: d.b.y + q.y }; poly([d.a, a, b, d.b], `${k}_MASS`, false); text({ x: (a.x + b.x) / 2 + 40, y: (a.y + b.y) / 2 + 40 }, (l / 1000).toFixed(3).replace(".", ","), `${k}_MASS`, 120); }
    for (const t of h.labels) if (t.storey === s.id) text(t.at, t.text, `${k}_RAUM`, 180);
    const z0 = elevation(h, s.id), z1 = z0 + storeyOf(h, s.id).h; for (const l of h.lines) if (l.pts.some((q) => q[2] >= z0 && q[2] < z1)) poly(l.pts.map(([x, y]) => ({ x, y })), `${k}_LEITUNG`, false);
  }
  p(0, "ENDSEC", 0, "EOF"); return `${o.join("\r\n")}\r\n`;
}
