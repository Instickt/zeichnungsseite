/**
 * Pop-ups verschieben (Wunsch des Betreibers, 21.12.2026, geändert am 23.12.2026 – immer einhalten):
 * Pop-ups stehen fest. Mit dem Finger lassen sie sich NUR am Griff-Symbol über dem Fenster verschieben,
 * damit Wischen und Auswählen im Fenster es nie wegschiebt. Mit der Maus geht zusätzlich die Kopfzeile.
 * Das gilt automatisch für alle jetzigen und künftigen Pop-ups: Sie werden am Typ erkannt (<dialog>,
 * role="dialog" oder Assistenten-Fenster) und bekommen den Griff, sobald sie sichtbar sind.
 */

const POPUP_SEL = 'dialog, [role="dialog"], [role="alertdialog"], .w3-patwiz, .w3-edgepop, .area-todos-pop, [data-drag-popup]';
// Zahlenrad am Handy: steht immer unten fest
const FIXED_SEL = ".m-picker, [data-no-drag]";
// Das Maus-Menü der Leitungsplanung hat sein eigenes Verschieben (auch am Griff)
const OWN_SEL = ".pl-mm";
const NO_DRAG_SEL = "input, textarea, select, button, a, label, [contenteditable], canvas, svg, [data-no-drag]";
const HEAD_SEL = "h1, h2, h3, h4, header, .sheet-head, .w3-pw-head, .w3-pop-head, .mt-pop-h, [data-drag-handle]";
export const GRIP_CLASS = "pop-griff";
const GRIP_W = 72, GRIP_H = 44, ABOVE = 32; // Tippfläche; so viel davon liegt über der Oberkante

type Drag = { el: HTMLElement; id: number; sx: number; sy: number; ox: number; oy: number; baseL: number; baseT: number; w: number };
let drag: Drag | null = null;

// „translate“ statt „transform“: verträgt sich mit Fenstern, die transform selbst benutzen oder am Handy abschalten
function offsetOf(el: HTMLElement): { x: number; y: number } {
  const [x, y] = (el.style.translate || "").split(" ").map(parseFloat);
  return { x: x || 0, y: y || 0 };
}
function setOffset(el: HTMLElement, x: number, y: number): void {
  el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}
const gripOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>(`.${GRIP_CLASS}`) : null);

function down(e: PointerEvent): void {
  if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
  const target = e.target as HTMLElement | null;
  if (!target || typeof target.closest !== "function") return;
  const grip = gripOf(target);
  // im Fenster selbst: Finger und Stift verschieben nie, die Maus nur an der Kopfzeile
  if (!grip && (e.pointerType !== "mouse" || !target.closest(HEAD_SEL) || target.closest(NO_DRAG_SEL))) return;
  const el = (grip ? grip.parentElement : target)?.closest<HTMLElement>(POPUP_SEL);
  if (!el || el.matches(OWN_SEL) || el.closest(FIXED_SEL)) return;
  const r = el.getBoundingClientRect();
  if (!grip && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) return;
  const o = offsetOf(el);
  drag = { el, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, baseL: r.left - o.x, baseT: r.top - o.y, w: r.width };
  el.classList.add("popup-dragging");
  try { (grip ?? el).setPointerCapture(e.pointerId); } catch { /* egal */ }
  e.preventDefault();
  e.stopPropagation(); // Fenster mit eigenem Ziehen sollen nicht doppelt wandern
}
function move(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  // der Griff bleibt immer ganz auf dem Bildschirm, damit kein Fenster verloren geht
  const mid = drag.baseL + drag.w / 2, minX = GRIP_W / 2 - mid, maxX = window.innerWidth - GRIP_W / 2 - mid;
  const minY = Math.min(0, ABOVE - drag.baseT), maxY = window.innerHeight - GRIP_H - 16 - drag.baseT;
  const x = Math.max(minX, Math.min(maxX, drag.ox + (e.clientX - drag.sx)));
  const y = Math.max(minY, Math.min(maxY, drag.oy + (e.clientY - drag.sy)));
  setOffset(drag.el, x, y);
  e.preventDefault();
}
function up(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  const el = drag.el;
  el.classList.remove("popup-dragging");
  drag = null;
  // hinter der Leiste unten losgelassen: so weit zurückholen, dass der Griff erreichbar bleibt
  for (let i = 0; i < 40 && covered(el, el.getBoundingClientRect()); i++) {
    const o = offsetOf(el), top = el.getBoundingClientRect().top;
    if (top < ABOVE + 16) break;
    setOffset(el, o.x, o.y - 16);
  }
}

