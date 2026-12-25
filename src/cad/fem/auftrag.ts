/** Aus den Eingaben (Einheiten wie im Fenster) wird der Auftrag an den Rechenkern (mm, N, MPa, t, mW). Nennt alles, was noch fehlt. */
import { evalExpr } from "../model3d";
import { findeWerkstoff } from "./werkstoffe";
import type { FemSetup, FemWerkstoff, KernAuftrag, KernKoerper, KernLager, KernLast, Lager, Last, LastArt, LagerArt, Netzstufe, Richtung, StudienArt, V3, WaermeArt } from "./typen";

export interface GeoFlaeche { tag: number; koerper: number; typ: string; mitte: V3; n: V3; inhalt: number; achse?: { p: V3; d: V3; r: number } }
export interface FemGeo { koerper: (KernKoerper & { id: string })[]; flaechen: GeoFlaeche[]; box: [V3, V3] }
/** gefundene Flächen (Nummern) und Kanten (Linienzüge) je Lager/Last */
export type Orte = Map<string, { flaechen: number[]; kanten: number[][]; fehlt: number }>;

export const LAGER: Record<LagerArt, { name: string; kurz: string; kante: boolean }> = {
  fest: { name: "Feste Einspannung", kurz: "hält in alle Richtungen fest", kante: true },
  gleit: { name: "Gleitlager", kurz: "hält nur senkrecht zur Fläche, seitlich frei", kante: false },
  zylinder: { name: "Bolzen / Welle", kurz: "runde Fläche: radial, längs und Drehung einzeln sperren", kante: false },
  weg: { name: "Vorgegebener Weg", kurz: "schiebt die Fläche um ein Maß", kante: true },
  auflage: { name: "Auflage", kurz: "trägt nur Druck, darf abheben", kante: false },
  feder: { name: "Elastische Lagerung", kurz: "gibt nach wie Gummi oder Boden", kante: false },
};
export interface LastInfo { name: string; kurz: string; einheit: string; ganz?: boolean; kante?: boolean; waerme?: boolean }
export const LASTEN: Record<LastArt | WaermeArt, LastInfo> = {
  kraft: { name: "Kraft", kurz: "Gesamtkraft, verteilt auf die Flächen oder Kanten", einheit: "N", kante: true },
  druck: { name: "Druck", kurz: "gleicher Druck senkrecht auf die Fläche", einheit: "MPa" },
  moment: { name: "Drehmoment", kurz: "verdreht die Fläche um eine Achse", einheit: "Nm" },
  lagerkraft: { name: "Lagerkraft", kurz: "Bolzen drückt einseitig in die Bohrung", einheit: "N" },
  wasser: { name: "Wasserdruck", kurz: "steigt mit der Tiefe unter dem Spiegel", einheit: "g/cm³" },
  gewicht: { name: "Eigengewicht", kurz: "Schwerkraft oder Beschleunigung für das ganze Teil", einheit: "g", ganz: true },
  drehzahl: { name: "Fliehkraft", kurz: "das ganze Teil dreht sich", einheit: "U/min", ganz: true },
  temperatur: { name: "Temperaturänderung", kurz: "das ganze Teil wird warm oder kalt und dehnt sich", einheit: "°C", ganz: true },
  tfest: { name: "Feste Temperatur", kurz: "die Fläche hat genau diese Temperatur", einheit: "°C", waerme: true },
  leistung: { name: "Wärmeleistung", kurz: "Watt, die in die Fläche hineinfließen", einheit: "W", waerme: true },
  luft: { name: "Luft / Flüssigkeit", kurz: "kühlt oder wärmt die Fläche", einheit: "W/(m²K)", waerme: true },
  strahlung: { name: "Abstrahlung", kurz: "Wärmestrahlung an die Umgebung", einheit: "", waerme: true },
  quelle: { name: "Wärme im Teil", kurz: "das ganze Teil erzeugt Wärme (Strom, Reibung)", einheit: "W", ganz: true, waerme: true },
};
export const NETZSTUFEN: Record<Netzstufe, { name: string; ziel: number; kurz: string }> = {
  schnell: { name: "Schnell", ziel: 9000, kurz: "erster Eindruck in wenigen Sekunden" },
  normal: { name: "Normal", ziel: 25000, kurz: "für die meisten Teile richtig" },
  fein: { name: "Fein", ziel: 60000, kurz: "genauer, dauert deutlich länger" },
  sehrfein: { name: "Sehr fein", ziel: 120000, kurz: "braucht viel Speicher und Geduld" },
};
/** Welche Lasten gibt es in welcher Studie? */
export const passt = (st: StudienArt, art: LastArt | WaermeArt): boolean => (LASTEN[art].waerme ? st === "waerme" : st === "waerme" ? false : true);

