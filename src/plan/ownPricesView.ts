/** Eigene Artikel und Stundensätze: Auswahl über den Positionen, kleines Fenster für einen Preis und die ganze Liste. */
import { euro } from "./sales";
import { UNIT, loadOwn, putOwn, replaceOwn, saveOwn, suggestions, type OwnItem, type OwnSort } from "./ownPrices";
import "./ownPrices.css";

const NAME = "Eigene Artikel und Stundensätze", NONE = "noch kein Preis eingetragen";
/** Sagt einmal klar, was mit dem Preis passiert */
const FIXED = `Der Preis wird als dein fester Preis gespeichert und steht danach in jedem neuen Angebot und jeder neuen Rechnung. Ändern kannst du ihn jederzeit unter „${NAME}“.`;
const per = (x: Pick<OwnItem, "sorte" | "einheit">) => (x.sorte === "stunden" ? "je Stunde" : x.sorte === "pauschal" ? "pauschal" : `je ${x.einheit}`);
const GROUPS: [OwnSort, string, string, string][] = [["stunden", "Stundensätze", "Stundensatz", "z. B. Montage Geselle"], ["pauschal", "Pauschalen", "Pauschale", "z. B. Inbetriebnahme"], ["artikel", "Eigene Artikel", "Artikel", "z. B. Wandkonsole"]];
export const money2 = (n: number | null) => (n === null ? "" : n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids); return e;
}
export const button = (text: string, attrs: Record<string, string>, run: () => void) => { const b = h("button", { type: "button", text, ...attrs }); b.addEventListener("click", run); return b; };

export const error = () => { const e = h("p", { class: "op-error", role: "alert" }); e.hidden = true; return { e, say: (t: string) => { e.textContent = t; e.hidden = !t; } }; };

