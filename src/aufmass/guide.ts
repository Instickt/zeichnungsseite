/** Kleine bewegte Anleitung im Kamerabild: Eine Figur macht den nächsten Schritt vor. Gezeichnet als SVG, keine Bilddateien. */
type P = [number, number];
export type Guide = "geraet" | "boden" | "fuss" | "punkt" | "hoch" | "runter" | "rechts" | "links" | "frei" | "decke" | "raum" | "standort" | "hoehe" | "loch" | "band" | "ecken" | "oben" | "mass" | "schwenk" | "wandecken" | "kasten" | "deckecken" | "deckerunter" | "eckenah" | "deckenah" | "mitte" | "ziehen";

const DUR = "3.6s", GROUND = 104, WALL = 138, STEPS = 14;
/** ein Durchlauf: 72 % Bewegung, dann stehen lassen, damit man das Ergebnis sieht */
const MOVE = 0.72;
const times = Array.from({ length: STEPS + 1 }, (_, i) => ((i / STEPS) * MOVE).toFixed(3)).concat("1").join(";");
const anim = (attr: string, v: (string | number)[]) => `<animate attributeName="${attr}" dur="${DUR}" repeatCount="indefinite" keyTimes="${times}" values="${[...v, v[v.length - 1]].join(";")}"/>`;
/** gleichmäßig verteilte Stellen auf dem Weg */
function walk(path: P[]): P[] {
  const L = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), all = L.reduce((a, b) => a + b, 0);
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    let d = (all * i) / STEPS, k = 0; while (k < L.length - 1 && d > L[k]) d -= L[k++];
    const t = L[k] ? Math.min(1, d / L[k]) : 0, a = path[k], b = path[k + 1];
    return [+(a[0] + (b[0] - a[0]) * t).toFixed(1), +(a[1] + (b[1] - a[1]) * t).toFixed(1)];
  });
}
const line = (p: P[]) => `M${p.map((q) => q.join(" ")).join("L")}`;
/** Blickstrahl aus dem Handy, der den Weg abfährt; `pipe` zeichnet dabei die Leitung */
function sweep(phone: P, path: P[], pipe: boolean): string {
  const w = walk(path), deg = w.map(([x, y]) => ((Math.atan2(y - phone[1], x - phone[0]) * 180) / Math.PI).toFixed(1));
  const d = line(path);
  return `<line class="g-ray" x1="${phone[0]}" y1="${phone[1]}" x2="${w[0][0]}" y2="${w[0][1]}">${anim("x2", w.map((q) => q[0]))}${anim("y2", w.map((q) => q[1]))}</line>`
    + (pipe ? `<path class="g-pipe" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0">${anim("stroke-dashoffset", w.map((_, i) => (1 - i / STEPS).toFixed(3)))}</path>` : "")
    + `<circle class="g-dot" r="4.5" cx="${w[0][0]}" cy="${w[0][1]}">${anim("cx", w.map((q) => q[0]))}${anim("cy", w.map((q) => q[1]))}</circle>`
    + `<g transform="translate(${phone[0]} ${phone[1]})"><rect class="g-phone" x="-2.5" y="-8" width="5" height="16" rx="1.5"><animateTransform attributeName="transform" type="rotate" dur="${DUR}" repeatCount="indefinite" keyTimes="${times}" values="${[...deg, deg[STEPS]].join(";")}"/></rect></g>`;
}
/** Figur von der Seite; das Handy hält sie vor das Gesicht */
const person = (x: number) => `<g class="g-man"><circle cx="${x}" cy="44" r="8"/><path d="M${x} 53V80M${x} 80l-7 24M${x} 80l7 24M${x} 60l14 -7"/></g>`;
const phoneAt = (x: number): P => [x + 17, 51];
/** Figur von hinten vor der Wand */
const back = `<g class="g-man"><circle cx="80" cy="72" r="8"/><path d="M80 81v22M80 86l-9 -9M80 86l9 -9M80 103l-6 13M80 103l6 13"/></g>`;
const floor = `<path class="g-floor" d="M0 ${GROUND + 2}H160"/>`, wall = `<rect class="g-wall" x="${WALL + 3}" y="6" width="14" height="${GROUND - 4}"/>`;
const front = `<rect class="g-wall" x="6" y="6" width="148" height="92"/><path class="g-floor" d="M0 99H160"/>`;
const label = (x: number, y: number, t: string) => `<g class="g-tap"><rect x="${x - 21}" y="${y - 9}" width="42" height="17" rx="8.5"/><text x="${x}" y="${y + 4}">${t}</text><animate attributeName="opacity" dur="${DUR}" repeatCount="indefinite" keyTimes="0;${MOVE};${MOVE + 0.04};1" values="0;0;1;1"/></g>`;
const slide = (dx: number) => `<animateTransform attributeName="transform" type="translate" dur="${DUR}" repeatCount="indefinite" keyTimes="0;.12;${MOVE};1" values="0 0;0 0;${dx} 0;${dx} 0"/>`;