const ACHSE: Record<string, V3> = { x: [1, 0, 0], "-x": [-1, 0, 0], y: [0, 1, 0], "-y": [0, -1, 0], z: [0, 0, 1], "-z": [0, 0, -1] };
const len = (v: V3) => Math.hypot(...v);
const mal = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s];

export class Werte {
  constructor(private p: Record<string, number>) {}
  zahl(s: string | undefined, name: string, o: { leer?: number; min?: number; ueber?: number } = {}): number {
    if (!s?.trim()) { if (o.leer !== undefined) return o.leer; throw new Error(`${name}: Wert fehlt.`); }
    let v: number;
    try { v = evalExpr(s, this.p); } catch (e) { throw new Error(`${name}: ${e instanceof Error ? e.message : "ungültig"}.`); }
    if (!Number.isFinite(v)) throw new Error(`${name}: ungültig.`);
    if (o.ueber !== undefined && !(v > o.ueber)) throw new Error(`${name}: muss größer als ${o.ueber} sein.`);
    if (o.min !== undefined && v < o.min) throw new Error(`${name}: darf nicht kleiner als ${o.min} sein.`);
    return v;
  }
}
/** Richtung als Einheitsvektor; „normal“ = in die Fläche hinein */
export function richtung(r: Richtung | undefined, vektor: [string, string, string] | undefined, w: Werte, normal: V3 | null): V3 | null {
  if (!r || r === "normal") return normal ? mal(normal, -1) : null;
  if (r !== "frei") return ACHSE[r];
  const v = (vektor ?? ["", "", ""]).map((x, i) => w.zahl(x, `Richtung ${"xyz"[i]}`, { leer: 0 })) as V3;
  if (!(len(v) > 0)) throw new Error("Richtung: mindestens eine Zahl eintragen.");
  return mal(v, 1 / len(v));
}

