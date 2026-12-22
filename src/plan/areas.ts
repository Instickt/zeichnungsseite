/**
 * Die vier Bereiche der Leitungsplanung (Klima, Heizung, Elektro, Lüftung) und was wohin gehört.
 * Alle Bereiche arbeiten im selben Plan. Solange ein Bereich gesperrt ist, bleiben seine schon vorhandenen
 * Werkzeuge bei Klima, damit niemandem etwas fehlt. Beim Freischalten (`ready` in trades.ts) ziehen sie von selbst um.
 */
import { TRADES, type TradeId } from "../aufmass/trades";
import type { DeviceKind, Medium, PipeKind, PlanElement } from "./model";

export const ALL_AREAS = TRADES.map((t) => t.id);
const isReady = (id: TradeId): boolean => TRADES.some((t) => t.id === id && t.ready);

export const PIPE_AREAS: Record<PipeKind, TradeId[]> = {
  "kaelte-saug": ["klima"], "kaelte-fluessig": ["klima"], kondensat: ["klima", "heizung", "lueftung"], elektro: ["elektro", "klima"],
  "heizung-vl": ["heizung"], "heizung-rl": ["heizung"], "kaltwasser-vl": ["klima"], "kaltwasser-rl": ["klima"],
  trinkwasser: ["heizung"], abwasser: ["heizung"], sonstige: ALL_AREAS,
};
export const MEDIUM_AREAS = (m: Medium): TradeId[] => (m === "kabel" ? ["elektro", "klima"] : ["lueftung"]);
export const DEVICE_AREAS: Record<DeviceKind, TradeId[]> = {
  aussengeraet: ["klima"], wandgeraet: ["klima"], kassette: ["klima"], truhengeraet: ["klima"], kondensatpumpe: ["klima"], lueftungsgeraet: ["lueftung"], sonstiges: ALL_AREAS,
};
/** Werkzeuge, die nicht in jedem Bereich gebraucht werden; alle anderen sind immer da */
export const TOOL_AREAS: Partial<Record<string, TradeId[]>> = { pipe: ["klima", "heizung", "elektro"], duct: ["lueftung"], fitting: ["lueftung"], cable: ["elektro", "klima"] };

/** Gehört das in den Bereich? Sachen eines gesperrten Bereichs liegen solange bei Klima. */
export const belongs = (to: TradeId[], area: TradeId, ready = isReady): boolean => to.includes(area) || (area === "klima" && !to.some(ready));

export function elementAreas(e: PlanElement): TradeId[] {
  switch (e.type) {
    case "pipe": return PIPE_AREAS[e.kind];
    case "duct": return MEDIUM_AREAS(e.medium);
    case "fitting": return ["lueftung"];
    case "device": return DEVICE_AREAS[e.kind];
    default: return ALL_AREAS; // Gebäude, Hinweise und Maße gelten für alle
  }
}

const KEY = "bkbcadx.plan.bereich";
let current: TradeId | null = null;
export function area(): TradeId {
  if (!current) { const k = localStorage.getItem(KEY) as TradeId | null; current = k && isReady(k) ? k : "klima"; }
  return current;
}
export function setArea(id: TradeId): boolean {
  if (!isReady(id)) return false;
  current = id; localStorage.setItem(KEY, id); return true;
}
/** Auswahlliste auf den Bereich begrenzen; was schon gewählt ist, bleibt immer dabei */
export const inArea = <K extends string>(all: Record<K, unknown>, to: Record<K, TradeId[]>, keep?: K): K[] => (Object.keys(all) as K[]).filter((k) => k === keep || belongs(to[k], area()));
