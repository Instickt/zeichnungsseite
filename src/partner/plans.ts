/** Preisstufen: so heißen sie im Konto, in der Verwaltung und auf der Bestätigung */
import { euro } from "./prices";

/** max = so viele Kunden sind enthalten, 0 = beliebig viele; cent netto je Monat oder im Jahr */
export interface Offer { id: string; max: number; cent: number; year: boolean }
export const forClients = (max = 0): string => (max ? `bis ${max} Kunden` : "beliebig viele Kunden");
export const costs = (o: { cent: number; year?: boolean }): string => `${euro(o.cent)} netto im\u00a0${o.year ? "Jahr" : "Monat"}`;
/** Was das Jahr gegenüber zwölf Monaten derselben Stufe spart */
export const saving = (o: Offer, all: Offer[]): number => { const m = o.year ? all.find((x) => !x.year && x.max === o.max) : undefined; return m ? Math.max(0, m.cent * 12 - o.cent) : 0; };
/** Preis je Konfigurator: netto im Monat, dazu einmalig ein Betrag (0 = keiner), fällig mit dem ersten bezahlten Monat */
export interface KonfPreis { cent: number; einmal: number }
export const konfCosts = (p: KonfPreis): string => `${costs(p)}${p.einmal ? ` und einmalig ${euro(p.einmal)}` : ""}`;
/** Vorbelegung je Konfigurator, gleich wie START im Server */
export const SUGGESTED_KONF: KonfPreis = { cent: 9900, einmal: 45000 };
/** Vorbelegung, gleich wie START im Server: gilt, bis der Betreiber etwas anderes speichert oder ausschaltet */
export const SUGGESTED: Offer[] = [{ id: "s10", max: 10, cent: 4999, year: false }, { id: "s20", max: 20, cent: 6999, year: false }, { id: "s0", max: 0, cent: 9999, year: false }, { id: "s0j", max: 0, cent: 99900, year: true }];
