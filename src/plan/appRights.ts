/**
 * Rechte im Team der Betriebs-App (Wunsch des Betreibers, 25.12.2026): Der Hauptnutzer legt für jeden Mitarbeiter fest, was er
 * im Leitungsplan darf. Geprüft wird jeder Zugriff im Konto selbst, hier wird nur gezeigt, was geht.
 * Wer nicht angemeldet ist oder keinen Betrieb hat, merkt davon nichts.
 */
import { programAccount } from "../shop/cart";
import { appHere, askApp } from "./appSync";

export interface AppRights { plan: "nein" | "sehen" | "bearbeiten"; aufmass: boolean; angebote: boolean; rechnungen: boolean; euer: boolean }
const K = "bkbcadx-app-rechte-v1";
let mine: AppRights | null = null;
const listeners: (() => void)[] = [];

/** Unbekanntes und Fehlendes zählt als das kleinere Recht. null: Hauptnutzer oder gar kein Team */
export function readRights(v: unknown): AppRights | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>, plan = r.plan === "bearbeiten" || r.plan === "sehen" ? r.plan : "nein";
  return { plan, aufmass: plan === "bearbeiten" && r.aufmass === true, angebote: r.angebote === true, rechnungen: r.rechnungen === true, euer: r.euer === true };
}
export const rights = (): AppRights | null => mine;
/** Papier, Beleg oder Firmendaten: Gehört diese Art zu dem, was der Mitarbeiter darf? */
export const mayPaper = (r: AppRights | null, art: string): boolean => !r || (art === "angebot" ? r.angebote : art === "rechnung" ? r.rechnungen : art === "eintrag" || art === "euer" ? r.euer : r.angebote || r.rechnungen);
export const onRights = (f: () => void): void => { listeners.push(f); };

export function setRights(v: unknown): void {
  const next = readRights(v);
  try { if (next) localStorage.setItem(K, JSON.stringify(next)); else localStorage.removeItem(K); } catch { /* Speicher voll: beim nächsten Öffnen wird wieder gefragt */ }
  if (JSON.stringify(next) === JSON.stringify(mine)) return;
  mine = next; for (const f of listeners) f();
}
/** Beim Öffnen gelten sofort die zuletzt bekannten Rechte, danach die aus dem Konto. */
export async function loadRights(): Promise<void> {
  if (!appHere()) { if (mine && programAccount()) setRights(null); return; }
  try { const v = localStorage.getItem(K); if (v) setRights(JSON.parse(v)); } catch { /* unlesbar: gleich kommen die aus dem Konto */ }
  try { const d = await askApp("?darf"); if (d.konto) setRights(d.darf); else if (d.stand === "anmelden") setRights(null); } catch { /* ohne Internet bleiben die zuletzt bekannten */ }
}
