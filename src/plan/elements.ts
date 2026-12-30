/**
 * Bauteile der Leitungsplanung: Bezeichnungen, Standardfarben, Geometrie und Längen.
 * Standardfarben sind nur Vorschläge (frei änderbar) – es wird keine Normfarbe behauptet.
 */
import { dist } from "../geometry";
import type { Point } from "../viewport";
import { emptyHeights, newId, type Device, type DeviceKind, type Duct, type Fitting, type FittingKind, type Medium, type Note, type Pipe, type PipeKind, type PlanElement } from "./model";

export const PIPE_KIND: Record<PipeKind, { label: string; short: string; color: string }> = {
  "kaelte-saug": { label: "Kältemittel Saugleitung", short: "KM-S", color: "#1565c0" },
  "kaelte-fluessig": { label: "Kältemittel Flüssigkeitsleitung", short: "KM-F", color: "#6a1b9a" },
  kondensat: { label: "Kondensatleitung", short: "KON", color: "#00838f" },
  elektro: { label: "Strom- und Kommunikationsleitung", short: "EL", color: "#ef6c00" },
  "heizung-vl": { label: "Heizung Vorlauf", short: "HZ-VL", color: "#c62828" },
  "heizung-rl": { label: "Heizung Rücklauf", short: "HZ-RL", color: "#d84315" },
  fussboden: { label: "Fußbodenheizung, Rohr", short: "FBH", color: "#d6453d" },
  "kaltwasser-vl": { label: "Kaltwasser Vorlauf", short: "KW-VL", color: "#0277bd" },
  "kaltwasser-rl": { label: "Kaltwasser Rücklauf", short: "KW-RL", color: "#4fc3f7" },
  trinkwasser: { label: "Trinkwasser", short: "TW", color: "#2e7d32" },
  abwasser: { label: "Abwasser", short: "AW", color: "#5d4037" },
  sonstige: { label: "Sonstige Leitung", short: "LTG", color: "#455a64" },
};

export const MEDIUM: Record<Medium, { label: string; short: string; color: string }> = {
  zuluft: { label: "Zuluft", short: "ZUL", color: "#1e88e5" },
  abluft: { label: "Abluft", short: "ABL", color: "#f9a825" },
  aussenluft: { label: "Außenluft", short: "AUL", color: "#43a047" },
  fortluft: { label: "Fortluft", short: "FOL", color: "#8d6e63" },
  umluft: { label: "Umluft", short: "UML", color: "#8e24aa" },
  sonstige: { label: "Sonstige Luft", short: "LUFT", color: "#546e7a" },
  // kein Luftkanal: Kabelkanal (eigenes Werkzeug), nutzt dieselbe Linienführung mit Breite × Höhe
  kabel: { label: "Kabelkanal", short: "KK", color: "#6d6f73" },
};

/** Luftarten für Auswahllisten (ohne Kabelkanal). */
export const AIR_MEDIA = (Object.keys(MEDIUM) as Medium[]).filter((m) => m !== "kabel");
export const isCableDuct = (e: { type: string; medium?: Medium }): boolean => e.type === "duct" && e.medium === "kabel";

export const FITTING_KIND: Record<FittingKind, string> = {
  bogen: "Bogen / Richtungswechsel",
  abzweig: "Abzweig",
  "t-stueck": "T-Stück",
  kreuz: "Kreuzstück",
  hosenstueck: "Hosenstück",
  reduzierung: "Reduzierung",
  erweiterung: "Erweiterung",
  uebergang: "Übergang",
  gerade: "Gerades Passstück",
  verbinder: "Verbinder / Muffe",
  endkappe: "Endkappe",
};
/** Kurzname im Plan */
export const FITTING_SHORT: Record<FittingKind, string> = { bogen: "Bogen", abzweig: "Abzweig", "t-stueck": "T-Stück", kreuz: "Kreuzstück", hosenstueck: "Hosenstück", reduzierung: "Reduzierung", erweiterung: "Erweiterung", uebergang: "Übergang", gerade: "Passstück", verbinder: "Verbinder", endkappe: "Endkappe" };

