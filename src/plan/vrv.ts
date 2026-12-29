/**
 * VRV/VRF: ein Hauptstrang, von dem jedes Innengerät mit einem Abzweiger des Herstellers abgeht. Rohrgrößen richten sich nach der Summe
 * der Leistungsindizes dahinter. Werte: Daikin VRV IV Wärmepumpe (RXYQ-U/RYYQ-U, Zweileiter), ein Außengerät. Jede Baureihe hat eigene
 * Tabellen; für alles andere bleiben die Maße offen.
 */
import type { Point } from "../viewport";

export interface Pipes { gas: string; liquid: string }
const P = (gas: string, liquid: string): Pipes => ({ gas, liquid });
export interface VrvSeries {
  id: string; name: string; /** für die Beschriftung im Plan */ short: string;
  /** Außengerät (HP): Hauptleitung bis zum ersten Abzweiger, erster Abzweiger */
  outdoor: { hp: number; main: Pipes; joint: string }[];
  /** zwischen zwei Abzweigern: Summe der Indizes dahinter kleiner als `below` */
  between: { below: number; pipes: Pipes }[];
  /** Abzweiger ab dem zweiten */
  joints: { below: number; name: string }[];
  /** zum Innengerät */
  unit: { index: number; pipes: Pipes }[];
  /** Meter */
  limits: { longest: number; afterFirst: number; total: number; outAbove: number; outBelow: number; indoor: number; upsize: number };
  /** Leistung der Innengeräte zum Außengerät (1 HP = Index 25) */
  ratio: [number, number];
}
export const DAIKIN_VRV4: VrvSeries = {
  id: "daikin-vrv4", name: "Daikin VRV IV Wärmepumpe (RXYQ-U, RYYQ-U)", short: "Daikin VRV IV",
  outdoor: [
    { hp: 8, main: P('3/4"', '3/8"'), joint: "KHRQ22M29T9" }, { hp: 10, main: P('7/8"', '3/8"'), joint: "KHRQ22M29T9" },
    ...[12, 14, 16].map((hp) => ({ hp, main: P('1 1/8"', '1/2"'), joint: "KHRQ22M64T" })), ...[18, 20].map((hp) => ({ hp, main: P('1 1/8"', '5/8"'), joint: "KHRQ22M64T" })),
  ],
  between: [{ below: 150, pipes: P('5/8"', '3/8"') }, { below: 200, pipes: P('3/4"', '3/8"') }, { below: 290, pipes: P('7/8"', '3/8"') }, { below: 420, pipes: P('1 1/8"', '1/2"') }, { below: 640, pipes: P('1 1/8"', '5/8"') }],
  joints: [{ below: 200, name: "KHRQ22M20T" }, { below: 290, name: "KHRQ22M29T9" }, { below: 640, name: "KHRQ22M64T" }],
  unit: [...[15, 20, 25, 32, 40, 50].map((index) => ({ index, pipes: P('1/2"', '1/4"') })), ...[63, 80, 100, 125, 140].map((index) => ({ index, pipes: P('5/8"', '3/8"') })), { index: 200, pipes: P('3/4"', '3/8"') }, { index: 250, pipes: P('7/8"', '3/8"') }],
  limits: { longest: 165, afterFirst: 40, total: 1000, outAbove: 50, outBelow: 40, indoor: 30, upsize: 90 },
  ratio: [50, 130],
};
export const VRV_MM: Record<string, number> = { '1/4"': 6.35, '3/8"': 9.52, '1/2"': 12.7, '5/8"': 15.88, '3/4"': 19.05, '7/8"': 22.22, '1 1/8"': 28.58 };

/** Leistung der Innengeräte zum Außengerät in % (1 HP = Index 25), ungerundet: Verglichen wird genau, gerundet nur angezeigt */
export const ratioOf = (index: number[], hp: number): number => (index.reduce((a, b) => a + b, 0) / (hp * 25)) * 100;
export const percent = (r: number, [lo, hi]: [number, number]): string => { const n = Math.round(r); return (r < lo && n >= lo) || (r > hi && n <= hi) ? r.toLocaleString("de-DE", { maximumFractionDigits: 1 }) : String(n); };

