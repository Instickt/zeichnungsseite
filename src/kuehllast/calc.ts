/**
 * Überschlägige Kühllast-Abschätzung für einen Raum.
 *
 * WICHTIG: Das ist KEINE Berechnung nach VDI 2078:2015-06. Die Richtlinie
 * verlangt ein dynamisches Verfahren (Rechenkern VDI 6007 Blatt 1, Fenster-
 * modell VDI 6007 Blatt 2) mit Wetterdaten und einem Validierungsverfahren für
 * Software. Diese Umsetzung ist weder danach geprüft noch validiert.
 *
 * Vereinfachungen (alle im Ergebnis angezeigt):
 *  - keine Speicherwirkung der Bauteile (Wärmeeintrag = Kühllast im selben Moment),
 *  - Sonne: klarer Himmel, einfaches Strahlungsmodell (Quelle siehe QUELLEN),
 *  - Wände/Dach: nur Wärmedurchgang mit fester Temperaturdifferenz, ohne Sonnen-
 *    erwärmung der Außenflächen,
 *  - Lüftung: nur trockene (sensible) Last.
 */
import type { CoolingInput, ShadingType, WindowGroup } from "./model";
import { COMPONENT_LABEL, ORIENTATIONS, WINDOW_ORIENTATION_LABEL } from "./model";

export interface Source {
  id: string;
  text: string;
}

export const QUELLEN: Source[] = [
  { id: "vdi2078", text: "VDI 2078:2015-06, Berechnung der thermischen Lasten und Raumtemperaturen (Auslegung Kühllast und Jahressimulation), Status „aktuell“ laut DIN Media; Rechenkern VDI 6007 Blatt 1, Fenstermodell VDI 6007 Blatt 2." },
  { id: "pvedu", text: "PVEducation (Honsberg/Bowden), „Air Mass“: Direktstrahlung I_D = 1,353 · 0,7^(AM^0,678) kW/m² (nach Meinel & Meinel 1976); diffuse Strahlung „etwa 10 % der Direktstrahlung, auch an klaren Tagen“." },
  { id: "kasten", text: "Kasten, F.; Young, A. T. (1989): Revised optical air mass tables and approximation formula. Applied Optics 28, S. 4735–4738 (Luftmasse AM)." },
  { id: "din4108", text: "Abminderungsfaktoren F_C für Sonnenschutz nach DIN 4108-2, wiedergegeben in Tafel 3.3 (Heinze-Fachinformation, Sommerlicher Wärmeschutz). Hinweis: Die aktuelle DIN 4108-2:2013-02 unterscheidet zusätzlich nach Verglasungsart – bei Bedarf dort prüfen." },
  { id: "ib-krause", text: "Ingenieurbüro Rolf Krause, Kühllastrechner (das-ingenieurbuero.com): g ≈ 0,6 Zweifach-, g ≈ 0,5 Dreifach-Wärmeschutzverglasung; Rahmenanteil 15 %; 70 W je Person bei leichter Tätigkeit; Lüftung Φ = 0,34 · V̇ · ΔT; Auslegung außen 32 °C / innen 26 °C." },
  { id: "greenox", text: "greenox-group.de, Kühllast-Berechnung: 120 W je Person (gesamt)." },
];

export const DISCLAIMER =
  "Erste Orientierung, keine normgerechte Kühllastberechnung. Diese Abschätzung wurde nicht nach VDI 2078 geprüft oder validiert und ersetzt keine Fachplanung. Sie nennt keine garantiert passende Gerätegröße.";

/* ---------------- feste Annahmen mit Herkunft ---------------- */

export const ASSUMED = {
  latitude: 51, // Grad Nord, ungefähre Mitte Deutschlands – nur wenn kein Wert eingegeben
  tOutside: 32, // °C, Quelle ib-krause
  tInside: 26, // °C, Quelle ib-krause
  gDefault: 0.6, // Zweifach-Wärmeschutzverglasung, Quelle ib-krause
  frame: 0.15, // Rahmenanteil, Quelle ib-krause
  personSensible: 70, // W, Quelle ib-krause
  personTotal: 120, // W, Quelle greenox
  albedo: 0.2, // Bodenreflexion – Annahme (üblicher Rechenwert), nicht aus Quelle
  fcYesUnknown: 0.5, // ungünstigster F_C der genannten Beispiele (Markisen allgemein), Quelle din4108
};

