/** Schaltzeichen für den Installationsplan, an DIN EN 60617 angelehnt. Lokal: Ursprung an der Wand, +x zeigt in den Raum, 1 = Symbolgröße. */
import type { Dev, Kind } from "./model";

const L = (d: string, x = "") => `<path d="${d}" ${x}/>`;
const T = (t: string, x: number, y: number, s = 0.3) => `<text x="${x}" y="${y}" font-size="${s}" class="el-t">${t}</text>`;
const arm = (a: number, l = 0.62) => { const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), x = 0.24 + c * l, y = s * l, k = Math.sin(r) >= 0 ? 1 : -1; return L(`M${0.24 + c * 0.13} ${s * 0.13}L${x} ${y}l${-s * -0.17 * -k} ${c * 0.17 * -k * -1}`); };
const socket = (n: number) => L("M0 0H.32M.32 -.34V.34M.68 -.36A.36 .36 0 0 0 .68 .36") + (n > 1 ? T(String(n), 0.98, 0, 0.36) : "");
const sw = (...a: number[]) => `<circle cx=".24" cy="0" r=".13" class="el-dot"/>` + a.map((x) => arm(x)).join("");
const box = (t: string) => `<rect x=".08" y="-.36" width=".72" height=".72" rx=".08" class="el-fill"/>` + T(t, 0.44, 0, t.length > 2 ? 0.26 : 0.34);
const SHORT: [RegExp, string][] = [[/^Wasch/, "WM"], [/^Trockner/, "TR"], [/^Geschirr/, "GS"], [/^Mikro/, "MW"]];

/** [Zeichnung, richtet sich nach der Wand] */
export function symbol(d: Pick<Dev, "kind" | "name">): string {
  const K: Record<Kind, () => string> = {
    steckdose: () => socket(1), steckdose2: () => socket(2), steckdose3: () => socket(3),
    cee16: () => socket(1) + T("16", 0.98, 0, 0.32), cee32: () => socket(1) + T("32", 0.98, 0, 0.32),
    schalter: () => sw(-50), serien: () => sw(-50, 50), wechsel: () => sw(-50, 130), kreuz: () => sw(-50, 50, 130, -130),
    taster: () => `<circle cx=".3" cy="0" r=".26" class="el-fill"/><circle cx=".3" cy="0" r=".1" class="el-dot"/>`,
    bewegung: () => box("BM"),
    leuchte: () => `<circle r=".36" class="el-glow"/>` + L("M-.27 -.27L.27 .27M-.27 .27L.27 -.27"),
    wandleuchte: () => L("M0 0H.2M0 -.25V.25") + `<circle cx=".42" cy="0" r=".24" class="el-glow"/>` + L("M.25 -.17L.59 .17M.25 .17L.59 -.17"),
    langfeld: () => `<rect x="-1.1" y="-.16" width="2.2" height=".32" class="el-glow"/>` + L("M-1.1 0H1.1M-1.1 -.26V.26M1.1 -.26V.26"),
    hallenstrahler: () => `<circle r=".5" class="el-glow"/><circle r=".36" class="el-fill"/>` + L("M-.25 -.25L.25 .25M-.25 .25L.25 -.25"),
    herd: () => `<rect x=".08" y="-.44" width=".88" height=".88" rx=".06" class="el-fill"/>` + [-0.2, 0.2].flatMap((x) => [-0.2, 0.2].map((y) => `<circle cx="${0.52 + x}" cy="${y}" r=".13"/>`)).join(""),
    geraet: () => box(SHORT.find(([r]) => r.test(d.name ?? ""))?.[1] ?? "G"),
    motor: () => L("M0 0H-.1") + `<circle cx=".32" cy="0" r=".34" class="el-fill"/>` + T("M", 0.32, 0, 0.4),
    wallbox: () => `<rect x=".08" y="-.36" width=".6" height=".72" rx=".16" class="el-fill"/>` + L("M.42 -.24L.26 .04H.48L.34 .26"),
    klima: () => `<rect x=".08" y="-.55" width=".5" height="1.1" rx=".06" class="el-fill"/><circle cx=".33" cy="-.14" r=".19"/>` + L("M.33 -.33V.05M.14 -.14H.52"),
    waermepumpe: () => `<rect x=".08" y="-.55" width=".5" height="1.1" rx=".06" class="el-fill"/><circle cx=".33" cy="-.14" r=".19"/>` + T("WP", 0.33, 0.32, 0.26),
    lueftung: () => `<rect x="-.8" y="-.45" width="1.6" height=".9" rx=".06" class="el-fill"/><circle r=".3"/>` + L("M0 0L.2 -.22M0 0L-.24 -.1M0 0L.06 .28"),
    pv: () => box("~") + L("M.08 -.36L.8 .36", 'opacity=".35"') + T("PV", 0.62, -0.2, 0.24),
    speicher: () => `<rect x=".08" y="-.36" width=".72" height=".72" rx=".08" class="el-fill"/>` + L("M.3 -.2V.2M.42 -.1V.1M.54 -.2V.2M.66 -.1V.1"),
    lan: () => `<rect x=".08" y="-.24" width=".48" height=".48" class="el-fill"/>` + L("M.2 .1V-.04H.44V.1M.32 -.04V-.14"),
    wlan: () => L("M-.3 -.06A.42 .42 0 0 1 .3 -.06M-.18 .08A.25 .25 0 0 1 .18 .08") + `<circle cy=".2" r=".05" class="el-dot"/>`,
    rauchmelder: () => `<circle r=".32" class="el-fill"/>` + T("RM", 0, 0, 0.27),
    verteiler: () => `<rect x="0" y="-.62" width=".5" height="1.24" class="el-fill"/><path d="M0 .62V-.62H.5z" class="el-solid"/>`,
  };
  return K[d.kind]();
}