export const DEVICE_KIND: Record<DeviceKind, { label: string; short: string; color: string; condensate: boolean }> = {
  aussengeraet: { label: "Außengerät", short: "AG", color: "#37474f", condensate: false },
  wandgeraet: { label: "Wandgerät (Innengerät)", short: "WG", color: "#1565c0", condensate: true },
  kassette: { label: "Deckenkassette (Innengerät)", short: "KS", color: "#1565c0", condensate: true },
  truhengeraet: { label: "Truhengerät (Innengerät)", short: "TG", color: "#1565c0", condensate: true },
  "aussengeraet-gross": { label: "Außengerät mit zwei Lüftern", short: "AG", color: "#37474f", condensate: false },
  "einweg-kassette": { label: "Einweg-Kassette (Innengerät)", short: "EK", color: "#1565c0", condensate: true },
  deckengeraet: { label: "Deckengerät (Innengerät)", short: "DG", color: "#1565c0", condensate: true },
  kanalgeraet: { label: "Kanalgerät (Innengerät)", short: "KG", color: "#1565c0", condensate: true },
  standgeraet: { label: "Standgerät (Innengerät)", short: "SG", color: "#1565c0", condensate: true },
  verteiler: { label: "Verteilerbox (mehrere Innengeräte)", short: "VB", color: "#37474f", condensate: false },
  lueftungsgeraet: { label: "Lüftungsgerät", short: "LG", color: "#2e7d32", condensate: false },
  kondensatpumpe: { label: "Kondensatpumpe", short: "KP", color: "#00838f", condensate: false },
  waermepumpe: { label: "Wärmepumpe (Außeneinheit)", short: "WP", color: "#37474f", condensate: true },
  "wp-innen": { label: "Wärmepumpe Inneneinheit", short: "WI", color: "#c0392b", condensate: false },
  pufferspeicher: { label: "Pufferspeicher", short: "PS", color: "#c0392b", condensate: false },
  warmwasserspeicher: { label: "Warmwasserspeicher", short: "WW", color: "#c0392b", condensate: false },
  heizkreisverteiler: { label: "Heizkreisverteiler", short: "HKV", color: "#c0392b", condensate: false },
  ausdehnungsgefaess: { label: "Ausdehnungsgefäß", short: "MAG", color: "#c0392b", condensate: false },
  heizkoerper: { label: "Heizkörper", short: "HK", color: "#c0392b", condensate: false },
  sonstiges: { label: "Sonstiges Gerät", short: "GER", color: "#546e7a", condensate: false },
};

/** Geräte rund um die Wärmepumpe */
export const HEAT_DEVICES: readonly DeviceKind[] = ["waermepumpe", "wp-innen", "pufferspeicher", "warmwasserspeicher", "heizkreisverteiler", "ausdehnungsgefaess", "heizkoerper"];

/** Nächste freie Bezeichnung, z. B. „WG 3“ (nur Nummerierung, keine technischen Angaben). */
export function nextDeviceLabel(elements: PlanElement[], kind: DeviceKind): string {
  const short = DEVICE_KIND[kind].short;
  const used = new Set(elements.filter((e): e is Device => e.type === "device").map((d) => d.label));
  let n = 1;
  while (used.has(`${short} ${n}`)) n++;
  return `${short} ${n}`;
}

export function makeDevice(at: Point, kind: DeviceKind, label: string): Device {
  return { id: newId("g"), type: "device", at, rotation: 0, kind, label, model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: DEVICE_KIND[kind].color, note: "" };
}

export function makeNote(tip: Point, at: Point): Note {
  return { id: newId("h"), type: "note", tip, at, text: "", color: "#c62828" };
}

export function makePipe(points: Point[], kind: PipeKind): Pipe {
  return { id: newId("r"), type: "pipe", points, kind, label: "", color: PIPE_KIND[kind].color, diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: emptyHeights(), deviceId: null, endDeviceId: null };
}
export function makeDuct(points: Point[], medium: Medium, shape: "rect" | "round"): Duct {
  return { id: newId("k"), type: "duct", points, medium, label: "", color: MEDIUM[medium].color, shape, width: null, height: null, diameter: null, basis: "inner", material: "", insulation: "", flow: "none", heights: emptyHeights() };
}
/** Formteil einer Rohrleitung. */
export function makePipeFitting(at: Point, kind: FittingKind, pipeKind: PipeKind): Fitting {
  return { ...makeFitting(at, kind, "sonstige"), pipeKind, color: PIPE_KIND[pipeKind].color };
}
/** Kurzname der Leitungsart, zu der ein Formteil gehört, z. B. „ZUL“ oder „KM-S“. */
export const fittingOf = (f: Fitting): { label: string; short: string; color: string } => (f.pipeKind ? PIPE_KIND[f.pipeKind] : MEDIUM[f.medium]);