export const G_VALUE: Record<"2fach" | "3fach", number> = { "2fach": 0.6, "3fach": 0.5 };

export const SHADING: Record<Exclude<ShadingType, "">, { label: string; fc: number }> = {
  "aussen-lamellen": { label: "Außen, drehbare Lamellen, hinterlüftet (z. B. Raffstore)", fc: 0.25 },
  "aussen-jalousie-gering": { label: "Außen, Jalousien/Stoffe geringer Transparenz, hinterlüftet", fc: 0.25 },
  "aussen-jalousie": { label: "Außen, Jalousien allgemein", fc: 0.4 },
  "aussen-rolllaeden": { label: "Außen, Rollläden oder Fensterläden", fc: 0.3 },
  "markise-ventiliert": { label: "Markise, oben und seitlich ventiliert", fc: 0.4 },
  markise: { label: "Markise allgemein", fc: 0.5 },
  vordach: { label: "Vordach, Loggia, freistehende Lamellen", fc: 0.5 },
  "innen-weiss": { label: "Innen, weiß/reflektierend, geringe Transparenz", fc: 0.75 },
  "innen-hell": { label: "Innen, helle Farbe oder geringe Transparenz", fc: 0.8 },
  "innen-dunkel": { label: "Innen, dunkle Farbe oder höhere Transparenz", fc: 0.9 },
};

/* ---------------- Sonne ---------------- */

const RAD = Math.PI / 180;

/** Sonnenstand (Höhe α und Azimut ab Süd, West positiv) in Grad – Sonnenzeit. */
export function sunPosition(latDeg: number, dayOfYear: number, solarHour: number): { altitude: number; azimuth: number } {
  const decl = 23.45 * Math.sin(RAD * (360 / 365) * (284 + dayOfYear));
  const omega = 15 * (solarHour - 12);
  const phi = latDeg * RAD, d = decl * RAD, w = omega * RAD;
  const sinAlt = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(w);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
  const azimuth = Math.atan2(Math.sin(w), Math.cos(w) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) / RAD;
  return { altitude, azimuth };
}

/** Luftmasse nach Kasten & Young (1989). */
export function airMass(altitudeDeg: number): number {
  const z = 90 - altitudeDeg;
  return 1 / (Math.cos(z * RAD) + 0.50572 * Math.pow(96.07995 - z, -1.6364));
}

/** Direktstrahlung senkrecht zur Sonne in W/m² (klarer Himmel, Quelle pvedu). */
export function directNormal(altitudeDeg: number): number {
  if (altitudeDeg <= 0) return 0;
  return 1353 * Math.pow(0.7, Math.pow(airMass(altitudeDeg), 0.678));
}

/**
 * Bestrahlungsstärke auf eine Fensterfläche in W/m².
 * surfaceAzimuth: ab Süd, West positiv; null = waagerecht (Dachfenster).
 */
export function irradiance(latDeg: number, dayOfYear: number, solarHour: number, surfaceAzimuth: number | null): number {
  const { altitude, azimuth } = sunPosition(latDeg, dayOfYear, solarHour);
  if (altitude <= 0) return 0;
  const id = directNormal(altitude);
  const diffuseHor = 0.1 * id; // Quelle pvedu
  const sinA = Math.sin(altitude * RAD);
  if (surfaceAzimuth === null) return id * sinA + diffuseHor;
  const cosTheta = Math.cos(altitude * RAD) * Math.cos((azimuth - surfaceAzimuth) * RAD);
  const beam = id * Math.max(0, cosTheta);
  const sky = diffuseHor * 0.5; // senkrechte Fläche sieht den halben Himmel
  const ground = ASSUMED.albedo * (id * sinA + diffuseHor) * 0.5;
  return beam + sky + ground;
}

/** Rechentage: jeweils der 21. von Mai bis September. */
export const DESIGN_DAYS = [
  { day: 141, label: "21. Mai" },
  { day: 172, label: "21. Juni" },
  { day: 202, label: "21. Juli" },
  { day: 233, label: "21. August" },
  { day: 264, label: "21. September" },
];

/* ---------------- Ergebnis ---------------- */

export interface LoadLine {
  label: string;
  watts: number;
  /** latente (feuchte) Last statt sensibler */
  latent?: boolean;
  detail: string;
}

export interface Assumption {
  text: string;
  source?: string;
}

export interface Missing {
  field: string;
  text: string;
}

export type QualityLevel = "orientierung" | "verfeinert" | "detailliert";

