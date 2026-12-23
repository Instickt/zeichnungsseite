/** Bereiche, für die mit der Kamera gemessen wird. Nur Klima ist fertig; die anderen sind schon zu sehen, aber gesperrt. */
import { reviewing } from "../pruefen/zugang";

export type TradeId = "klima" | "heizung" | "elektro" | "lueftung";
export interface Trade { id: TradeId; name: string; text: string; ready: boolean }
/** Alle Bereiche offen: für Beispielbilder auf dem eigenen Rechner und mit dem Prüf-Link (dort sperrt `src/pruefen` Klima und Lüftung). */
const ALL = !!import.meta.env.VITE_ALLE_BEREICHE || reviewing();
export const TRADES: Trade[] = [
  { id: "klima", name: "Klima", text: "Klimaanlagen und ihre Leitungen", ready: true },
  { id: "heizung", name: "Heizung", text: "Wärmepumpe und Fußbodenheizung", ready: true },
  { id: "elektro", name: "Elektro", text: "Kabel und Anschlüsse", ready: ALL },
  { id: "lueftung", name: "Lüftung", text: "Kanäle und Ventilatoren", ready: ALL },
];

const flake = Array.from({ length: 6 }, (_, i) => `<path d="M32 32V7M32 15l-6 -5M32 15l6 -5M32 23l-5 -4M32 23l5 -4" transform="rotate(${i * 60} 32 32)"/>`).join("");
const blades = Array.from({ length: 4 }, (_, i) => `<path class="t-fill" d="M32 28C27 21 28 11 36 10C43 10 43 19 36 28z" transform="rotate(${i * 90} 32 32)"/>`).join("");
const DRAW: Record<TradeId, string> = {
  klima: flake,
  // Heizkörper mit aufsteigender Wärme
  heizung: `<path d="M20 17c-4 -4 4 -6 0 -11M32 17c-4 -4 4 -6 0 -11M44 17c-4 -4 4 -6 0 -11"/><rect x="11" y="24" width="42" height="28" rx="4"/><path d="M21.5 24v28M32 24v28M42.5 24v28M17 52v6M47 52v6"/>`,
  elektro: `<path class="t-fill" d="M37 5L14 36h15l-4 23L50 26H34z"/>`,
  lueftung: `<circle cx="32" cy="32" r="27"/><g class="t-fan">${blades}</g><circle class="t-hub" cx="32" cy="32" r="4.5"/>`,
};
/** Piktogramm des Bereichs */
export function tradeIcon(id: TradeId): SVGSVGElement {
  const t = document.createElement("div");
  t.innerHTML = `<svg class="au-trade-icon" viewBox="0 0 64 64" aria-hidden="true" data-icon="${id}">${DRAW[id]}</svg>`;
  return t.firstElementChild as SVGSVGElement;
}