export interface OwnEnv { money: (t: string) => number | null | undefined; toast: (t: string, k?: "info" | "error") => void; /** in die Positionen */ add: (x: OwnItem) => void; /** die Liste hat sich geändert */ changed: () => void }
export function setupOwnPrices(env: OwnEnv): { bar: () => HTMLElement; favorites: () => HTMLElement[]; openList: () => void; keep: (x: Omit<OwnItem, "id"> & { id?: string }) => boolean } {
  const dlg = h("dialog", { id: "op-dialog", class: "small-dialog op-dlg", "aria-label": NAME }); document.body.append(dlg);
  const open = (...kids: Node[]) => { dlg.replaceChildren(...kids); if (!dlg.open) dlg.showModal(); };
  function keep(x: Omit<OwnItem, "id"> & { id?: string }): boolean {
    const e = saveOwn(putOwn(loadOwn(), x)); if (e) { env.toast(e, "error"); return false; }
    env.changed(); return true;
  }

  /** Beim ersten Mal steht noch kein Preis da: einmal fragen und als festen Preis merken */
  function askPrice(x: OwnItem): void {
    const price = h("input", { type: "text", id: "op-price", inputmode: "decimal", placeholder: "z. B. 65,00", autocomplete: "off" }), err = error();
    const go = (fixed: boolean) => {
      const v = env.money(price.value);
      if (v === undefined || v === null) { err.say("Bitte trag einen Betrag ein, zum Beispiel 65,00."); price.focus(); return; }
      if (fixed && !keep({ ...x, einzel: v })) return;
      dlg.close(); env.add({ ...x, einzel: v });
      if (fixed) env.toast(`„${x.text}“ ist jetzt mit ${euro(v)} ${per(x)} gespeichert.`);
    };
    price.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(true); } });
    open(h("h2", { text: x.text }), h("p", { class: "op-none", text: `Hier ist ${NONE}.` }),
      h("label", { class: "field" }, h("span", { text: `Dein Preis ${per(x)}, netto in €` }), price), h("p", { class: "help", id: "op-fixed", text: FIXED }), err.e,
      h("div", { class: "dialog-actions" }, button("Abbrechen", { id: "op-cancel" }, () => dlg.close()), button("Nur dieses Mal", { id: "op-once" }, () => go(false)), button("Speichern", { id: "op-save", class: "primary" }, () => go(true))));
    price.focus();
  }

  function openList(): void {
    const own = loadOwn(), err = error(), body = h("div", { class: "op-list" }), parts = new Map<OwnSort, HTMLElement>();
    const row = (x: Partial<OwnItem>, sort: OwnSort): HTMLElement => {
      const group = GROUPS.find(([s]) => s === sort)!, name = h("input", { type: "text", class: "op-name", maxlength: "200", placeholder: group[3], "aria-label": "Name", autocomplete: "off" }), unit = h("input", { type: "text", class: "op-unit", maxlength: "12", "aria-label": "Einheit", autocomplete: "off" }), price = h("input", { type: "text", class: "op-price num", inputmode: "decimal", placeholder: "noch kein Preis", "aria-label": "Preis netto in Euro", autocomplete: "off" });
      name.value = x.text ?? ""; unit.value = x.einheit ?? UNIT[sort]; price.value = money2(x.einzel ?? null);
      const star = button(x.stern ? "★" : "☆", { class: "ks-star", title: "Favorit", "aria-label": `${x.text || group[2]} als Favorit`, "aria-pressed": String(!!x.stern) }, () => { const on = star.getAttribute("aria-pressed") !== "true"; star.setAttribute("aria-pressed", String(on)); star.textContent = on ? "★" : "☆"; });
      // Stundensatz und Pauschale haben immer dieselbe Einheit
      const r = h("div", { class: "op-row", "data-id": x.id ?? "", "data-sort": sort }, name, sort === "artikel" ? unit : h("span", { class: "op-per", text: sort === "stunden" ? "je Stunde" : "pauschal" }), price, star, button("✕", { class: "op-del", title: "Entfernen", "aria-label": `${x.text || group[2]} entfernen` }, () => r.remove()));
      if (sort !== "artikel") { unit.hidden = true; r.append(unit); }
      return r;
    };
    for (const [sort, title, one] of GROUPS) {
      const rows = h("div", { class: "op-rows" }, ...[...own.liste, ...suggestions(own)].filter((x) => x.sorte === sort).map((x) => row(x, sort))); parts.set(sort, rows);
      body.append(h("h3", { class: "sub-h", text: title }), rows, button(`+ ${one}`, { id: `op-add-${sort}` }, () => { const r = row({}, sort); rows.append(r); r.querySelector("input")!.focus(); }));
    }
    const save = () => {
      const out: (Omit<OwnItem, "id"> & { id?: string })[] = [];
      for (const r of body.querySelectorAll<HTMLElement>(".op-row")) {
        const v = (c: string) => r.querySelector<HTMLInputElement>(c)!, text = v(".op-name").value.trim(), einzel = env.money(v(".op-price").value);
        if (!text && !v(".op-price").value.trim()) continue; // leere Zeile
        if (!text) { err.say("Bitte trag überall einen Namen ein."); v(".op-name").focus(); return; }
        if (einzel === undefined) { err.say(`Bitte prüf den Preis bei „${text}“.`); v(".op-price").focus(); return; }
        out.push({ id: r.dataset.id || undefined, text, sorte: r.dataset.sort as OwnSort, einheit: v(".op-unit").value, einzel, ...(r.querySelector(".ks-star")!.getAttribute("aria-pressed") === "true" ? { stern: true as const } : {}) });
      }
      const next = replaceOwn(loadOwn(), out); if (typeof next === "string") { err.say(next); return; }
      const e = saveOwn(next); if (e) { err.say(e); return; }
      dlg.close(); env.changed(); env.toast("Deine festen Preise sind gespeichert.");
    };
    open(h("h2", { text: NAME }), h("p", { class: "help", text: "Leg hier einmal fest, was bei dir was kostet, netto. Stundensätze kannst du nennen, wie du willst. Die Preise stehen danach in jedem neuen Angebot und jeder neuen Rechnung bereit. Schon geschriebene ändern sich nicht. Mit dem Stern steht ein Eintrag oben in deinen Favoriten." }),
      body, err.e, h("div", { class: "dialog-actions" }, button("Abbrechen", { id: "op-cancel" }, () => dlg.close()), button("Speichern", { id: "op-save", class: "primary" }, save)));
  }

  const chip = (x: OwnItem) => { const b = button("", { class: `op-chip${x.einzel === null ? " open" : ""}` }, () => (x.einzel === null ? askPrice(x) : env.add(x))); b.append(h("b", { text: x.text }), h("small", { text: x.einzel === null ? NONE : `${euro(x.einzel)} ${per(x)}` })); return b; };
  const favorites = () => loadOwn().liste.filter((x) => x.stern).map(chip);
  /** Zum Antippen über den Positionen. Mit Preis kommt es gleich hinein, sonst wird einmal gefragt. */
  function bar(): HTMLElement {
    const own = loadOwn(), items = own.liste.filter((x) => !x.stern).sort((a, b) => Number(b.einzel !== null) - Number(a.einzel !== null)), tips = suggestions(own);
    return h("div", { class: "op-bar", id: "op-bar", role: "group", "aria-label": NAME }, h("span", { class: "op-title", text: NAME }), ...items.map(chip), ...tips.map(chip), button("Anlegen und ändern", { id: "op-open", class: "op-all" }, openList));
  }
  return { bar, favorites, openList, keep };
}
