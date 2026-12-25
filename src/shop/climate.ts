/**
 * Klimaleitung: Wer eine Kältemittelleitung 1/4" + 3/8" zeichnet, braucht daneben Stromkabel und Kondensatleitung.
 * Es gibt zwei Wege dorthin: das KlimaSET (alles in einem, auf Länge) oder jedes Teil einzeln. Was der Plan schon
 * selbst enthält, zählt; nur was fehlt, kommt in der Länge der Klimaleitung dazu.
 */
import { isBlack, type Colour, type Match, type Offer } from "./match";
import type { Need } from "./needs";

export type Way = "set" | "einzeln";
export const isClimate = (n: Need): boolean => { const w = n.what; return !n.open && w?.type === "pair" && w.liquid.inch === "1/4" && w.suction.inch === "3/8"; };
export const isSet = (o: Offer): boolean => o.article.groups.some((g) => g.startsWith("o:leitungen/Sets"));
const CABLE = "5x1.5", HOSE = 16;

/** Stromkabel und Kondensatleitung ergänzen, wenn sie neben der Klimaleitung nicht gezeichnet sind */
export function withCompanions(items: Need[]): Need[] {
  const main = items.find(isClimate); if (!main || !main.qty) return items;
  const add = (key: string, text: string, spec: string, what: Need["what"]): Need => ({ key, text, spec, unit: "m", qty: main.qty, pieces: [...main.pieces], split: main.split, what, open: "", along: true, added: true });
  const out = [...items], at = out.indexOf(main) + 1;
  if (!items.some((n) => n.along && n.kind === "kondensat")) out.splice(at, 0, add("klima|kondensat", "Kondensatleitung", `${HOSE} mm`, { type: "drain", size: { d: HOSE } }));
  if (!items.some((n) => n.along && n.kind === "elektro")) out.splice(at, 0, add("klima|strom", "Stromkabel", "NYM-J 5×1,5 mm²", { type: "power", cores: CABLE }));
  return out;
}

/** Je nach Weg nur die Sets in der gewünschten Farbe oder nur die einzelnen Leitungen anbieten */
export const setIn = (o: Offer, colour: Colour): boolean => isSet(o) && isBlack(o) === (colour === "schwarz");
export function byWay(m: Match, way: Way, colour: Colour = "weiss"): Match {
  if (!isClimate(m.need)) return m;
  return { ...m, offers: m.offers.filter((o) => (way === "set" ? setIn(o, colour) : !isSet(o))) };
}
/** Steckt diese Leitung schon im gewählten Set? Nur gleiche Art, und nur wenn das Set lang genug ist. */
export function inSet(n: Need, set: Offer): boolean {
  if (!n.along || n.open || n.qty === null) return false;
  const w = n.what, metres = set.takes.reduce((s, t) => s + t.count * t.metres, 0);
  return n.qty <= metres + 1e-6 && ((w?.type === "drain" && w.size.d === HOSE) || (w?.type === "power" && /^[345]x1\.5$/.test(w.cores)));
}
