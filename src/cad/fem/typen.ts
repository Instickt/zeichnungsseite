/** Datenmodell der FEM-Analyse. Alles hier steht im Projekt (Model3D.fem) und wird mit gespeichert; Ergebnisse werden neu gerechnet. */
import type { FaceRef } from "../model3d";

export type StudienArt = "festigkeit" | "schwingung" | "knicken" | "waerme" | "leichtbau";
export type V3 = [number, number, number];

/** Eine Fläche oder Kante am Teil, so gemerkt, dass sie nach Maßänderungen wiedergefunden wird. */
export type Ort = { art: "flaeche"; ref: FaceRef } | { art: "kante"; ref: import("../model3d").EdgeRef };

export type LagerArt = "fest" | "gleit" | "zylinder" | "weg" | "auflage" | "feder";
export interface Lager {
  id: string; art: LagerArt; orte: Ort[]; aus?: boolean;
  /** zylinder: welche Richtungen gesperrt sind */
  radial?: boolean; axial?: boolean; dreh?: boolean;
  /** weg: Vorgabe je Achse in mm (leer = frei) */
  weg?: [string, string, string];
  /** feder: Steifigkeit senkrecht / quer in N/mm³ */
  kn?: string; kt?: string;
}
export type LastArt = "kraft" | "druck" | "moment" | "lagerkraft" | "wasser" | "gewicht" | "drehzahl" | "temperatur";
export type WaermeArt = "tfest" | "leistung" | "luft" | "strahlung" | "quelle";
/** Richtung einer Kraft: senkrecht auf die Fläche, eine Achse oder frei */
export type Richtung = "normal" | "x" | "-x" | "y" | "-y" | "z" | "-z" | "frei";
export interface Last {
  id: string; art: LastArt | WaermeArt; orte: Ort[]; aus?: boolean;
  /** Hauptwert: N, MPa, Nm, U/min, °C, W, W/(m²K) … je nach Art */
  wert: string;
  richtung?: Richtung; vektor?: [string, string, string];
  /** Kraft: Angriffspunkt mit Hebelarm (sonst Mitte der Fläche) */
  punkt?: [string, string, string] | null;
  /** wasser: Höhe des Spiegels (z in mm) und Dichte g/cm³; drehzahl: Achse über den Punkt; Wärme: Umgebung °C, Emissionsgrad */
  z?: string; dichte?: string; umgebung?: string; eps?: string;
}
export type Netzstufe = "schnell" | "normal" | "fein" | "sehrfein";
export interface FemWerkstoff {
  name: string; E: number; nu: number; /** g/cm³ */ rho: number; /** 1e-6/K */ alpha: number; /** W/(mK) */ k: number; /** J/(kgK) */ cp: number;
  /** Streckgrenze bzw. 0,2-%-Dehngrenze, Zugfestigkeit (MPa) */ re: number; rm: number;
  /** spröde: Festigkeit gegen die größte Zugspannung prüfen */ sproede?: boolean;
  /** Faktor Wechselfestigkeit/Zugfestigkeit (FKM), 0 = unbekannt */ fw?: number;
  quelle: string;
}
export interface FemSetup {
  studie: StudienArt;
  /** Name aus der Liste oder "eigen"; leer = noch nicht gewählt */
  werkstoff: string; eigen?: FemWerkstoff;
  /** abweichende Werkstoffe je Körper (Schlüssel = Körper) */
  proKoerper?: Record<string, string>;
  lager: Lager[]; lasten: Last[];
  netz: { stufe: Netzstufe; /** Netz automatisch verfeinern, bis das Ergebnis steht */ auto: boolean; /** Elementgröße von Hand (mm) */ groesse?: string; fein?: { id: string; orte: Ort[]; groesse: string }[] };
  /** Körper untereinander */
  kontakt?: "fest" | "gleiten" | "abheben";
  opt: {
    grosseVerformung?: boolean; fliessen?: boolean; entlasten?: boolean;
    anzahl?: number; vorspannung?: boolean;
    /** Wärme: zeitlicher Verlauf */ zeit?: string; start?: string; waermespannung?: boolean; bezug?: string;
    /** Leichtbau: so viel Material bleibt (%) */ rest?: number;
    /** Dauerfestigkeit */ dauer?: "schwellend" | "wechselnd" | ""; rz?: number;
    daempfung?: string;
  };
}
export const STUDIEN: { id: StudienArt; name: string; kurz: string; icon: string }[] = [
  { id: "festigkeit", name: "Festigkeit", kurz: "Hält das Teil? Spannung, Verformung, Sicherheit, Dauerfestigkeit", icon: "fem-stress" },
  { id: "schwingung", name: "Schwingung", kurz: "Bei welchen Frequenzen schwingt das Teil auf?", icon: "fem-modes" },
  { id: "knicken", name: "Knicken", kurz: "Ab welcher Last weicht das Teil seitlich aus?", icon: "fem-buckling" },
  { id: "waerme", name: "Wärme", kurz: "Temperatur, Wärmestrom, Aufheizen und Wärmespannung", icon: "fem-heat" },
  { id: "leichtbau", name: "Leichtbau", kurz: "Wo kann Material weg, ohne dass das Teil weich wird?", icon: "fem-topo" },
];
export const emptyFem = (): FemSetup => ({ studie: "festigkeit", werkstoff: "", lager: [], lasten: [], netz: { stufe: "normal", auto: true }, opt: {} });

/* ---------------- Auftrag an den Rechenkern (Einheiten mm, N, MPa, t, s, mW, °C) ---------------- */

