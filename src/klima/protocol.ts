/**
 * Montage- und Inbetriebnahmeprotokoll für Klimaanlagen. Alle Werte trägt der Monteur ein; aus dem Plan kommen nur
 * Geräte und gezeichnete Leitungslängen. Fehlt etwas, bleibt es offen – hier wird nichts angenommen oder geschätzt.
 */
import { networkOf } from "../plan/network";
import { newId, todayIso, type PlanPage, type PlanProject } from "../plan/model";
import { DEVICE_KIND } from "../plan/elements";

export type Answer = "" | "ja" | "nein" | "entfaellt";
export interface Unit { id: string; role: "aussen" | "innen"; place: string; model: string; serial: string }
export interface Pressure { gas: string; bar: number | null; minutes: number | null; endBar: number | null; tight: Answer }
export interface Vacuum { value: number | null; unit: "mbar" | "micron"; minutes: number | null; endValue: number | null; holds: Answer }
export interface Run { airIn: number | null; airOut: number | null; bar: number | null }
export interface Photo { id: string; assetId: string; text: string }
export interface Sign { name: string; date: string; assetId: string }

export interface KlimaProtocol {
  id: string;
  /** Bezeichnung der Anlage */
  title: string;
  date: string;
  customer: { name: string; address: string };
  tech: { name: string; cert: string; firmCert: string };
  units: Unit[];
  refrigerant: string;
  /** Treibhauspotenzial; bei bekannten Kältemitteln fest, sonst vom Typenschild */
  gwp: number | null;
  /** ab Werk eingefüllt / nachgefüllt, in kg */
  charge: number | null;
  added: number | null;
  sealed: boolean;
  /** einfache Länge der Kältemittelleitung in m, Größe als Text, Höhenunterschied in m */
  length: number | null;
  size: string;
  rise: number | null;
  pressure: Pressure;
  vacuum: Vacuum;
  outside: number | null;
  amps: number | null;
  cool: Run;
  heat: Run;
  checks: Record<string, Answer>;
  photos: Photo[];
  note: string;
  signTech: Sign | null;
  signCustomer: Sign | null;
}

export const CHECKS: { id: string; text: string }[] = [
  { id: "aussen", text: "Außengerät fest und waagerecht montiert" },
  { id: "innen", text: "Innengerät fest und waagerecht montiert" },
  { id: "leitung", text: "Leitungen befestigt, gedämmt und unbeschädigt" },
  { id: "durchbruch", text: "Durchbrüche verschlossen" },
  { id: "brandschutz", text: "Brandschutz an Durchbrüchen geklärt" },
  { id: "kondensat", text: "Kondensat läuft ab, mit Wasser geprüft" },
  { id: "pumpe", text: "Kondensatpumpe geprüft" },
  { id: "strom", text: "Elektrischer Anschluss durch Elektrofachkraft" },
  { id: "einweisung", text: "Kunde eingewiesen" },
  { id: "unterlagen", text: "Bedienungsanleitung übergeben" },
];

/** Nur Kältemittel mit nachgelesenem Wert (Beispiele des Umweltbundesamts); alle anderen vom Typenschild. */
export const REFRIGERANTS: { id: string; gwp: number }[] = [{ id: "R-32", gwp: 675 }, { id: "R-410A", gwp: 2088 }];

export const RULE_SOURCES = [
  { text: "Ab wann Dichtheitskontrollen Pflicht sind", name: "Umweltbundesamt, Dichtheitskontrollen", url: "https://www.umweltbundesamt.de/themen/klima-energie/fluorierte-treibhausgase-fckw/rechtliche-regelungen/haeufig-gestellte-fragen-zur-f-gas-verordnung/abschnitt-2-dichtheitskontrollen?parent=308740" },
  { text: "Wie lange Aufzeichnungen aufbewahrt werden", name: "Umweltbundesamt, Aufzeichnungen", url: "https://www.umweltbundesamt.de/themen/klima-energie/fluorierte-treibhausgase-fckw/rechtliche-regelungen/haeufig-gestellte-fragen-zur-f-gas-verordnung/abschnitt-3-aufzeichnungen" },
  { text: "Wer an der Anlage arbeiten darf", name: "ChemKlimaschutzV", url: "https://www.gesetze-im-internet.de/chemklimaschutzv_2026/ChemKlimaschutzV.pdf" },
];

const noRun = (): Run => ({ airIn: null, airOut: null, bar: null });
export function newProtocol(): KlimaProtocol {
  return {
    id: newId("kp"), title: "", date: todayIso(), customer: { name: "", address: "" }, tech: { name: "", cert: "", firmCert: "" },
    units: [], refrigerant: "", gwp: null, charge: null, added: null, sealed: false, length: null, size: "", rise: null,
    pressure: { gas: "Stickstoff", bar: null, minutes: null, endBar: null, tight: "" }, vacuum: { value: null, unit: "mbar", minutes: null, endValue: null, holds: "" },
    outside: null, amps: null, cool: noRun(), heat: noRun(), checks: {}, photos: [], note: "", signTech: null, signCustomer: null,
  };
}

