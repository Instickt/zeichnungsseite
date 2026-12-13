/**
 * Seitenleiste ein- und ausblenden (mehr Platz zum Zeichnen).
 * Die Wahl wird nur lokal im Browser gemerkt.
 */
const KEY = "zeichnungsseite:seitenleiste";

export function setupPanelToggle(button: HTMLButtonElement): void {
  const apply = (hidden: boolean) => {
    document.body.classList.toggle("panel-hidden", hidden);
    button.setAttribute("aria-pressed", String(!hidden));
    button.title = hidden ? "Seitenleiste einblenden" : "Seitenleiste ausblenden (mehr Platz zum Zeichnen)";
  };
  let hidden = false;
  try { hidden = localStorage.getItem(KEY) === "aus"; } catch { /* privates Fenster */ }
  apply(hidden);
  button.addEventListener("click", () => {
    hidden = !document.body.classList.contains("panel-hidden");
    apply(hidden);
    try { localStorage.setItem(KEY, hidden ? "aus" : "an"); } catch { /* egal */ }
  });
}

/** Mobil: Ansicht-Leiste auf der Zeichenfläche auf- und zuklappen. */
export function setupViewBar(): void {
  for (const bar of document.querySelectorAll<HTMLElement>(".view-bar")) {
    const more = bar.querySelector<HTMLButtonElement>(".view-more");
    more?.addEventListener("click", () => {
      const open = !bar.classList.contains("open");
      bar.classList.toggle("open", open);
      more.setAttribute("aria-expanded", String(open));
    });
  }
}