/* ---------- Griff-Symbol ---------- */
const grips = new Map<HTMLElement, HTMLElement>();
let frame = 0;
/** Neu suchen und Verdeckung prüfen: nach einer Änderung an der Seite, sonst nur ab und zu. Dazwischen folgt der Griff nur dem Fenster. */
let dirty = true, nextFull = 0;
const lastPos = new WeakMap<HTMLElement, string>();
const visible = (el: HTMLElement): boolean => el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

function newGrip(): HTMLElement {
  const g = document.createElement("div");
  g.className = GRIP_CLASS;
  g.setAttribute("role", "button");
  g.setAttribute("aria-label", "Fenster verschieben");
  g.title = "Hier anfassen und das Fenster verschieben";
  g.innerHTML = '<svg viewBox="0 0 24 12" width="24" height="12" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="3" r="1.6"/><circle cx="12" cy="3" r="1.6"/><circle cx="20" cy="3" r="1.6"/><circle cx="4" cy="9" r="1.6"/><circle cx="12" cy="9" r="1.6"/><circle cx="20" cy="9" r="1.6"/></g></svg>';
  return g;
}
/** Liegt etwas anderes über dem Fenster (Kamera, zweites Fenster, Drehrad)? Dann keinen Griff darüber zeigen */
function covered(el: HTMLElement, r: DOMRect): boolean {
  const y = Math.max(1, Math.min(window.innerHeight - 2, r.top + 7));
  return ![0.2, 0.5, 0.8].some((k) => {
    const x = Math.max(1, Math.min(window.innerWidth - 2, r.left + r.width * k));
    const hit = document.elementsFromPoint(x, y).find((t) => !gripOf(t));
    return !!hit && el.contains(hit);
  });
}
/** Fenster ganz oben: Der Griff liegt dann in der Kopfzeile. Er darf dort keinen Knopf verdecken, also die nächste freie Stelle neben der Mitte nehmen */
function freeSpot(el: HTMLElement, r: DOMRect, mid: number): number {
  const busy: [number, number][] = [];
  for (const b of el.querySelectorAll<HTMLElement>("button, input, select, textarea, a, label")) {
    const q = b.getBoundingClientRect();
    if (!q.width || !q.height || q.top >= r.top + GRIP_H || q.bottom <= r.top) continue;
    // Weggescrolltes liegt nur rechnerisch unter der Kopfzeile
    const y = Math.max(0, (Math.max(q.top, r.top) + Math.min(q.bottom, r.top + GRIP_H)) / 2);
    if (document.elementsFromPoint((q.left + q.right) / 2, y).includes(b)) busy.push([q.left - GRIP_W, q.right]);
  }
  const lo = Math.max(r.left, 0), hi = Math.min(r.right, window.innerWidth) - GRIP_W;
  const ok = (x: number): boolean => x >= lo && x <= hi && !busy.some(([a, b]) => x > a && x < b);
  return [mid, ...busy.flat()].filter(ok).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] ?? mid;
}
function place(el: HTMLElement, g: HTMLElement, full: boolean): void {
  const r = el.getBoundingClientRect(), pos = `${r.left} ${r.top} ${r.width} ${r.height} ${window.innerWidth} ${window.innerHeight}`;
  if (!full && lastPos.get(el) === pos) return;
  lastPos.set(el, pos);
  // füllt das Fenster den Bildschirm, gibt es nichts zu verschieben
  const fills = r.height > window.innerHeight - 40;
  const off = fills || (drag?.el !== el && covered(el, r));
  g.style.display = off ? "none" : "";
  if (off) return;
  const inside = r.top < ABOVE;
  g.classList.toggle("innen", inside);
  const mid = r.left + r.width / 2 - GRIP_W / 2;
  g.style.left = `${Math.round(inside && drag?.el !== el ? freeSpot(el, r, mid) : mid)}px`;
  g.style.top = `${Math.round(inside ? r.top : r.top - ABOVE)}px`;
}
/** Sichtbare Pop-ups suchen, Griffe setzen bzw. entfernen und an der Oberkante mitführen */
function sync(): void {
  frame = 0;
  const now = performance.now(), full = dirty || now > nextFull;
  if (!full) { for (const [el, g] of grips) place(el, g, false); schedule(); return; }
  dirty = false; nextFull = now + 250;
  for (const [el, g] of grips) if (!visible(el) || g.parentElement !== el) { g.remove(); grips.delete(el); }
  for (const el of document.querySelectorAll<HTMLElement>(POPUP_SEL)) {
    if (grips.has(el) || el.closest(FIXED_SEL) || !visible(el)) continue;
    const g = newGrip();
    el.append(g);
    // oberste Ebene des Browsers: wird vom Fenster nicht abgeschnitten und verändert dessen Aufbau nicht
    try { g.popover = "manual"; g.showPopover(); } catch { /* ältere Browser: normale feste Position */ }
    grips.set(el, g);
  }
  for (const [el, g] of grips) place(el, g, true);
  if (grips.size) schedule();
}
function schedule(): void { if (!frame) frame = requestAnimationFrame(sync); }

