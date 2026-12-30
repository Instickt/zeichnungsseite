// Menüband am PC: Passt es nicht in die Fensterbreite, rückt es erst zusammen und wird dann etwas kleiner.
// Sonst liegen die letzten Knöpfe (Export, Löschen) unsichtbar rechts neben dem Fenster.
/** Kleiner als das wird die Schrift zu schwer lesbar, dann bleibt das Menüband wischbar. */
export const SMALLEST = 0.82;
export const fitFactor = (room: number, need: number): number =>
  need <= room + 1 ? 1 : Math.max(SMALLEST, Math.floor((room / need) * 990) / 1000);

export function fitRibbon(bar: HTMLElement): void {
  const over = () => bar.scrollWidth > bar.clientWidth + 1;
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
}
if (typeof document !== "undefined") start();
