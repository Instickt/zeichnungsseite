/**
 * Fragen vor dem Warenkorb: Wo steht das Außengerät, läuft das Kondenswasser von selbst ab? Daraus kommen Konsole und
 * Kondensatpumpe dazu, zur Wahl von günstig bis zur besten Lösung. Artikel und Preise kommen immer aus dem Shop.
 */
import { deviceHeight } from "../plan/deviceHeight";
import { strandOf } from "../plan/levels";
import type { Device, DeviceKind, PlanPage, PlanProject } from "../plan/model";
import { deviceOfEnd, endHeight } from "../plan/network";
import { lineRuns } from "../plan/runs3d";
import type { Match, Offer } from "./match";
import type { Need, What } from "./needs";

export type Place = "wand" | "boden" | "keine" | "plan";
export type Tier = "guenstig" | "empfohlen" | "beste";
export type Part = "bracket" | "pump";
export const TIERS: [Tier, string][] = [["guenstig", "Günstig"], ["empfohlen", "Empfehlung"], ["beste", "Das Beste"]];
export interface Answers {
  /** wohin das Außengerät kommt; „plan“ = jedes so, wie es im Plan steht */
  place?: Place;
  pump?: boolean;
  /** gewählte Stufe je Art; fehlt sie, gilt die eigene Auswahl in der Liste */
  tier: Partial<Record<Part, Tier>>;
  /** Stand des Plans bei der Antwort: Wird dort eine Konsole oder Pumpe geändert, fragen wir neu */
  seen: string;
}
export const NO_ANSWERS = (): Answers => ({ tier: {}, seen: "" });
/** Gespeicherte Antworten prüfen, Unlesbares fällt weg */
export function readAnswers(v: unknown): Answers | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<Answers>, a: Answers = { tier: {}, seen: typeof o.seen === "string" ? o.seen : "" };
  if (["wand", "boden", "keine", "plan"].includes(o.place as string)) a.place = o.place;
  if (typeof o.pump === "boolean") a.pump = o.pump;
  for (const p of ["bracket", "pump"] as Part[]) if (TIERS.some(([t]) => t === o.tier?.[p])) a.tier[p] = o.tier![p];
  return a;
}

const OUTDOOR: DeviceKind[] = ["aussengeraet", "aussengeraet-gross"];
const INDOOR: DeviceKind[] = ["wandgeraet", "truhengeraet", "deckengeraet", "kanalgeraet", "standgeraet", "kassette", "einweg-kassette"];
/** Deckenkassetten haben die Pumpe meist schon eingebaut */
const BUILT_IN: DeviceKind[] = ["kassette", "einweg-kassette"];

export interface Situation {
  outdoor: Device[];
  /** Innengeräte, die für eine Pumpe zählen */
  indoor: Device[];
  /** nur Deckenkassetten gezeichnet */
  cassettes: boolean;
  /** Konsole je Außengerät im Plan: alle gleich, gemischt oder offen */
  drawn: Place | "";
  /** Pumpen im Plan */
  pumps: number;
  /** Leitung steigt hinter einem Innengerät an, bis auf diese Höhe in mm */
  rises: number | null;
  /** Tiefe des größten Außengeräts in mm, null = nicht eingetragen */
  depth: number | null;
  /** Gerät mit zwei Lüftern, also schwer */
  big: boolean;
  seen: string;
}

/** Steigt die Leitung hinter dem Innengerät? Dann läuft das Wasser nicht von selbst ab. */
function risesFrom(page: PlanPage, d: Device): number | null {
  let top: number | null = null;
  const runs = lineRuns(page, (e) => e.type === "pipe" && (e.kind === "kondensat" || e.kind.startsWith("kaelte")));
  for (const { line } of runs) for (const atStart of [true, false]) {
    if (deviceOfEnd(page, line, atStart)?.id !== d.id) continue;
    const at = endHeight(page, line, atStart); if (at === null) continue;
    const from = d.mountHeight === null ? at : Math.min(at, d.mountHeight + deviceHeight(d.kind, d.width ?? 900, d.depth ?? 250));
    const strand = strandOf(page, line), high = Math.max(...runs.filter((r) => strand.includes(r.line)).flatMap((r) => [...r.points, ...(r.riser ?? [])].map((p) => p.z)));
    // unter 15 cm ist es nur die Lage am Gerät, keine Steigung
    if (high - from > 150) top = Math.max(top ?? 0, Math.round(high));
  }
  return top;
}

