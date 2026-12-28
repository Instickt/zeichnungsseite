/**
 * Ansicht für Kunden eines Lieferanten: Wer über dessen Link kommt, sieht den Leitungsplan unter dem Logo des
 * Lieferanten, nur mit den freigeschalteten Bereichen, und bestellt bei ihm.
 *
 * Mit Server (VITE_PARTNER_URL, siehe remote.ts) kommen die Einstellungen zum Zugangscode von dort. Ohne ihn läuft die
 * Vorschau: Dann liegen sie nur in diesem Browser (localStorage).
 */
import type { Konf } from "../konfig/ansicht";
import type { Bill } from "./contract";
import type { TradeId } from "../aufmass/trades";
import { DEVICE_KIND } from "../plan/elements";
import type { DeviceKind } from "../plan/model";
import { API, kept } from "./remote";

export type FeatureId = "kamera" | "d3" | "stueckliste" | "angebot" | "protokoll" | "schall" | "montage" | "preise";
export interface Rights { areas: TradeId[]; features: FeatureId[] }
export interface Article {
  no: string; name: string;
  /** Gruppe in der Artikelsuche */
  group: string;
  /** gehört im Plan zu (USES), leer = nur in der Artikelsuche; Größe wie sizeKey(), leer = jede */
  use: string; size: string;
  /** Verkaufseinheit und wie viel darin steckt (m oder Stück; 0,5 = es braucht zwei davon) */
  pack: string; per: number;
  show: boolean;
  /** Verkaufspreis netto in Cent je Verkaufseinheit; fehlt = Preis auf Anfrage */ cent?: number;
  /** Bild, Schlüssel in Supplier.pics */ pic?: string;
}
export interface Client { code: string; name: string; customerNo: string; email: string; blocked: boolean; /** eigene Rechte; fehlt = wie alle */ own?: Rights }
export interface Supplier {
  name: string; short: string; color: string; /** data:-URL oder leer = Schriftzug aus dem Kurznamen */ logo: string;
  email: string; phone: string; imprint: string; privacy: string; note: string;
  /** Rechnungsanschrift, nie in der Ansicht der Kunden */ bill?: Bill;
  /** Tag der letzten Preisänderung, JJJJ-MM-TT */ priced?: string;
  /** woher die Artikel stammen und was noch zu bestätigen ist */ source?: string;
  /** Konfiguratoren: ein Link für alle Kunden */ konf?: Konf;
  rights: Rights; articles: Article[]; /** kleine Bilder als data:-URL, oft teilen sich mehrere Artikel eins */ pics?: Record<string, string>; clients: Client[];
}
export interface Partner { supplier: Supplier; client: Client; rights: Rights; logo: string }

export const FEATURES: { id: FeatureId; name: string; text: string; off: string[] }[] = [
  { id: "kamera", name: "Maß nehmen mit Kamera", text: "Leitungen mit dem Handy abmessen", off: ["#pl-camera", "#pl-stand"] },
  { id: "d3", name: "3D-Ansicht", text: "Haus und Geräte mit deinem Logo", off: ["#pl-3d-open"] },
  { id: "stueckliste", name: "Stückliste", text: "Alle Positionen, auch als Excel-Datei", off: ["#pl-bom-open"] },
  { id: "angebot", name: "Angebot und Rechnung", text: "Der Kunde schreibt an seine eigenen Kunden", off: ["#pl-sales-open"] },
  { id: "protokoll", name: "Montageprotokoll", text: "Druckprobe, Vakuum, Unterschrift", off: ["#kp-open-btn"] },
  { id: "schall", name: "Schall prüfen", text: "Außengerät und Nachbar", off: ["#ks-open-btn", "#kl-open-btn"] },
  { id: "montage", name: "Montage planen", text: "Schritte, Termine und Personal", off: ["#pl-asm-open"] },
  { id: "preise", name: "Preise und Summe", text: "Deine Preise beim Zeichnen und in der Bestellung", off: [] },
];
/** Bereiche, für die es Schulungsunterlagen gibt (schulung.ts, Inhalt aus „npm run schulung“) */
export const TRAININGS: Partial<Record<TradeId, string>> = { klima: "Klimaleitung planen und bestellen", heizung: "Heizung planen" };
/**
 * Für Kunden eines Lieferanten immer aus: Diese Wege führen noch auf Seiten mit bkbCAD X und Shop-BKB (andere Programme,
 * Räume, geteilte Ansichten). Erst freischaltbar machen, wenn auch diese Seiten das Logo des Lieferanten tragen.
 */