let installed = false;
export function installPopupDrag(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("pointerdown", down, true);
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", up, true);
  // Der Griff ragt über das Fenster hinaus: Ein Tipp darauf ist kein Klick „daneben“ und schließt nichts
  window.addEventListener("click", (e) => { if (gripOf(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
  // Finger: ohne das übernimmt der Browser die Geste nach wenigen Pixeln zum Scrollen und das Fenster bleibt hängen
  document.addEventListener("touchmove", (e) => { if (drag && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
  const style = document.createElement("style");
  style.textContent =
    ".popup-dragging{user-select:none;cursor:move}" +
    "dialog>h2,dialog>header,.sheet-head,.w3-pw-head,.pl-bld-head,[data-drag-handle]{cursor:move}" +
    `.${GRIP_CLASS}{position:fixed;inset:auto;z-index:2147483000;box-sizing:border-box;width:${GRIP_W}px;height:${GRIP_H}px;margin:0;padding:0 0 ${GRIP_H - ABOVE}px;border:0;background:none;overflow:visible;display:flex;align-items:flex-end;justify-content:center;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none;color:#fff}` +
    `.${GRIP_CLASS}>svg{box-sizing:content-box;padding:6px 14px;background:#2f7fd6;border-radius:11px 11px 0 0;box-shadow:0 -1px 6px rgba(0,0,0,.35);pointer-events:none;flex:none}` +
    `.${GRIP_CLASS}.innen{align-items:flex-start;padding:0}.${GRIP_CLASS}.innen>svg{padding:2px 12px;border-radius:0 0 9px 9px}` +
    `@media print{.${GRIP_CLASS}{display:none}}`;
  (document.head || document.documentElement).append(style);
  // Ein wieder geöffnetes Fenster erscheint an seinem normalen Platz – alten Versatz zurücksetzen
  const obs = new MutationObserver((muts) => {
    // Beim Zeichnen ändert sich nur das Bild: ohne offenes Fenster ist dann nichts zu tun
    if (!grips.size && muts.every((m) => m.target instanceof SVGElement)) return;
    for (const m of muts) {
      if (m.type !== "attributes" || m.attributeName === "class") continue;
      const t = m.target as HTMLElement;
      const opened = m.attributeName === "open" ? (t as HTMLDialogElement).open : m.oldValue !== null && !t.hidden;
      if (opened && t.style?.translate && t.matches(POPUP_SEL)) t.style.translate = "";
      // sofort wieder geöffnet: Das Fenster liegt nun über seinem alten Griff – neuen setzen
      if (opened && m.attributeName === "open") { grips.get(t)?.remove(); }
    }
    // während ein Fenster offen ist und nur gezeichnet wird, reicht die Prüfung alle 250 ms
    if (!muts.every((m) => m.target instanceof SVGElement)) dirty = true;
    schedule();
  });
  obs.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ["open", "hidden", "class"], childList: true, subtree: true });
  schedule();
}

installPopupDrag();
