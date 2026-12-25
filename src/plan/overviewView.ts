/**
 * Fenster „Kundenübersicht“: Stand der Arbeiten und offene Punkte pflegen, festlegen, was der Kunde sieht,
 * Vorschau ansehen und den festen Link erstellen, aktualisieren oder abschalten.
 */
import { loadBrand } from "../branding";
import { helpOn } from "../guide";
import { h, keepFocus, svg } from "../klima/dom";
import { LIVE } from "../live/config";
import { makeStep, period, suggestSteps } from "./assembly";
import { PageError, closePage, createPage, customerOf, emptyCustomer, makeAsk, pageHash, updatePage, type CustomerPage, type CustomerShow } from "./customerPage";
import { customerPages, customerPayload, pageImages } from "./customerPayload";
import { shownNotes } from "./customerShare";
import type { PlanEditor } from "./editor";
import { helpCustomer } from "./overviewHelp";

export interface OverviewEnv { editor: PlanEditor; toast: (t: string, k?: "info" | "error") => void; openAssembly: () => void }
/** „22.12.2026, 20:45 Uhr“ in der Zeit dieses Geräts */
export const whenDe = (iso: string): string => { const d = new Date(iso); return Number.isNaN(+d) ? "" : `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`; };
const why = (e: unknown): string => (e instanceof PageError ? (e.status === 410 || e.status === 404 ? "Diese Seite gibt es nicht mehr. Erstelle einen neuen Link." : e.status === 413 ? "Der Plan ist zu groß. Schalte das Grundriss-Bild aus und versuche es nochmal." : `Der Server hat abgelehnt (${e.status}).`) : "Keine Verbindung zum Server. Prüfe das Internet und versuche es nochmal.");

