/** Was der Konfigurator vom Lieferanten weiß, und woher es kommt: Server, Beispiel oder Vorschau aus dem Lieferanten-Konto */
import type { Article, Supplier } from "../partner/config";
import type { Pause } from "../partner/pause";
import { API } from "../partner/remote";
import type { Eigen } from "./eigen";
import { ARTEN, type Art, type KonfId } from "./kern";

export interface Konf { /** Code im Link, gilt für alle Kunden */ code: string; an: KonfId[]; /** Preise zeigen */ preise: boolean; /** eingeschaltete eigene Konfiguratoren */ eigen?: string[]; /** Bauarten beim Streifenvorhang; fehlt = nur fest montiert */ vorhang?: Art[] }
export type View = Pick<Supplier, "name" | "short" | "color" | "logo" | "email" | "phone" | "imprint" | "privacy" | "priced" | "pics"> & { konf: Konf; /** nur für diesen Lieferanten gebaut */ eigen?: Eigen[]; articles: Article[] };
/** Wozu ein Artikel im Konfigurator gehören kann (gleich wie KONF in server/lieferant/worker.js) */
export const KONF_USES: Record<KonfId, string[]> = { regale: ["k-regal", "k-boden"], scharniere: ["k-scharnier"], streifen: ["k-streifen", "k-schiene", "k-lauf", "k-falt", "k-tor"] };
export const KONFS: { id: KonfId; name: string; title: string; sub: string; text: string }[] = [
  { id: "regale", name: "Regale", title: "Plane deine Regale", sub: "Maße vom Raum eingeben, Wände wählen, fertig.", text: "Der Kunde misst seinen Raum. Der Konfigurator stellt die Regale auf und zählt sie." },
  { id: "scharniere", name: "Scharniere", title: "Finde das passende Scharnier", sub: "Tür messen, und du siehst, was sie trägt.", text: "Der Kunde misst seine Tür. Der Konfigurator schätzt das Gewicht und zeigt, was sie trägt." },
  { id: "streifen", name: "Streifenvorhang", title: "Berechne deinen Streifenvorhang", sub: "Öffnung messen, den Rest rechnen wir.", text: "Der Kunde misst seine Öffnung. Der Konfigurator zählt Streifen, Rollen und Schiene, auf Wunsch auch zum Schieben, zum Falten und als Pendeltor." },
];
export const artsOf = (k: Konf): Art[] => { const l = ARTEN.map((x) => x.id).filter((x) => k.vorhang?.includes(x)); return l.length ? l : ["fest"]; };
export const EXAMPLE = "beispiel";
const HOLD = "bkbcadx.konf.vorschau";
export const viewOf = (s: Supplier, eigene: Eigen[] = []): View => {
  const konf = s.konf ?? { code: EXAMPLE, an: KONFS.map((k) => k.id), preise: true, vorhang: ARTEN.map((x) => x.id) }, uses = konf.an.flatMap((k) => KONF_USES[k]), eigen = eigene.filter((x) => konf.eigen?.includes(x.id)), nos = new Set(eigen.flatMap((x) => x.artikel)), articles = s.articles.filter((a) => a.show && (uses.includes(a.use) || nos.has(a.no))).map((a) => (konf.preise ? a : { ...a, cent: undefined })), used = new Set(articles.map((a) => a.pic));
  return { name: s.name, short: s.short, color: s.color, logo: s.logo, email: s.email, phone: s.phone, imprint: s.imprint, privacy: s.privacy, priced: s.priced, konf, ...(eigen.length ? { eigen } : {}), articles, pics: Object.fromEntries(Object.entries(s.pics ?? {}).filter(([k]) => used.has(k))) };
};
/** Vorschau aus dem Konto: gleicher Tab, nichts geht auf den Server */
export function openPreview(s: Supplier, eigene: Eigen[] = [], one = "", betreiber = false): void { sessionStorage.setItem(HOLD, JSON.stringify(viewOf(s, eigene))); location.href = `./konfigurator.html?vorschau${betreiber ? "&betreiber" : ""}${one ? `#${one}` : ""}`; }
export type Found = { view: View; test: "" | "angebot" | "konto" } | { fail: "zu" | "netz" | "spaeter" } | { pause: Pause };
const slot = (code: string) => `bkbcadx.konf.${code}`;
export async function findView(q: URLSearchParams): Promise<Found> {
  if (q.has("vorschau")) { try { const v = JSON.parse(sessionStorage.getItem(HOLD) ?? "null") as View | null; if (v?.konf) return { view: v, test: "konto" }; } catch { /* unlesbar */ } return { fail: "zu" }; }
  const code = q.get("f") ?? ""; if (code === EXAMPLE) { const { example } = await import("../partner/beispiel"); return { view: viewOf(example()), test: "angebot" }; }
  if (!/^[a-z0-9]{8,24}$/.test(code) || !API) return { fail: "zu" };
  try {
    const r = await fetch(`${API}/f/${code}`, { signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) { try { localStorage.removeItem(slot(code)); } catch { /* egal */ } const p = ((await r.json().catch(() => ({}))) as { pause?: Pause }).pause; return p ? { pause: p } : { fail: "zu" }; }
    if (r.ok) { const v = ((await r.json()) as { supplier: View }).supplier; try { localStorage.setItem(slot(code), JSON.stringify(v)); } catch { /* voll */ } return { view: v, test: "" }; }
    if (r.status === 429) return { fail: "spaeter" };
  } catch { /* ohne Netz geht der letzte Stand */ }
  try { const v = JSON.parse(localStorage.getItem(slot(code)) ?? "null") as View | null; if (v?.konf) return { view: v, test: "" }; } catch { /* nichts gemerkt */ }
  return { fail: "netz" };
}
