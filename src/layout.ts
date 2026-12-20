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
 * Eingeklappt bleibt am rechten Rand ein schmaler Reiter zum Ausklappen.
 */
function setupRightPanel(): void {
  if (document.getElementById("rp-toggle")) return;
  const panel = document.querySelector<HTMLElement>(".workspace > aside.panel");
  const ws = panel?.parentElement;
  if (!panel || !ws) return;
  ws.classList.add("rp-host");
  panel.classList.add("rp-panel");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "rp-toggle";
  btn.className = "rp-toggle";
  ws.appendChild(btn);
  const sync = () => {
    const hidden = isHidden();
    btn.setAttribute("aria-expanded", String(!hidden));
    btn.textContent = hidden ? "‹ Leiste" : "Leiste einklappen ›";
    btn.title = hidden ? "Rechte Leiste ausklappen" : "Rechte Leiste einklappen (mehr Platz)";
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
