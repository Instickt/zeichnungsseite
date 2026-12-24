/** Höhen der Geräte zur Anschauung. Eigene Datei ohne three.js, weil auch der Grundriss sie braucht. */
import type { DeviceKind } from "./model";

/** kleine Teile: nur Bild in der Liste, kein Gerät im Plan */
export type SmallKind = "pumpengruppe" | "umschaltventil" | "sicherheitsgruppe" | "schlammabscheider" | "raumthermostat";

/** Höhe zur Anschauung (mm), passend zur Breite */
export function deviceHeight(k: DeviceKind, w: number, d: number): number {
  switch (k) {
    case "aussengeraet": return Math.min(1500, w * 0.78);
    case "aussengeraet-gross": return Math.min(1700, w * 1.42);
    case "einweg-kassette": return 210;
    case "deckengeraet": return 235;
    case "kanalgeraet": return 250;
    case "standgeraet": return 1800;
    case "verteiler": return 220;
    case "wandgeraet": return Math.min(360, Math.max(240, w * 0.33));
    case "kassette": return 260;
    case "truhengeraet": return 600;
    case "lueftungsgeraet": return Math.max(400, d * 1.1);
    case "kondensatpumpe": return Math.min(w, d) * 0.6;
    default: return heatHeight(k, w, d) ?? Math.min(w, d) * 0.8;
  }
}

export function heatHeight(k: DeviceKind | SmallKind, w: number, d: number): number | null {
  const m = Math.min(w, d);
  switch (k) {
    case "waermepumpe": return Math.min(1500, w * 0.86);
    case "wp-innen": return 1750;
    case "pufferspeicher": return m * 1.9;
    case "warmwasserspeicher": return m * 2.7;
    case "heizkreisverteiler": return 620;
    case "ausdehnungsgefaess": return m * 1.35;
    case "heizkoerper": return 600;
    case "pumpengruppe": return 400;
    case "umschaltventil": return 170;
    case "sicherheitsgruppe": return 190;
    case "schlammabscheider": return 230;
    case "raumthermostat": return 86;
    default: return null;
  }
}
