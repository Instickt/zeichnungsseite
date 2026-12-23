export class CustomerPage { constructor(ctx: unknown); fetch(r: Request): Promise<Response>; alarm(): Promise<void> }
export const HIT_AREAS: string[];
export function hitEvery(live: number): number;
export function newRoomCode(zufall?: () => number): string;
export class Registry {
  constructor(ctx: unknown);
  hit(d: { id: string; a: string; first?: boolean; n?: boolean; off?: boolean }, now?: number): Promise<{ s: number }>;
  stats(now?: number): Promise<{ live: number; areas: Record<string, number>; today: string; days: { day: string; visits: number; pages: number; max: number; areas: Record<string, number>; full: boolean }[] }>; constructor(ctx: unknown); fetch(r: Request): Promise<Response> }
declare const worker: { fetch(r: Request, env: unknown): Promise<Response> };
export default worker;
export type Choice = "alle" | "bearbeiter" | "aus";
export interface Rules { editing: boolean; chat: Choice; voice: Choice; max: number }
export function cleanRules(r: unknown): Rules;
export function allowed(role: "owner" | "edit" | "view", what: "edit" | "chat" | "voice", rules: Rules, perm?: { edit?: boolean; chat?: boolean; voice?: boolean } | null): boolean;