/** Klimaanlage im Plan? Sonst gibt es nichts zu fragen (null). */
export function situation(p: PlanProject, items: Need[]): Situation | null {
  const devices = p.pages.flatMap((g) => g.elements.flatMap((e) => (e.type === "device" ? [{ g, e }] : []))), of = (k: DeviceKind[]) => devices.filter((x) => k.includes(x.e.kind));
  const outdoor = of(OUTDOOR).map((x) => x.e), all = of(INDOOR), plain = all.filter((x) => !BUILT_IN.includes(x.e.kind)), indoor = plain.length ? plain : all;
  if (!outdoor.length && !all.length && !items.some((n) => n.what?.type === "pair")) return null;
  const mounts = new Set(outdoor.map((d) => d.mount ?? "")), pumps = of(["kondensatpumpe"]);
  const drawn = !outdoor.length || (mounts.size === 1 && mounts.has("")) ? "" : mounts.size === 1 ? ([...mounts][0] as Place) : "plan";
  const highs = plain.map((x) => risesFrom(x.g, x.e)).filter((z): z is number => z !== null), depths = outdoor.flatMap((d) => (d.width && d.depth ? [Math.min(d.width, d.depth)] : []));
  return {
    outdoor, indoor: indoor.map((x) => x.e), cassettes: !!all.length && !plain.length, drawn, pumps: pumps.length,
    rises: highs.length ? Math.max(...highs) : null, depth: depths.length ? Math.max(...depths) : null, big: outdoor.some((d) => d.kind === "aussengeraet-gross"),
    seen: [...outdoor.filter((d) => d.mount).map((d) => `${d.id}:${d.mount}`), ...pumps.map((x) => x.e.id)].sort().join(","),
  };
}

export interface Advice { pump: boolean; why: string }
export function advice(s: Situation): Advice {
  if (s.pumps) return { pump: true, why: "In deinem Plan ist eine Pumpe eingezeichnet." };
  if (s.rises !== null) return { pump: true, why: `Deine Leitung steigt hinter dem Innengerät bis auf ${(s.rises / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m. Dort läuft das Wasser nicht von selbst hoch.` };
  if (s.cassettes) return { pump: false, why: "Deckenkassetten haben meist schon eine Pumpe eingebaut. Schau in die Anleitung vom Gerät." };
  return { pump: false, why: "Geht die Leitung vom Innengerät nur nach unten, brauchst du keine Pumpe. Das ist günstiger und leiser." };
}

const bracket = (mount: "wand" | "boden", qty: number): Need => {
  const what: What = { type: "bracket", mount };
  return { key: JSON.stringify(what), text: mount === "wand" ? "Wandkonsole" : "Bodenkonsole", spec: "", unit: "Stk", qty, pieces: [], split: false, what, open: "", asked: true };
};
/** Antworten in den Bedarf übernehmen. Ohne Antwort bleibt alles, wie es im Plan steht. */
export function withAnswers(items: Need[], s: Situation | null, a: Answers | null): Need[] {
  if (!s || !a) return items;
  let out = items.map((n) => ({ ...n }));
  const add = (n: Need) => { const same = out.find((x) => x.key === n.key); if (same) { same.qty = (same.qty ?? 0) + n.qty!; same.asked = true; } else out.push(n); };
  if (a.place && a.place !== s.drawn) {
    // Nur die Klimageräte gehören zur Frage, Konsolen für eine Wärmepumpe bleiben stehen
    for (const d of s.outdoor) {
      const own = out.find((n) => n.what?.type === "bracket" && n.what.mount === d.mount && (n.what.no ?? "") === (d.mountItem?.no ?? ""));
      if (own && a.place !== "plan") own.qty = (own.qty ?? 0) - 1;
    }
    out = out.filter((n) => n.what?.type !== "bracket" || (n.qty ?? 0) > 0);
    if (a.place === "wand" || a.place === "boden") add(bracket(a.place, Math.max(1, s.outdoor.length)));
  }
  if (a.pump === false) out = out.filter((n) => n.what?.type !== "pump");
  else if (a.pump && !out.some((n) => n.what?.type === "pump")) add({ key: '{"type":"pump"}', text: "Kondensatpumpe", spec: "", unit: "Stk", qty: Math.max(1, s.indoor.length), pieces: [], split: false, what: { type: "pump" }, open: "", asked: true });
  return out;
}
export const partOf = (n: Need): Part | null => (n.what?.type === "bracket" ? "bracket" : n.what?.type === "pump" ? "pump" : null);

export interface Choice { tier: Tier; offer: Offer; why: string }
const nums = (t: string): number[] => /(\d+)\s*x\s*(\d+)\s*x\s*(\d+)\s*mm/.exec(t)?.slice(1).map(Number) ?? [];
const nameOf = (o: Offer) => `${o.article.name} ${o.choice}`;
/** Traglast in kg, wie sie im Namen steht; null = nicht genannt */
const loadOf = (t: string): number | null => { const two = /(\d+)\s*\+\s*(\d+)\s*kg/i.exec(t), one = /(\d+)\s*kg/i.exec(t); return two ? Number(two[1]) + Number(two[2]) : one ? Number(one[1]) : null; };
const carries = (o: Offer) => { const kg = loadOf(nameOf(o)); return kg ? `Trägt ${kg} kg. ` : ""; };

