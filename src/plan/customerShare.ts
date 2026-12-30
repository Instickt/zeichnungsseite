/**
 * 3D-Ansicht für Kunden teilen: erst kurz fragen (Projekt, Firma, Logo, Grundriss), dann Link bzw.
 * eigenständige Datei. Der Kunde sieht nur die 3D-Ansicht (ansicht.html), kann nichts ändern.
 * Hinweise mit Pfeil gehen mit, wenn der Haken gesetzt ist. Nicht mitgeschickt: Notizen, Messlinien, Preise, Stückliste, Angebote.
 */
import { loadBrand, prepareLogo, saveBrand } from "../branding";
import { MAX_LINK, encodeShare, sendMiniFile } from "../share";
import { STORE, shortLinksOn, storeShort } from "../shortLink";
import { compactPlan } from "./compactPlan";
import type { Overview } from "./customerPage";
import type { PlanEditor } from "./editor";
import type { PlanPage, PlanProject } from "./model";
import { serializePlan } from "./storage";

export const VIEW_KIND = "bkbcadx-ansicht";
export interface ViewPayload {
  kind: typeof VIEW_KIND;
  /** Plan-Datei mit genau einem Blatt (bereinigt); im Link verkleinert als Objekt */
  plan: string | object;
  project: string;
  company: string;
  contact: string;
  /** data:-URL (PNG/JPEG) oder leer */
  logo: string;
  /** Kundenübersicht: Stand der Arbeiten und offene Punkte. Ohne = nur die 3D-Ansicht */
  overview?: Overview;
  /** Zeitpunkt, von dem der Stand ist (ISO), nur mit Übersicht */
  made?: string;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

/** Hinweise mit Text, die in der 3D-Ansicht zu sehen sind */
export const shownNotes = (pages: PlanPage[]): number => pages.reduce((n, g) => n + (g.layers.hinweise?.visible === false ? 0 : g.elements.filter((e) => e.type === "note" && e.text.trim()).length), 0);

/** Blätter für Kunden: ohne Notizen und Messlinien; Grundriss-Bilder und Hinweise nur auf Wunsch. */
export function customerPlan(project: PlanProject, page: PlanPage | PlanPage[], assets: Record<string, string>, withBg: boolean, name: string, withNotes = false): string {
  const pages: PlanPage[] = JSON.parse(JSON.stringify([page].flat()));
  const used = new Set<string>();
  for (const pg of pages) {
    pg.elements = pg.elements.filter((e) => e.type !== "measure" && (e.type !== "note" || (withNotes && pg.layers.hinweise?.visible !== false && !!e.text.trim())));
    for (const e of pg.elements) if ("note" in e && typeof (e as { note?: unknown }).note === "string") (e as { note: string }).note = "";
    // Betriebssache: Schall beim Nachbarn, Leitungscheck und die Rohdaten der Kamera
    for (const e of pg.elements) if (e.type === "device") { delete e.sound; delete e.lines; }
    delete pg.survey;
    for (const e of pg.elements) if (e.type === "device" && e.part) used.add(e.part.asset);
    delete pg.house;
    if (!withBg) continue;
    if (pg.background) used.add(pg.background.assetId);
    for (const l of pg.levels ?? []) if (l.background) used.add(l.background.assetId);
  }
  const pr: PlanProject = { ...JSON.parse(JSON.stringify(project)), pages, activePageId: pages[0].id, revisions: [] };
  pr.meta = { ...pr.meta, name, author: "", note: "" };
  for (const k of Object.keys(pr) as (keyof PlanProject)[]) if (!["format", "version", "meta", "unit", "pages", "activePageId", "revisions"].includes(k as string)) delete (pr as unknown as Record<string, unknown>)[k];
  return serializePlan({ project: pr, assets: Object.fromEntries(Object.entries(assets).filter(([k]) => used.has(k))) });
}

/** Logo für den Link klein rechnen (max. 160 px breit, WebP wenn möglich). */
export async function smallLogo(dataUrl: string): Promise<string> {
  if (!dataUrl) return "";
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Logo")); img.src = dataUrl; });
  const k = Math.min(1, 160 / (img.naturalWidth || 160));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round((img.naturalWidth || 240) * k)); cv.height = Math.max(1, Math.round((img.naturalHeight || 96) * k));
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
  const webp = cv.toDataURL("image/webp", 0.8);
  if (webp.startsWith("data:image/webp")) return webp;
  return cv.toDataURL(dataUrl.startsWith("data:image/jpeg") ? "image/jpeg" : "image/png", 0.85);
}

