/**
 * Kundenansicht der Leitungsplanung: nur die 3D-Ansicht, nichts änderbar, nichts gespeichert.
 * Wird von ansicht.html (Link) und von der eigenständigen Datei „…-3D-Ansicht.html“ benutzt.
 */
import { parsePlan } from "../plan/storage";
import { parseOverview } from "../plan/customerPage";
import type { PlanPage } from "../plan/model";
import { setupView3d } from "../plan/view3d";
import { LEGAL, MADE } from "./marks";
import { drawOverview } from "./overview";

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
  const okLogo = (v: string) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");
  const overview = parseOverview(payload.overview);
  if (overview) {
    const title = str("project") || "Leitungsplan";
    document.title = `${title} – Übersicht`;
    showOverview({ overview, project: file.project, assets: file.assets, title, company: str("company"), contact: str("contact"), logo: okLogo(str("logo", 2_000_000)), made: str("made", 40) });
    return;
  }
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
    if (okLogo(logo)) { const img = document.createElement("img"); img.src = logo; img.alt = company || "Logo"; box.append(img); }
    const t = document.createElement("span");
    t.textContent = [company, contact].filter(Boolean).join(" · ");
    box.append(t);
    bar.append(box);
  }
  (window as unknown as { __ansicht: unknown }).__ansicht = { view3d: v, page };
  await v.open();
  document.getElementById("pl-3d")?.insertAdjacentHTML("beforeend", MADE + LEGAL);
}

let page3d: PlanPage, assets3d: Record<string, string> = {}, viewer: ReturnType<typeof setupView3d> | null = null;
/** Übersicht zeigen oder auf den neuen Stand bringen; die 3D-Ansicht liegt als Fenster darüber */
function showOverview(d: Parameters<typeof drawOverview>[1]): void {
  let root = document.getElementById("ov");
  if (!root) { root = document.createElement("div"); root.id = "ov"; document.body.append(root); }
  document.body.classList.add("ov-page");
  assets3d = d.assets;
  drawOverview(root, d, (g) => {
    page3d = g;
    viewer ??= setupView3d(() => page3d, () => assets3d, (t) => toast(t), { viewer: { title: d.title, sub: "", back: "Zurück" }, envOn: true });
    (window as unknown as { __ansicht: unknown }).__ansicht = { view3d: viewer };
    void viewer.open();
    // Die Zurück-Taste am Handy schließt nur die 3D-Ansicht
    history.pushState({ bkb3d: true }, "");
    document.getElementById("pl-3d")!.addEventListener("close", () => { if (history.state?.bkb3d) history.back(); }, { once: true });
  });
}
addEventListener("popstate", () => { if (viewer?.info().open) viewer.close(); });