export const CLOSED = [".bkb-titlebar .area", ".area-sep", ".bkb-search", ".m-drawer-search", ".m-drawer-areas", ".m-drawer-cap", ".m-drawer-lief", "#pl-live", "#live-rooms-btn", "#live-m-people", "#live-people-panel", "#pl-share", "#sc-open-btn", ".sc-pill", "#pl-3d-share", "#ko-open-btn"];
/** Wozu ein Artikel im Plan gehören kann */
/** Geräte, die ein Lieferant als Modell anbieten kann; „Größe“ ist dann Breite × Tiefe in mm */
export const MODEL_KINDS: readonly DeviceKind[] = ["aussengeraet", "aussengeraet-gross", "wandgeraet", "kassette", "einweg-kassette", "deckengeraet", "truhengeraet", "kanalgeraet", "standgeraet", "verteiler", "kondensatpumpe"];
export const modelUse = (k: DeviceKind): string => (k === "kondensatpumpe" ? "pump" : `g-${k}`);
export const modelKind = (use: string): DeviceKind | null => MODEL_KINDS.find((k) => modelUse(k) === use) ?? null;
/** „870 × 350 mm“ → Breite und Tiefe */
export function footprint(size: string): { width: number; depth: number } | null {
  const m = /^\s*(\d{2,4})(?:\s*mm)?\s*[x×*]\s*(\d{2,4})(?:\s*mm)?\s*$/i.exec(size); return m && { width: Number(m[1]), depth: Number(m[2]) };
}
export const USES: { id: string; name: string; unit: "m" | "Stk" }[] = [
  { id: "", name: "Nur in der Artikelsuche", unit: "Stk" },
  { id: "pair", name: "Doppelleitung Kältemittel", unit: "m" }, { id: "cold", name: "Einzelleitung Kältemittel", unit: "m" }, { id: "drain", name: "Kondensatleitung", unit: "m" }, { id: "power", name: "Strom und Steuerung", unit: "m" },
  { id: "cableduct", name: "Kabelkanal", unit: "m" }, { id: "corner", name: "Ecke für Kabelkanal", unit: "Stk" },
  { id: "bogen", name: "Bogen für Kältemittel", unit: "Stk" }, { id: "t-stueck", name: "T-Stück für Kältemittel", unit: "Stk" }, { id: "verbinder", name: "Muffe für Kältemittel", unit: "Stk" }, { id: "drain-t-stueck", name: "T-Stück für Kondensat", unit: "Stk" },
  { id: "boden", name: "Aufstellung am Boden", unit: "Stk" }, { id: "wand", name: "Wandkonsole", unit: "Stk" }, { id: "pump", name: "Kondensatpumpe", unit: "Stk" },
  ...MODEL_KINDS.filter((k) => k !== "kondensatpumpe").map((k) => ({ id: modelUse(k), name: `Klimagerät: ${DEVICE_KIND[k].label.replace(/ \(Innengerät\)/, "")}`, unit: "Stk" as const })),
  { id: "k-regal", name: "Konfigurator: Regal", unit: "Stk" }, { id: "k-boden", name: "Konfigurator: Zusätzlicher Regalboden", unit: "Stk" }, { id: "k-scharnier", name: "Konfigurator: Scharnier", unit: "Stk" }, { id: "k-streifen", name: "Konfigurator: Streifen für Vorhang", unit: "m" }, { id: "k-schiene", name: "Konfigurator: Schiene für Vorhang", unit: "m" }, { id: "k-lauf", name: "Konfigurator: Laufschiene zum Schieben", unit: "m" }, { id: "k-falt", name: "Konfigurator: Faltschiene mit Scheren", unit: "m" }, { id: "k-tor", name: "Konfigurator: Pendeltor", unit: "Stk" },
];
/** Was im Feld „Größe“ stehen muss; fehlt = kein Feld */
export const SIZE_HINT: Record<string, string> = { "k-regal": "Länge × Tiefe × Höhe in mm", "k-boden": "Länge × Tiefe in mm", "k-scharnier": "Tragkraft je Paar, z. B. 80 kg", "k-streifen": "Breite × Dicke in mm", "k-tor": "Größte Breite × Höhe in mm. Flügel und PVC-Dicke gehören in die Bezeichnung" };
/** Hier gibt es keine Größe */
export const NO_SIZE = ["", "pump", "boden", "wand", "k-schiene", "k-lauf", "k-falt"];

/** Code vom Beispiel auf der Angebotsseite (beispiel.ts) */
export const EXAMPLE = "beispiel";
const STORE = "bkbcadx.partner.vorschau", ACTIVE = "bkbcadx.partner.code";
export const newCode = (): string => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => a[b % a.length]).join(""); };