/** eigenständige HTML-Datei (öffnet sich per Doppelklick, ohne Internet) */
export async function standaloneHtml(payload: ViewPayload, title: string): Promise<string> {
  const res = await fetch(new URL("./ansicht-standalone.js", location.href));
  if (!res.ok || !/javascript/.test(res.headers.get("content-type") ?? "")) throw new Error("Die Kundenansicht als Datei gibt es nur in der veröffentlichten Seite.");
  const js = (await res.text()).replace(/<\/script/gi, "<\\/script");
  const data = JSON.stringify(payload).replace(/</g, "\\u003c");
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html>\n<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=1400"><meta name="robots" content="noindex"><title>${esc(title)} – 3D-Ansicht</title></head>\n<body class="bkb ansicht-app"><div id="toast" class="toast" role="status" hidden></div>\n<script type="application/json" id="ansicht-data">${data}</script>\n<script>${js}</script></body></html>\n`;
}

export function setupCustomerShare(env: { editor: PlanEditor; toast: (t: string, k?: "info" | "error") => void }) {
  const dlg = el("dialog", { class: "share-dlg", id: "cs-dlg", "aria-labelledby": "cs-title" });
  document.body.append(dlg);
  const close = () => dlg.close();

  function open(): void {
    const { editor } = env;
    const page = editor.page;
    const brand = loadBrand();
    let logo = brand.logo, logoFormat = brand.logoFormat, logoAspect = brand.logoAspect;
    const hasBg = !!(page.background && editor.assets[page.background.assetId]) || (page.levels ?? []).some((l) => l.background && editor.assets[l.background.assetId]);
    dlg.replaceChildren();
    const field = (id: string, label: string, value: string, ph: string) => {
      const inp = el("input", { id, type: "text", autocomplete: "off", placeholder: ph });
      inp.value = value;
      return { inp, row: el("label", { class: "cs-field", for: id }, el("span", { text: label }), inp) };
    };
    const fProject = field("cs-project", "Projektname", editor.project.meta.name || page.name || "", "z. B. Halle 3 – Kälteanlage");
    const fCompany = field("cs-company", "Deine Firma", brand.name, "freiwillig");
    const fContact = field("cs-contact", "Ansprechpartner / Telefon", "", "freiwillig");
    const logoImg = el("img", { id: "cs-logo-img", alt: "Logo" });
    const logoBox = el("div", { class: "cs-logo" });
    const logoFile = el("input", { type: "file", accept: "image/png,image/jpeg,image/svg+xml", id: "cs-logo-file" });
    logoFile.hidden = true;
    const logoPick = el("button", { type: "button", id: "cs-logo-pick", text: logo ? "Anderes Logo …" : "Logo wählen …" });
    const logoOn = el("input", { type: "checkbox", id: "cs-logo-on" });
    logoOn.checked = !!logo;
    const showLogo = () => { logoImg.hidden = !logo; if (logo) logoImg.src = logo; logoOn.disabled = !logo; logoPick.textContent = logo ? "Anderes Logo …" : "Logo wählen …"; };
    logoPick.addEventListener("click", () => logoFile.click());
    logoFile.addEventListener("change", async () => {
      const f = logoFile.files?.[0];
      logoFile.value = "";
      if (!f) return;
      try { const r = await prepareLogo(f); logo = r.dataUrl; logoFormat = r.format; logoAspect = r.aspect; logoOn.checked = true; showLogo(); }
      catch (e) { env.toast((e as Error).message, "error"); }
    });
    logoBox.append(el("label", { for: "cs-logo-on", class: "cs-check" }, logoOn, " Logo zeigen"), logoImg, logoPick, logoFile);
    showLogo();
    const bgOn = el("input", { type: "checkbox", id: "cs-bg" });
    const bgRow = el("label", { for: "cs-bg", class: "cs-check" }, bgOn, " Grundriss-Bild mitschicken (dann als Datei statt Link)");
    bgOn.disabled = !hasBg;
    if (!hasBg) bgRow.title = "Dieser Plan hat kein Grundriss-Bild.";
    const nNotes = shownNotes([page]), notesOn = el("input", { type: "checkbox", id: "cs-notes" });
    notesOn.checked = true;
    const notesRow = nNotes ? [el("label", { for: "cs-notes", class: "cs-check" }, notesOn, ` ${nNotes === 1 ? "Den Hinweis" : `Die ${nNotes} Hinweise`} aus dem Plan zeigen`)] : [];
    const err = el("div", { class: "field-error", id: "cs-err", role: "alert" });
    const go = el("button", { type: "button", class: "primary", id: "cs-go", text: "Weiter" });
    const cancel = el("button", { type: "button", id: "cs-cancel", text: "Abbrechen" });
    cancel.addEventListener("click", close);
    dlg.append(
      el("h3", { id: "cs-title", text: "3D-Ansicht für Kunden teilen" }),
      el("p", { class: "share-lead", text: "Dein Kunde sieht nur die 3D-Ansicht: drehen, zoomen, Ebenen und Umgebung ein/aus. Er kommt nicht ins Programm und kann nichts ändern." }),
      el("p", { class: "share-note", text: "Was soll oben in der Ansicht stehen? Schon Hinterlegtes ist eingetragen." }),
      fProject.row, fCompany.row, fContact.row, logoBox, ...notesRow, ...(shortLinksOn() ? [] : [bgRow]),
      el("p", { class: "share-note", text: "Nicht mitgeschickt: Notizen, Messlinien, Preise, Stückliste, Angebote." }),
      err, el("div", { class: "share-actions" }, go, cancel),
    );
    go.addEventListener("click", async () => {
      const name = fProject.inp.value.trim();
      if (!name) { err.textContent = "Bitte einen Projektnamen eintragen – er steht oben in der Ansicht."; fProject.inp.focus(); return; }
      err.textContent = "";
      // Eingaben merken: Projektname im Plan, Firma/Logo, falls noch nichts hinterlegt war
      if (name !== editor.project.meta.name) editor.commit("Projektname", (p) => { p.meta.name = name; });
      const company = fCompany.inp.value.trim();
      if ((!brand.name && company) || (!brand.logo && logo)) saveBrand({ name: brand.name || company, logo: brand.logo || logo, logoFormat: brand.logo ? brand.logoFormat : logoFormat, logoAspect: brand.logo ? brand.logoAspect : logoAspect });
      const withBg = bgOn.checked && hasBg && !shortLinksOn();
      const payload: ViewPayload = {
        kind: VIEW_KIND, plan: customerPlan(editor.project, page, editor.assets, withBg, name, nNotes > 0 && notesOn.checked), project: name, company, contact: fContact.inp.value.trim(),
        logo: logoOn.checked && logo ? (withBg ? logo : await smallLogo(logo).catch(() => "")) : "",
      };
      await result(payload, withBg);
    });
    if (!dlg.open) dlg.showModal();
    fProject.inp.focus();
  }

  async function result(payload: ViewPayload, asFile: boolean): Promise<void> {
    const fname = `${payload.project.replace(/[^\wäöüÄÖÜß -]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "Plan"}-3D-Ansicht`;
    let url = "";
    const small = { ...payload, plan: typeof payload.plan === "string" ? compactPlan(JSON.parse(payload.plan)) as object : payload.plan };
    if (!asFile) {
      const code = await encodeShare(`${fname}.json`, JSON.stringify(small));
      url = `${new URL("./ansicht.html", location.href).href.split("#")[0]}#teilen=${code}`;
      if (url.length > MAX_LINK && payload.logo && !shortLinksOn()) {
        // Logo weglassen, wenn es den Link sprengt
        const code2 = await encodeShare(`${fname}.json`, JSON.stringify({ ...small, logo: "" }));
        url = `${new URL("./ansicht.html", location.href).href.split("#")[0]}#teilen=${code2}`;
        if (url.length <= MAX_LINK) env.toast("Das Logo war für den Link zu groß und wurde weggelassen. Mit Grundriss als Datei ist es dabei.");
      }
      if (url.length > MAX_LINK && !shortLinksOn()) asFile = true;
    }
    dlg.replaceChildren(el("h3", { id: "cs-title", text: "3D-Ansicht für Kunden teilen" }));
    const actions = el("div", { class: "share-actions" });
    if (!asFile) {
      const field = el("input", { id: "share-link", type: "text", readonly: "" });
      field.value = url;
      // Kurzer Link (verschlüsselt beim Speicherdienst) – lässt sich in WhatsApp & Co. ganz normal antippen
      const shortBox = el("div", { class: "cs-short", id: "cs-short-box" });
      const mkShort = el("button", { type: "button", class: "primary", id: "cs-short", text: "Kurzen Link erstellen" });
      shortBox.append(mkShort, el("p", { class: "share-note", id: "cs-short-note", text: `Kurzer Link: Der Plan wird auf deinem Gerät verschlüsselt und nur verschlüsselt auf ${STORE.name} abgelegt. Der Schlüssel steht allein im Link – auf dem Server liegt nur Datensalat.` }));
      mkShort.addEventListener("click", async () => {
        mkShort.disabled = true; mkShort.textContent = "Wird erstellt …";
        try {
          const code = new URL(url).hash.replace(/^#teilen=/, "");
          const s = await storeShort(code);
          const shortUrl = `${new URL("./ansicht.html", location.href).href.split("#")[0]}#k=${s}`;
          const sf = el("input", { id: "cs-short-link", type: "text", readonly: "" }); sf.value = shortUrl;
          sf.addEventListener("focus", () => sf.select());
          const row = el("div", { class: "share-actions" });
          const cp = el("button", { type: "button", class: "primary", id: "cs-short-copy", text: "Kurzen Link kopieren" });
          cp.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(shortUrl); env.toast("Kurzer Link kopiert – jetzt in WhatsApp oder eine Mail einfügen."); close(); }
            catch { sf.focus(); sf.select(); env.toast("Kopieren ging nicht automatisch – der Link ist markiert.", "error"); }
          });
          row.append(cp);
          if (typeof navigator.share === "function") {
            const sd = el("button", { type: "button", id: "cs-short-send", text: "Senden an …" });
            sd.addEventListener("click", async () => { try { await navigator.share({ title: payload.project, text: `${payload.project} – 3D-Ansicht`, url: shortUrl }); close(); } catch { /* abgebrochen */ } });
            row.append(sd);
          }
          dlg.querySelector("#cs-short-err")?.remove();
          mkShort.replaceWith(sf, row);
        } catch (e) {
          mkShort.disabled = false; mkShort.textContent = "Nochmal versuchen";
          // im Fenster zeigen (eine Meldung unten wäre hinter dem Fenster verdeckt)
          let er = dlg.querySelector<HTMLElement>("#cs-short-err");
          if (!er) { er = el("p", { class: "share-warn", id: "cs-short-err" }); mkShort.after(er); }
          const m = (e as Error).message || String(e);
          er.textContent = `Kurzer Link ging nicht. Grund: ${/fetch|network|Load failed/i.test(m) ? "Der Speicherdienst lässt den Zugriff nicht zu oder ist nicht erreichbar" : m} (${m}). Bitte gleich nochmal versuchen.`;
        }
      });
      const mini = el("button", { type: "button", id: "cs-mini", text: "Als Mini-Datei senden", title: "Kleine Datei (wenige KB) statt langem Link – z. B. per WhatsApp oder Mail als Anhang. Der Kunde tippt darauf und kommt zur 3D-Ansicht." });
      mini.addEventListener("click", async () => { if (await sendMiniFile({ url, text: { kicker: "Ihre 3D-Ansicht", title: payload.project, sub: payload.company ? `von ${payload.company} – zum Drehen und Ansehen` : "zum Drehen und Ansehen, ganz ohne Programm", button: "Jetzt ansehen", logo: payload.logo }, viewer: { data: JSON.stringify(small), script: new URL("./ansicht-standalone.js", location.href).href }, fileName: `${fname}.html`, toast: (t) => env.toast(t) })) close(); });
      actions.append(mini);
      const copy = el("button", { type: "button", id: "share-copy", text: "Link kopieren" });
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(url); env.toast("Link kopiert – jetzt z. B. in eine Mail an den Kunden einfügen."); close(); }
        catch { field.focus(); field.select(); env.toast("Kopieren ging nicht automatisch – der Link ist markiert, bitte mit Strg+C kopieren.", "error"); }
      });
      actions.append(copy);
      if (typeof navigator.share === "function") {
        const sh = el("button", { type: "button", id: "share-send", text: "Senden an …" });
        sh.addEventListener("click", async () => { try { await navigator.share({ title: payload.project, url }); close(); } catch { /* abgebrochen */ } });
        actions.append(sh);
      }
      if (shortLinksOn()) {
        // nur noch der kurze Link – keine anderen Wege anbieten
        dlg.append(el("p", { class: "share-lead", text: "Fertig. Kurzen Link erstellen und per WhatsApp oder Mail schicken – der Kunde tippt darauf und sieht nur die 3D-Ansicht." }), shortBox);
        const x = el("button", { type: "button", id: "share-close", text: "Schließen" });
        x.addEventListener("click", close);
        dlg.append(el("div", { class: "share-actions" }, x));
        return;
      } else { mini.classList.add("primary"); dlg.append(el("p", { class: "share-lead", text: "Fertig. Schick dem Kunden die Mini-Datei (wenige KB) – er tippt darauf und sieht nur die 3D-Ansicht. Den Plan trägt die Datei selbst; sie geht über keinen fremden Server." })); }
      dlg.append(
        el("details", { class: "share-linkbox" }, el("summary", { text: "Stattdessen den Link anzeigen" }), field,
          el("p", { class: "share-note", text: "Der Link enthält den Plan selbst und ist deshalb lang. Nur der Dienst, mit dem du ihn verschickst (z. B. Mail), bekommt ihn zu sehen." })));
    } else {
      dlg.append(el("p", { class: "share-lead", id: "cs-file-note", text: "Mit Grundriss-Bild ist die Ansicht zu groß für einen Link. Du bekommst eine Datei – der Kunde öffnet sie per Doppelklick im Browser, auch ohne Internet." }));
      const dl = el("button", { type: "button", class: "primary", id: "cs-download", text: "Datei speichern" });
      dl.addEventListener("click", async () => {
        try {
          const html = await standaloneHtml(payload, payload.project);
          const blob = new Blob([html], { type: "text/html" });
          const file = new File([blob], `${fname}.html`, { type: "text/html" });
          const a = el("a", { href: URL.createObjectURL(blob), download: file.name });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
          env.toast(`„${file.name}“ gespeichert – diese Datei an den Kunden schicken.`);
          close();
        } catch (e) { env.toast((e as Error).message, "error"); }
      });
      actions.append(dl);
    }
    const x = el("button", { type: "button", id: "share-close", text: "Schließen" });
    x.addEventListener("click", close);
    actions.append(x);
    dlg.append(actions);
  }
  return { open };
}
