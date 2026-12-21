export type Choice = "alle" | "bearbeiter" | "aus";
export interface Rules { editing: boolean; chat: Choice; voice: Choice }
export function cleanRules(r: unknown): Rules;
export function allowed(role: "owner" | "edit" | "view", what: "edit" | "chat" | "voice", rules: Rules): boolean;
