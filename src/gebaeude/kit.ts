/** Baukasten für die Gegenstände: Jeder Gegenstand besteht aus einfachen Körpern. Daraus entstehen 3D-Körper und Symbol im Grundriss. */
import type { DeviceKind } from "../plan/model";

/** Oberfläche: matt, glänzend, Metall, Glas, leuchtend, Laub, Stoff, oder die gewählte Muster-Oberfläche */
export type Cls = "matt" | "glanz" | "metall" | "glas" | "licht" | "blatt" | "stoff" | "muster";
interface Base { c: string; m: Cls; x: number; y: number; z: number; /** Drehungen in Grad um die eigene Mitte */ rx?: number; ry?: number; rz?: number; /** im Grundriss weglassen */ hide?: boolean }
export type Op = Base & (
  | { t: "box"; w: number; d: number; h: number; r: number }
  | { t: "cyl"; r1: number; r2: number; h: number; axis: "x" | "y" | "z" }
  | { t: "ball"; a: number; b: number; h: number; rough?: boolean }
  | { t: "lathe"; pts: [number, number][] }
  | { t: "poly"; pts: [number, number][]; h: number }
  | { t: "side"; pts: [number, number][]; w: number; taper?: number; bevel?: number }
  | { t: "ring"; r: number; k: number; axis: "x" | "y" | "z" }
  | { t: "tube"; pts: [number, number, number][]; r: number }
  | { t: "device"; kind: DeviceKind; w: number; d: number }
);
export class Kit {
  ops: Op[] = [];
  constructor(readonly colors: string[]) {}
  /** „1“ bis „4“ = Farbe des Gegenstands, sonst fester Farbwert */
  private col(c: string): string { return c.length === 1 ? this.colors[Number(c) - 1] || "#cccccc" : c; }
  private add(o: Op, e?: Partial<Base>): this { this.ops.push({ ...o, c: this.col(o.c), ...e }); return this; }
  /** Kasten: Mitte x/y, Unterkante z */
  box(c: string, x: number, y: number, z: number, w: number, d: number, h: number, r = 0, m: Cls = "matt", e?: Partial<Base>): this { return w > 0 && d > 0 && h > 0 ? this.add({ t: "box", c, m, x, y, z, w, d, h, r }, e) : this; }
  /** Walze oder Kegel; bei Achse x/y ist z die Mitte */
  cyl(c: string, x: number, y: number, z: number, r: number, h: number, m: Cls = "matt", r2 = r, axis: "x" | "y" | "z" = "z", e?: Partial<Base>): this { return this.add({ t: "cyl", c, m, x, y, z, r1: r, r2, h, axis }, e); }
  ball(c: string, x: number, y: number, z: number, a: number, b = a, h = a, m: Cls = "matt", rough = false): this { return this.add({ t: "ball", c, m, x, y, z, a, b, h, ...(rough ? { rough } : {}) }); }
  lathe(c: string, x: number, y: number, z: number, pts: [number, number][], m: Cls = "matt"): this { return this.add({ t: "lathe", c, m, x, y, z, pts }); }
  poly(c: string, z: number, h: number, pts: [number, number][], m: Cls = "matt", x = 0, y = 0): this { return this.add({ t: "poly", c, m, x, y, z, pts, h }); }
  /** Umriss in der Seitenansicht (y, z), über die Breite gezogen */
  /** `taper`: so viel schmaler ist es oben (0 bis 1), `bevel`: Kante abrunden */
  side(c: string, x: number, w: number, pts: [number, number][], m: Cls = "matt", o: { taper?: number; bevel?: number } = {}): this { return this.add({ t: "side", c, m, x, y: 0, z: 0, pts, w, ...o }); }
  ring(c: string, x: number, y: number, z: number, r: number, k: number, axis: "x" | "y" | "z" = "z", m: Cls = "metall"): this { return this.add({ t: "ring", c, m, x, y, z, r, k, axis }); }
  tube(c: string, r: number, pts: [number, number, number][], m: Cls = "metall"): this { return this.add({ t: "tube", c, m, x: 0, y: 0, z: 0, pts, r }); }
  device(kind: DeviceKind, w: number, d: number, c = ""): this { return this.add({ t: "device", c: c || "#eef1f2", m: "matt", x: 0, y: 0, z: 0, kind, w, d }); }
  /** vier Beine */
  legs(c: string, w: number, d: number, h: number, t: number, inset = 0, m: Cls = "matt"): this { for (const x of [-1, 1]) for (const y of [-1, 1]) this.box(c, x * (w / 2 - t / 2 - inset), y * (d / 2 - t / 2 - inset), 0, t, t, h, 0, m); return this; }
}