export interface CoolingResult {
  ok: boolean;
  /** Pflichtangaben, die noch fehlen */
  required: string[];
  volume: number | null;
  volumeFromInput: boolean;
  lines: LoadLine[];
  sensible: number;
  latent: number;
  /** Kühllast des Raums (sensibel + latent), W */
  total: number;
  safetyPercent: number;
  /** erforderliche Kühlleistung nach gewähltem Zuschlag, W */
  required_kw: number;
  peak: { dayLabel: string; solarHour: number } | null;
  assumptions: Assumption[];
  missing: Missing[];
  warnings: string[];
  quality: { level: QualityLevel; label: string; score: number; max: number; text: string };
  perM2: number | null;
}

const isNum = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function windowArea(w: WindowGroup): number | null {
  if (!isNum(w.count) || !isNum(w.width) || !isNum(w.height)) return null;
  return w.count * w.width * w.height;
}

export function requiredMissing(inp: CoolingInput): string[] {
  const r: string[] = [];
  if (!isNum(inp.area) || inp.area <= 0) r.push("Raumfläche");
  if (!isNum(inp.height) || inp.height <= 0) r.push("Raumhöhe");
  if (inp.exterior.length === 0 && !inp.roofExterior) r.push("Ausrichtung der Außenflächen");
  if (!inp.noWindows) {
    if (inp.windows.length === 0) r.push("Fenster (oder „keine Fenster“ ankreuzen)");
    else if (inp.windows.some((w) => windowArea(w) === null)) r.push("Anzahl und Größe aller Fenster");
  }
  if (!inp.noWindows && inp.shading === "") r.push("Sonnenschutz ja/nein");
  if (!isNum(inp.persons) || inp.persons < 0) r.push("Anzahl der Personen");
  return r;
}

const fmt = (n: number, d = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });

