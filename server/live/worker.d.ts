export class CustomerPage { constructor(ctx: unknown); fetch(r: Request): Promise<Response>; alarm(): Promise<void> }
export class Registry { constructor(ctx: unknown); fetch(r: Request): Promise<Response> }
declare const worker: { fetch(r: Request, env: unknown): Promise<Response> };
export default worker;
export type Choice = "alle" | "bearbeiter" | "aus";
export interface Rules { editing: boolean; chat: Choice; voice: Choice; max: number }
export function cleanRules(r: unknown): Rules;
export function allowed(role: "owner" | "edit" | "view", what: "edit" | "chat" | "voice", rules: Rules, perm?: { edit?: boolean; chat?: boolean; voice?: boolean } | null): boolean;
