/**
 * Seitenleiste ein- und ausblenden (mehr Platz zum Zeichnen).
 * Die Wahl wird nur lokal im Browser gemerkt.
 */
const KEY = "zeichnungsseite:seitenleiste";

const EVT = "bkb-panel-toggle";

function isHidden(): boolean { return document.body.classList.contains("panel-hidden"); }

function setHidden(hidden: boolean, remember: boolean): void {
  document.body.classList.toggle("panel-hidden", hidden);
  if (remember) { try { localStorage.setItem(KEY, hidden ? "aus" : "an"); } catch { /* egal */ } }
  document.dispatchEvent(new CustomEvent(EVT));
}

/**
 * Knopf oben an der rechten Leiste: klappt die ganze Leiste ein und aus.
 * Sitzt oben rechts in der Titelleiste neben der Suche.
 */
function setupRightPanel(): void {
  if (document.getElementById("rp-toggle")) return;
  const panel = document.querySelector<HTMLElement>(".workspace > aside.panel");
  const bar = document.querySelector<HTMLElement>(".bkb-titlebar");
  if (!panel || !bar) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "rp-toggle";
  btn.className = "rp-toggle";
  const search = bar.querySelector(".bkb-search");
  if (search) search.after(btn); else bar.append(btn);
  const sync = () => {
    const hidden = isHidden();
    btn.setAttribute("aria-expanded", String(!hidden));
    btn.innerHTML = `<svg viewBox="0 0 20 16" width="18" height="14" aria-hidden="true"><rect x="1" y="1" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="${hidden ? 17 : 12}" y="2" width="${hidden ? 1 : 6}" height="12" fill="currentColor" opacity=".55"/></svg><span>Leiste</span>`;
    btn.title = hidden ? "Rechte Leiste ausklappen" : "Rechte Leiste einklappen (mehr Platz)";
    btn.setAttribute("aria-label", btn.title);
  };
  btn.addEventListener("click", () => setHidden(!isHidden(), true));
  document.addEventListener(EVT, sync);
  sync();
}

export function setupPanelToggle(button: HTMLButtonElement): void {
  const sync = () => {
    const hidden = isHidden();
    button.setAttribute("aria-pressed", String(!hidden));
    button.title = hidden ? "Seitenleiste einblenden" : "Seitenleiste ausblenden (mehr Platz zum Zeichnen)";
  };
  let hidden = false;
  try { hidden = localStorage.getItem(KEY) === "aus"; } catch { /* privates Fenster */ }
  document.addEventListener(EVT, sync);
  setHidden(hidden, false);
  button.addEventListener("click", () => setHidden(!isHidden(), true));
  setupRightPanel();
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