export interface KernKoerper { pos: ArrayLike<number>; nrm: ArrayLike<number>; tri: ArrayLike<number>; /** Flächennummer je Dreieck, im ganzen Teil eindeutig */ tag: ArrayLike<number>; volumen: number; flaeche: number }
export interface KernLager { id: number; art: LagerArt; flaechen: number[]; kanten: number[][]; radial?: boolean; axial?: boolean; dreh?: boolean; achse?: { p: V3; d: V3 }; weg?: (number | null)[]; kn?: number; kt?: number }
export type KernLast =
  | { art: "kraft"; flaechen: number[]; kanten: number[][]; F: V3; punkt?: V3 }
  | { art: "normalkraft"; flaechen: number[]; N: number }
  | { art: "moment"; flaechen: number[]; M: V3 }
  | { art: "druck"; flaechen: number[]; p: number }
  | { art: "lagerkraft"; flaechen: number[]; F: V3 }
  | { art: "wasser"; flaechen: number[]; rg: number; unten: V3; spiegel: number }
  | { art: "masse"; a: V3; p: V3; d: V3; omega: number }
  | { art: "temperatur"; T: number; ref: number }
  | { art: "tfest"; flaechen: number[]; T: number }
  | { art: "strom"; flaechen: number[]; /** mW */ P: number }
  | { art: "film"; flaechen: number[]; h: number; Ta: number; eps: number }
  | { art: "quelle"; /** mW im ganzen Teil */ P: number };
export interface KernAuftrag {
  koerper: KernKoerper[]; werkstoffe: { E: number; nu: number; rho: number; alpha: number; k: number; cp: number; re: number; H: number }[];
  kontakt: { typ: 0 | 1 | 2; tol: number } | null;
  netz: { ziel: number; h?: number; facetten?: boolean; flaechen?: [number, number][]; auto: boolean };
  lager: KernLager[]; lasten: KernLast[];
  studie: { art: StudienArt; gross?: boolean; plastisch?: boolean; stufen?: number; entlasten?: boolean; anzahl?: number; vorspannung?: boolean; zeit?: number; schritte?: number; start?: number; spannung?: boolean; bezug?: number; rest?: number; runden?: number; halten?: number[] };
}
export interface Frei { schub: V3; drehung: V3; koerper: number; mitte: V3 }
export interface KernErgebnis {
  ok: boolean; fehler?: string; meldung?: string; frei?: Frei[];
  X: Float32Array; tets: Int32Array; tetKoerper: Int32Array; tri: Int32Array; triTag: Int32Array;
  U?: Float32Array; S?: Float32Array; ep?: Float32Array; T?: Float32Array; q?: Float32Array; Urest?: Float32Array; Srest?: Float32Array; dichte?: Float32Array;
  formen?: { wert: number; U: Float32Array; S: Float32Array; anteil?: V3 }[]; masse?: number;
  verlauf?: number[]; bilder?: { t: number; T: Float32Array }[];
  auflager?: { id: number; F: V3; M: V3 }[]; lastsumme?: V3;
  kontakt?: Float32Array; erreicht?: number;
  /** geschätzter Fehler (Energie, 0…1) und je Netzdurchgang Knoten, größte Spannung/Verschiebung */
  genau?: { fehler: number; stufen: { knoten: number; smax: number; umax: number; fehler: number }[]; ort?: V3 };
  knoten: number; elemente: number; schritte: number; ms: { netz: number; rechnen: number };
}

const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => !!x && typeof x === "object" && !Array.isArray(x)).slice(0, 200) as Record<string, unknown>[] : []);
/** Daten aus einer Datei (schon von Fremdem gereinigt) in eine gültige Einstellung bringen */
export function leseFem(raw: unknown): FemSetup | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<FemSetup>, e = emptyFem();
  const mitOrt = (l: Record<string, unknown>) => ({ ...l, id: String(l.id ?? ""), orte: arr(l.orte).filter((o) => (o.art === "flaeche" || o.art === "kante") && Array.isArray((o.ref as { at?: unknown } | null)?.at) && ((o.ref as { at: unknown[] }).at.length === 3)) });
  const L = ["fest", "gleit", "zylinder", "weg", "auflage", "feder"], K = ["kraft", "druck", "moment", "lagerkraft", "wasser", "gewicht", "drehzahl", "temperatur", "tfest", "leistung", "luft", "strahlung", "quelle"];
  const n = (r.netz ?? {}) as Partial<FemSetup["netz"]>;
  return {
    studie: STUDIEN.some((s) => s.id === r.studie) ? r.studie! : e.studie,
    werkstoff: typeof r.werkstoff === "string" ? r.werkstoff : "", ...(r.eigen && typeof r.eigen === "object" ? { eigen: r.eigen } : {}), ...(r.proKoerper && typeof r.proKoerper === "object" ? { proKoerper: r.proKoerper } : {}),
    lager: arr(r.lager).filter((l) => L.includes(l.art as string)).map(mitOrt) as unknown as Lager[],
    lasten: arr(r.lasten).filter((l) => K.includes(l.art as string)).map((l) => ({ ...mitOrt(l), wert: String(l.wert ?? "") })) as unknown as Last[],
    netz: { stufe: ["schnell", "normal", "fein", "sehrfein"].includes(n.stufe as string) ? n.stufe! : "normal", auto: n.auto !== false, ...(typeof n.groesse === "string" ? { groesse: n.groesse } : {}), ...(Array.isArray(n.fein) ? { fein: arr(n.fein).map(mitOrt) as never } : {}) },
    ...(r.kontakt === "gleiten" || r.kontakt === "abheben" || r.kontakt === "fest" ? { kontakt: r.kontakt } : {}),
    opt: r.opt && typeof r.opt === "object" && !Array.isArray(r.opt) ? r.opt : {},
  };
}
