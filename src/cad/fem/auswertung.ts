/** Aus dem Rechenergebnis werden die Größen, die man sich am Teil ansieht: Spannungen, Sicherheit, Wege, Temperatur … */
import type { FemSetup, FemWerkstoff, KernErgebnis, V3 } from "./typen";
import { hauptspannungen, mises } from "./rechner";
import { grenze } from "./werkstoffe";

export type SkalaArt = "folge" | "zweiseitig" | "sicherheit" | "warm";
export interface Feld { id: string; name: string; einheit: string; skala: SkalaArt; hilfe: string; werte: () => Float32Array; stellen?: number }
export const SICHER_MAX = 10;

/** FKM-nahe Abschätzung der Dauerfestigkeit: Wechselfestigkeit mit Rauheit und Mittelspannung (R = −1 oder R = 0) */
export function dauerGrenze(w: FemWerkstoff, art: "wechselnd" | "schwellend", rz: number): number | null {
  if (!w.fw || !w.rm) return null;
  const alu = w.fw <= 0.3, guss = w.fw === 0.34, gjl = guss && !!w.sproede;
  const aR = gjl ? 0.06 : guss ? 0.16 : 0.22, rmin = alu ? 133 : gjl ? 100 : 400;
  const kr = rz > 1 ? Math.min(1, 1 - aR * Math.log10(rz) * Math.log10(Math.max(1, (2 * w.rm) / rmin))) : 1;
  const m = gjl ? 0.5 : Math.max(0, alu ? 1e-3 * w.rm - 0.04 : guss ? 0.35e-3 * w.rm + 0.08 : 0.35e-3 * w.rm - 0.1);
  const sw = w.fw * w.rm * kr;
  // größte ertragbare Spannung (Oberspannung) bei dieser Art der Belastung
  return art === "wechselnd" ? sw : (2 * sw) / (1 + m);
}

/** Werkstoff je Knoten (über die Elemente) */
function koerperJeKnoten(e: KernErgebnis): Int32Array { const b = new Int32Array(e.knoten); for (let i = 0; i < e.elemente; i++) for (let k = 0; k < 10; k++) b[e.tets[10 * i + k]] = e.tetKoerper[i]; return b; }

