/**
 * Die vier Bereiche der Leitungsplanung (Klima, Heizung, Elektro, Lüftung) und was wohin gehört.
 * Alle Bereiche arbeiten im selben Plan. Heizungsleitungen liegen bei Klima, solange Heizung gesperrt ist. Kanäle, Formteile
 * und Lüftungsgeräte gibt es bei Klima nicht zum Zeichnen; schon gezeichnete bleiben sichtbar und änderbar (`belongs`).
 */
import { TRADES, type TradeId } from "../aufmass/trades";
import { keepReviewArea, reviewArea, reviewing } from "../pruefen/zugang";
import type { DeviceKind, Medium, PipeKind, PlanElement } from "./model";

export const ALL_AREAS = TRADES.map((t) => t.id);
const isReady = (id: TradeId): boolean => TRADES.some((t) => t.id === id && t.ready);

export const PIPE_AREAS: Record<PipeKind, TradeId[]> = {
  "kaelte-saug": ["klima"], "kaelte-fluessig": ["klima"], kondensat: ["klima", "heizung", "lueftung"], elektro: ["elektro", "klima"],
  "heizung-vl": ["heizung"], "heizung-rl": ["heizung"], fussboden: ["heizung"], "kaltwasser-vl": ["klima"], "kaltwasser-rl": ["klima"],
  trinkwasser: ["heizung"], abwasser: ["heizung"], sonstige: ALL_AREAS,
};
export const MEDIUM_AREAS = (m: Medium): TradeId[] => (m === "kabel" ? ["elektro", "klima"] : ["lueftung"]);
export const DEVICE_AREAS: Record<DeviceKind, TradeId[]> = {
  aussengeraet: ["klima"], wandgeraet: ["klima"], kassette: ["klima"], truhengeraet: ["klima"], "aussengeraet-gross": ["klima"], "einweg-kassette": ["klima"], deckengeraet: ["klima"], kanalgeraet: ["klima"], standgeraet: ["klima"], verteiler: ["klima"], kondensatpumpe: ["klima"], lueftungsgeraet: ["lueftung"], sonstiges: ALL_AREAS,
  waermepumpe: ["heizung"], "wp-innen": ["heizung"], pufferspeicher: ["heizung"], warmwasserspeicher: ["heizung"], heizkreisverteiler: ["heizung"], ausdehnungsgefaess: ["heizung"], heizkoerper: ["heizung"],
};
/** Werkzeuge, die nicht in jedem Bereich gebraucht werden; alle anderen sind immer da */
export const TOOL_AREAS: Partial<Record<string, TradeId[]>> = { pipe: ["klima", "heizung", "elektro"], duct: ["lueftung"], fitting: ["lueftung"], cable: ["elektro", "klima"], device: ["klima", "heizung", "lueftung"] };

/** Gehört das in den Bereich? Sachen eines gesperrten Bereichs liegen solange bei Klima. */
export const belongs = (to: TradeId[], area: TradeId, ready = isReady): boolean => to.includes(area) || (area === "klima" && !to.some(ready));

/** Wird es in diesem Bereich zum Zeichnen angeboten? Lüftung hat bei Klima nichts zu suchen, auch wenn sie noch gesperrt ist. */
export const offers = (to: TradeId[], area: TradeId, ready = isReady): boolean => to.includes(area) || (belongs(to, area, ready) && !(to.length === 1 && to[0] === "lueftung"));

export function elementAreas(e: PlanElement): TradeId[] {
  switch (e.type) {
    case "pipe": return PIPE_AREAS[e.kind];
    case "duct": return MEDIUM_AREAS(e.medium);
    case "fitting": return ["lueftung"];
    case "device": return DEVICE_AREAS[e.kind];
    case "edev": return ["elektro"];
    default: return ALL_AREAS; // Gebäude, Hinweise und Maße gelten für alle
  }
}

const KEY = "bkbcadx.plan.bereich";
let current: TradeId | null = null;
export function area(): TradeId {
  if (!current) { const k = (reviewing() ? reviewArea() : localStorage.getItem(KEY)) as TradeId | null; current = k && isReady(k) ? k : "klima"; }
  return current;
}
export function setArea(id: TradeId): boolean {
  if (!isReady(id)) return false;
  current = id; if (reviewing()) keepReviewArea(id); else localStorage.setItem(KEY, id); return true;
}
/** Auswahlliste auf den Bereich begrenzen; was schon gewählt ist, bleibt immer dabei */
export const inArea = <K extends string>(all: Record<K, unknown>, to: Record<K, TradeId[]>, keep?: K): K[] => (Object.keys(all) as K[]).filter((k) => k === keep || offers(to[k], area()));
