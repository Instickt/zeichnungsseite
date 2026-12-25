/**
 * „Meine Besprechungen“ im Konto: Name und Link, nie Ton, Bild oder Chat. Leiten darf nur, wer sie angelegt hat;
 * was das Team freigibt, steht ohne Leitung in der Liste.
 */
import { account, accountPossible, idForRoom, list, memory, otherAccount, reachable, remember, syncing, type AccountItem } from "../account";
import { ersetzeMeine, meine, type MeineBesprechung } from "./api";

export interface MeetingPlan { list: MeineBesprechung[]; push: MeineBesprechung[]; raeume: string[] }
/**
 * Gerät und Konto zusammenführen. `known`: Räume, die schon einmal auf beiden Seiten standen. Fehlt einer davon im Konto,
 * wurde er gelöscht; fehlt ein unbekannter, ist er hier neu. Reine Logik, damit sie sich prüfen lässt.
 */
export function mergeMeetings(here: MeineBesprechung[], there: AccountItem[], known: string[]): MeetingPlan {
  const was = new Set(known), remote = new Map(there.filter((i) => i.art === "besprechung" && i.room).map((i) => [i.room!, i])), local = new Map(here.map((b) => [b.room, b]));
  const push = here.filter((b) => b.leit && !was.has(b.room) && !remote.has(b.room));
  const all: MeineBesprechung[] = [...remote.values()].map((i) => ({ room: i.room!, title: i.name, leit: i.leit ?? local.get(i.room!)?.leit ?? "", at: local.get(i.room!)?.at ?? Date.parse(i.am) }));
  return { list: [...all, ...here.filter((b) => !remote.has(b.room) && !was.has(b.room))], push, raeume: [...remote.keys(), ...push.map((b) => b.room)] };
}
/** Gibt true zurück, wenn sich die Liste auf dem Gerät geändert hat. */
export async function syncMeetings(): Promise<boolean> {
  if (!syncing("besprechung")) return false;
  const l = await list(); if (l.ich !== memory().wem) { otherAccount(); return false; }
  const old = JSON.stringify(meine()), p = mergeMeetings(meine(), l.liste, memory().raeume);
  for (const b of p.push) await account({ art: "sichern", was: "besprechung", id: await idForRoom(b.room), basis: "", name: b.title, daten: { room: b.room, leit: b.leit } });
  ersetzeMeine(p.list); remember((m) => { m.raeume = p.raeume; });
  return JSON.stringify(meine()) !== old;
}
/** Aus der Liste entfernt oder beendet: eigene auch im Konto löschen */
export async function forgetMeeting(room: string): Promise<void> {
  if (!syncing("besprechung") || !memory().raeume.includes(room)) return;
  await account({ art: "weg", id: await idForRoom(room) });
}
/** Gibt es hier ein Konto mit der App? Nur dann erscheint der Knopf. */
export async function accountHere(): Promise<boolean> {
  if (!accountPossible()) return false; if (!reachable() || syncing("besprechung")) return true;
  try { await list(); return true; } catch { return false; }
}
