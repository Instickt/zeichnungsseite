/** Bewegtes Bild zur Kundenübersicht: abhaken, aktualisieren, der Kunde sieht es am Handy. */
import { CURSOR, anim, move, ripple, svgFrame, txt } from "../guide";

export function helpCustomer(): string {
  const row = (x: number, y: number, w: number, at: number | null) => `<rect x="${x}" y="${y}" width="9" height="9" rx="2" fill="#fff" stroke="#7b8794" stroke-width="1.4"/><path d="M${x + 14} ${y + 5}h${w}" stroke="#b4bdc6" stroke-width="4" stroke-linecap="round"/>`
    + `<path d="M${x + 1.5} ${y + 4.5}l2.4 2.6 4-5" fill="none" stroke="#1f9254" stroke-width="2.4" stroke-linecap="round"${at === null ? "/>" : ` opacity="0">${anim("opacity", "0;0;1;1", `0;${at};${at + 0.02};1`)}</path>`}`;
  return svgFrame(
    `<rect x="12" y="16" width="132" height="98" rx="8" fill="#fff" stroke="#c9d0d7"/>` + row(24, 30, 74, null) + row(24, 48, 58, null) + row(24, 66, 80, 0.2)
    + `<rect x="24" y="86" width="82" height="18" rx="5" fill="#1f5da8"/>${txt(33, 98.5, "Aktualisieren", 9.5, "#fff", 700)}`
    + `<rect x="184" y="10" width="62" height="112" rx="10" fill="#1a1f26"/><rect x="189" y="18" width="52" height="96" rx="4" fill="#fff"/>`
    + `<path d="M196 28h28" stroke="#1a1f26" stroke-width="4" stroke-linecap="round"/><rect x="195" y="37" width="40" height="5" rx="2.5" fill="#dfe5ea"/><rect x="195" y="37" width="26" height="5" rx="2.5" fill="#1f9254">${anim("width", "26;26;40;40", "0;0.62;0.68;1")}</rect>`
    + row(195, 50, 20, null) + row(195, 65, 16, null) + row(195, 80, 22, 0.65) + `<path d="M195 100h12v-7h14v9h13" fill="none" stroke="#1565c0" stroke-width="2.4"/>`
    + `<circle r="4.5" fill="#f57c00" opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.46;0.48;0.6;0.62;1")}${anim("cx", "110;110;182;182", "0;0.47;0.61;1")}${anim("cy", "95;95;70;70", "0;0.47;0.61;1")}</circle>`
    + ripple(28, 71, 0.18) + ripple(66, 96, 0.42) + `<g>${move("120 122;30 73;30 73;68 98;68 98;120 122", "0;0.17;0.25;0.41;0.7;1")}${CURSOR}</g>`
    + txt(46, 137, "Du", 10.5, "#333", 700) + txt(186, 137, "Dein Kunde", 10.5, "#333", 700),
    "Schritt abhaken, Aktualisieren tippen, der Kunde sieht den neuen Stand am Handy");
}