export interface VrvUnit { id: string; /** Leistungsindex; null = offen */ index: number | null; /** Stelle am Hauptstrang, gemessen ab dessen Innengerät (mm) */ at: number; /** eigenes Stück bis dorthin mit Höhenunterschied (mm) */ own: number; height: number | null }
export interface VrvInput { series: VrvSeries | null; hp: number | null; /** Länge des Hauptstrangs ohne senkrechtes Stück am Außengerät (mm) */ main: number; /** senkrechtes Stück am Hauptstrang (mm) */ rise: number; height: number | null; /** erstes = Gerät am Ende vom Hauptstrang (at 0, own 0) */ units: VrvUnit[] }
export interface VrvCheck { text: string; value: string; ok: boolean | null; note?: string }
export interface VrvResult {
  /** Stücke des Hauptstrangs vom Innengerät zum Außengerät: endet bei `to` */
  pieces: { to: number; pipes: Pipes | null }[];
  /** Abzweiger, vom Innengerät aus */
  joints: { at: number; units: string[]; name: string }[];
  /** Rohr zum Innengerät */
  unit: Map<string, Pipes | null>;
  checks: VrvCheck[];
}
/** nie größer als die Hauptleitung, Gas und Flüssigkeit jeweils für sich */
const cap = (p: Pipes, main: Pipes): Pipes => ({ gas: VRV_MM[p.gas] > VRV_MM[main.gas] ? main.gas : p.gas, liquid: VRV_MM[p.liquid] > VRV_MM[main.liquid] ? main.liquid : p.liquid });
/** Zwei Abzweiger brauchen Platz: Liegen die Stellen fast aufeinander, werden sie auseinandergezogen */
export const GAP = 500;
export function spread(at: number[], end: number): number[] {
  const order = at.map((a, i) => [a, i] as const).sort((a, b) => a[0] - b[0]), out = [...at];
  let last = 0;
  for (const [a, i] of order) { out[i] = last = Math.max(a, last + GAP); }
  // hinten kein Platz mehr: von dort zurück
  let max = end - GAP;
  for (const [, i] of [...order].reverse()) { out[i] = Math.min(out[i], max); max = out[i] - GAP; }
  return out;
}

/** Wie `spread`, aber jeder Abzweiger bleibt auf seinem geraden Stück (`seg`) und weg von den Ecken: So bleibt der Abgang gerade. */
export function spreadOn(joints: { at: number; seg: number }[], corners: number[], end: number): number[] {
  const out = joints.map((j) => j.at), stops = [0, ...corners.filter((c) => c > 0 && c < end - 1), end];
  for (const seg of new Set(joints.map((j) => j.seg))) {
    const lo = (stops[seg] ?? 0) + (seg ? GAP / 2 : GAP), hi = (stops[seg + 1] ?? end) - (seg + 1 >= stops.length - 1 ? GAP : GAP / 2);
    const mine = joints.map((j, i) => ({ ...j, i })).filter((j) => j.seg === seg).sort((a, b) => a.at - b.at);
    if (hi - lo < (mine.length - 1) * GAP) return spread(joints.map((j) => j.at), end);
    let last = lo - GAP; for (const j of mine) out[j.i] = last = Math.max(j.at, last + GAP);
    let max = hi; for (const j of [...mine].reverse()) { out[j.i] = Math.min(out[j.i], max); max = out[j.i] - GAP; }
  }
  return out;
}

