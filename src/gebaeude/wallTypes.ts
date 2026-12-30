/**
 * Wandaufbauten mit Schichten. Wärmeleitwerte sind übliche Rechenwerte zur Orientierung, der Nachweis braucht die Werte
 * vom Hersteller. Steinbedarf wird aus Steinmaß und Fuge gerechnet, nicht geschätzt.
 */
export interface Stone { name: string; /** Steinmaß ohne Fuge */ l: number; h: number; /** Lager- und Stoßfuge */ bed: number; butt: number; /** Steine hintereinander über die Wanddicke */ rows?: number }
export interface Layer { name: string; t: number; lambda: number; stone?: Stone; unit?: "m2" | "m3" }
export interface WallType { name: string; group: "Außenwand" | "Innenwand" | "Sonstiges"; layers: Layer[]; /** Dicke frei wählbar (nur der Kern ändert sich) */ free?: boolean; hatch: "stein" | "beton" | "leicht" | "daemm" | "glas" | "holz" }

const putzI = { name: "Innenputz", t: 15, lambda: 0.51, unit: "m2" } as const, putzA = { name: "Außenputz", t: 15, lambda: 0.7, unit: "m2" } as const;
const eps = (t: number) => ({ name: `Dämmung ${t / 10} cm`, t, lambda: 0.035, unit: "m2" }) as const;
const ks = (t: number, l = 248): Layer => ({ name: `Kalksandstein ${t / 10} cm`, t, lambda: 0.99, stone: { name: `KS-Planstein ${l}×${t}×248`, l, h: 248, bed: 2, butt: 2 } });
const ziegel = (t: number, lambda: number): Layer => ({ name: `Planziegel ${t / 10} cm`, t, lambda, stone: { name: `Planziegel 248×${t}×249`, l: 248, h: 249, bed: 1, butt: 2 } });
const poren = (t: number): Layer => ({ name: `Porenbeton ${t / 10} cm`, t, lambda: 0.09, stone: { name: `Porenbeton-Planstein 499×${t}×249`, l: 499, h: 249, bed: 1, butt: 1 } });
const nf = (t: number, rows: number): Layer => ({ name: `Backstein (NF) ${t / 10} cm`, t, lambda: 0.68, stone: { name: "Backstein NF 240×115×71", l: 240, h: 71, bed: 12.3, butt: 10, rows } });
const gk = (t: number): Layer => ({ name: "Gipskarton beidseitig", t, lambda: 0.25, unit: "m2" });

export const WALL_TYPES: Record<string, WallType> = {
  "ks-wdvs": { name: "Kalksandstein + Dämmung + Putz", group: "Außenwand", hatch: "stein", layers: [putzI, ks(175), eps(160), putzA] },
  ziegel365: { name: "Planziegel 36,5 mit Putz", group: "Außenwand", hatch: "stein", layers: [putzI, ziegel(365, 0.09), putzA] },
  ziegel425: { name: "Planziegel 42,5 mit Putz", group: "Außenwand", hatch: "stein", layers: [putzI, ziegel(425, 0.08), putzA] },
  klinker: { name: "Zweischalig mit Klinker", group: "Außenwand", hatch: "stein", layers: [putzI, ks(175), eps(140), { name: "Luftschicht", t: 20, lambda: 0.11 }, nf(115, 1)] },
  poren365: { name: "Porenbeton 36,5 mit Putz", group: "Außenwand", hatch: "stein", layers: [putzI, poren(365), putzA] },
  holzrahmen: { name: "Holzrahmenbau gedämmt", group: "Außenwand", hatch: "holz", layers: [{ name: "Gipsfaserplatte", t: 12, lambda: 0.32, unit: "m2" }, { name: "Installationsebene gedämmt", t: 60, lambda: 0.045, unit: "m2" }, { name: "Holzrahmen mit Dämmung", t: 200, lambda: 0.046, unit: "m2" }, { name: "Holzfaserplatte", t: 60, lambda: 0.043, unit: "m2" }, { name: "Außenputz", t: 8, lambda: 0.7, unit: "m2" }] },
  "beton-wdvs": { name: "Stahlbeton + Dämmung + Putz", group: "Außenwand", hatch: "beton", layers: [putzI, { name: "Stahlbeton", t: 200, lambda: 2.3, unit: "m3" }, eps(160), putzA] },
  altbau: { name: "Backstein 36,5 (Altbau)", group: "Außenwand", hatch: "stein", layers: [putzI, nf(365, 3), putzA] },
  ks115: { name: "Kalksandstein 11,5", group: "Innenwand", hatch: "stein", layers: [ks(115, 498)] },
  ks175: { name: "Kalksandstein 17,5 (tragend)", group: "Innenwand", hatch: "stein", layers: [ks(175)] },
  ks240: { name: "Kalksandstein 24 (tragend)", group: "Innenwand", hatch: "stein", layers: [ks(240)] },
  ziegel115: { name: "Planziegel 11,5", group: "Innenwand", hatch: "stein", layers: [ziegel(115, 0.33)] },
  backstein115: { name: "Backstein 11,5 (NF)", group: "Innenwand", hatch: "stein", layers: [nf(115, 1)] },
  gk100: { name: "Trockenbau 10", group: "Innenwand", hatch: "leicht", layers: [gk(25), { name: "Ständer mit Mineralwolle", t: 75, lambda: 0.04, unit: "m2" }] },
  gk125: { name: "Trockenbau 12,5 (doppelt beplankt)", group: "Innenwand", hatch: "leicht", layers: [gk(50), { name: "Ständer mit Mineralwolle", t: 75, lambda: 0.04, unit: "m2" }] },
  beton200: { name: "Stahlbeton 20", group: "Innenwand", hatch: "beton", layers: [{ name: "Stahlbeton", t: 200, lambda: 2.3, unit: "m3" }] },
  glas: { name: "Glaswand", group: "Sonstiges", hatch: "glas", layers: [{ name: "Verglasung", t: 40, lambda: 0.05, unit: "m2" }] },
  frei: { name: "Eigene Dicke", group: "Sonstiges", hatch: "stein", free: true, layers: [{ name: "Wand", t: 200, lambda: 0.8, unit: "m2" }] },
  trenner: { name: "Raumtrenner (nur Linie)", group: "Sonstiges", hatch: "leicht", layers: [] },
};
export const thicknessOf = (type: string): number => Math.round((WALL_TYPES[type]?.layers ?? []).reduce((s, l) => s + l.t, 0)) || 10;
/** Steine je m² Wand */
export const perM2 = (s: Stone): number => ((s.rows ?? 1) * 1e6) / ((s.l + s.butt) * (s.h + s.bed));
/** U-Wert in W/(m²·K), innen 0,13 und außen 0,04 Übergangswiderstand; `t` nur bei freier Dicke */
export function uValue(type: string, t = 0): number | null {
  const w = WALL_TYPES[type];
  if (!w?.layers.length) return null;
  return 1 / (0.17 + w.layers.reduce((s, l) => s + (w.free ? t || l.t : l.t) / 1000 / l.lambda, 0));
}
