/** Kleine Fenster rund um das Konto: zustimmen, mit einem Code verbinden, nachfragen. Für Mindmap und Besprechung gleich. */
import "./account.css";
import { agree, list, needsCode, pair, reason, type AccountList } from "./account";

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
  e.append(...children);
  return e;
}
let dlg: HTMLDialogElement | null = null;
/** Ein Fenster für alles, damit nie zwei übereinander liegen */
export function accountDialog(...content: Node[]): HTMLDialogElement {
  if (!dlg) { dlg = el("dialog", { id: "konto-dialog", class: "sm-dialog konto-dlg" }); document.body.append(dlg); }
  dlg.replaceChildren(...content);
  if (!dlg.open) dlg.showModal();
  return dlg;
}
export const closeAccountDialog = (): void => dlg?.close();
export const button = (text: string, run: () => void, cls = "", id = ""): HTMLButtonElement => {
  const b = el("button", { type: "button", text, ...(cls ? { class: cls } : {}), ...(id ? { id } : {}) });
  b.addEventListener("click", run);
  return b;
};
export const actions = (...b: HTMLButtonElement[]): HTMLElement => el("div", { class: "dialog-actions konto-actions" }, ...b);
/** Frage mit eigenen Knöpfen; Schließen ohne Wahl gibt "" zurück */
export function choose(title: string, text: string, options: [string, string][]): Promise<string> {
  return new Promise((done) => {
    let picked = "";
    const d = accountDialog(el("h2", { text: title }), el("p", { class: "sm-dialog-sub", text }), actions(...options.map(([key, label], i) => button(label, () => { picked = key; d.close(); }, i ? "" : "primary", `konto-${key}`))));
    d.addEventListener("close", () => done(picked), { once: true });
  });
}
/** Zustimmen, beim ersten Mal im Windows-Programm mit Code. Ruft `ready` auf, sobald es läuft. */
export function askAccount(what: string, ready: (l: AccountList) => void): void {
  const code = el("input", { type: "text", id: "konto-code", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "ABCD-EFGH", maxlength: "9" });
  const err = el("p", { class: "sm-dialog-warn", id: "konto-err", role: "alert" }); err.hidden = true;
  const go = button("Im Konto speichern", async () => {
    go.disabled = true; err.hidden = true;
    try {
      if (needsCode() && code.isConnected) { if (code.value.replace(/[^a-z0-9]/gi, "").length !== 8) throw Object.assign(new Error(), { mine: "Der Code hat acht Zeichen." }); await pair(code.value); code.closest("label")?.remove(); }
      const l = await list(); agree(l.ich); closeAccountDialog(); ready(l);
    } catch (e) { err.textContent = (e as { mine?: string }).mine ?? reason(e); err.hidden = false; }
    go.disabled = false;
  }, "primary", "konto-ja");
  code.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
  accountDialog(el("h2", { text: "Im Konto speichern" }),
    el("p", { class: "sm-dialog-sub", text: `${what} liegt dann in deinem Konto bei „Mein Betrieb“ und erscheint auf jedem deiner Geräte, in der App und auf deiner Kontoseite im Shop. Danach wird jede Änderung von selbst gesichert, bis du es hier abschaltest.` }),
    el("p", { class: "sm-dialog-sub", text: "Von einer Besprechung wird nur der Name und der Link gespeichert, nie Ton, Bild oder Chat. Dein Team sieht nur, was du freigibst." }),
    ...(needsCode() ? [el("label", { class: "sm-field konto-code" }, el("span", { text: "Code aus „Mein Betrieb“ (dort unter „Mindmap und Besprechung“)" }), code)] : []),
    err, actions(go, button("Nicht jetzt", closeAccountDialog)));
}