export function setupOverview(env: OverviewEnv): { open: () => void } {
  const { editor } = env;
  const dlg = h("dialog", { id: "ko-dlg", class: "sheet-dialog kp ko", "aria-label": "Kundenübersicht" });
  const close = h("button", { type: "button", id: "ko-close", text: "Schließen" }), body = h("div", { class: "kp-body" });
  dlg.append(h("div", { class: "sheet-head kp-head" }, h("h2", { text: "Kundenübersicht" }), close), body);
  document.body.append(dlg);
  close.addEventListener("click", () => dlg.close());
  let busy = "", err = "", drawn = "", sure = false;

  const change = (label: string, fn: (c: CustomerPage) => void) => editor.commit(label, (p) => { const c = p.customer ?? emptyCustomer(); fn(c); p.customer = c; });
  const link = () => customerOf(editor.project).link;
  const url = () => { const l = link(); return l ? `${new URL("./ansicht.html", location.href).href.split("#")[0]}${pageHash(l)}` : ""; };

  function render(force = false): void {
    if (!dlg.open) return;
    const p = editor.project, key = JSON.stringify([p.meta.name, p.assembly.steps, p.customer, p.protocols?.length, p.pages.map((g) => [g.id, g.elements.length, !!g.background]), busy, err, sure, helpOn()]);
    if (!force && key === drawn) return;
    drawn = key;
    keepFocus(body, draw);
  }
  const btn = (id: string, text: string, fn: () => void, cls = "") => { const b = h("button", { type: "button", id, text, ...(cls ? { class: cls } : {}) }); b.addEventListener("click", fn); return b; };
  const input = (id: string, value: string, ph: string, label: string, set: (v: string) => void) => {
    const i = h("input", { id, type: "text", autocomplete: "off", placeholder: ph, "aria-label": label }); i.value = value; i.dataset.was = value;
    i.addEventListener("change", () => { const v = i.value.trim(); if (v === value) return; if (!value) i.value = ""; /* sonst meldet das Feld beim Neuzeichnen denselben Text ein zweites Mal */ set(v); });
    return i;
  };
  const tick = (id: string, on: boolean, label: string, set: (v: boolean) => void) => { const c = h("input", { type: "checkbox", id, "aria-label": label }); c.checked = on; c.addEventListener("change", () => set(c.checked)); return c; };

  function draw(): void {
    const p = editor.project, c = customerOf(p), steps = p.assembly.steps, pages = customerPages(p), l = c.link, foreign = !!l && !!l.name && l.name !== p.meta.name.trim();
    const done = steps.filter((s) => s.done).length;
    const stepRows = steps.map((s, i) => h("li", { class: s.done ? "done" : "" },
      h("label", {}, tick(`ko-s${i}`, s.done, `${s.title || "Schritt"} erledigt`, (v) => editor.commit(v ? "Schritt erledigt" : "Schritt offen", (q) => { const x = q.assembly.steps.find((y) => y.id === s.id); if (x) x.done = v; })),
        h("span", { text: s.title || "Schritt ohne Titel" }), h("small", { text: s.start || s.end ? period(s) : "" }))));
    const addStep = input("ko-step-new", "", "Weiterer Schritt, z. B. Inbetriebnahme", "Weiterer Schritt", (v) => { if (v) editor.commit("Schritt hinzufügen", (q) => q.assembly.steps.push(makeStep(v))); });
    const askRows = c.asks.map((a, i) => { const x = h("button", { type: "button", id: `ko-a${i}-x`, class: "kp-x", "aria-label": "Punkt entfernen", text: "×" }); x.addEventListener("click", () => change("Offener Punkt entfernt", (q) => (q.asks = q.asks.filter((y) => y.id !== a.id))));
      return h("li", { class: a.done ? "done" : "" }, tick(`ko-a${i}`, a.done, "erledigt", (v) => change(v ? "Punkt erledigt" : "Punkt offen", (q) => { const y = q.asks.find((z) => z.id === a.id); if (y) y.done = v; })),
        input(`ko-a${i}-t`, a.text, "", "Offener Punkt", (v) => change("Offener Punkt geändert", (q) => { const y = q.asks.find((z) => z.id === a.id); if (y) y.text = v; })), x); });
    const addAsk = input("ko-ask-new", "", "Offener Punkt, z. B. Farbe der Kabelkanäle aussuchen", "Neuer offener Punkt", (v) => { if (v) change("Offener Punkt", (q) => q.asks.push(makeAsk(v))); });
    const enter = (i: HTMLInputElement) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); i.dispatchEvent(new Event("change")); } });
    enter(addStep); enter(addAsk);
    const show = (k: keyof CustomerShow, label: string, on = true) => (on ? h("label", { class: "kp-check" }, tick(`ko-show-${k}`, c.show[k], label, (v) => change("Auswahl Kundenübersicht", (q) => (q.show[k] = v))), h("span", { text: label })) : null);
    const brand = loadBrand();
    const sugg = !steps.length && suggestSteps(p).length > 0;

    const status = h("div", { class: "kp-box ko-link", id: "ko-link" });
    if (l) {
      const f = h("input", { id: "ko-url", type: "text", readonly: "", "aria-label": "Link für den Kunden" }); f.value = url(); f.addEventListener("focus", () => f.select());
      const send = typeof navigator.share === "function" ? btn("ko-send", "Senden an …", () => void navigator.share({ title: p.meta.name, text: `${p.meta.name}: Ihre Übersicht`, url: url() }).catch(() => { /* abgebrochen */ })) : null;
      status.append(h("p", { class: "ko-live", text: "Seite ist online" }), h("p", { id: "ko-at", text: `Dein Kunde sieht den Stand vom ${whenDe(l.at)}.` }), f,
        h("div", { class: "kp-row" }, btn("ko-copy", "Link kopieren", () => void copy(f), "primary"), send),
        ...(foreign ? [h("p", { class: "kp-result warn", id: "ko-foreign", text: `Dieser Link gehört zu „${l.name}“. Für einen anderen Kunden erstelle bitte einen neuen Link, sonst sieht der alte Kunde diesen Plan.` })] : []),
        sure ? h("div", { class: "kp-row" }, btn("ko-off-yes", "Ja, abschalten", () => void run("off")), btn("ko-off-no", "Behalten", () => { sure = false; render(true); })) : btn("ko-off", "Link abschalten", () => { sure = true; render(true); }, "ko-quiet"));
    } else status.append(h("p", { text: "Dein Kunde bekommt einen Link, der gleich bleibt. Änderst du etwas, tippst du auf „Aktualisieren“, und er sieht den neuen Stand." }),
      h("p", { class: "kp-tip", id: "ko-privacy", text: `Die Seite wird auf diesem Gerät verschlüsselt und auf ${LIVE.name} abgelegt. Der Schlüssel steht nur im Link. Wer den Link hat, kann die Seite ansehen, aber nichts ändern. Ein Jahr nach der letzten Aktualisierung wird sie gelöscht.` }));

    const main = !l ? btn("ko-create", busy || "Link erstellen", () => void run("new"), "primary") : foreign ? btn("ko-create", busy || "Neuen Link erstellen", () => void run("new"), "primary") : btn("ko-update", busy || "Aktualisieren", () => void run("update"), "primary");
    main.disabled = !!busy || !pages.length;
    const preview = btn("ko-preview", "Vorschau", () => void showPreview());
    preview.disabled = !pages.length;

    body.replaceChildren(h("div", { class: "kp-work" },
      h("section", { class: "kp-box", id: "ko-steps" }, h("h4", {}, "Stand der Arbeiten", h("small", { text: steps.length ? `${done} von ${steps.length} erledigt` : "" })),
        steps.length ? h("ul", { class: "ko-list" }, ...stepRows) : h("p", { class: "kp-tip", text: "Noch keine Schritte. Lass sie dir aus dem Plan vorschlagen oder schreib eigene." }),
        sugg ? h("div", { class: "kp-row" }, btn("ko-suggest", "Schritte aus dem Plan vorschlagen", () => editor.commit("Schritte vorschlagen", (q) => q.assembly.steps.push(...suggestSteps(q))), "primary")) : null, h("div", { class: "ko-add" }, addStep, btn("ko-step-add", "Hinzufügen", () => { /* übernimmt das Verlassen des Felds */ })),
        steps.length ? h("div", { class: "kp-row" }, btn("ko-dates", "Termine eintragen", () => { dlg.close(); env.openAssembly(); })) : null),
      h("section", { class: "kp-box", id: "ko-asks" }, h("h4", { text: "Offene Punkte für den Kunden" }), c.asks.length ? h("ul", { class: "ko-list ko-asks" }, ...askRows) : null, h("div", { class: "ko-add" }, addAsk, btn("ko-ask-add", "Hinzufügen", () => { /* wie oben */ }))),
      h("section", { class: "kp-box" }, h("h4", { text: "Oben auf der Seite" }), h("div", { class: "kp-grid" },
        h("label", { class: "kp-field" }, h("span", { text: "Projekt" }), input("ko-project", p.meta.name, "z. B. Halle 3, Kälteanlage", "Projekt", (v) => editor.commit("Projektname", (q) => { q.meta.name = v; }))),
        h("label", { class: "kp-field" }, h("span", { text: "Dein Name, Telefon" }), input("ko-contact", c.contact, "freiwillig", "Dein Name, Telefon", (v) => change("Kontakt Kundenübersicht", (q) => (q.contact = v))))),
        h("p", { class: "kp-tip", id: "ko-brand", text: brand.name || brand.logo ? `Dazu ${brand.logo ? "dein Logo" : ""}${brand.logo && brand.name ? " und " : ""}${brand.name ? `„${brand.name}“` : ""} aus „Dein Logo“.` : "Logo und Firmenname kommen dazu, sobald du sie unter „Dein Logo“ hinterlegst." })),
      h("section", { class: "kp-box" }, h("h4", { text: "Was darf der Kunde sehen?" }), h("p", { class: "kp-tip", text: "Plan und 3D sind immer dabei. Nie dabei: Preise, Stückliste, Notizen, Personal und Messwerte." }), h("div", { class: "ko-show" },
        show("background", "Grundriss-Bild", pageImages(pages).some((id) => editor.assets[id])), show("steps", "Stand der Arbeiten"), show("dates", "Termine", c.show.steps), show("notes", "Hinweise in 3D", shownNotes(pages) > 0), show("protocols", "Montageprotokoll: fertig oder nicht", !!p.protocols?.length))),
      pages.length ? null : h("p", { class: "kp-result warn", id: "ko-empty", text: "Der Plan ist noch leer. Zeichne zuerst etwas, dann kannst du ihn teilen." }),
      err ? h("p", { class: "kp-result bad", id: "ko-err", role: "alert", text: err }) : null,
      h("div", { class: "kp-row kp-foot" }, preview, main)),
    h("aside", { class: "kp-help ko-side", "aria-label": "Link und Hilfe" }, status, ...(helpOn() ? [svg(helpCustomer(), "kp-pic")] : [])));
  }

  async function copy(f: HTMLInputElement): Promise<void> {
    try { await navigator.clipboard.writeText(f.value); env.toast("Link kopiert. Jetzt in WhatsApp oder eine Mail einfügen."); }
    catch { f.focus(); f.select(); env.toast("Kopieren ging nicht automatisch. Der Link ist markiert.", "error"); }
  }

  async function run(what: "new" | "update" | "off"): Promise<void> {
    if (busy) return;
    const l = link(), name = editor.project.meta.name.trim();
    if (what !== "off" && !name) { err = "Bitte einen Projektnamen eintragen. Er steht oben auf der Seite."; render(true); document.getElementById("ko-project")?.focus(); return; }
    busy = what === "off" ? "Wird abgeschaltet …" : "Wird hochgeladen …"; err = ""; sure = false;
    render(true);
    try {
      if (what === "off") { if (l) await closePage(l).catch((e) => { if (!(e instanceof PageError && (e.status === 410 || e.status === 404))) throw e; }); editor.setCustomerLink(null); env.toast("Link abgeschaltet. Der Kunde sieht nichts mehr."); }
      else {
        const payload = await customerPayload(editor.project, editor.assets);
        editor.setCustomerLink(what === "new" || !l ? await createPage(payload, name) : { ...(await updatePage(l, payload)), name });
        env.toast(what === "new" ? "Fertig. Kopiere den Link und schick ihn deinem Kunden." : "Aktualisiert. Dein Kunde sieht jetzt diesen Stand.");
      }
    } catch (e) {
      err = why(e);
      if (e instanceof PageError && (e.status === 410 || e.status === 404)) editor.setCustomerLink(null);
    }
    busy = "";
    render(true);
    document.getElementById(err ? "ko-err" : "ko-link")?.scrollIntoView({ block: "nearest" });
  }

  /** So sieht es der Kunde: dieselbe Seite in einem Rahmen, ohne Server */
  async function showPreview(): Promise<void> {
    const payload = await customerPayload(editor.project, editor.assets);
    const box = h("dialog", { id: "ko-view", class: "ko-view", "aria-label": "Vorschau der Kundenseite" }), frame = h("iframe", { title: "Vorschau der Kundenseite", src: "./ansicht.html#vorschau" });
    box.append(h("div", { class: "ko-view-bar" }, h("strong", { text: "Vorschau: so sieht es dein Kunde" }), btn("ko-view-close", "Zurück", () => box.close(), "primary")), frame);
    const answer = (e: MessageEvent) => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data === "bkb-vorschau") frame.contentWindow!.postMessage({ bkbVorschau: JSON.stringify(payload) }, location.origin); };
    addEventListener("message", answer);
    box.addEventListener("close", () => { removeEventListener("message", answer); box.remove(); });
    document.body.append(box);
    box.showModal();
  }
  editor.onChange(() => render());
  return { open: () => { err = ""; sure = false; if (!dlg.open) dlg.showModal(); render(true); } };
}