function lager(l: Lager, nr: number, o: { flaechen: number[]; kanten: number[][] }, g: FemGeo, w: Werte): KernLager {
  const k: KernLager = { id: nr, art: l.art, flaechen: o.flaechen, kanten: LAGER[l.art].kante ? o.kanten : [] };
  if (l.art === "zylinder") {
    const f = o.flaechen.map((t) => g.flaechen[t]).find((x) => x?.achse);
    if (!f) throw new Error("bitte eine runde Fläche (Bohrung oder Bolzen) antippen.");
    k.achse = { p: f.achse!.p, d: f.achse!.d }; k.radial = l.radial !== false; k.axial = !!l.axial; k.dreh = !!l.dreh;
    if (!k.radial && !k.axial && !k.dreh) throw new Error("mindestens eine Richtung sperren.");
  } else if (l.art === "weg") {
    k.weg = (l.weg ?? ["", "", ""]).map((x, i) => (x.trim() ? w.zahl(x, `Weg ${"xyz"[i]}`) : null));
    if (k.weg.every((x) => x === null)) throw new Error("mindestens einen Weg eintragen (0 = festhalten).");
  } else if (l.art === "feder") { k.kn = w.zahl(l.kn, "Steifigkeit senkrecht", { ueber: 0 }); k.kt = w.zahl(l.kt, "Steifigkeit quer", { leer: 0, min: 0 }); }
  return k;
}
export function lastFuer(l: Last, o: { flaechen: number[]; kanten: number[][] }, g: FemGeo, w: Werte): KernLast {
  const fl = o.flaechen, f0 = fl.map((t) => g.flaechen[t]).find(Boolean), info = LASTEN[l.art];
  const eben = f0 && f0.typ === "PLANE" && fl.every((t) => g.flaechen[t].typ === "PLANE" && Math.abs(g.flaechen[t].n[0] - f0.n[0]) + Math.abs(g.flaechen[t].n[1] - f0.n[1]) + Math.abs(g.flaechen[t].n[2] - f0.n[2]) < 1e-3);
  const v = (x: { ueber?: number; min?: number; leer?: number } = {}) => w.zahl(l.wert, info.name, x);
  switch (l.art) {
    case "kraft": {
      const d = richtung(l.richtung, l.vektor, w, eben ? f0.n : null);
      const punkt = l.punkt ? l.punkt.map((x, i) => w.zahl(x, `Angriffspunkt ${"xyz"[i]}`)) as V3 : undefined;
      if (!d) { if (!fl.length) throw new Error("bei Kanten bitte eine Richtung wählen."); if (punkt) throw new Error("für einen Angriffspunkt bitte eine Richtung wählen."); return { art: "normalkraft", flaechen: fl, N: v() }; }
      return { art: "kraft", flaechen: fl, kanten: o.kanten, F: mal(d, v()), ...(punkt ? { punkt } : {}) };
    }
    case "druck": return { art: "druck", flaechen: fl, p: v() };
    case "moment": {
      const d = l.richtung && l.richtung !== "normal" ? richtung(l.richtung, l.vektor, w, null) : f0?.achse?.d ?? f0?.n ?? null;
      if (!d) throw new Error("bitte eine Drehachse wählen.");
      return { art: "moment", flaechen: fl, M: mal(d, v() * 1000) };
    }
    case "lagerkraft": {
      const a = f0?.achse;
      if (!a) throw new Error("bitte eine Bohrung oder einen Bolzen antippen.");
      const d = richtung(l.richtung === "normal" || !l.richtung ? (Math.abs(a.d[2]) < 0.9 ? "-z" : "-x") : l.richtung, l.vektor, w, null)!;
      const c = d[0] * a.d[0] + d[1] * a.d[1] + d[2] * a.d[2], q: V3 = [d[0] - c * a.d[0], d[1] - c * a.d[1], d[2] - c * a.d[2]];
      if (len(q) < 0.2) throw new Error("die Richtung muss quer zur Bohrung liegen.");
      return { art: "lagerkraft", flaechen: fl, F: mal(q, v({ ueber: 0 }) / len(q)) };
    }
    case "wasser": return { art: "wasser", flaechen: fl, rg: w.zahl(l.wert, "Dichte", { leer: 1, ueber: 0 }) * 1e-9 * 9810, unten: [0, 0, -1], spiegel: -w.zahl(l.z, "Höhe vom Wasserspiegel") };
    case "gewicht": return { art: "masse", a: mal(richtung(l.richtung === "normal" || !l.richtung ? "-z" : l.richtung, l.vektor, w, null)!, w.zahl(l.wert, "Vielfaches der Erdbeschleunigung", { leer: 1 }) * 9810), p: [0, 0, 0], d: [0, 0, 1], omega: 0 };
    case "drehzahl": {
      const a = f0?.achse, d = l.richtung && l.richtung !== "normal" ? richtung(l.richtung, l.vektor, w, null)! : a?.d ?? ([0, 0, 1] as V3);
      const p = a?.p ?? ((l.punkt ?? ["0", "0", "0"]).map((x, i) => w.zahl(x, `Achse durch ${"xyz"[i]}`, { leer: 0 })) as V3);
      return { art: "masse", a: [0, 0, 0], p, d, omega: (v({ min: 0 }) * 2 * Math.PI) / 60 };
    }
    case "temperatur": return { art: "temperatur", T: v(), ref: w.zahl(l.umgebung, "spannungsfrei bei", { leer: 20 }) };
    case "tfest": return { art: "tfest", flaechen: fl, T: v({ min: -273.15 }) };
    case "leistung": return { art: "strom", flaechen: fl, P: v() * 1000 };
    case "luft": return { art: "film", flaechen: fl, h: v({ ueber: 0 }) * 1e-3, Ta: w.zahl(l.umgebung, "Umgebung", { leer: 20 }), eps: 0 };
    case "strahlung": { const e = w.zahl(l.eps, "Emissionsgrad", { ueber: 0 }); if (e > 1) throw new Error("Emissionsgrad: höchstens 1."); return { art: "film", flaechen: fl, h: 0, Ta: w.zahl(l.umgebung, "Umgebung", { leer: 20 }), eps: e }; }
    case "quelle": return { art: "quelle", P: v() * 1000 };
  }
}

