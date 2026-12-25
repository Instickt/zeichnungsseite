export interface Contract { from: number; cent: number; at: number; end?: number; max?: number; year?: boolean }
export interface Offer { id: string; max: number; cent: number; year: boolean }
export interface Meta { stand: string; until: number; contracts?: Contract[]; paid?: string[]; /** eingetragener Monatspreis netto */ cent?: number; tested?: number; log?: LogEntry[]; konf?: Meta }
export interface LogEntry { nr: string; at: number; kind: "bestellt" | "zurueck" | "gekuendigt" | "wechsel"; by: "lieferant" | "betreiber"; cent: number; max?: number; year?: boolean; from?: number; until?: number; test?: boolean; seen?: boolean; konf?: boolean }
export function note(before: Meta, next: Meta, kind: LogEntry["kind"], by: LogEntry["by"], nr: string, now?: number): Meta
export function cleanSupplier(s: unknown): (Record<string, unknown> & { articles: { no: string }[]; clients: { code: string }[] }) | null;
export function isOpen(m: Meta | null, now?: number): boolean;
export function viewFor(s: unknown, code: string): { clients: unknown[]; articles: { no: string }[] } | null;
export function monthStart(from: number, n: number): number;
export function months(m: Meta, now?: number): { id: string; cent: number; paid: boolean; year?: boolean }[];
export function subscribe(m: Meta, offer: number | Partial<Offer>, now?: number): Meta;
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
export const START: { konf: number; tiers: { id: string; max: number; cent: number; year: boolean }[] };
export function konfView(s: unknown, code: string, eigene?: unknown[]): { eigen?: { id: string }[]; articles: { no: string; cent?: number }[]; name: string } | null;
export function konfOpen(m: Meta | null, now?: number): boolean;
export function konfStep(m: Meta, d: { tu: string; cent?: number }, price: number, by: LogEntry["by"], nr: string, now?: number): Meta | string;
export function konfInfo(m: Meta, price?: number, now?: number): { stand: string; until: number; open: boolean; eigen: number; cent: number; vertrag: number; from: number; tested: boolean; zurueck: boolean; kuendbar: boolean; months: { id: string; cent: number; paid: boolean }[] };
export function cleanEigen(d: unknown): { id: string; artikel: string[] } | null;
