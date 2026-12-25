/** Team, Termine und Aufgaben aus dem Konto. Es wird nur gelesen, von diesem Gerät geht dabei nichts hinaus. */
import { account } from "../account";
import type { Mensch, TafelDaten } from "./tafel";
export type { Mensch } from "./tafel";
let last: { d: TafelDaten; at: number } | null = null;
const heard = new Set<(l: Mensch[]) => void>();
export async function tafelDaten(): Promise<TafelDaten> {
  const d = await account({ art: "tafel" }) as unknown as TafelDaten;
  if (!Array.isArray(d.team)) throw new Error("konto"); // Shop kennt die Tafel noch nicht
  last = { d, at: Date.now() }; for (const f of heard) f(d.team);
  return d;
}
/** Das Team, höchstens fünf Minuten alt */
export const teamNow = async (): Promise<Mensch[]> => (last && Date.now() - last.at < 300_000 ? last.d : await tafelDaten()).team;
/** Meldet sich, sobald das Team bekannt ist oder sich ändert */
export const onTeam = (f: (l: Mensch[]) => void): void => { heard.add(f); if (last) f(last.d.team); };