export function sample(): Supplier {
  const cents: Record<string, number> = { "10-1438-20": 11900, "10-1438-25": 14500, "10-1412-20": 13900, "10-3858-20": 18900, "20-0020-50": 3900, "30-8060-02": 1290, "40-0600-01": 4490, "40-0450-01": 2990 }; // erfunden; die Pumpe steht absichtlich auf Anfrage
  const A = (no: string, name: string, use: string, size: string, pack: string, per: number, group = "Klimaleitungen"): Article => ({ no, name, group, use, size, pack, per, show: true, ...(cents[no] ? { cent: cents[no] } : {}) });
  return {
    name: "Musterklima Großhandel", short: "Musterklima", color: "#0e7c86", logo: "", email: "bestellung@musterklima.example", phone: "0123 456789", imprint: "", privacy: "", note: "Bitte bestätigen Sie Preis und Liefertermin.",
    rights: { areas: ["klima"], features: ["kamera", "d3", "stueckliste", "protokoll"] },
    articles: [
      A("10-1438-20", 'Klimaleitung isoliert 1/4" + 3/8", weiß', "pair", '1/4" + 3/8"', "Rolle 20 m", 20), A("10-1438-25", 'Klimaleitung isoliert 1/4" + 3/8", weiß', "pair", '1/4" + 3/8"', "Rolle 25 m", 25),
      A("10-1412-20", 'Klimaleitung isoliert 1/4" + 1/2", weiß', "pair", '1/4" + 1/2"', "Rolle 20 m", 20), A("10-3858-20", 'Klimaleitung isoliert 3/8" + 5/8", weiß', "pair", '3/8" + 5/8"', "Rolle 20 m", 20),
      A("20-0020-50", "Kondensatschlauch 20 mm", "drain", "20 mm", "Rolle 50 m", 50, "Kondensat"), A("30-8060-02", "Klimakanal 80 × 60 mm, weiß", "cableduct", "80 × 60 mm", "Stange 2 m", 2, "Kabelkanal"),
      A("40-0600-01", "Bodenkonsole 600 mm mit Dämpfer", "boden", "", "Paar", 1, "Halterungen"), A("40-0450-01", "Wandkonsole 450 mm, verzinkt", "wand", "", "Paar", 1, "Halterungen"), A("50-0014-01", "Kondensatpumpe Mini", "pump", "", "Stück", 1, "Kondensat"),
    ],
    clients: [
      { code: "k7m2x9ra", name: "Kältebau Beispiel", customerNo: "55012", email: "info@kaeltebau.example", blocked: false },
      { code: "p4tw8hcz", name: "Klima Nord Beispiel", customerNo: "55027", email: "buero@klima-nord.example", blocked: false, own: { areas: ["klima", "heizung"], features: ["kamera", "d3", "stueckliste", "angebot", "protokoll", "schall", "montage"] } },
    ],
  };
}
export function load(): Supplier { try { const s = JSON.parse(localStorage.getItem(STORE) ?? "null") as Supplier | null; if (s?.clients && s.articles) return s; } catch { /* unlesbar: Beispiel */ } return sample(); }
export function save(s: Supplier): boolean { try { localStorage.setItem(STORE, JSON.stringify(s)); return true; } catch { return false; } }

/** Schriftzug als Logo, solange der Lieferant keins hochgeladen hat */
export function wordmark(text: string, color: string): string {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, font = "800 118px Inter, 'Segoe UI', Arial, sans-serif", t = text.trim() || "Logo";
  g.font = font; c.width = Math.ceil(g.measureText(t).width) + 196; c.height = 160;
  // zwei Rohrenden als Zeichen
  g.lineWidth = 17; g.strokeStyle = color; for (const [x, y, r] of [[62, 62, 44], [112, 112, 28]]) { g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(x, y, r + 15, 0, 7); g.fill(); g.globalCompositeOperation = "source-over"; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  g.font = font; g.fillStyle = color; g.textBaseline = "middle"; g.fillText(t, 176, 86);
  return c.toDataURL("image/png");
}
export const logoOf = (s: Supplier): string => s.logo || wordmark(s.short || s.name, s.color);

/** Zugangscode aus der Adresse oder aus diesem Tab */
export const codeNow = (): string | null => /[?&]k=([a-z0-9]+)/.exec(location.search)?.[1] ?? sessionStorage.getItem(ACTIVE);
/** Mit Code gekommen, aber er gilt nicht (mehr): dann darf auf keinen Fall das normale Programm erscheinen */
export const refused = (): boolean => { try { return !partner() && !!codeNow(); } catch { return /[?&]k=/.test(location.search); } };

let now: Partner | null | undefined;
/** Lieferant zum Link, über den man gekommen ist; sonst null = normales bkbCAD X */
export function partner(): Partner | null {
  if (now !== undefined) return now;
  now = null;
  try {
    const code = codeNow();
    if (code) { const supplier = API || code === EXAMPLE ? kept(code)?.supplier : load(), client = supplier?.clients.find((c) => c.code === code); if (supplier && client && !client.blocked) { sessionStorage.setItem(ACTIVE, code); now = { supplier, client, rights: client.own ?? supplier.rights, logo: logoOf(supplier) }; } }
  } catch { /* ohne Speicher keine Lieferanten-Ansicht */ }
  return now;
}
export const setActive = (code: string | null): void => { try { if (code) sessionStorage.setItem(ACTIVE, code); else sessionStorage.removeItem(ACTIVE); } catch { /* egal */ } };
