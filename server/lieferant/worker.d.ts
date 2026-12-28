export interface Contract { from: number; cent: number; at: number; end?: number; max?: number; year?: boolean; einmal?: number }
export interface Offer { id: string; max: number; cent: number; year: boolean }
export interface Meta { stand: string; until: number; contracts?: Contract[]; paid?: string[]; /** eingetragener Monatspreis netto */ cent?: number; tested?: number; log?: LogEntry[]; konf?: KonfMeta }
export interface KonfPreis { cent: number; einmal: number }
export interface KonfMeta extends Meta { /** eigener Preis dieses Lieferanten */ preis?: KonfPreis; einzeln?: Record<string, Meta & { name: string }> }
export interface LogEntry { nr: string; at: number; kind: "bestellt" | "zurueck" | "gekuendigt" | "wechsel"; by: "lieferant" | "betreiber"; cent: number; max?: number; year?: boolean; from?: number; until?: number; test?: boolean; seen?: boolean; konf?: boolean; was?: string; einmal?: number }
export function note(before: Meta, next: Meta, kind: LogEntry["kind"], by: LogEntry["by"], nr: string, now?: number): Meta
export function cleanSupplier(s: unknown): (Record<string, unknown> & { articles: { no: string }[]; clients: { code: string }[] }) | null;
export function isOpen(m: Meta | null, now?: number): boolean;
export function viewFor(s: unknown, code: string): { clients: unknown[]; articles: { no: string }[] } | null;
export function monthStart(from: number, n: number): number;
export function months(m: Meta, now?: number): { id: string; cent: number; paid: boolean; year?: boolean; einmal?: number }[];
export function subscribe(m: Meta, offer: number | (Partial<Offer> & { einmal?: number }), now?: number): Meta;
export function cleanCent(v: unknown): number | null;
export function agreed(m: Meta | null, now?: number): number;
export function priceOf(m: Meta | null, now?: number): number;
export function cancel(m: Meta, now?: number): Meta;
export interface Wish { id: string; kind: string; text: string; at: number; state: string; answer: string }
export function addWish(list: Wish[], d: unknown, id: string, now?: number): Wish[] | "viele" | "voll" | null;
export function settle(m: Meta, now?: number): Meta;
export function cleanTiers(l: unknown): Offer[] | null;
export function offersFor(m: Meta | null, tiers?: Offer[]): Offer[];
export function active(s: { clients: { blocked?: boolean }[] }): number;
export function limitOf(m: Meta | null, now?: number): number;
export function canReopen(m: Meta | null, now?: number): boolean;
export function canCancel(m: Meta | null, now?: number): boolean;
export function orderKind(m: Meta, now?: number): LogEntry["kind"];
export const KONF: Record<string, string[]>;
export const VORHANG: string[];
export const START: { konf: KonfPreis; tiers: { id: string; max: number; cent: number; year: boolean }[] };
export function konfView(s: unknown, code: string, eigene?: unknown[], offen?: string[] | null): { eigen?: { id: string }[]; articles: { no: string; cent?: number }[]; name: string } | null;
export function konfOffen(m: Meta | null, now?: number): string[] | null;
export function konfOpen(m: Meta | null, now?: number): boolean;
export function konfStep(m: Meta, d: { tu: string; was?: string; cent?: number; einmal?: number }, preis: KonfPreis | null, by: LogEntry["by"], nr: string, now?: number, name?: string): Meta | string;
export interface KonfEinzeln { name: string; stand: string; until: number; open: boolean; cent: number; einmal: number; vertrag: number; from: number; zurueck: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean; einmal?: number }[] }
export function konfInfo(m: Meta, preis?: KonfPreis | null, now?: number, eigene?: { id: string; name: string }[]): { stand: string; until: number; open: boolean; eigen: KonfPreis | null; preis: KonfPreis; vertrag: number; from: number; tested: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean }[]; einzeln: Record<string, KonfEinzeln> };
export function cleanEigen(d: unknown): { id: string; artikel: string[] } | null;
