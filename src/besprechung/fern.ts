/**
 * Besprechung fernsteuern: Die Besprechung läuft in ihrem eigenen Tab (im Windows-Programm: eigenes Fenster), die
 * Startseite zeigt links, wer da ist, und schaltet Mikrofon, Kamera, Melden, Einlassen und Verlassen.
 * Beides spricht nur im selben Browser miteinander (BroadcastChannel), nichts davon geht über einen Server.
 */
import type { Rolle } from "./api";

export interface FernPerson { id: string; name: string; role: Rolle; mic: boolean; hand: boolean; me: boolean }
export interface FernStand {
  t: "stand"; room: string; title: string; role: Rolle; max: number; since: number;
  /** false = noch im Warteraum oder beim Verbinden */
  drin: boolean;
  mic: boolean; cam: boolean; hand: boolean; stumm: boolean; unread: number;
  people: FernPerson[]; waiting: { id: string; name: string }[];
}
export type FernBefehl = "mic" | "cam" | "hand" | "alleStumm" | "einlassen" | "abweisen" | "gehen" | "beenden";
export type FernNachricht = FernStand
  | { t: "aus"; room: string }
  | { t: "hinweis"; room: string; text: string }
  | { t: "frage" }
  | { t: "befehl"; room: string; was: FernBefehl; id?: string };

export function fernKanal(on: (m: FernNachricht) => void): (m: FernNachricht) => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const c = new BroadcastChannel("bkb-besprechung-fern");
  c.onmessage = (e) => { if (e.data && typeof e.data.t === "string") on(e.data as FernNachricht); };
  return (m) => c.postMessage(m);
}

/* ---------- Start von der Startseite: Angaben für den neuen Tab ---------- */
const START_KEY = "bkb-besprechung-start";
export interface StartWunsch { title: string; name: string; mic: boolean; cam: boolean; at: number }
export function merkeStart(w: StartWunsch, storage: Storage = localStorage): void { try { storage.setItem(START_KEY, JSON.stringify(w)); } catch { /* privat: der Tab zeigt dann seine Startseite */ } }
/** einmal abholen; älter als eine Minute zählt nicht mehr (z. B. alter Tab neu geladen) */
export function holeStart(now = Date.now(), storage: Storage = localStorage): StartWunsch | null {
  try {
    const w = JSON.parse(storage.getItem(START_KEY) ?? "null") as StartWunsch | null;
    storage.removeItem(START_KEY);
    return w && typeof w.name === "string" && w.name && typeof w.title === "string" && now - w.at < 60_000 ? w : null;
  } catch { return null; }
}