export function felder(e: KernErgebnis, s: FemSetup, w: (FemWerkstoff | null)[], form = 0, bild = -1, rest = false): Feld[] {
  const n = e.knoten, out: Feld[] = [], F = (fn: (i: number) => number) => () => Float32Array.from({ length: n }, (_, i) => fn(i));
  const formen = e.formen?.[form], U = formen?.U ?? (rest ? e.Urest : e.U), S = formen?.S ?? (rest ? e.Srest : e.S), T = bild >= 0 ? e.bilder?.[bild]?.T ?? e.T : e.T;
  const kj = (() => { let k: Int32Array | null = null; return () => (k ??= koerperJeKnoten(e)); })();
  const rel = !!formen, hundert = (f: () => Float32Array) => (rel ? () => { const w = f(); let m = 0; for (const x of w) m = Math.max(m, Math.abs(x)); return m > 0 ? w.map((x) => (x / m) * 100) : w; } : f);
  if (T) out.push({ id: "T", name: "Temperatur", einheit: "°C", skala: "warm", hilfe: "Temperatur an jeder Stelle.", werte: () => T });
  if (e.q && bild < 0) { const q = e.q; out.push({ id: "q", name: "Wärmestrom", einheit: "W/cm²", skala: "folge", hilfe: "So viel Wärme fließt je Quadratzentimeter hindurch.", werte: F((i) => (Math.hypot(q[3 * i], q[3 * i + 1], q[3 * i + 2]) * 0.1)) }); }
  if (e.dichte) { const d = e.dichte; out.push({ id: "dichte", name: "Material nötig", einheit: "%", skala: "folge", hilfe: "100 % = wird gebraucht, 0 % = kann weg.", werte: F((i) => d[i] * 100) }); }
  if (U) {
    const uf = (id: string, name: string, fn: (i: number) => number, sk: SkalaArt, hilfe: string): void => { out.push({ id, name, einheit: rel ? "%" : "mm", skala: sk, hilfe, werte: hundert(F(fn)) }); };
    if (S) {
      const e1 = rel ? "%" : "MPa";
      out.push({ id: "mises", name: "Vergleichsspannung", einheit: e1, skala: "folge", hilfe: "Alle Spannungen zu einem Wert zusammengefasst (von Mises). Unter der Streckgrenze verformt sich zähes Material nicht bleibend.", werte: hundert(F((i) => mises(S, 6 * i))) });
      if (!rel) {
        out.push({ id: "sicher", name: "Sicherheit", einheit: "fach", skala: "sicherheit", hilfe: "Wie oft die Last größer werden dürfte, bis die Grenze erreicht ist. Unter 1 ist die Grenze überschritten.", werte: () => { const k = kj(), g = w.map((m) => (m ? grenze(m).wert : 0)), sp = w.map((m) => !!m?.sproede); return Float32Array.from({ length: n }, (_, i) => { const m = k[i], v = sp[m] ? Math.max(0, hauptspannungen(S, 6 * i)[0]) : mises(S, 6 * i); return Math.min(SICHER_MAX, v > 1e-9 ? g[m] / v : SICHER_MAX); }); } });
        if (s.opt.dauer) { const art = s.opt.dauer, gr = w.map((m) => (m ? dauerGrenze(m, art, s.opt.rz ?? 25) : null)); if (gr.some((x) => x)) out.push({ id: "dauer", name: "Dauerfestigkeit", einheit: "fach", skala: "sicherheit", hilfe: "Abschätzung nach FKM-Werten: über 1 hält das Teil unbegrenzt viele Lastwechsel, unter 1 kann es ermüden und reißen.", werte: () => { const k = kj(); return Float32Array.from({ length: n }, (_, i) => { const v = mises(S, 6 * i), g = gr[k[i]]; return g ? Math.min(SICHER_MAX, v > 1e-9 ? g / v : SICHER_MAX) : SICHER_MAX; }); } }); }
      }
    }
    uf("u", rel ? "Ausschlag" : "Verformung", (i) => Math.hypot(U[3 * i], U[3 * i + 1], U[3 * i + 2]), "folge", rel ? "Wo das Teil am meisten schwingt bzw. ausweicht. Die Größe ist nur im Verhältnis zueinander zu lesen." : "Um so viel verschiebt sich jede Stelle.");
    if (!rel) (["x", "y", "z"] as const).forEach((c, k) => uf(`u${c}`, `Verformung in ${c}`, (i) => U[3 * i + k], "zweiseitig", `Verschiebung nur in Richtung ${c}.`));
    if (S && !rel) {
      out.push({ id: "s1", name: "Größte Zugspannung", einheit: "MPa", skala: "zweiseitig", hilfe: "Erste Hauptspannung. Wichtig bei spröden Werkstoffen wie Grauguss: Risse gehen vom Zug aus.", werte: F((i) => hauptspannungen(S, 6 * i)[0]) });
      out.push({ id: "s3", name: "Größte Druckspannung", einheit: "MPa", skala: "zweiseitig", hilfe: "Dritte Hauptspannung, negativ = Druck.", werte: F((i) => hauptspannungen(S, 6 * i)[2]) });
      ["Spannung in x", "Spannung in y", "Spannung in z", "Schub xy", "Schub yz", "Schub xz"].forEach((name, k) => out.push({ id: `s${k}k`, name, einheit: "MPa", skala: "zweiseitig", hilfe: k < 3 ? "Positiv = Zug, negativ = Druck." : "Schubspannung in dieser Ebene.", werte: F((i) => S[6 * i + k]) }));
    }
  }
  if (e.ep) { const p = e.ep; out.push({ id: "ep", name: "Bleibende Dehnung", einheit: "%", skala: "folge", hilfe: "Hier fließt das Material: Diese Dehnung bleibt nach dem Entlasten.", werte: F((i) => p[i] * 100) }); }
  return out;
}

export function minmax(f: Float32Array): { min: number; max: number; imin: number; imax: number } { let a = Infinity, b = -Infinity, ia = 0, ib = 0; for (let i = 0; i < f.length; i++) { if (f[i] < a) { a = f[i]; ia = i; } if (f[i] > b) { b = f[i]; ib = i; } } return { min: a, max: b, imin: ia, imax: ib }; }
/** Zahl für Menschen: drei gültige Stellen, deutsche Schreibweise */
export function zahl(v: number): string {
  if (!Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a === 0) return "0";
  if (a >= 1e6 || a < 1e-4) return v.toExponential(2).replace(".", ",").replace("e", " · 10^").replace("^+", "^");
  return v.toLocaleString("de-DE", { maximumSignificantDigits: a >= 1000 ? 4 : 3 });
}

/**
 * Läuft die Spannung bei jeder Verfeinerung weiter hoch? Das passiert an scharfen Innenkanten und am Rand von Einspannungen:
 * Dort gibt es rechnerisch keinen Endwert, die Zahl sagt nichts über das echte Teil.
 */
export function spitze(e: KernErgebnis): boolean {
  const s = e.genau?.stufen ?? [];
  if (s.length < 2) return false;
  const a = s[s.length - 2], b = s[s.length - 1];
  return b.smax > a.smax * 1.12 && b.knoten < a.knoten * 4;
}
export const groesse = (v: V3): number => Math.hypot(...v);
