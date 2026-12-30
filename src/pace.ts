/**
 * Hält 3D-Ansichten flüssig: In Bewegung wird mit weniger Bildpunkten gezeichnet, in Ruhe wieder ganz scharf. Wie viele Punkte ein Gerät
 * schafft, wird gemessen und gemerkt, damit es beim nächsten Mal gleich passt.
 */
const KEY = "bkb-tempo";
export const isTouch = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
/** kleinste Auflösung in Bewegung (Bildpunkte je CSS-Punkt) */ export const FLOOR = 0.7;
const stored = (): number => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };

/** Handy, Tablet oder ein PC, der beim letzten Mal schon mit wenig Bildpunkten zu kämpfen hatte: einfacher zeichnen */
export const isWeak = (): boolean => isTouch() || (stored() > 0 && stored() < 0.85);

export class Pace {
  readonly max: number; /** Auflösung in Bewegung */ ratio: number; private slow = 0; private good = 0; private failed = Infinity;
  constructor(dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1, touch = isTouch(), known = stored()) {
    this.max = Math.min(2, dpr || 1); this.ratio = Math.min(this.max, known >= FLOOR ? known : touch ? 1.25 : 1.5);
  }
  /** Abstand zum vorigen Bild in ms melden; `true`, wenn sich die Auflösung geändert hat */
  note(ms: number): boolean {
    if (!(ms > 0) || ms > 400) return false; // Pause, keine Bewegung
    if (ms > 24) { this.good = 0; this.slow += ms > 45 ? 2 : 1; } else { this.slow = Math.max(0, this.slow - 0.5); this.good++; }
    if (this.slow >= 6 && this.ratio > FLOOR) { this.failed = this.ratio; return this.to(Math.max(FLOOR, this.ratio * 0.78)); }
    // läuft es lange glatt, wird es wieder feiner, aber nie zurück auf eine Stufe, die schon gehakt hat
    const up = Math.min(this.max, this.ratio * 1.2); if (this.good >= 150 && up > this.ratio && up < this.failed * 0.98) return this.to(up);
    return false;
  }
  private to(r: number): boolean { this.ratio = r; this.slow = this.good = 0; try { localStorage.setItem(KEY, r.toFixed(2)); } catch { /* privates Fenster */ } return true; }
}

interface Screen { getPixelRatio(): number; setPixelRatio(r: number): void }
/**
 * Bewegte Kamera: höchstens ein Bild je Bildschirmtakt, gröber in Bewegung, scharf in Ruhe. `draw` zeichnet ein Bild; `still` = letztes, scharfes Bild.
 * Gemessen wird vom gezeichneten Bild bis zum nächsten Takt des Bildschirms. So zählt nur das Zeichnen, nicht die Pause zwischen zwei Drehungen am Mausrad.
 */
export function paced(gl: Screen, draw: (still: boolean) => void, pace = new Pace()): () => void {
  let raf = 0, drawn = 0, wanted = false, rest = 0;
  const sharp = () => { if (raf) { rest = window.setTimeout(sharp, 50); return; } if (gl.getPixelRatio() !== pace.max) gl.setPixelRatio(pace.max); draw(true); };
  const tick = (now: number): void => {
    raf = 0; if (drawn) pace.note(now - drawn); drawn = 0; if (!wanted) return;
    wanted = false; if (gl.getPixelRatio() !== pace.ratio) gl.setPixelRatio(pace.ratio); draw(false); drawn = now; raf = requestAnimationFrame(tick);
  };
  return () => { clearTimeout(rest); rest = window.setTimeout(sharp, 200); wanted = true; if (!raf) raf = requestAnimationFrame(tick); };
}