/** Außengeräte des Projekts: je Anlage ein Protokoll */
export const plants = (p: PlanProject): { page: PlanPage; id: string; label: string }[] =>
  p.pages.flatMap((page) => page.elements.flatMap((e) => (e.type === "device" && e.kind.startsWith("aussengeraet") ? [{ page, id: e.id, label: e.label.trim() || DEVICE_KIND[e.kind].label }] : [])));

const INDOOR = ["wandgeraet", "kassette", "einweg-kassette", "truhengeraet", "deckengeraet", "kanalgeraet", "standgeraet"];
/** Was der Plan sicher weiß: Geräte am selben Kältenetz und gezeichnete Länge. Ohne Maßstab bleibt die Länge offen. */
export function fromPlan(page: PlanPage, outdoorId: string): Pick<KlimaProtocol, "title" | "units" | "length" | "size"> | null {
  const out = page.elements.find((e) => e.id === outdoorId);
  if (!out || out.type !== "device") return null;
  const mine = networkOf(page).systems.filter((s) => s.lines.some((l) => l.type === "pipe" && l.kind.startsWith("kaelte")) && s.devices.some((d) => d.id === outdoorId));
  const inner = [...new Map(mine.flatMap((s) => s.devices).filter((d) => INDOOR.includes(d.kind)).map((d) => [d.id, d])).values()];
  const unit = (d: { label: string; model: string }, role: Unit["role"]): Unit => ({ id: newId("ku"), role, place: d.label.trim(), model: d.model.trim(), serial: "" });
  // Saug- und Flüssigkeitsleitung laufen nebeneinander: Es zählt die längere, nicht die Summe
  const longest = Math.max(0, ...mine.map((s) => s.length));
  const sizes = [...new Set(mine.flatMap((s) => s.lines).map((l) => (l.type === "pipe" ? l.dimension.trim() || (l.diameter ? `${l.diameter} mm` : "") : "")).filter(Boolean))];
  return { title: out.label.trim(), units: [unit(out, "aussen"), ...inner.map((d) => unit(d, "innen"))], length: page.calibration && longest > 0 ? Math.round(longest / 100) / 10 : null, size: sizes.join(" / ") };
}

export const totalCharge = (p: KlimaProtocol): number | null => (p.charge === null ? null : p.charge + (p.added ?? 0));
export const co2Tons = (p: KlimaProtocol): number | null => { const c = totalCharge(p); return c === null || p.gwp === null ? null : (c * p.gwp) / 1000; };
/** Dichtheitskontrollen nach Art. 5 der Verordnung (EU) 2024/573, ohne Leckage-Erkennungssystem */
export function leakDuty(p: KlimaProtocol): { duty: boolean; months: number | null; tons: number } | null {
  const tons = co2Tons(p);
  if (tons === null) return null;
  if (tons < (p.sealed ? 10 : 5)) return { duty: false, months: null, tons };
  return { duty: true, months: tons >= 500 ? 3 : tons >= 50 ? 6 : 12, tons };
}

