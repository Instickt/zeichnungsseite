/** Bewegtes Bild zum Warenkorb: Leitung zeichnen, die Artikel zählen sich selbst, ein Tipp legt sie in den Korb. */
import { CURSOR, anim, move, ripple, svgFrame, txt } from "../guide";

export function helpCart(): string {
  const row = (y: number, at: number, w: number, col: string) => `<g opacity="0">${anim("opacity", "0;0;1;1", `0;${at};${at + 0.04};1`)}<rect x="164" y="${y}" width="16" height="16" rx="4" fill="${col}"/><path d="M186 ${y + 5}h${w}M186 ${y + 12}h${w * 0.6}" stroke="#9aa4ae" stroke-width="3.5" stroke-linecap="round"/></g>`;
  return svgFrame(
    `<rect x="14" y="66" width="36" height="28" rx="4" fill="#fff" stroke="#37474f" stroke-width="2"/><circle cx="29" cy="80" r="8" fill="none" stroke="#37474f" stroke-width="2"/><rect x="98" y="18" width="46" height="16" rx="4" fill="#fff" stroke="#1565c0" stroke-width="2"/>`
    + `<path d="M50 80H84V26H98" pathLength="1" fill="none" stroke="#1565c0" stroke-width="4" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.06;0.34;1")}</path>`
    + `<rect x="156" y="10" width="92" height="122" rx="8" fill="#fff" stroke="#c9d0d7"/>` + row(20, 0.24, 46, "#c4632f") + row(44, 0.32, 38, "#86cff0") + row(68, 0.4, 50, "#cfd6dc")
    + `<rect x="164" y="102" width="76" height="22" rx="6" fill="#1f9254"/>${txt(172, 116.5, "In den Korb", 10, "#fff", 700)}`
    + ripple(202, 113, 0.62) + `<g>${move("60 110;52 80;84 80;84 26;98 26;200 116;200 116;60 110", "0;0.06;0.16;0.28;0.34;0.6;0.8;1")}${CURSOR}</g>`
    + `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.66;0.7;1")}<circle cx="236" cy="102" r="9" fill="#f57c00"/><path d="M232 102l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></g>`,
    "Leitung zeichnen, passende Artikel erscheinen in der Liste, ein Tipp legt sie in den Warenkorb");
}
