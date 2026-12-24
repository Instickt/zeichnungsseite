export interface Contract { from: number; cent: number; at: number; end?: number }
export interface Meta { stand: string; until: number; contracts?: Contract[]; paid?: string[]; /** eingetragener Monatspreis netto */ cent?: number; tested?: number }
export function cleanSupplier(s: unknown): (Record<string, unknown> & { articles: { no: string }[]; clients: { code: string }[] }) | null;
export function isOpen(m: Meta | null, now?: number): boolean;
export function viewFor(s: unknown, code: string): { clients: unknown[]; articles: { no: string }[] } | null;
export function monthStart(from: number, n: number): number;
export function months(m: Meta, now?: number): { id: string; cent: number; paid: boolean }[];
export function subscribe(m: Meta, cent: number, now?: number): Meta;
export function cleanCent(v: unknown): number | null;
export function agreed(m: Meta | null, now?: number): number;
export function priceOf(m: Meta | null, now?: number): number;
export function cancel(m: Meta, now?: number): Meta;
export interface Wish { id: string; kind: string; text: string; at: number; state: string; answer: string }
export function addWish(list: Wish[], d: unknown, id: string, now?: number): Wish[] | "viele" | "voll" | null;
