/** Schloss oben links (nur Handy/Tablet): Beim Zeichnen steht der Plan fest, offen verschiebt ein Finger den Plan. */
export type Hold = "locked" | "open" | null;
export function setupLock(host: HTMLElement, id: string, hold: (on: Hold) => void, isTouch: () => boolean): (on: Hold) => void {
  const lock = document.createElement("button");
  lock.type = "button"; lock.className = "pl-free-lock"; lock.id = id; lock.hidden = true;
  const set = (on: Hold): void => {
    hold(on); lock.hidden = on === null || !isTouch(); lock.classList.toggle("open", on === "open");
    lock.setAttribute("aria-pressed", String(on === "locked")); lock.setAttribute("aria-label", on === "open" ? "Plan ist verschiebbar. Antippen, um ihn festzustellen" : "Plan steht fest. Antippen, um ihn zu verschieben");
    lock.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="${on === "open" ? "M8 11V7a4 4 0 0 1 7.500-2" : "M8 11V7a4 4 0 0 1 8 0v4"}"/></svg>`;
  };
  // direkt beim Loslassen: Nach einer Geste mit zwei Fingern bleibt der erste „click“ manchmal aus
  let turned = 0;
  const swap = (): void => { turned = performance.now(); set(lock.classList.contains("open") ? "locked" : "open"); };
  lock.addEventListener("pointerup", swap);
  lock.addEventListener("click", () => { if (performance.now() - turned > 700) swap(); });
  host.append(lock);
  return set;
}