export function planVrv(o: VrvInput): VrvResult {
  const s = o.series, out = s?.outdoor.find((x) => x.hp === o.hp) ?? null, [far, ...rest] = o.units;
  const line = [...rest].sort((a, b) => a.at - b.at), unitPipes = (u: VrvUnit) => s?.unit.find((x) => x.index === u.index)?.pipes ?? null;
  const unit = new Map(o.units.map((u) => [u.id, unitPipes(u)]));
  const pieces: VrvResult["pieces"] = [], joints: VrvResult["joints"] = [];
  let sum: number | null = far.index;
  line.forEach((u, i) => {
    // vor dem ersten Abzweiger hängt am Strang nur das letzte Gerät; danach zählt alles, was dahinter liegt
    const mid = i ? (sum === null ? null : s?.between.find((x) => sum! < x.below)?.pipes ?? null) : unitPipes(far);
    pieces.push({ to: u.at, pipes: i && mid && out ? cap(mid, out.main) : mid });
    sum = sum === null || u.index === null ? null : sum + u.index;
    const first = i === line.length - 1;
    joints.push({ at: u.at, units: [u.id], name: first ? out?.joint ?? "" : sum === null ? "" : s?.joints.find((x) => sum! < x.below)?.name ?? "" });
  });
  pieces.push({ to: o.main, pipes: line.length ? out?.main ?? null : unitPipes(far) });

  const L = s?.limits, m = (mm: number) => `${(mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`, checks: VrvCheck[] = [];
  const toOut = o.units.map((u) => o.main - u.at + u.own + o.rise), first = line[line.length - 1]?.at ?? o.main, after = o.units.map((u) => first - u.at + u.own), total = o.main + o.rise + rest.reduce((x, u) => x + u.own, 0);
  const lim = (text: string, v: number, max: number | undefined, note?: string) => checks.push({ text, value: max === undefined ? m(v) : `${m(v)} von ${max} m`, ok: max === undefined ? null : v <= max * 1000, ...(note ? { note } : {}) });
  const longest = Math.max(...toOut);
  // gleichwertige Länge: je Abzweiger 0,5 m dazu
  const equal = longest + line.length * 500, up = !!L && equal >= L.upsize * 1000;
  lim("Längster Weg", longest, L?.longest, up ? `Ab ${L!.upsize} m gleichwertiger Länge muss die Hauptleitung eine Nummer größer werden.` : undefined);
  if (line.length) lim("Ab dem ersten Abzweiger", Math.max(...after), L?.afterFirst);
  lim("Alle Rohre zusammen", total, L?.total);
  const H = o.units.map((u) => u.height);
  if (o.height !== null && H.every((x): x is number => x !== null)) {
    const hs = H as number[], above = Math.max(0, o.height - Math.min(...hs)), below = Math.max(0, Math.max(...hs) - o.height);
    if (above >= below) lim("Höhe zum Außengerät", above, L?.outAbove); else lim("Höhe zum Außengerät", below, L?.outBelow);
    if (hs.length > 1) lim("Innengeräte zueinander", Math.max(...hs) - Math.min(...hs), L?.indoor);
  }
  const all = o.units.reduce<number | null>((x, u) => (x === null || u.index === null ? null : x + u.index), 0);
  if (s && out && all !== null) { const r = ratioOf([all], out.hp); checks.push({ text: "Leistung", value: `${percent(r, s.ratio)} % (${s.ratio[0]} bis ${s.ratio[1]} %)`, ok: r >= s.ratio[0] && r <= s.ratio[1] }); }
  return { pieces, joints, unit, checks };
}

/** Punkt neben dem Strang: Endet der Abgang an einer verschobenen Stelle, geht er dort gerade hinein */
export const moveEnd = (points: Point[], to: Point): Point[] => {
  const o = points.map((p) => ({ ...p })), n = o.length, e = o[n - 1], v = n > 1 ? o[n - 2] : null;
  if (v && Math.abs(to.x - e.x) > 1 && Math.abs(to.y - e.y) > 1) o.splice(n - 1, 0, Math.abs(v.x - e.x) < 1 ? { x: e.x, y: to.y } : { x: to.x, y: e.y }); // über eine Ecke: rechtwinklig weiter
  else if (v) { const alongX = Math.abs(to.x - e.x) > Math.abs(to.y - e.y), straight = alongX ? Math.abs(v.x - e.x) < 1 : Math.abs(v.y - e.y) < 1; if (straight && n > 2) { if (alongX) v.x = to.x; else v.y = to.y; } else if (straight) o.splice(n - 1, 0, alongX ? { x: to.x, y: v.y } : { x: v.x, y: to.y }); }
  o[o.length - 1] = { ...to };
  return o;
};