export function makeFitting(at: Point, kind: FittingKind, medium: Medium): Fitting {
  return { id: newId("f"), type: "fitting", at, rotation: 0, kind, medium, color: MEDIUM[medium].color, angle: "", dimension: "", label: "" };
}

/** Punkte, an denen ein Element gegriffen/verbunden werden kann. */
export function handlesOf(e: PlanElement): Point[] {
  if (e.type === "measure") return [e.a, e.b];
  if (e.type === "fitting" || e.type === "device" || e.type === "edev" || e.type === "opening") return [e.at];
  if (e.type === "note") return [e.tip, e.at];
  return e.points;
}

export function setHandle(e: PlanElement, i: number, p: Point): void {
  if (e.type === "measure") { if (i === 0) e.a = p; else e.b = p; }
  else if (e.type === "fitting" || e.type === "device" || e.type === "edev" || e.type === "opening") e.at = p;
  else if (e.type === "note") { if (i === 0) e.tip = p; else e.at = p; }
  else e.points[i] = p;
}

export function translateElement(e: PlanElement, dx: number, dy: number): void {
  const mv = (q: Point) => ({ x: q.x + dx, y: q.y + dy });
  if (e.type === "measure") { e.a = mv(e.a); e.b = mv(e.b); }
  else if (e.type === "fitting" || e.type === "device" || e.type === "edev" || e.type === "opening") e.at = mv(e.at);
  else if (e.type === "note") { e.tip = mv(e.tip); e.at = mv(e.at); }
  else e.points = e.points.map(mv);
}

/** Alle Punkte eines Elements umrechnen (z. B. beim Drehen/Entzerren des Fotos). */
export function mapElement(e: PlanElement, f: (p: Point) => Point): void {
  if (e.type === "measure") { e.a = f(e.a); e.b = f(e.b); }
  else if (e.type === "fitting" || e.type === "device" || e.type === "edev" || e.type === "opening") e.at = f(e.at);
  else if (e.type === "note") { e.tip = f(e.tip); e.at = f(e.at); }
  else e.points = e.points.map(f);
}

export function scaleElement(e: PlanElement, f: number): void {
  const sc = (q: Point) => ({ x: q.x * f, y: q.y * f });
  if (e.type === "measure") { e.a = sc(e.a); e.b = sc(e.b); }
  else if (e.type === "fitting" || e.type === "device" || e.type === "edev" || e.type === "opening") e.at = sc(e.at);
  else if (e.type === "note") { e.tip = sc(e.tip); e.at = sc(e.at); }
  else e.points = e.points.map(sc);
}