/** Angaben zu Pumpen von den Artikelseiten im Shop (geprüft am 25.12.2026). Fehlt der Artikel, fällt der Satz weg. */
const PUMPS: { re: RegExp; tier?: Tier; wall?: boolean; why: string }[] = [
  { re: /^Kondensatpumpe Sauermann Omega Pack SI-20/, tier: "empfohlen", wall: true, why: "Leise mit 22 dB. Abdeckung in Weiß und Befestigung sind dabei, sie sitzt direkt unter dem Wandgerät." },
  { re: /^Siccom Flowatch Silence DT20/, tier: "empfohlen", why: "Sehr leise und klein, für Klimaanlagen bis 20 kW." },
  { re: /^Aspen Silent\+ Mini Aqua - 213/, tier: "beste", why: "Besonders leise mit 16 dB(A) und stark, schafft bis zu 35 Liter in der Stunde." },
  { re: /^Airli B-40/, why: "Mit kleinem Wassertank, schafft bis zu 40 Liter in der Stunde." },
];

/** Bis zu drei Vorschläge, der günstigste zuerst. Was nicht zum Gerät passt oder ausverkauft ist, kommt nicht vor. */
export function choices(m: Match, s: Situation): Choice[] {
  const out: Choice[] = [], put = (tier: Tier, offer: Offer | undefined, why: string) => { if (offer && !out.some((c) => c.offer.id === offer.id)) out.push({ tier, offer, why }); };
  const cheapest = (l: Offer[]) => [...l].sort((a, b) => a.price - b.price)[0] as Offer | undefined, w = m.need.what;
  if (w?.type === "pump") {
    const small = m.offers.filter((o) => o.article.groups.some((g) => g === "o:kondensat/Pumpen")), first = cheapest(small), wall = s.indoor.length > 0 && s.indoor.every((d) => d.kind === "wandgeraet");
    const known = (t: Tier) => PUMPS.filter((p) => p.tier === t && (!p.wall || wall)).map((p) => ({ p, o: small.find((o) => p.re.test(o.article.name)) })).find((x) => x.o);
    const mid = known("empfohlen"), top = known("beste");
    put("guenstig", first, PUMPS.find((p) => first && p.re.test(first.article.name))?.why ?? "Die günstigste Pumpe im Shop.");
    put("empfohlen", mid?.o, mid?.p.why ?? ""); put("beste", top?.o, top?.p.why ?? "");
  } else if (w?.type === "bracket" && w.mount === "wand") {
    const need = (s.depth ?? 350) + 70, min = s.big ? 150 : 100;
    const fit = m.offers.filter((o) => {
      const t = nameOf(o), n = nums(t), arm = n.length ? (n[0] < 100 ? n[2] : n[0]) : 0, kg = loadOf(t);
      return /Traverse|\bSet\b/i.test(o.article.name) && !/isolierte Außenw/i.test(t) && arm >= need && (kg === null ? !s.big : kg >= min);
    });
    const first = cheapest(fit), damp = cheapest(fit.filter((o) => /dämpfer/i.test(nameOf(o)))), strong = cheapest(fit.filter((o) => o !== first && (loadOf(nameOf(o)) ?? 0) >= 200 && !/edelstahl/i.test(nameOf(o)))), steel = cheapest(fit.filter((o) => /edelstahl/i.test(nameOf(o))));
    put("guenstig", first, `${first ? carries(first) : ""}Einfach und solide.`);
    if (s.big) put("empfohlen", strong, `${strong ? carries(strong) : ""}Mit Reserve für schwere Geräte.`);
    else put("empfohlen", damp, "Verzinkt und mit Dämpfern, dadurch brummt es weniger an der Hauswand.");
    put("beste", steel, `${steel ? carries(steel) : ""}Aus Edelstahl, rostet nicht.`);
  } else if (w?.type === "bracket") {
    const need = (s.depth ?? 350) + 50, fit = m.offers.filter((o) => nums(nameOf(o))[0] >= need), first = cheapest(fit), h = (o: Offer) => nums(nameOf(o))[2], cm = (o: Offer) => (h(o) / 10).toLocaleString("de-DE");
    const long = first && nums(nameOf(first))[0] < 600 ? cheapest(fit.filter((o) => nums(nameOf(o))[0] >= 600)) : undefined, tallest = Math.max(0, ...fit.map(h)), tall = tallest > 100 ? cheapest(fit.filter((o) => h(o) === tallest)) : undefined;
    put("guenstig", first, "Zwei Gummisockel, dämpfen und stehen einfach auf dem Boden.");
    put("empfohlen", long, long ? `${nums(nameOf(long))[0] / 10} cm lang, dadurch steht das Gerät sicherer.` : "");
    put("beste", tall, tall ? `${cm(tall)} cm hoch, mit mehr Abstand zu Schnee, Laub und Wasser.` : "");
  }
  return out;
}
/** Vorschlag zur gewünschten Stufe; gibt es die nicht, der nächste darunter, sonst der günstigste */
export const pick = (l: Choice[], t: Tier): Choice | null => { const order = TIERS.map(([k]) => k); for (let i = order.indexOf(t); i >= 0; i--) { const c = l.find((x) => x.tier === order[i]); if (c) return c; } return l[0] ?? null; };
