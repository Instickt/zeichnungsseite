/**
 * Hotfix (Wunsch des Betreibers, 21.12.2026 – immer einhalten): ALLE Pop-ups lassen sich mit der
 * Maus oder dem Finger ein Stück verschieben, falls sie gerade etwas verdecken. Das gilt für alle
 * jetzigen und künftigen Pop-ups, ohne dass man an jedem Fenster etwas einstellen muss: ein einziger
 * Zeiger-Zuhörer am Dokument erkennt ein Pop-up am Typ (<dialog>, role="dialog" oder Assistenten-
 * Fenster) und zieht es. Neue Pop-ups bekommen das Verschieben also automatisch.
 *
 * Verschoben wird am „Rahmen" (Kopfzeile oder Rand) – nicht in Feldern, Knöpfen oder scrollbaren
 * Bereichen, damit Tippen, Scrollen und Bedienen wie gewohnt bleiben.
 */

const POPUP_SEL = 'dialog, [role="dialog"], [role="alertdialog"], .w3-patwiz, .w3-edgepop, .area-todos-pop, [data-drag-popup]';
// hier wird NICHT gezogen (sonst klemmt das Bedienen): Eingaben, Knöpfe, Links, Zeichenflächen …
// Das Maus-Menü der Leitungsplanung (.pl-mm) hat sein eigenes Verschieben.
const NO_DRAG_SEL = "input, textarea, select, button, a, label, [contenteditable], canvas, svg, .pl-mm, [data-no-drag]";
// Kopfzeile: daran geht das Ziehen auch dann, wenn das Fenster selbst scrollt
const HEAD_SEL = "h1, h2, h3, h4, header, .sheet-head, .w3-pw-head, .w3-pop-head, .mt-pop-h, [data-drag-handle]";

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
const scrolls = (n: HTMLElement): boolean => {
  const s = getComputedStyle(n);
  return (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 2) || (/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 2);
};
// steckt der Griff in einem scrollbaren Inhalt (auch im Fenster selbst)? Dann soll gescrollt werden, nicht geschoben.
function inScrollable(from: HTMLElement, popup: HTMLElement): boolean {
  if (from.closest(HEAD_SEL)) return false;
  for (let n: HTMLElement | null = from; n; n = n.parentElement) {
    if (scrolls(n)) return true;
    if (n === popup) return false;
  }
  return false;
}

function down(e: PointerEvent): void {
  if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
  const target = e.target as HTMLElement | null;
  if (!target || typeof target.closest !== "function") return;
  if (target.closest(NO_DRAG_SEL)) return;
  const el = target.closest(POPUP_SEL) as HTMLElement | null;
  if (!el) return;
  const r = el.getBoundingClientRect();
  // Klick neben das Fenster (z. B. auf den abgedunkelten Hintergrund eines Dialogs): nicht ziehen
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
  if (inScrollable(target, el)) return;
  const o = offsetOf(el);
  drag = { el, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, baseL: r.left - o.x, baseT: r.top - o.y, w: r.width };
  el.classList.add("popup-dragging");
  try { el.setPointerCapture(e.pointerId); } catch { /* egal */ }
  e.preventDefault();
  e.stopPropagation(); // Fenster mit eigenem Ziehen sollen nicht doppelt wandern
}
function move(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  const keep = 44; // so viel bleibt mindestens auf dem Bildschirm greifbar
  let x = drag.ox + (e.clientX - drag.sx);
  let y = drag.oy + (e.clientY - drag.sy);
  x = Math.max(keep - drag.w - drag.baseL, Math.min(window.innerWidth - keep - drag.baseL, x));
  y = Math.max(-drag.baseT, Math.min(window.innerHeight - keep - drag.baseT, y));
  setOffset(drag.el, x, y);
  e.preventDefault();
}
function up(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  drag.el.classList.remove("popup-dragging");
  try { drag.el.releasePointerCapture(e.pointerId); } catch { /* egal */ }
  drag = null;
}

let installed = false;
export function installPopupDrag(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("pointerdown", down, true);
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", up, true);
  // Finger: ohne das übernimmt der Browser die Geste nach wenigen Pixeln zum Scrollen und das Fenster bleibt hängen
  document.addEventListener("touchmove", (e) => { if (drag && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
  // kleine Gestaltung: Zeiger als Verschiebe-Symbol an der Kopfzeile; beim Ziehen keine Auswahl/Scrollen
  const style = document.createElement("style");
  style.textContent =
    ".popup-dragging{user-select:none;cursor:move;}" +
    'dialog>h2,dialog>header,.sheet-head,.w3-pw-head,.pl-bld-head,[data-drag-handle]{cursor:move;}';
  (document.head || document.documentElement).append(style);
  // Ein wieder geöffnetes Fenster erscheint an seinem normalen Platz – alten Versatz zurücksetzen
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      const t = m.target as HTMLElement;
      const opened = m.attributeName === "open" ? (t as HTMLDialogElement).open : m.oldValue !== null && !t.hidden;
      if (opened && t.style?.translate && t.matches(POPUP_SEL)) t.style.translate = "";
    }
  });
  obs.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ["open", "hidden"], subtree: true });
}

installPopupDrag();
