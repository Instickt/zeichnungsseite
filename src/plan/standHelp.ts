/** Bewegtes Bild zu „Standort setzen“: Punkt im Grundriss antippen, mit dem Handy die Leitung an den Wänden entlang zeigen. */
import { CURSOR, anim, move, ripple, svgFrame, txt } from "../guide";

export function helpStand(): string {
  const on = (at: number) => anim("opacity", "0;0;1;1", `0;${at};${at + 0.02};1`);
  return svgFrame(
    `<path d="M14 18H156V126H14z M96 18V56 M96 86V126" fill="none" stroke="#5a6570" stroke-width="7"/><path d="M96 58V84" stroke="#2e9e57" stroke-width="3"/>`
    + `<path d="M26 26H88" pathLength="1" fill="none" stroke="#1565c0" stroke-width="4" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.55;0.72;1")}</path>`
    + `<path d="M88 26H148V70" pathLength="1" fill="none" stroke="#1565c0" stroke-width="4" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.76;0.92;1")}</path>`
    + `<circle cx="92" cy="26" r="5" fill="#fff" stroke="#c4362c" stroke-width="2.5" opacity="0">${on(0.73)}</circle>`
    + `<g opacity="0">${on(0.2)}<circle cx="54" cy="84" r="10" fill="#2f7be0" stroke="#fff" stroke-width="2"/><path d="M54 84L18 22M54 84L92 22" stroke="#e0a100" stroke-width="1.6" stroke-dasharray="4 3"/></g>`
    + `<rect x="182" y="14" width="62" height="112" rx="10" fill="#1a1f26"/><rect x="187" y="22" width="52" height="96" rx="4" fill="#dfe5ea"/><path d="M187 88l16-14h36M203 74V22" fill="none" stroke="#e0a100" stroke-width="2"/>`
    + `<path d="M207 40H237" pathLength="1" stroke="#1565c0" stroke-width="4" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.55;0.72;1")}</path><circle cx="213" cy="64" r="6" fill="none" stroke="#2e9e57" stroke-width="2.5"/>`
    + `<g>${move("130 140;54 86;54 86;150 146", "0;0.16;0.3;1")}${CURSOR}</g>` + ripple(54, 84, 0.18) + txt(30, 142, "Im Plan", 10, "#333", 700) + txt(190, 142, "Vor Ort", 10, "#333", 700),
    "Standort im Grundriss antippen, vor Ort zeigt das Handy die Leitung an den Wänden entlang");
}
