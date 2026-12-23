/**
 * Fehlende Angaben zeigen (Wunsch des Betreibers, 23.12.2026): Was noch fehlt, ist golden hinterlegt, bis etwas
 * eingetragen ist. Liegt es außerhalb des sichtbaren Teils, zeigt ein dezenter Pfeil, wohin man scrollen muss.
 *
 * Ein Fenster meldet sich einmal mit `showMissing(fenster, finden)` an. `finden` nennt die Felder, die gerade fehlen.
 */
import "./missing.css";

const MARK = "data-fehlt";
const asks = new WeakMap<Element, () => boolean>();

/** Feld (oder Knopfgruppe) mit der Frage verbinden, ob dort noch etwas fehlt */
export function ask<T extends HTMLElement>(el: T, open: () => boolean): T { asks.set(el, open); el.setAttribute("data-ask", ""); return el; }
/** alle mit `ask` verbundenen Felder, an denen noch etwas fehlt */
export const asked = (root: ParentNode): Element[] => [...root.querySelectorAll("[data-ask]")].filter((e) => asks.get(e)?.());

/** nächstes Elternteil, das sich nach oben und unten scrollen lässt */
function scrollerOf(el: Element, root: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
    if (p === root) return null;
  }
  return null;
}
/** sichtbarer Bereich ohne unten festgehaltene Leiste */
function windowOf(s: HTMLElement): { top: number; bottom: number; left: number; width: number } {
  const r = s.getBoundingClientRect(); let bottom = Math.min(r.bottom, innerHeight);
  for (const f of s.querySelectorAll("footer, .kp-foot")) if (getComputedStyle(f).position === "sticky") { const t = f.getBoundingClientRect().top; if (t > r.top && t < bottom) bottom = t; }
  return { top: Math.max(r.top, 0), bottom, left: r.left, width: s.clientWidth };
}
/** Wer gerade tippt, hat dort schon etwas eingetragen; geprüft wird beim Verlassen des Felds */
const typing = (e: Element): boolean => e === document.activeElement && "value" in e && !!(e as HTMLInputElement).value;

export function showMissing(root: HTMLElement, find: () => Iterable<Element | null | undefined>): void {
  const arrow = document.createElement("button"); arrow.type = "button"; arrow.className = "fehlt-pfeil"; arrow.hidden = true;
  arrow.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6 12.500l6 6 6-6"/></svg>';
  root.append(arrow);
  let target: Element | null = null, raf = 0;

  function update(): void {
    raf = 0; if (!root.isConnected || !root.getClientRects().length) return;
    const open = new Set<Element>();
    for (const e of find()) if (e && e.checkVisibility() && !e.closest(":disabled") && !typing(e)) open.add(e);
    for (const e of root.querySelectorAll(`[${MARK}]`)) if (!open.has(e)) e.removeAttribute(MARK);
    let best: { el: Element; far: number; up: boolean; win: ReturnType<typeof windowOf> } | null = null;
    for (const el of open) {
      el.setAttribute(MARK, "");
      const s = scrollerOf(el, root); if (!s) continue;
      const win = windowOf(s), r = el.getBoundingClientRect(), mid = r.top + Math.min(r.height / 2, 30), up = mid < win.top, far = up ? win.top - mid : mid - win.bottom;
      // zuerst weiter nach unten, erst danach zurück nach oben
      if (far > 0 && (!best || (best.up && !up) || (best.up === up && far < best.far))) best = { el, far, up, win };
    }
    target = best?.el ?? null; arrow.hidden = !best; if (!best) return;
    const box = root.getBoundingClientRect(), { win, up } = best;
    arrow.classList.toggle("up", up);
    arrow.style.left = `${win.left - box.left - root.clientLeft + root.scrollLeft + win.width / 2}px`;
    arrow.style.top = `${(up ? win.top + 4 : win.bottom - 48) - box.top - root.clientTop + root.scrollTop}px`;
    arrow.setAttribute("aria-label", up ? "Weiter oben fehlt noch etwas" : "Weiter unten fehlt noch etwas");
  }
  const soon = () => { raf ||= requestAnimationFrame(update); };
  arrow.addEventListener("click", () => target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  for (const t of ["input", "change", "click", "focusin", "focusout", "scroll", "toggle"]) root.addEventListener(t, soon, { capture: true, passive: true });
  new MutationObserver(soon).observe(root, { childList: true, subtree: true });
  new ResizeObserver(soon).observe(root);
  soon();
}
