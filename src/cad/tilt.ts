/**
 * Schräge Bohrung: Richtung der Bohrachse aus Flächennormale, Bezug (Kante oder Fläche) und Winkel.
 * Kante: Winkel zwischen Bohrachse und Kante (90° = senkrecht in die Fläche).
 * Fläche: Winkel zwischen Bohrachse und Bezugsfläche (bei einer Seitenfläche: 0° = senkrecht in die Fläche).
 * Die Achse kippt immer in der Ebene aus Flächennormale und Bezugsrichtung; „flip“ kippt zur anderen Seite.
 */
export type V3 = [number, number, number];
export interface HoleTilt { angle: string; ref: "edge" | "face"; dir: V3; label: string; flip?: boolean }

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / len(a));

/**
 * Bohrrichtung (Einheitsvektor ins Material) oder eine verständliche Fehlermeldung.
 * n = äußere Flächennormale der Fläche, auf der die Bohrung sitzt; angle in Grad.
 */
export function tiltedDrillDir(n: V3, t: { ref: "edge" | "face"; dir: V3; flip?: boolean }, angle: number): V3 | string {
  if (!Number.isFinite(angle)) return "Winkel fehlt";
  const nn = unit(n);
  const m = unit(t.dir);
  const p = sub(m, mul(nn, dot(m, nn)));
  if (len(p) < 1e-6) return t.ref === "edge" ? "Die Kante steht senkrecht auf der Fläche – bitte eine Kante wählen, die auf der Fläche liegt." : "Die Bezugsfläche liegt parallel zur Fläche der Bohrung – bitte eine Kante oder eine schräg dazu liegende Fläche wählen.";
  let e = unit(p);
  if (t.flip) e = mul(e, -1);
  const at = (a: number): V3 => { const r = (a * Math.PI) / 180; return [-nn[0] * Math.sin(r) + e[0] * Math.cos(r), -nn[1] * Math.sin(r) + e[1] * Math.cos(r), -nn[2] * Math.sin(r) + e[2] * Math.cos(r)]; };
  if (t.ref === "edge") {
    if (!(angle > 0 && angle < 180)) return "Winkel zur Kante zwischen 0° und 180° (90° = senkrecht)";
    return at(angle);
  }
  if (!(angle >= 0 && angle < 90)) return "Winkel zur Fläche zwischen 0° und 90°";
  // Winkel zur Fläche: asin(|d·m|) = angle. Von senkrecht (90°) aus zur Bezugsfläche hin suchen.
  const target = Math.sin((angle * Math.PI) / 180);
  const f = (a: number) => Math.abs(dot(at(a), m)) - target;
  let prev = 90, fp = f(prev);
  if (Math.abs(fp) < 1e-9) return at(90);
  for (let a = 89.75; a > 0.1; a -= 0.25) {
    const fa = f(a);
    if (Math.sign(fa) !== Math.sign(fp)) {
      let lo = a, hi = prev;
      for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (Math.sign(f(mid)) === Math.sign(f(lo))) lo = mid; else hi = mid; }
      return at((lo + hi) / 2);
    }
    prev = a; fp = fa;
  }
  return "Dieser Winkel zur Fläche ist hier nicht möglich – Winkel ändern oder „andere Richtung“ wählen.";
}