export type Step = "anlage" | "kaelte" | "druck" | "vakuum" | "lauf" | "checks" | "fotos" | "blatt";
/** Was noch fehlt, je Schritt. Nichts davon sperrt das Blatt – offene Punkte stehen dort als „offen“. */
export function openPoints(p: KlimaProtocol): Record<Step, string[]> {
  const miss = (l: [boolean, string][]) => l.filter(([m]) => m).map(([, t]) => t), some = (r: Run) => r.airIn !== null || r.airOut !== null;
  return {
    anlage: miss([[!p.customer.name.trim(), "Kunde"], [!p.customer.address.trim(), "Adresse"], [!p.units.some((u) => u.role === "aussen"), "Außengerät"], [!p.units.some((u) => u.role === "innen"), "Innengerät"], [p.units.some((u) => !u.serial.trim()), "Seriennummern"]]),
    kaelte: miss([[!p.refrigerant.trim(), "Kältemittel"], [!!p.refrigerant.trim() && p.gwp === null, "GWP"], [p.charge === null, "Füllmenge ab Werk"], [p.length === null, "Leitungslänge"]]),
    druck: miss([[p.pressure.bar === null, "Prüfdruck"], [p.pressure.minutes === null, "Dauer"], [p.pressure.endBar === null, "Druck am Ende"], [!p.pressure.tight, "Ergebnis"]]),
    vakuum: miss([[p.vacuum.value === null, "erreichtes Vakuum"], [p.vacuum.minutes === null, "Haltezeit"], [p.vacuum.endValue === null, "Wert nach der Haltezeit"], [!p.vacuum.holds, "Ergebnis"]]),
    lauf: miss([[!some(p.cool) && !some(p.heat), "Messwerte vom Probelauf"]]),
    checks: CHECKS.filter((c) => !p.checks[c.id]).map((c) => c.text),
    fotos: [],
    blatt: miss([[!p.tech.name.trim(), "Name des Monteurs"], [!p.tech.cert.trim(), "Nummer der Sachkundebescheinigung"], [!p.signTech, "Unterschrift Monteur"], [!p.signCustomer, "Unterschrift Kunde"]]),
  };
}
export const signed = (p: KlimaProtocol): boolean => !!p.signTech || !!p.signCustomer;
/** Probleme, die auf dem Blatt auffallen müssen */
export function failures(p: KlimaProtocol): string[] {
  return [...(p.pressure.tight === "nein" ? ["Druckprobe: nicht dicht"] : []), ...(p.vacuum.holds === "nein" ? ["Vakuum hält nicht"] : []), ...CHECKS.filter((c) => p.checks[c.id] === "nein").map((c) => `Nicht erfüllt: ${c.text}`)];
}
export const protocolImages = (p: KlimaProtocol): string[] => [...p.photos.map((x) => x.assetId), ...[p.signTech, p.signCustomer].flatMap((s) => (s ? [s.assetId] : []))];

/* ---------- Laden aus Datei oder gemeinsamem Raum: nur Bekanntes, in vernünftigen Grenzen ---------- */
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, n: number): string => (typeof v === "string" ? v.slice(0, n) : "");
const num = (v: unknown, a = 0, b = 100_000): number | null => (typeof v === "number" && Number.isFinite(v) && v >= a && v <= b ? v : null);
const day = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const ans = (v: unknown): Answer => (v === "ja" || v === "nein" || v === "entfaellt" ? v : "");
const arr = (v: unknown, n: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, n).map(obj) : []);
const run = (v: unknown): Run => { const r = obj(v); return { airIn: num(r.airIn, -60, 100), airOut: num(r.airOut, -60, 100), bar: num(r.bar, 0, 200) }; };
const sign = (v: unknown, has: (id: string) => boolean): Sign | null => { const s = obj(v), a = str(s.assetId, 80); return a && has(a) ? { name: str(s.name, 120), date: day(s.date), assetId: a } : null; };

export function parseProtocols(v: unknown, has: (assetId: string) => boolean): KlimaProtocol[] {
  return arr(v, 200).filter((o) => typeof o.id === "string" && o.id).map((o): KlimaProtocol => {
    const cu = obj(o.customer), te = obj(o.tech), pr = obj(o.pressure), va = obj(o.vacuum), ch = obj(o.checks);
    return {
      id: str(o.id, 80), title: str(o.title, 200), date: day(o.date), customer: { name: str(cu.name, 200), address: str(cu.address, 400) },
      tech: { name: str(te.name, 120), cert: str(te.cert, 120), firmCert: str(te.firmCert, 120) },
      units: arr(o.units, 60).map((u, i) => ({ id: str(u.id, 80) || `u${i}`, role: u.role === "aussen" ? "aussen" as const : "innen" as const, place: str(u.place, 120), model: str(u.model, 160), serial: str(u.serial, 120) })),
      refrigerant: str(o.refrigerant, 40), gwp: num(o.gwp), charge: num(o.charge, 0, 10_000), added: num(o.added, 0, 10_000), sealed: o.sealed === true,
      length: num(o.length, 0, 5000), size: str(o.size, 120), rise: num(o.rise, 0, 500),
      pressure: { gas: str(pr.gas, 60), bar: num(pr.bar, 0, 200), minutes: num(pr.minutes), endBar: num(pr.endBar, 0, 200), tight: ans(pr.tight) },
      vacuum: { value: num(va.value), unit: va.unit === "micron" ? "micron" : "mbar", minutes: num(va.minutes), endValue: num(va.endValue), holds: ans(va.holds) },
      outside: num(o.outside, -60, 70), amps: num(o.amps, 0, 1000), cool: run(o.cool), heat: run(o.heat),
      checks: Object.fromEntries(CHECKS.flatMap((c) => (ans(ch[c.id]) ? [[c.id, ans(ch[c.id])]] : []))),
      photos: arr(o.photos, 40).filter((f) => typeof f.assetId === "string" && has(f.assetId)).map((f, i) => ({ id: str(f.id, 80) || `f${i}`, assetId: f.assetId as string, text: str(f.text, 200) })),
      note: str(o.note, 4000), signTech: sign(o.signTech, has), signCustomer: sign(o.signCustomer, has),
    };
  });
}