export interface Bereit { auftrag: KernAuftrag | null; /** je Eintrag: wozu (id oder Schritt) und was fehlt */ fehlt: { bei: string; text: string }[]; werkstoffe: (FemWerkstoff | null)[] }
export function baueAuftrag(s: FemSetup, g: FemGeo, orte: Orte, werte: Record<string, number>, facetten = false): Bereit {
  const w = new Werte(werte), fehlt: Bereit["fehlt"] = [], st = s.studie, warm = st === "waerme", spannung = !warm || !!s.opt.waermespannung;
  const leer = { flaechen: [], kanten: [], fehlt: 0 };
  const hole = (bei: string, name: string, fn: () => void) => { try { fn(); } catch (e) { fehlt.push({ bei, text: `${name}: ${e instanceof Error ? e.message : String(e)}` }); } };
  const werkstoffe = g.koerper.map((k) => findeWerkstoff(s.proKoerper?.[k.id] ?? s.werkstoff, s.eigen));
  const wl = werkstoffe.map((m) => {
    if (!m) return null;
    const need = (v: number, was: string) => { if (!(v > 0)) fehlt.push({ bei: "werkstoff", text: `Werkstoff „${m.name}“: ${was} fehlt.` }); };
    if (spannung) { need(m.E, "E-Modul"); if (!(m.nu >= 0 && m.nu < 0.5)) fehlt.push({ bei: "werkstoff", text: "Querkontraktionszahl: zwischen 0 und 0,49." }); }
    if (st === "schwingung" || s.lasten.some((l) => !l.aus && (l.art === "gewicht" || l.art === "drehzahl"))) need(m.rho, "Dichte");
    if (warm) { need(m.k, "Wärmeleitfähigkeit"); if (s.opt.zeit?.trim()) { need(m.rho, "Dichte"); need(m.cp, "Wärmekapazität"); } }
    if (st === "festigkeit" && s.opt.fliessen && !(m.re > 0)) fehlt.push({ bei: "werkstoff", text: `„${m.name}“ hat keine Streckgrenze, Fließen lässt sich damit nicht rechnen.` });
    return { E: m.E, nu: m.nu, rho: m.rho * 1e-9, alpha: m.alpha * 1e-6, k: m.k, cp: m.cp * 1e6, re: m.re, H: m.re > 0 ? Math.max(0, m.rm - m.re) / 0.12 : 0 };
  });
  if (wl.some((x) => !x)) fehlt.push({ bei: "werkstoff", text: g.koerper.length > 1 ? "Nicht jeder Körper hat einen Werkstoff." : "Werkstoff wählen." });
  const ll: KernLager[] = [], la: KernLast[] = [];
  if (spannung) s.lager.forEach((l, i) => {
    if (l.aus) return;
    const o = orte.get(l.id) ?? leer, name = LAGER[l.art].name;
    if (o.fehlt) fehlt.push({ bei: l.id, text: `${name}: Eine Stelle gibt es am Teil nicht mehr. Bitte neu antippen.` });
    else if (!o.flaechen.length && !(LAGER[l.art].kante && o.kanten.length)) fehlt.push({ bei: l.id, text: `${name}: Fläche antippen.` });
    else hole(l.id, name, () => ll.push(lager(l, i + 1, o, g, w)));
  });
  for (const l of s.lasten) {
    if (l.aus || !passt(st, l.art)) continue;
    const o = orte.get(l.id) ?? leer, info = LASTEN[l.art];
    if (o.fehlt) fehlt.push({ bei: l.id, text: `${info.name}: Eine Stelle gibt es am Teil nicht mehr. Bitte neu antippen.` });
    else if (!info.ganz && !o.flaechen.length && !(info.kante && o.kanten.length)) fehlt.push({ bei: l.id, text: `${info.name}: Fläche antippen.` });
    else hole(l.id, info.name, () => la.push(lastFuer(l, o, g, w)));
  }
  if (spannung && !ll.length && st !== "schwingung" && !s.lager.some((l) => !l.aus)) fehlt.push({ bei: "lager", text: "Lager setzen: Wo ist das Teil befestigt?" });
  const zieht = ll.some((l) => l.weg?.some((x) => !!x));
  if (warm) {
    if (!s.lasten.some((l) => !l.aus && LASTEN[l.art].waerme)) fehlt.push({ bei: "lasten", text: "Wärme angeben: Wo kommt sie herein, wo geht sie hinaus?" });
    else if (!s.opt.zeit?.trim() && la.length && !la.some((l) => l.art === "tfest" || l.art === "film")) fehlt.push({ bei: "lasten", text: "Die Wärme kann nirgends hin: feste Temperatur, Luft oder Abstrahlung dazusetzen (oder einen Zeitverlauf rechnen)." });
  } else if (st !== "schwingung" && !la.length && !zieht && !s.lasten.some((l) => !l.aus && passt(st, l.art))) fehlt.push({ bei: "lasten", text: "Last aufbringen: Was drückt oder zieht am Teil?" });
  const studie: KernAuftrag["studie"] = { art: st }, o = s.opt;
  hole("optionen", "Einstellungen", () => {
    if (st === "festigkeit") Object.assign(studie, { gross: !!o.grosseVerformung, plastisch: !!o.fliessen, stufen: o.grosseVerformung || o.fliessen ? 8 : undefined, entlasten: !!o.fliessen && o.entlasten !== false });
    if (st === "schwingung") Object.assign(studie, { anzahl: Math.min(20, Math.max(1, o.anzahl ?? 6)), vorspannung: !!o.vorspannung && la.length > 0 });
    if (st === "knicken") studie.anzahl = Math.min(10, Math.max(1, o.anzahl ?? 3));
    if (st === "leichtbau") { studie.rest = Math.min(90, Math.max(10, o.rest ?? 40)) / 100; studie.runden = 45; }
    if (warm) { if (o.zeit?.trim()) { studie.zeit = w.zahl(o.zeit, "Dauer", { ueber: 0 }); studie.schritte = 40; studie.start = w.zahl(o.start, "Starttemperatur", { leer: 20 }); } if (o.waermespannung) { studie.spannung = true; studie.bezug = w.zahl(o.bezug, "spannungsfrei bei", { leer: 20 }); } }
  });
  const netz: KernAuftrag["netz"] = { ziel: st === "leichtbau" ? Math.min(40000, Math.max(14000, NETZSTUFEN[s.netz.stufe].ziel * 0.6)) : st === "schwingung" || st === "knicken" ? NETZSTUFEN[s.netz.stufe].ziel * 0.7 : NETZSTUFEN[s.netz.stufe].ziel, auto: s.netz.auto };
  hole("netz", "Netz", () => {
    if (s.netz.groesse?.trim()) { netz.h = w.zahl(s.netz.groesse, "Elementgröße", { ueber: 0 }); netz.auto = false; }
    const f = (s.netz.fein ?? []).flatMap((x) => (orte.get(x.id)?.flaechen ?? []).map((t) => [t, w.zahl(x.groesse, "Elementgröße an der Fläche", { ueber: 0 })] as [number, number]));
    if (f.length) netz.flaechen = f;
  });
  if (facetten) netz.facetten = false;
  if (fehlt.length) return { auftrag: null, fehlt, werkstoffe };
  const d = Math.hypot(...([0, 1, 2].map((i) => g.box[1][i] - g.box[0][i])));
  return { fehlt, werkstoffe, auftrag: { koerper: g.koerper, werkstoffe: wl as NonNullable<(typeof wl)[number]>[], kontakt: g.koerper.length > 1 ? { typ: s.kontakt === "gleiten" ? 1 : s.kontakt === "abheben" ? 2 : 0, tol: Math.max(0.02, d * 2e-4) } : null, netz, lager: ll, lasten: la, studie } };
}

/** Überschlag, damit eine Eingabe nicht um Größenordnungen danebenliegt: Umrechnung zum Mitlesen neben dem Feld */
export function lesbar(art: LastArt | WaermeArt, v: number): string {
  const f = (x: number) => x.toLocaleString("de-DE", { maximumSignificantDigits: 3 });
  if (!Number.isFinite(v) || !v) return "";
  switch (art) {
    case "kraft": case "lagerkraft": return `wie ${f(Math.abs(v) / 9.81)} kg`;
    case "druck": return `${f(v * 10)} bar`;
    case "gewicht": return `${f(v * 9.81)} m/s²`;
    default: return "";
  }
}