/** Nahaufnahme einer Raumecke: zwei Wände stoßen aneinander und treffen auf den Boden bzw. die Decke; der Ring sitzt genau auf dem Punkt */
function near(up: boolean): string {
  const y = (v: number) => (up ? 118 - v : v), C = y(68), word = (x: number, v: number, t: string) => `<text class="g-word" x="${x}" y="${y(v) + 4}">${t}</text>`;
  return `<path class="g-near-l" d="M0 ${y(0)}H80V${C}L0 ${y(108)}z"/><path class="g-near-r" d="M160 ${y(0)}H80V${C}L160 ${y(108)}z"/><path class="g-near-f" d="M80 ${C}L0 ${y(108)}V${y(118)}H160V${y(108)}z"/><path class="g-near-e" d="M80 ${y(0)}V${C}M80 ${C}L0 ${y(108)}M80 ${C}L160 ${y(108)}"/>${word(38, 20, "Wand")}${word(122, 20, "Wand")}${word(96, 107, up ? "Decke" : "Boden")}<circle class="g-no" cx="28" cy="${y(94)}" r="9"/><path class="g-no-x" d="M24 ${y(94) - 4}l8 8M32 ${y(94) - 4}l-8 8"/><text class="g-no-t" x="34" y="${y(76) + (up ? 9 : 0)}">nur Kante</text><rect class="g-yes" x="99" y="${y(54) - 10}" width="56" height="20" rx="10"/><path class="g-yes-x" d="M106 ${y(54)}l4 4 7-8"/><text class="g-yes-t" x="135" y="${y(54) + 4}">Ecke</text><circle class="g-near-o" cx="80" cy="${C}" r="13"><animate attributeName="r" values="20;11;11;20" keyTimes="0;.3;.8;1" dur="2.4s" repeatCount="indefinite"/></circle><circle class="g-dot" cx="80" cy="${C}" r="4.5"/>`;
}
const DRAW: Record<Guide, () => string> = {
  geraet: () => `${floor}${wall}<g class="g-unit"><rect x="4" y="80" width="25" height="24" rx="2"/><circle cx="14" cy="92" r="7"/></g>${person(40)}${sweep(phoneAt(40), [[40, GROUND], [WALL, GROUND]], true)}${label(112, 84, "Wand")}`,
  boden: () => `${floor}${wall}${person(30)}${sweep(phoneAt(30), [[62, GROUND], [WALL, GROUND]], true)}`,
  fuss: () => `${floor}${wall}${person(40)}${sweep(phoneAt(40), [[84, GROUND], [WALL, GROUND]], false)}${label(112, 84, "Wand")}`,
  punkt: () => `${floor}${wall}${person(40)}${sweep(phoneAt(40), [[WALL, GROUND], [WALL, 40]], false)}`,
  hoch: () => `${floor}${wall}<path class="g-pipe" d="M40 ${GROUND}H${WALL}"/>${person(40)}${sweep(phoneAt(40), [[WALL, GROUND], [WALL, 18]], true)}`,
  runter: () => `${floor}${wall}${person(40)}${sweep(phoneAt(40), [[WALL, 18], [WALL, 92]], true)}`,
  rechts: () => `${front}<path class="g-pipe" d="M34 97V32"/>${back}${sweep([80, 74], [[34, 32], [136, 32]], true)}`,
  links: () => `${front}<path class="g-pipe" d="M126 97V32"/>${back}${sweep([80, 74], [[126, 32], [24, 32]], true)}`,
  frei: () => `${front}${back}${sweep([80, 74], [[40, 62], [40, 26], [132, 26]], true)}`,
  decke: () => `${floor}${wall}<rect class="g-wall" x="0" y="2" width="155" height="9"/>${person(40)}${sweep(phoneAt(40), [[WALL, 14], [76, 14]], true)}`,
  raum: () => `${floor}<rect class="g-wall" x="74" y="6" width="12" height="42"/><path class="g-door" d="M74 48h12v56h-12z"/><path class="g-pipe" d="M18 26H92"/><circle class="g-hole" cx="80" cy="26" r="8"/><g>${person(28)}<rect class="g-phone" x="43" y="43" width="5" height="16" rx="1.5"/>${slide(86)}</g>`,
  standort: () => `${floor}${wall}<circle class="g-dot" cx="${WALL}" cy="40" r="4.5"/><g>${person(20)}<rect class="g-phone" x="35" y="43" width="5" height="16" rx="1.5"/>${slide(56)}</g>`,
  // Schritt 2 im nächsten Raum: von der Kante hoch zum Loch, aus dem die Leitung kommt
  loch: () => `${floor}${wall}<circle class="g-hole" cx="${WALL}" cy="34" r="8"/>${person(40)}${sweep(phoneAt(40), [[WALL, GROUND], [WALL, 34]], false)}`,
  band: () => `${floor}<path class="g-dim" d="M57 ${GROUND - 4}H146M57 ${GROUND - 9}v10M87 ${GROUND - 8}v8M117 ${GROUND - 8}v8M146 ${GROUND - 9}v10"/>${person(40)}${sweep(phoneAt(40), [[70, GROUND - 4], [146, GROUND - 4]], false)}<text class="g-text" x="112" y="84">2 m</text>`,
  // Raum von schräg oben: eine Ecke nach der anderen, danach eine Ecke oben
  ecken: () => `<path class="g-wall" d="M30 22H130V62H30z"/><path class="g-floor" d="M30 62H130L150 108H10z M30 22V62M130 22V62"/>${sweep([80, 96], [[14, 106], [30, 62], [130, 62], [146, 106], [14, 106]], true)}`,
  // ganz nah: Was ist mit „Ecke“ gemeint?
  eckenah: () => near(false),
  deckenah: () => near(true),
  deckecken: () => `<path class="g-wall" d="M30 40H130V84H30z"/><path class="g-floor" d="M30 40H130L150 6H10z M30 40V84M130 40V84"/><path class="g-door" d="M36 62h34v40h-34zM84 56h40v46h-40z"/>${sweep([80, 112], [[14, 8], [30, 40], [130, 40], [146, 8], [14, 8]], true)}`,
  deckerunter: () => `<path class="g-wall" d="M30 22H130V96H30z"/><path class="g-pipe" d="M10 4L30 22H130L150 4"/><path class="g-floor" d="M30 96H130M30 22V96M130 22V96"/><path class="g-door" d="M36 52h40v44h-40z"/>${sweep([80, 114], [[104, 22], [104, 96]], true)}`,
  oben: () => `<path class="g-wall" d="M30 22H130V62H30z"/><path class="g-pipe" d="M10 108L30 62H130L150 108z"/><path class="g-floor" d="M30 22V62M130 22V62M30 22L10 2M130 22L150 2"/>${sweep([80, 96], [[130, 62], [130, 22]], true)}`,
  mass: () => `${front}<path class="g-dim" d="M14 88H146M14 82v12M146 82v12" pathLength="1" stroke-dasharray="1">${anim("stroke-dashoffset", Array.from({ length: STEPS + 1 }, (_, i) => (1 - i / STEPS).toFixed(3)))}</path><text class="g-text" x="80" y="58">4,20 m</text>`,
  schwenk: () => `${front}<path class="g-door" d="M22 40h22v58h-22z"/><path class="g-door" d="M100 34h38v28h-38z"/>${back}${sweep([80, 74], [[12, 52], [148, 52]], false)}`,
  wandecken: () => `${front}<circle class="g-hole" cx="104" cy="34" r="8"/>${back}${sweep([80, 74], [[6, 97], [154, 97]], true)}`,
  kasten: () => `${front}<path class="g-door" d="M96 38h26v60h-26z"/>${back}${sweep([80, 74], [[96, 97], [122, 38]], false)}`,
  // Gelber Punkt aus dem Plan wandert unter dem Finger in die echte Ecke, die Linien kommen mit
  ziehen: () => { const go = `<animateTransform attributeName="transform" type="translate" dur="${DUR}" repeatCount="indefinite" keyTimes="0;.15;.6;1" values="34 -16;34 -16;0 0;0 0"/>`;
    return `<path class="g-near-l" d="M0 0H70V72L0 108z"/><path class="g-near-r" d="M160 0H70V72L160 108z"/><path class="g-near-f" d="M70 72L0 108V118H160V108z"/><path class="g-near-e" d="M70 0V72M70 72L0 108M70 72L160 108"/><g><path class="g-pipe" d="M70 6V72M70 72L22 97M70 72L132 97"/><circle class="g-dot" cx="70" cy="72" r="7"/><path class="g-finger" d="M66 78q4 -5 8 0l4 16q12 2 11 14l-2 10H70l-9 -13q3 -5 9 0z"/>${go}</g>`; },
  // Raum von oben: in der Mitte stehen, langsam von Ecke zu Ecke drehen und in jeder kurz still halten
  mitte: () => {
    const C: P[] = [[24, 12], [136, 12], [136, 106], [24, 106]], a = C.map(([x, y]) => (Math.atan2(y - 59, x - 80) * 180) / Math.PI), deg = a.map((d) => (d < a[0] ? d + 360 : d)).concat(a[0] + 360), t = "0;.08;.25;.33;.5;.58;.75;.83;1", v = [deg[0], deg[0], deg[1], deg[1], deg[2], deg[2], deg[3], deg[3], deg[4]].map((d) => d.toFixed(1)).join(";");
    return `<rect class="g-room" x="24" y="12" width="112" height="94"/><g><path class="g-view" d="M0 0L52 -15V15z"/><rect class="g-phone" x="15" y="-7" width="4" height="14" rx="1.5"/><animateTransform attributeName="transform" type="translate" values="80 59;80 59" dur="9s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="rotate" additive="sum" dur="9s" repeatCount="indefinite" keyTimes="${t}" values="${v}"/></g><circle class="g-me" cx="80" cy="59" r="9"/>`
      + C.map(([x, y], i) => `<circle class="g-dot" cx="${x}" cy="${y}" r="5"><animate attributeName="r" dur="9s" repeatCount="indefinite" keyTimes="0;${[0.02, 0.27, 0.52, 0.77][i]};${[0.05, 0.3, 0.55, 0.8][i]};${[0.1, 0.35, 0.6, 0.85][i]};1" values="5;5;9;5;5"/></circle>`).join("");
  },
  hoehe: () => `${floor}${person(60)}<rect class="g-phone" x="75" y="43" width="5" height="16" rx="1.5"/><path class="g-dim" d="M98 51V${GROUND}M92 51h12M92 ${GROUND}h12" pathLength="1" stroke-dasharray="1">${anim("stroke-dashoffset", Array.from({ length: STEPS + 1 }, (_, i) => (1 - i / STEPS).toFixed(3)))}</path><text class="g-text" x="124" y="82">? cm</text>`,
};
/** Das Bild für einen Schritt. Wer Bewegung abgestellt hat, sieht das fertige Bild. */
export function guide(g: Guide): SVGSVGElement {
  const t = document.createElement("div");
  t.innerHTML = `<svg class="au-guide-svg" viewBox="0 0 160 118" aria-hidden="true" data-guide="${g}">${DRAW[g]()}</svg>`;
  const s = t.firstElementChild as SVGSVGElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { s.setCurrentTime(3.2); s.pauseAnimations(); }
  return s;
}
