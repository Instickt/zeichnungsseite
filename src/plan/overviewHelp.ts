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

/** Bewegtes Bild zu „Kunde zuordnen“: Der Plan landet als kleines Bild beim Kunden in der Betriebs-App. */
export function helpAppCustomer(): string {
  const plan = `<rect width="96" height="70" rx="4" fill="#fff" stroke="#9aa4ae" stroke-width="2"/><path d="M12 14h72v42H12z" fill="none" stroke="#7a8592" stroke-width="3"/><path d="M24 48V30h44" fill="none" stroke="#1565c0" stroke-width="4"/><rect x="62" y="22" width="16" height="12" fill="#fff" stroke="#1565c0" stroke-width="2"/>`;
  return svgFrame(
    `<g transform="translate(14 42)">${plan}</g><rect x="30" y="8" width="70" height="20" rx="4" fill="#1f5da8"/>${txt(41, 22, "Zuordnen", 10.5, "#fff", 700)}`
    + `<rect x="166" y="6" width="80" height="132" rx="11" fill="#1a1f26"/><rect x="172" y="14" width="68" height="116" rx="4" fill="#fff"/>${txt(177, 29, "Familie Muster", 8.5, "#0c1b26", 700)}`
    + `<path d="M178 38h40M178 46h50" stroke="#d5dce1" stroke-width="4" stroke-linecap="round"/><rect x="177" y="56" width="58" height="43" rx="4" fill="#f1f4f6" stroke="#d5dce1"/>`
    + `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.34;0.38;1")}<g>${move("66 48;66 48;179 58;179 58", "0;0.36;0.62;1")}<g transform="scale(.56)">${plan}</g></g></g>`
    + `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.64;0.68;1")}${txt(177, 113, "Leitungsplan", 8.5, "#1f9254", 700)}</g>`
    + ripple(64, 18, 0.24) + `<g>${move("120 128;64 20;64 20;120 128", "0;0.2;0.36;1")}${CURSOR}</g>`,
    "Kunde zuordnen: Der Plan erscheint mit einem kleinen Bild beim Kunden in der Betriebs-App");
}
