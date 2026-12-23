export interface Contract { from: number; cent: number; at: number; end?: number }
export interface Meta { stand: string; until: number; contracts?: Contract[]; paid?: string[]; tested?: number }
export function cleanSupplier(s: unknown): (Record<string, unknown> & { articles: { no: string }[]; clients: { code: string }[] }) | null;
export function isOpen(m: Meta | null, now?: number): boolean;
export function viewFor(s: unknown, code: string): { clients: unknown[]; articles: { no: string }[] } | null;
export function monthStart(from: number, n: number): number;
export function months(m: Meta, now?: number): { id: string; cent: number; paid: boolean }[];
export function subscribe(m: Meta, cent: number, now?: number): Meta;
export function cancel(m: Meta, now?: number): Meta;
