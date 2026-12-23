/**
 * Freier Platz für den kleinen Warenkorb-Knopf auf der Zeichenfläche.
 * Bedienfelder (Legende, Ebenen, Hinweise, geöffnete Fenster …) sind tabu, Gezeichnetes wird gemieden.
 */
export interface Box { x: number; y: number; w: number; h: number }
export type Line = [number, number, number, number];

const GAP = 6, EDGE = 10, STEP = 12;
export const overlaps = (a: Box, b: Box, gap = GAP): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Strecke berührt das Rechteck (Liang-Barsky) */
export function crosses([x1, y1, x2, y2]: Line, b: Box, gap = GAP): boolean {
  let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - b.x + gap], [dx, b.x + b.w + gap - x1], [-dy, y1 - b.y + gap], [dy, b.y + b.h + gap - y1]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

export interface Drawn { boxes: Box[]; lines: Line[] }
export const hits = (b: Box, d: Drawn): number => d.boxes.filter((x) => overlaps(b, x)).length + d.lines.filter((l) => crosses(l, b)).length;

/** Beste freie Stelle: nichts Gezeichnetes darunter, nah am Rand, möglichst oben links. null = alles belegt. */
export function findSpot(area: Box, size: { w: number; h: number }, free: (b: Box) => boolean, drawn: Drawn): Box | null {
  const right = area.x + area.w - EDGE - size.w, bottom = area.y + area.h - EDGE - size.h, all: { b: Box; cost: number }[] = [];
  const steps = (from: number, to: number) => { const l: number[] = []; for (let v = from; v < to; v += STEP) l.push(v); if (to >= from) l.push(to); return l; };
  for (const y of steps(area.y + EDGE, bottom)) for (const x of steps(area.x + EDGE, right)) {
    const b = { x, y, ...size }, inward = Math.min(x - area.x, right + EDGE - x, y - area.y, bottom + EDGE - y);
    all.push({ b, cost: hits(b, drawn) * 5000 + inward * 6 + (x - area.x) + (y - area.y) });
  }
  return all.sort((a, b) => a.cost - b.cost).find((c) => free(c.b))?.b ?? null;
}

/** Bedienfelder über der Zeichenfläche, auch solche, durch die man hindurchtippen kann */
function panels(host: HTMLElement, own: Element): Box[] {
  const out: Box[] = [];
  const walk = (parent: Element) => {
    for (const e of parent.children) {
      if (e === own || e.matches("svg.drawing-svg")) continue;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.display === "none" || s.visibility === "hidden") continue;
      if (r.width < 1 || r.height < 1) walk(e); else out.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
  };
  walk(host);
  return out;
}

/** Hält den Knopf auf einem freien Platz. `settle(true)`: auch neu suchen, wenn jetzt etwas Gezeichnetes darunter liegt. */
export function keepFree(host: HTMLElement, el: HTMLElement, drawn: () => Drawn): { settle: (replan?: boolean) => void } {
  let at: { x: number; y: number } | null = null; // Abstand zur Ecke der Zeichenfläche
  const settle = (replan = false): void => {
    if (el.hidden || document.hidden || document.querySelector("dialog:modal")) return;
    const r = host.getBoundingClientRect(), size = { w: el.offsetWidth, h: el.offsetHeight };
    const x = Math.max(r.left, 0), y = Math.max(r.top, 0), area = { x, y, w: Math.min(r.right, innerWidth) - x, h: Math.min(r.bottom, innerHeight) - y };
    const taken = panels(host, el);
    const clear = (px: number, py: number): boolean => {
      for (const e of document.elementsFromPoint(px, py)) { if (el.contains(e)) continue; return e === host || !!e.closest("svg.drawing-svg"); }
      return false;
    };
    const free = (b: Box): boolean => b.x >= area.x && b.y >= area.y && b.x + b.w <= area.x + area.w && b.y + b.h <= area.y + area.h && !taken.some((t) => overlaps(b, t, 4))
      && [0, 0.25, 0.5, 0.75, 1].every((k) => [1, b.h / 2, b.h - 1].every((dy) => clear(b.x + 1 + (b.w - 2) * k, b.y + dy)));
    const now = at && { x: r.left + at.x, y: r.top + at.y, ...size };
    if (now && free(now) && !(replan && hits(now, drawn()))) { el.style.visibility = ""; return; }
    const spot = findSpot(area, size, free, drawn());
    el.style.visibility = spot ? "" : "hidden";
    if (!spot) return;
    el.classList.toggle("sc-still", !at); // beim ersten Erscheinen nicht hereinfliegen
    at = { x: spot.x - r.left, y: spot.y - r.top };
    el.style.left = `${at.x}px`; el.style.top = `${at.y}px`;
  };
  // Felder kommen und gehen aus vielen Bereichen (Netz, Geräte, Aufmaß, gemeinsame Räume). Regelmäßig nachsehen erfasst alle.
  setInterval(() => settle(), 350);
  addEventListener("resize", () => settle());
  return { settle };
}
