/**
 * Kundenansicht der Leitungsplanung: nur die 3D-Ansicht, nichts änderbar, nichts gespeichert.
 * Wird von ansicht.html (Link) und von der eigenständigen Datei „…-3D-Ansicht.html“ benutzt.
 */
import { parsePlan } from "../plan/storage";
import { setupView3d } from "../plan/view3d";

function toast(text: string): void {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = text;
  t.hidden = false;
  window.setTimeout(() => (t!.hidden = true), 6000);
}

export function viewerMessage(title: string, text: string): void {
  const box = document.createElement("div");
  box.className = "ansicht-msg";
  box.innerHTML = "<h1></h1><p></p>";
  box.querySelector("h1")!.textContent = title;
  box.querySelector("p")!.textContent = text;
  document.body.append(box);
}

const LOGO_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 18 12 4l8 14z"/><path d="M8 18l4-7 4 7"/></svg>';

/** Geteilte Kundenansicht (Text aus Link oder Datei) zeigen. */
export async function startViewer(text: string): Promise<void> {
  let payload: Record<string, unknown>;
  let file;
  try {
    payload = JSON.parse(text);
    if (payload?.kind !== "bkbcadx-ansicht" || !payload.plan || (typeof payload.plan !== "string" && typeof payload.plan !== "object")) throw new Error();
    file = parsePlan(typeof payload.plan === "string" ? payload.plan : JSON.stringify(payload.plan));
  } catch { viewerMessage("Ansicht kann nicht geöffnet werden", "Die Daten sind beschädigt oder unvollständig. Bitte den Link bzw. die Datei nochmal schicken lassen."); return; }
  const str = (k: string, max = 200) => (typeof payload[k] === "string" ? (payload[k] as string).slice(0, max) : "");
  const page = file.project.pages[0];
  if (!page) { viewerMessage("Leerer Plan", "In diesem Link ist kein Plan enthalten."); return; }
  const m = file.project.meta;
  const title = str("project") || m.name || page.name || "Leitungsplan";
  const sub = m.date ? `Stand ${m.date.split("-").reverse().join(".")}` : "";
  document.title = `${title} – 3D-Ansicht`;
  const v = setupView3d(() => page, () => file.assets, (t) => toast(t), { viewer: { title, sub }, envOn: true });
  // Firma oben rechts (Logo, Name, Ansprechpartner) – nur Text und geprüftes Bild
  const company = str("company"), contact = str("contact"), logo = str("logo", 2_000_000);
  const bar = document.querySelector("#pl-3d .pl-3d-bar");
  if (bar && (company || contact || logo)) {
    const box = document.createElement("span");
    box.className = "ansicht-company";
    box.id = "ansicht-company";
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)) { const img = document.createElement("img"); img.src = logo; img.alt = company || "Logo"; box.append(img); }
    const t = document.createElement("span");
    t.textContent = [company, contact].filter(Boolean).join(" · ");
    box.append(t);
    bar.append(box);
  }
  // unten links, dezent: erstellt mit bkbCAD X (Pflicht)
  const made = document.createElement("a");
  made.className = "ansicht-made";
  made.id = "ansicht-made";
  made.href = "https://instickt.github.io/zeichnungsseite/";
  made.target = "_blank";
  made.rel = "noopener";
  made.innerHTML = `erstellt mit ${LOGO_SVG} <b>bkbCAD X</b>`;
  const legal = document.createElement("span");
  legal.className = "ansicht-legal";
  legal.innerHTML = '<a href="https://www.shop-bkb.de/impressum" target="_blank" rel="noopener">Impressum</a> · <a href="https://www.shop-bkb.de/impressum" target="_blank" rel="noopener">Datenschutz</a>';
  (window as unknown as { __ansicht: unknown }).__ansicht = { view3d: v, page };
  await v.open();
  document.getElementById("pl-3d")?.append(made, legal);
}
