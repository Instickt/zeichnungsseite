// Menüband am PC: Passt es nicht in die Fensterbreite, rückt es erst zusammen und wird dann etwas kleiner.
// Sonst liegen die letzten Knöpfe (Export, Löschen) unsichtbar rechts neben dem Fenster.
/** Kleiner als das wird die Schrift zu schwer lesbar, dann bleibt das Menüband wischbar. */
export const SMALLEST = 0.82;
export const fitFactor = (room: number, need: number): number =>
  need <= room + 1 ? 1 : Math.max(SMALLEST, Math.floor((room / need) * 990) / 1000);

/** So klein darf die Schrift werden, bevor stattdessen Gruppen zusammenklappen. */
const FOLD_AT = 0.9;

/** Welche Gruppe klappt zuerst zu? Erst die mit data-fold (1, 2, …), dann von rechts. Der rote Hauptknopf bleibt immer sichtbar. */
export function foldOrder<T extends { fold?: number; main: boolean; buttons: number }>(groups: T[]): T[] {
  const can = groups.map((g, i) => ({ g, i })).filter(({ g }) => !g.main && g.buttons > 1);
  return can.sort((a, b) => (a.g.fold ?? 99) - (b.g.fold ?? 99) || b.i - a.i).map(({ g }) => g);
}

const seen = (e: Element): boolean => e.getClientRects().length > 0;
export function closeFolds(bar: ParentNode = document): void {
  for (const g of bar.querySelectorAll(".bkb-group.rb-open")) { g.classList.remove("rb-open"); g.querySelector(".rb-fold-btn")?.setAttribute("aria-expanded", "false"); }
}
/** Zusammengeklappte Gruppe unter ihrem Knopf aufklappen, ganz im Fenster */
export function openFold(g: HTMLElement): void {
  closeFolds();
  const box = g.querySelector<HTMLElement>(":scope > .group"), b = g.querySelector<HTMLElement>(".rb-fold-btn"); if (!box || !b) return;
  g.classList.add("rb-open"); b.setAttribute("aria-expanded", "true");
  const at = b.getBoundingClientRect(); box.style.left = "0px"; box.style.top = `${at.bottom + 4}px`;
  box.style.left = `${Math.max(8, Math.min(at.left, innerWidth - box.offsetWidth - 8))}px`;
}
function foldButton(g: HTMLElement): void {
  let b = g.querySelector<HTMLButtonElement>(".rb-fold-btn");
  if (!b) {
    b = document.createElement("button"); b.type = "button"; b.className = "rb-fold-btn"; b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-haspopup", "true");
    b.append(document.createElement("i"), document.createElement("span")); g.append(b);
    b.addEventListener("click", () => { if (g.classList.contains("rb-open")) closeFolds(); else openFold(g); });
  }
  const pic = b.querySelector("i")!, name = `${g.getAttribute("aria-label") ?? "Mehr"} ▾`, svg = g.querySelector(":scope > .group svg");
  if (!pic.firstChild && svg) pic.append(svg.cloneNode(true));
  const text = b.querySelector("span")!; if (text.textContent !== name) text.textContent = name;
}

export function fitRibbon(bar: HTMLElement): void {
  const over = () => bar.scrollWidth > bar.clientWidth + 1;
  const wasOpen = bar.querySelector(".bkb-group.rb-open");
  for (const g of bar.querySelectorAll(".rb-fold")) g.classList.remove("rb-fold");
  squeeze(bar, over);
  if (over()) {
    bar.classList.remove("rb-tighter"); bar.style.removeProperty("--rb-fit");
    const groups = [...bar.querySelectorAll<HTMLElement>(".bkb-group")].filter(seen).map((g) => ({
      g, fold: g.dataset.fold ? Number(g.dataset.fold) : undefined, main: !!g.querySelector(".btn-create"), buttons: [...g.querySelectorAll(":scope > .group button")].filter(seen).length,
    }));
    for (const { g, fold } of foldOrder(groups)) {
      // Gruppen ohne data-fold (z. B. „Zeichnen“) nur, wenn auch die kleinste Schrift nicht reicht
      if (bar.scrollWidth * (fold ? FOLD_AT : SMALLEST) <= bar.clientWidth) break;
      foldButton(g); g.classList.add("rb-fold");
    }
    squeeze(bar, over);
  }
  if (wasOpen && !wasOpen.classList.contains("rb-fold")) closeFolds(bar);
}

function squeeze(bar: HTMLElement, over: () => boolean): void {
  bar.classList.remove("rb-tight", "rb-tighter"); bar.style.removeProperty("--rb-fit");
  if (!over()) return;
  bar.classList.add("rb-tight");
  if (!over()) return;
  let f = fitFactor(bar.clientWidth, bar.scrollWidth);
  bar.style.setProperty("--rb-fit", String(f));
  // Schrift rundet beim Verkleinern, deshalb noch zwei kleine Schritte
  for (let i = 0; i < 2 && over() && f > SMALLEST; i++) { f = Math.max(SMALLEST, f - 0.015); bar.style.setProperty("--rb-fit", String(f)); }
  // kleiner soll die Schrift nicht werden: noch die Ränder der Knöpfe weglassen
  if (!over()) return;
  bar.classList.add("rb-tighter");
  // kleine Laptops (1280 px): ein letzter kleiner Schritt, sonst liegt „Export“ neben dem Fenster
  for (let i = 0; i < 2 && over(); i++) { f -= 0.015; bar.style.setProperty("--rb-fit", String(f)); }
}

function start(): void {
  const bar = document.querySelector<HTMLElement>(".bkb-bar");
  if (!bar || document.documentElement.classList.contains("m")) return;
  let waiting = 0;
  const later = () => { waiting ||= requestAnimationFrame(() => { waiting = 0; fitRibbon(bar); }); };
  fitRibbon(bar);
  new ResizeObserver(later).observe(bar);
  new MutationObserver(later).observe(bar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
  new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  void document.fonts?.ready.then(later);
  // Aufgeklappte Gruppe: zu nach der Wahl, beim Tippen daneben und mit Escape
  document.addEventListener("click", (e) => { const t = e.target as Element; if (!t.closest?.(".rb-fold-btn")) closeFolds(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bar.querySelector(".rb-open")) { e.stopPropagation(); closeFolds(); } }, true);
  addEventListener("resize", () => closeFolds());
}
if (typeof document !== "undefined") start();