export function polylineLength(pts: Point[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/** Richtungswechsel (Winkel in Grad, gerundet) an den inneren Punkten eines Linienzugs. */
/** Ecken eines Linienzugs mit Richtungswechsel (Index, Punkt, Winkel in ganzen Grad). */
export function bendCorners(pts: Point[]): { i: number; at: Point; angle: number }[] {
  const out: { i: number; at: Point; angle: number }[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const b = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    let d = Math.abs(((b - a) * 180) / Math.PI);
    if (d > 180) d = 360 - d;
    if (d > 1) out.push({ i, at: pts[i], angle: Math.round(d) });
  }
  return out;
}

/** Sitzt an diesem Punkt schon ein von Hand gesetzter Bogen? Dann zählt die Ecke nicht doppelt. */
export function manualBendAt(elements: PlanElement[], at: Point, level: string | undefined): boolean {
  return elements.some((f) => f.type === "fitting" && f.kind === "bogen" && f.level === level && Math.hypot(f.at.x - at.x, f.at.y - at.y) < 1);
}

export function bendAngles(pts: Point[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const b = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    let d = Math.abs(((b - a) * 180) / Math.PI);
    if (d > 180) d = 360 - d;
    if (d > 1) out.push(Math.round(d));
  }
  return out;
}

export function distToPolyline(p: Point, pts: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distToSeg(p, pts[i - 1], pts[i]));
  return pts.length === 1 ? dist(p, pts[0]) : best;
}
export function distToSeg(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Kurzbezeichnung, z. B. „ZUL 400×300 (innen)“ oder „KM-S Cu 12×1“. Fehlende Maße: „Maß offen“. */
export function autoLabel(e: Pipe | Duct, fmt: (mm: number) => string): string {
  if (e.type === "pipe") {
    const dim = e.dimension || (e.diameter !== null ? `Ø ${fmt(e.diameter)}` : "Maß offen");
    return `${PIPE_KIND[e.kind].short} ${dim}`;
  }
  const dim = e.shape === "round"
    ? e.diameter !== null ? `Ø ${fmt(e.diameter)}` : "Maß offen"
    : e.width !== null && e.height !== null ? `${fmt(e.width)}×${fmt(e.height)}` : "Maß offen";
  return `${MEDIUM[e.medium].short} ${dim}${dim !== "Maß offen" ? (e.basis === "inner" ? " (innen)" : " (außen)") : ""}`;
}

/** Breite in der Draufsicht (mm) oder null, wenn offen. */
export function ductPlanWidth(d: Duct): number | null {
  return d.shape === "round" ? d.diameter : d.width;
}

/** Größe des Gerätesymbols in Weltkoordinaten, wenn Maße und Maßstab bekannt sind; sonst null. */
export function deviceWorldSize(d: Device, calibrated: boolean): { w: number; h: number } | null {
  return calibrated && d.width !== null && d.depth !== null ? { w: d.width, h: d.depth } : null;
}

/** Legende: alle verwendeten Leitungstypen, Luftarten, Formteile und Geräte (je Farbe ein Eintrag). */
export interface LegendEntry { kind: "pipe" | "duct" | "device" | "fitting"; color: string; text: string; dashed: boolean }
export function legendEntries(elements: PlanElement[]): LegendEntry[] {
  const out: LegendEntry[] = [];
  const seen = new Set<string>();
  const add = (key: string, e: LegendEntry) => { if (!seen.has(key)) { seen.add(key); out.push(e); } };
  for (const e of elements) if (e.type === "duct") add(`d|${e.medium}|${e.color}`, { kind: "duct", color: e.color, text: `${MEDIUM[e.medium].label} (${MEDIUM[e.medium].short})`, dashed: false });
  for (const e of elements) if (e.type === "pipe") add(`p|${e.kind}|${e.color}`, { kind: "pipe", color: e.color, text: `${PIPE_KIND[e.kind].label}${e.kind === "fussboden" && e.color !== PIPE_KIND.fussboden.color ? " Rücklaufseite" : ""} (${PIPE_KIND[e.kind].short})`, dashed: e.kind === "kondensat" });
  for (const e of elements) if (e.type === "fitting") add(`f|${e.kind}`, { kind: "fitting", color: "#37474f", text: FITTING_KIND[e.kind], dashed: false });
  for (const e of elements) if (e.type === "device" && e.part) add(`g|teil|${e.color}`, { kind: "device", color: e.color, text: "Eigenes Teil", dashed: false });
  else if (e.type === "device") add(`g|${e.kind}|${e.color}`, { kind: "device", color: e.color, text: `${DEVICE_KIND[e.kind].label} (${DEVICE_KIND[e.kind].short})`, dashed: false });
  return out;
}

/**
 * Platzhaltergrößen (mm) nur für die Darstellung, solange der Nutzer keine Größe eingetragen hat.
 * Sie werden NICHT gespeichert und gehen nicht in Stückliste, Angebot oder Export-Maße ein; das
 * Element bleibt „Maß offen“. Dadurch wächst ein frisch gesetztes Teil beim Zoomen maßstäblich mit.
 */
export const PLACEHOLDER_DEVICE_MM: Record<DeviceKind, { w: number; h: number }> = {
  aussengeraet: { w: 900, h: 350 },
  wandgeraet: { w: 900, h: 250 },
  kassette: { w: 600, h: 600 },
  truhengeraet: { w: 1000, h: 250 },
  "aussengeraet-gross": { w: 950, h: 370 },
  "einweg-kassette": { w: 1000, h: 450 },
  deckengeraet: { w: 1200, h: 650 },
  kanalgeraet: { w: 1000, h: 700 },
  standgeraet: { w: 550, h: 350 },
  verteiler: { w: 400, h: 350 },
  lueftungsgeraet: { w: 1200, h: 600 },
  kondensatpumpe: { w: 150, h: 150 },
  waermepumpe: { w: 1100, h: 480 },
  "wp-innen": { w: 600, h: 600 },
  pufferspeicher: { w: 600, h: 600 },
  warmwasserspeicher: { w: 650, h: 650 },
  heizkreisverteiler: { w: 700, h: 130 },
  ausdehnungsgefaess: { w: 380, h: 380 },
  heizkoerper: { w: 1000, h: 100 },
  sonstiges: { w: 600, h: 400 },
};
/**
 * Außengeräte wachsen mit der Zahl der Innengeräte. Anhaltspunkt aus Datenblättern (Mitsubishi MXZ-F, Daikin MXM-A9, 12/2026):
 * zwei Anschlüsse etwa 800 × 285 bis 852 × 350 mm, drei und mehr 840 × 330 bis 974 × 408 mm.
 */
export function placeholderDevice(d: { kind: DeviceKind; units?: number }): { w: number; h: number } {
  if (d.kind === "aussengeraet" && d.units) return d.units === 1 ? { w: 800, h: 300 } : d.units === 2 ? { w: 850, h: 330 } : d.units <= 4 ? { w: 900, h: 360 } : { w: 970, h: 410 };
  return PLACEHOLDER_DEVICE_MM[d.kind] ?? PLACEHOLDER_DEVICE_MM.sonstiges;
}
export const PLACEHOLDER_DUCT_MM = { rect: 300, round: 250, kabel: 100 } as const;
export const PLACEHOLDER_PIPE_MM = 28;
/** Ausdehnung des Formteil-Symbols (mm), solange keine Maße eingetragen sind. */
export const PLACEHOLDER_FITTING_MM = 300;
/** … an Rohrleitungen kleiner, damit das Symbol zur Leitung passt */
export const PLACEHOLDER_PIPE_FITTING_MM = 140;
export const fittingSizeMm = (f?: Fitting): number => (f?.pipeKind ? PLACEHOLDER_PIPE_FITTING_MM : PLACEHOLDER_FITTING_MM);

/** Fehlt diesem Element noch die Größe? (dann „Bitte Größe anpassen“) */
export function sizeOpen(e: PlanElement): boolean {
  switch (e.type) {
    case "device": return e.width === null || e.depth === null;
    case "duct": return ductPlanWidth(e) === null;
    case "pipe": return e.diameter === null && !e.dimension;
    case "fitting": return !e.dimension;
    default: return false;
  }
}

/** Platzhalterbreite eines Kanals in mm. */
export function ductPlaceholder(d: Duct): number {
  return d.medium === "kabel" ? PLACEHOLDER_DUCT_MM.kabel : d.shape === "round" ? PLACEHOLDER_DUCT_MM.round : PLACEHOLDER_DUCT_MM.rect;
}

/** Abgang eines Formteils, an dem man weiterzeichnen kann (Welt-mm). */
export interface FittingPort { index: number; point: Point; dir: Point }

/**
 * Abgänge eines Formteils (ohne den Kanal, auf dem es sitzt): T-Stück und Hosenstück enden den Kanal
 * und haben zwei Abgänge, das Kreuzstück zwei seitliche, der Abzweig einen. Abstand vom Mittelpunkt:
 * halbe Platzhaltergröße des Formteils – nur Lage im Plan, keine Maßangabe.
 */
export function fittingPorts(f: Fitting): FittingPort[] {
  const r = (f.rotation * Math.PI) / 180;
  const u = { x: Math.cos(r), y: Math.sin(r) }, n = { x: -u.y, y: u.x }; // n = links der Zeichenrichtung (Welt, y nach oben)
  const D = fittingSizeMm(f) / 2;
  const dirs: Point[] =
    f.kind === "abzweig" ? [f.side === "rechts" ? { x: -n.x, y: -n.y } : n]
    : f.kind === "t-stueck" || f.kind === "kreuz" ? [n, { x: -n.x, y: -n.y }]
    : f.kind === "hosenstueck" ? [{ x: (u.x + n.x) / Math.SQRT2, y: (u.y + n.y) / Math.SQRT2 }, { x: (u.x - n.x) / Math.SQRT2, y: (u.y - n.y) / Math.SQRT2 }]
    : [];
  return dirs.map((d, index) => ({ index, dir: d, point: { x: f.at.x + d.x * D, y: f.at.y + d.y * D } }));
}

/** Zweites Rohr der Doppelleitung (Saug- zu Flüssigkeitsleitung und umgekehrt); null = einzelne Leitung */
export function twinOf(elements: readonly PlanElement[], e: Pipe): Pipe | null {
  if (!e.twin || !e.bundle || !e.kind.startsWith("kaelte")) return null;
  const mine = (saug: boolean) => elements.filter((x): x is Pipe => x.type === "pipe" && !!x.twin && x.bundle === e.bundle && x.level === e.level && x.kind === (saug ? "kaelte-saug" : "kaelte-fluessig"));
  const saug = e.kind === "kaelte-saug";
  return mine(!saug)[mine(saug).findIndex((x) => x.id === e.id)] ?? null;
}