/** Umrisse für den Grundriss, von unten nach oben */
export type Foot = { c: string; z: number; m: Cls } & ({ k: "poly"; pts: [number, number][] } | { k: "oval"; x: number; y: number; a: number; b: number });
export function footprint(ops: Op[], min: number): Foot[] {
  const out: Foot[] = [];
  const rect = (o: Op, w: number, d: number, top: number) => {
    const a = ((o.rz ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), P = ([[-w, -d], [w, -d], [w, d], [-w, d]] as const).map(([x, y]): [number, number] => [o.x + (x * c - y * s) / 2, o.y + (x * s + y * c) / 2]);
    out.push({ k: "poly", pts: P, c: o.c, z: top, m: o.m });
  };
  for (const o of ops) {
    if (o.hide) continue;
    switch (o.t) {
      case "box": if (Math.max(o.w, o.d) >= min && Math.min(o.w, o.d) >= min / 5) { const t = Math.cos(((o.rx ?? 0) * Math.PI) / 180), u = Math.sin((Math.abs(o.rx ?? 0) * Math.PI) / 180); rect(o, o.w, o.d * t + o.h * u, o.z + o.h); } break;
      case "device": rect(o, o.w, o.d, 1000); break;
      case "cyl": if (o.axis === "z") { const r = Math.max(o.r1, o.r2); if (r * 2 >= min) out.push({ k: "oval", x: o.x, y: o.y, a: r, b: r, c: o.c, z: o.z + o.h, m: o.m }); } else if (o.h >= min) { const r = Math.max(o.r1, o.r2) * 2; if (o.axis === "x") rect(o, o.h, r, o.z + r / 2); else rect(o, r, o.h, o.z + r / 2); } break;
      case "ball": if (Math.min(o.a, o.b) * 2 >= min) out.push({ k: "oval", x: o.x, y: o.y, a: o.a, b: o.b, c: o.c, z: o.z + o.h, m: o.m }); break;
      case "lathe": { const r = Math.max(...o.pts.map((p) => p[0])); if (r * 2 >= min) out.push({ k: "oval", x: o.x, y: o.y, a: r, b: r, c: o.c, z: o.z + Math.max(...o.pts.map((p) => p[1])), m: o.m }); break; }
      case "poly": out.push({ k: "poly", pts: o.pts.map(([x, y]) => [x + o.x, y + o.y]), c: o.c, z: o.z + o.h, m: o.m }); break;
      case "side": { const Y = o.pts.map((p) => p[0]), a = Math.min(...Y), b = Math.max(...Y); if (Math.max(o.w, b - a) >= min && Math.min(o.w, b - a) >= min / 5) out.push({ k: "poly", pts: [[o.x - o.w / 2, a], [o.x + o.w / 2, a], [o.x + o.w / 2, b], [o.x - o.w / 2, b]], c: o.c, z: Math.max(...o.pts.map((p) => p[1])), m: o.m }); break; }
      case "ring": if (o.axis === "z" && o.r * 2 >= min) out.push({ k: "oval", x: o.x, y: o.y, a: o.r, b: o.r, c: o.c, z: o.z, m: "glas" }); break;
      case "tube": break;
    }
  }
  return out.sort((a, b) => a.z - b.z);
}
/** Hüllkörper der einzelnen Teile (Grundriss und Höhe), damit ein Tisch unter dem Schirm keine Kollision ist */
export interface Solid { q: [number, number][]; z0: number; z1: number }
export function solidsOf(ops: Op[]): Solid[] {
  const out: Solid[] = [], rect = (o: Op, w: number, d: number, z0: number, z1: number) => { const a = ((o.rz ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); out.push({ q: ([[-w, -d], [w, -d], [w, d], [-w, d]] as const).map(([x, y]): [number, number] => [o.x + (x * c - y * s) / 2, o.y + (x * s + y * c) / 2]), z0, z1 }); }, oval = (o: Op, a: number, b: number, z0: number, z1: number) => { out.push({ q: Array.from({ length: 8 }, (_, i): [number, number] => [o.x + Math.cos((i * Math.PI) / 4) * a, o.y + Math.sin((i * Math.PI) / 4) * b]), z0, z1 }); };
  for (const o of ops) switch (o.t) {
    case "box": { const t = Math.abs(((o.rx ?? 0) * Math.PI) / 180), d = o.d * Math.cos(t) + o.h * Math.sin(t), h = o.h * Math.cos(t) + o.d * Math.sin(t), m = o.z + o.h / 2; rect(o, o.w, d, m - h / 2, m + h / 2); break; }
    case "device": rect(o, o.w, o.d, o.z, o.z + 1000); break;
    case "cyl": { const r = Math.max(o.r1, o.r2); if (o.axis === "z") oval(o, r, r, o.z, o.z + o.h); else if (o.axis === "x") rect(o, o.h, r * 2, o.z - r, o.z + r); else rect(o, r * 2, o.h, o.z - r, o.z + r); break; }
    case "ball": oval(o, o.a, o.b, o.z - o.h, o.z + o.h); break;
    case "lathe": { const r = Math.max(...o.pts.map((p) => p[0])), Z = o.pts.map((p) => p[1]); oval(o, r, r, o.z + Math.min(...Z), o.z + Math.max(...Z)); break; }
    case "poly": { const X = o.pts.map((p) => p[0]), Y = o.pts.map((p) => p[1]), x0 = Math.min(...X) + o.x, x1 = Math.max(...X) + o.x, y0 = Math.min(...Y) + o.y, y1 = Math.max(...Y) + o.y; out.push({ q: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0: o.z, z1: o.z + o.h }); break; }
    case "side": { const Y = o.pts.map((p) => p[0]), Z = o.pts.map((p) => p[1]), a = Math.min(...Y), b = Math.max(...Y); out.push({ q: [[o.x - o.w / 2, a], [o.x + o.w / 2, a], [o.x + o.w / 2, b], [o.x - o.w / 2, b]], z0: Math.min(...Z), z1: Math.max(...Z) }); break; }
    case "ring": case "tube": break;
  }
  return out;
}
