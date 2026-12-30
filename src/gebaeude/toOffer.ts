/**
 * Mengen aus dem Gebäude als Angebot. Es ist dasselbe Angebot wie im Leitungsplan und in „Mein Betrieb“ (src/plan/sales.ts).
 * Preise: erst die eigenen festen Preise, dann die aus dem Mengen-Fenster. Fehlt einer, bleibt er offen. Feste Preise ändert das hier nie.
 */
import { button, closeWin, el, openWin, toast } from "./dom";
import { orderQty, priceKey, quantities, type Row } from "./quant";
import { S } from "./store";
import { findOwn, loadOwn, type OwnList } from "../plan/ownPrices";
import type { DocPos, SalesDoc } from "../plan/sales";
import { partner } from "../partner/config";
import { today } from "./model";

type Sales = Pick<typeof import("../plan/sales"), "newPos" | "newDoc" | "loadCompany" | "loadDocs">;
/** Kunden eines Lieferanten schreiben keine Angebote, Mitarbeiter nur mit dem Recht dazu (src/plan/appRights.ts) */
export const mayOffer = (): boolean => { if (partner()) return false; try { const r = JSON.parse(localStorage.getItem("bkbcadx-app-rechte-v1") ?? "null") as { angebote?: boolean } | null; return !r || r.angebote === true; } catch { return true; } };
const de = (v: number): string => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });
/** ganze Stücke, sonst zwei Stellen. Verschnitt ist drin und steht dabei. */
const qtyOf = (r: Row): number => { const q = orderQty(r); return r.unit === "Stück" ? q : Math.max(0.01, Math.round(q * 100) / 100); };
export const priceOf = (r: Row, own: OwnList, here: Record<string, number>): number | null => findOwn(own, r.name, r.unit)?.einzel ?? here[priceKey(r)] ?? null;

export function offerPositions(m: Pick<Sales, "newPos">, rows: Row[], own: OwnList, here: Record<string, number>, vat: DocPos["vat"]): DocPos[] {
  const out: DocPos[] = []; let group = "";
  for (const r of rows) {
    if (r.group !== group) { group = r.group; out.push({ ...m.newPos(vat, "text"), title: group }); }
    out.push({ ...m.newPos(vat), title: r.name, qty: qtyOf(r), unit: r.unit, price: priceOf(r, own, here), detail: [r.note, r.waste ? `mit ${de(r.waste * 100)} % Verschnitt` : ""].filter(Boolean).join(", ") });
  }
  return out;
}
export function offerFrom(m: Sales, rows: Row[], name: string, own: OwnList, here: Record<string, number>, today: string): SalesDoc {
  const c = m.loadCompany(), d = m.newDoc("angebot", c, m.loadDocs(), today, name);
  return { ...d, subject: name ? `Material für ${name}` : "Material laut Gebäudeplanung", positions: offerPositions(m, rows, own, here, c.defaultVat) };
}

/** Kleines Fenster: Welche Gewerke sollen ins Angebot? Alles ist schon angehakt. */
export function openOffer(here: Record<string, number>, leave: (url: string) => void): void {
  const R = quantities(S.h); if (!R.length) { toast("Zeichne zuerst etwas, dann gibt es auch Mengen.", true); return; }
  const own = loadOwn(), groups = [...new Set(R.map((r) => r.group))], off = new Set<string>(), info = el("p", { class: "help" }), chosen = () => R.filter((r) => !off.has(r.group));
  const go = button("Angebot anlegen", () => { void (async () => {
    go.disabled = true;
    try {
      const m = await import("../plan/sales"), d = offerFrom(m, chosen(), S.h.meta.name, own, here, today()), bad = m.saveDocs([...m.loadDocs(), d]);
      if (bad) { toast(bad, true); go.disabled = false; return; }
      closeWin("gb-offer-win"); leave(`./planung.html?papier=${encodeURIComponent(d.id)}`);
    } catch { toast("Das Angebot konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", true); go.disabled = false; }
  })(); }, { icon: "check", cls: "primary", id: "gb-offer-go" });
  const draw = () => { const L = chosen(), open = L.filter((r) => priceOf(r, own, here) === null).length; go.disabled = !L.length; info.textContent = !L.length ? "Hake mindestens einen Bereich an." : `${L.length} Positionen${open ? `, bei ${open} ist noch kein Preis eingetragen. Den trägst du im Angebot ein.` : ", alle mit deinen Preisen."}`; };
  const list = el("div", { class: "gb-checks" }, ...groups.map((g) => { const i = el("input", { type: "checkbox" }); i.checked = true; i.addEventListener("change", () => { if (i.checked) off.delete(g); else off.add(g); draw(); }); return el("label", { class: "gb-check" }, i, el("span", { text: g }), el("small", { text: String(R.filter((r) => r.group === g).length) })); }));
  openWin("gb-offer-win", "In ein Angebot", [el("p", { class: "help", text: "Was soll hinein?" }), list, info, go, el("p", { class: "gb-legal", text: "Die Mengen sind aus deiner Zeichnung gerechnet. Prüf sie vor dem Bestellen oder Anbieten, Arbeitszeit kommt im Angebot dazu." })], { cls: "gb-win-sm" }); draw();
}