export function calculate(inp: CoolingInput): CoolingResult {
  const required = requiredMissing(inp);
  const assumptions: Assumption[] = [];
  const missing: Missing[] = [];
  const warnings: string[] = [];
  const lines: LoadLine[] = [];
  const empty: CoolingResult = {
    ok: false, required, volume: null, volumeFromInput: false, lines, sensible: 0, latent: 0, total: 0, safetyPercent: 0, required_kw: 0,
    peak: null, assumptions, missing, warnings, quality: { level: "orientierung", label: "Erste Orientierung", score: 0, max: 7, text: "" }, perM2: null,
  };
  if (required.length) return empty;

  const area = inp.area!, height = inp.height!;
  const volumeFromInput = isNum(inp.volume) && inp.volume > 0;
  const volume = volumeFromInput ? inp.volume! : area * height;
  if (volumeFromInput && Math.abs(inp.volume! - area * height) > 0.2 * area * height) {
    warnings.push(`Das eingegebene Raumvolumen (${fmt(inp.volume!, 1)} m³) weicht deutlich von Fläche × Höhe (${fmt(area * height, 1)} m³) ab. Bitte prüfen.`);
  }

  /* Temperaturen */
  const tOut = isNum(inp.tOutside) ? inp.tOutside : ASSUMED.tOutside;
  const tIn = isNum(inp.tInside) ? inp.tInside : ASSUMED.tInside;
  if (!isNum(inp.tOutside)) assumptions.push({ text: `Außentemperatur für die Auslegung: ${fmt(tOut)} °C (Annahme)`, source: "ib-krause" });
  if (!isNum(inp.tInside)) assumptions.push({ text: `Raumtemperatur: ${fmt(tIn)} °C (Annahme)`, source: "ib-krause" });
  const dT = tOut - tIn;
  if (dT < 0) warnings.push("Die Außentemperatur liegt unter der Raumtemperatur – Wärmedurchgang und Lüftung entlasten dann rechnerisch.");

  /* Standort */
  const lat = isNum(inp.latitude) ? inp.latitude : ASSUMED.latitude;
  if (!isNum(inp.latitude)) assumptions.push({ text: `Geografische Breite ${fmt(lat)}° Nord (etwa Mitte Deutschlands), da kein Wert eingegeben` });

  /* Fenster: Sonne stundenweise, damit Ost- und Westfenster nicht gleichzeitig ihr Maximum haben */
  let g: number;
  if (inp.glazing === "eigen" && isNum(inp.gValue)) g = inp.gValue;
  else if (inp.glazing === "2fach" || inp.glazing === "3fach") g = G_VALUE[inp.glazing];
  else g = ASSUMED.gDefault;
  if (inp.glazing === "" || (inp.glazing === "eigen" && !isNum(inp.gValue))) {
    assumptions.push({ text: `Verglasung unbekannt: g = ${fmt(g, 2)} wie Zweifach-Wärmeschutzverglasung`, source: "ib-krause" });
  } else if (inp.glazing !== "eigen") {
    assumptions.push({ text: `g-Wert der Verglasung ${fmt(g, 2)}`, source: "ib-krause" });
  }
  let fc = 1;
  if (inp.shading === "ja") {
    if (inp.shadingType) {
      fc = SHADING[inp.shadingType].fc;
      assumptions.push({ text: `Sonnenschutz „${SHADING[inp.shadingType].label}“: F_C = ${fmt(fc, 2)}, bei Sonne geschlossen`, source: "din4108" });
    } else {
      fc = ASSUMED.fcYesUnknown;
      assumptions.push({ text: `Sonnenschutz vorhanden, Art unbekannt: F_C = ${fmt(fc, 2)} (ungünstigster Wert der Beispiele Jalousie, Rollladen, Markise), bei Sonne geschlossen`, source: "din4108" });
    }
  }
  const windows = inp.noWindows ? [] : inp.windows;
  const totalWindowArea = windows.reduce((s, w) => s + (windowArea(w) ?? 0), 0);
  if (windows.length) assumptions.push({ text: `Rahmenanteil der Fenster ${fmt(ASSUMED.frame * 100)} % (Glasanteil ${fmt((1 - ASSUMED.frame) * 100)} %)`, source: "ib-krause" });

  let peakSolar = 0;
  let peak: CoolingResult["peak"] = null;
  const perWindowAtPeak = new Map<string, number>();
  if (windows.length) {
    for (const d of DESIGN_DAYS) {
      for (let hr = 4; hr <= 20; hr += 0.5) {
        let sum = 0;
        const parts = new Map<string, number>();
        for (const w of windows) {
          const az = w.orientation === "H" ? null : ORIENTATIONS.find((o) => o.id === w.orientation)!.azimuth;
          const q = windowArea(w)! * (1 - ASSUMED.frame) * g * fc * irradiance(lat, d.day, hr, az);
          parts.set(w.id, q);
          sum += q;
        }
        if (sum > peakSolar) {
          peakSolar = sum;
          peak = { dayLabel: d.label, solarHour: hr };
          perWindowAtPeak.clear();
          for (const [k, v] of parts) perWindowAtPeak.set(k, v);
        }
      }
    }
    assumptions.push({ text: "Sonneneinstrahlung bei klarem Himmel, höchster Wert aus den Rechentagen 21. Mai bis 21. September in halbstündigen Schritten; Direktstrahlung nach Meinel, diffuse Strahlung 10 % der Direktstrahlung", source: "pvedu" });
    assumptions.push({ text: `Bodenreflexion mit Rückstrahlzahl ${fmt(ASSUMED.albedo, 1)} (üblicher Rechenwert, Annahme)` });
    assumptions.push({ text: "Keine Verschattung durch Nachbargebäude, Bäume, Laibungen oder Überstände" });
    for (const w of windows) {
      lines.push({
        label: `Sonne durch Fenster ${WINDOW_ORIENTATION_LABEL[w.orientation]}`,
        watts: perWindowAtPeak.get(w.id) ?? 0,
        detail: `${fmt(w.count!)} × ${fmt(w.width!, 2)} m × ${fmt(w.height!, 2)} m = ${fmt(windowArea(w)!, 2)} m², g = ${fmt(g, 2)}, F_C = ${fmt(fc, 2)}`,
      });
      if (w.orientation !== "H" && !inp.exterior.includes(w.orientation)) {
        warnings.push(`Fenster nach ${WINDOW_ORIENTATION_LABEL[w.orientation]}, aber diese Richtung ist nicht als Außenfläche angekreuzt.`);
      }
      if (w.orientation === "H" && !inp.roofExterior) warnings.push("Dachfenster angegeben, aber „Dach liegt außen“ ist nicht angekreuzt.");
    }
  }

  /* Wärmedurchgang Fenster */
  if (windows.length) {
    if (isNum(inp.uWindow)) {
      lines.push({ label: "Wärmedurchgang Fenster", watts: inp.uWindow * totalWindowArea * dT, detail: `U = ${fmt(inp.uWindow, 2)} W/(m²·K) × ${fmt(totalWindowArea, 2)} m² × ${fmt(dT)} K` });
    } else missing.push({ field: "uWindow", text: "U-Wert der Fenster fehlt – Wärmedurchgang durch die Fenster ist nicht enthalten (Ergebnis eher zu niedrig)." });
  }

  /* Bauteile */
  const comps = inp.components.filter((c) => isNum(c.area) && isNum(c.u));
  for (const c of inp.components) {
    if (!isNum(c.area) || !isNum(c.u)) {
      warnings.push(`${COMPONENT_LABEL[c.kind]}: Fläche oder U-Wert fehlt – nicht berücksichtigt.`);
    }
  }
  for (const c of comps) {
    const outside = c.kind === "aussenwand" || c.kind === "dach";
    let t: number | null = outside ? tOut : isNum(c.adjacentTemp) ? c.adjacentTemp : null;
    if (t === null) {
      warnings.push(`${COMPONENT_LABEL[c.kind]}: Temperatur des Nachbarraums fehlt – nicht berücksichtigt.`);
      continue;
    }
    const name = c.kind === "aussenwand" && c.orientation ? `${COMPONENT_LABEL[c.kind]} ${ORIENTATIONS.find((o) => o.id === c.orientation)?.label ?? ""}` : COMPONENT_LABEL[c.kind];
    lines.push({ label: name, watts: c.u! * c.area! * (t - tIn), detail: `U = ${fmt(c.u!, 2)} W/(m²·K) × ${fmt(c.area!, 2)} m² × ${fmt(t - tIn)} K${c.adjacentState ? `, Nachbarraum ${c.adjacentState === "gekuehlt" ? "gekühlt" : c.adjacentState}` : ""}` });
  }
  const hasWall = comps.some((c) => c.kind === "aussenwand");
  const hasRoof = comps.some((c) => c.kind === "dach");
  if (inp.exterior.length && !hasWall) missing.push({ field: "components", text: "Außenwände (Fläche, U-Wert) fehlen – Wärmedurchgang durch die Wände ist nicht enthalten." });
  if (inp.roofExterior && !hasRoof) missing.push({ field: "components", text: "Dach (Fläche, U-Wert) fehlt – Wärme durch das Dach ist nicht enthalten. Bei ungedämmten Dächern kann das viel ausmachen." });
  if (comps.length) assumptions.push({ text: `Wärmedurchgang mit fester Temperaturdifferenz außen–innen ${fmt(dT)} K; Erwärmung der Außenflächen durch Sonne ist nicht berücksichtigt` });

  /* Personen */
  const persons = inp.persons!;
  if (persons > 0) {
    lines.push({ label: "Personen (trocken)", watts: persons * ASSUMED.personSensible, detail: `${fmt(persons)} × ${ASSUMED.personSensible} W` });
    lines.push({ label: "Personen (feucht)", watts: persons * (ASSUMED.personTotal - ASSUMED.personSensible), detail: `${fmt(persons)} × ${ASSUMED.personTotal - ASSUMED.personSensible} W`, latent: true });
    assumptions.push({ text: `Je Person ${ASSUMED.personSensible} W trocken (leichte Tätigkeit) und ${ASSUMED.personTotal} W gesamt, d. h. ${ASSUMED.personTotal - ASSUMED.personSensible} W feucht; alle Personen gleichzeitig anwesend`, source: "ib-krause, greenox" });
  }
  if (!inp.presence.trim()) missing.push({ field: "presence", text: "Aufenthaltsdauer der Personen fehlt – es wird angenommen, dass alle gleichzeitig zur Spitzenzeit da sind." });

  /* Innere Lasten */
  const internal: [keyof CoolingInput, string, string][] = [
    ["devicesW", "Geräte", "Geräte (z. B. PC, Bildschirme, Drucker) – Leistung fehlt, nicht enthalten."],
    ["lightingW", "Beleuchtung", "Beleuchtung – Leistung fehlt, nicht enthalten."],
    ["otherW", "Sonstige Wärmequellen", "Sonstige Wärmequellen (z. B. Server, Kühlschrank, Maschinen) – nicht angegeben."],
  ];
  for (const [key, label, miss] of internal) {
    const v = inp[key] as number | null;
    if (isNum(v)) { if (v > 0) lines.push({ label, watts: v, detail: `${fmt(v)} W eingegeben, voll zur Spitzenzeit` }); }
    else missing.push({ field: key, text: miss });
  }

  /* Lüftung */
  let air: number | null = null;
  if (isNum(inp.outdoorAir)) air = inp.outdoorAir;
  else if (isNum(inp.airChange)) air = inp.airChange * volume;
  if (air !== null) {
    if (air > 0) {
      lines.push({ label: "Außenluft (trocken)", watts: 0.34 * air * dT, detail: `0,34 × ${fmt(air)} m³/h × ${fmt(dT)} K` });
      assumptions.push({ text: "Außenluft gelangt ungekühlt in den Raum; die feuchte Last der Außenluft ist nicht enthalten", source: "ib-krause" });
    }
  } else missing.push({ field: "outdoorAir", text: "Lüftung/Außenluft fehlt – Wärme durch Lüftung, Undichtheiten und offene Fenster(türen) ist nicht enthalten." });

  if (!isNum(inp.tInside)) missing.push({ field: "tInside", text: "Gewünschte Raumtemperatur – Annahme siehe oben." });
  if (!isNum(inp.latitude)) missing.push({ field: "latitude", text: "Standort (geografische Breite) – Annahme siehe oben." });
  if (windows.length && inp.glazing === "") missing.push({ field: "glazing", text: "Art der Verglasung – Annahme siehe oben." });
  if (inp.shading === "ja" && !inp.shadingType) missing.push({ field: "shadingType", text: "Art des Sonnenschutzes – ungünstiger Wert angenommen." });
  if (!inp.usageTimes.trim()) missing.push({ field: "usageTimes", text: "Typische Nutzungszeiten – nicht angegeben." });

  assumptions.push({ text: "Keine Speicherwirkung der Bauteile: jeder Wärmeeintrag wirkt sofort voll als Kühllast (VDI 2078 berücksichtigt die Speicherung). Dadurch eher zu hoch bei viel Sonne." });
  assumptions.push({ text: "Alle Lasten wirken gleichzeitig zur Sonnen-Spitzenzeit." });

  const sensible = lines.filter((l) => !l.latent).reduce((s, l) => s + l.watts, 0);
  const latent = lines.filter((l) => l.latent).reduce((s, l) => s + l.watts, 0);
  const total = Math.max(0, sensible + latent);
  const safety = isNum(inp.safetyPercent) ? inp.safetyPercent : 0;

  /* Qualität: welche optionalen Bereiche sind beantwortet? */
  const answered = [
    windows.length === 0 || (inp.glazing !== "" && (inp.glazing !== "eigen" || isNum(inp.gValue))),
    windows.length === 0 || isNum(inp.uWindow),
    inp.shading !== "ja" || inp.shadingType !== "",
    (inp.exterior.length === 0 || hasWall) && (!inp.roofExterior || hasRoof),
    isNum(inp.devicesW) && isNum(inp.lightingW),
    air !== null,
    isNum(inp.tInside) && isNum(inp.latitude),
  ];
  const score = answered.filter(Boolean).length;
  const max = answered.length;
  let quality: CoolingResult["quality"];
  if (score <= 2) quality = { level: "orientierung", label: "Erste Orientierung", score, max, text: "Nur Pflicht- oder wenige Zusatzangaben. Viele Annahmen; Wände, Geräte oder Lüftung können fehlen. Für eine Geräteauswahl nicht ausreichend." };
  else if (score <= 5) quality = { level: "verfeinert", label: "Verfeinerte Abschätzung", score, max, text: "Mehrere Zusatzangaben liegen vor. Weiterhin vereinfachtes Verfahren ohne Speicherwirkung und ohne normgerechte Wetterdaten." };
  else quality = { level: "detailliert", label: "Weitgehend vollständige Abschätzung", score, max, text: "Die meisten Angaben liegen vor. Es bleibt ein vereinfachtes, nicht validiertes Verfahren – keine Berechnung nach VDI 2078." };

  return {
    ok: true, required, volume, volumeFromInput, lines, sensible, latent, total, safetyPercent: safety,
    required_kw: (total * (1 + safety / 100)) / 1000, peak, assumptions, missing, warnings, quality, perM2: total / area,
  };
}

export function formatSolarHour(h: number): string {
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return `${hh}:${String(mm).padStart(2, "0")} Uhr`;
}

export const sourceText = (id: string | undefined): string =>
  !id ? "Annahme" : id.split(",").map((s) => s.trim()).map((s) => `[${QUELLEN.findIndex((q) => q.id === s) + 1}]`).join(" ");
