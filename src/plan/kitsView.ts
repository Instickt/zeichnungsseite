/** Bausätze: Auswahl über den Positionen, Fenster zum Anlegen und Ändern und die Liste aller Bausätze. */
import { euro } from "./sales";
import { loadOwn } from "./ownPrices";
import { button, error, h, money2 } from "./ownPricesView";
import { dropKit, linesNow, linesPriced, loadKits, saveKits, storeKit, type Kit, type KitLine } from "./kits";

const count = (n: number) => (n === 1 ? "1 Position" : `${n} Positionen`);
export interface KitEnv {
  money: (t: string) => number | null | undefined; toast: (t: string, k?: "info" | "error") => void;
  /** Kennung vom offenen Papier */ doc: () => string;
  /** seine Positionen als Zeilen für einen Bausatz */ lines: () => KitLine[];
  /** setzt die Zeilen ins Papier `doc` und gibt ihre Kennungen zurück */ insert: (doc: string, lines: KitLine[]) => string[];
  remove: (ids: string[]) => void;
  /** Shop-Preise über das verbundene Konto, sonst null */ prices: () => ((query: string) => Promise<Record<string, unknown>>) | null;
  changed: () => void; redraw: () => void;
}
export interface KitUi { favorites: () => HTMLElement[]; bar: () => HTMLElement; always: () => Promise<void>; saveFrom: () => void }
export function setupKits(env: KitEnv): KitUi {
  const dlg = h("dialog", { id: "ks-dialog", class: "small-dialog op-dlg", "aria-label": "Bausätze" }); document.body.append(dlg);
  const open = (...kids: Node[]) => { dlg.replaceChildren(...kids); dlg.scrollTop = 0; if (!dlg.open) dlg.showModal(); };
  /** Was zuletzt hineinkam, zum Wieder-Herausnehmen */
  let last: { doc: string; ids: string[]; text: string } | null = null;

  async function insert(k: Kit, doc = env.doc(), always = false): Promise<void> {
    const { zeilen, alt, fort } = await linesPriced(k, env.prices()), ids = env.insert(doc, zeilen); if (!ids.length) return;
    const open = zeilen.filter((z) => z.einzel === null).length, more = always && last?.doc === doc ? last : null;
    last = { doc, ids: [...(more?.ids ?? []), ...ids], text: [more?.text, `${always ? "Immer dabei: " : ""}„${k.name}“ ist drin, ${count(ids.length)}.`, open ? `Bei ${open} fehlt noch der Preis.` : "", fort.length ? `Gibt es im Shop nicht mehr: ${fort.join(", ")}.` : "", alt ? "Die Preise der Shop-Artikel sind vom letzten Stand, bitte prüfen." : ""].filter(Boolean).join(" ") };
    env.redraw();
  }
  /** Alle in dasselbe neue Papier, auch wenn inzwischen ein anderes offen ist: Dann kommt nichts mehr dazu */
  const always = async () => { const doc = env.doc(); for (const k of loadKits().liste.filter((x) => x.immer)) await insert(k, doc, true); };

  /** Anlegen oder ändern. Ohne `id` neu, vielleicht schon mit Zeilen aus einem Papier. */
  function edit(k: Partial<Kit>, back?: () => void): void {
    const own = loadOwn(), err = error(), name = h("input", { type: "text", id: "ks-name", maxlength: "80", placeholder: "z. B. Montage Satz 1", autocomplete: "off" }), rows = h("div", { class: "op-rows", id: "ks-rows" });
    name.value = k.name ?? "";
    const names = h("datalist", { id: "ks-own" }, ...own.liste.map((x) => new Option(x.text, x.text)));
    const kept = new Map<HTMLElement, KitLine>();
    const row = (z?: KitLine) => {
      const input = (cls: string, label: string, value: string, more: Record<string, string> = {}) => { const e = h("input", { type: "text", class: cls, "aria-label": label, autocomplete: "off", ...more }); e.value = value; return e; };
      const qty = input("ks-qty num", "Menge", String(z?.menge ?? 1).replace(".", ","), { inputmode: "decimal" }), unit = input("ks-unit", "Einheit", z?.einheit ?? "Stück", { maxlength: "12" }), what = input("ks-text", "Bezeichnung", z?.text ?? "", { maxlength: "200", list: "ks-own", placeholder: "z. B. Montage Geselle" }), price = input("ks-price num", "Preis netto in Euro", money2(z?.einzel ?? null), { inputmode: "decimal", placeholder: "kein Preis" });
      // Ein Shop-Artikel hat immer den Preis von heute, hier lässt sich nur die Menge ändern
      if (z?.artikel) { what.readOnly = price.readOnly = unit.readOnly = true; price.title = "Artikel aus dem Shop: Beim Einfügen gilt der Preis von heute"; }
      what.addEventListener("change", () => { const p = own.liste.find((x) => x.text.toLowerCase() === what.value.trim().toLowerCase()); if (!p) return; unit.value = p.einheit; if (!price.value.trim()) price.value = money2(p.einzel); });
      const r = h("div", { class: "op-row ks-row" }, what, qty, unit, price, button("✕", { class: "op-del", title: "Zeile entfernen", "aria-label": `${z?.text || "Zeile"} entfernen` }, () => r.remove()));
      if (z?.artikel) kept.set(r, z);
      return r;
    };
    rows.append(...(k.zeilen?.length ? k.zeilen : [undefined]).map(row));
    const tick = (id: string, on: boolean, title: string, note: string) => { const c = h("input", { type: "checkbox", id }); c.checked = on; return { c, el: h("label", { class: "ks-tick" }, c, h("span", {}, h("b", { text: title }), h("small", { text: note }))) }; };
    const star = tick("ks-star", !!k.stern, "Favorit", "Steht beim Schreiben ganz oben"), auto = tick("ks-always", !!k.immer, "Immer gleich mit drin", "Steht schon in jedem neuen Angebot und jeder neuen Rechnung");
    /** Zeilen aus dem Fenster; null = etwas stimmt noch nicht */
    const read = (): KitLine[] | null => {
      const out: KitLine[] = [];
      for (const r of rows.querySelectorAll<HTMLElement>(".ks-row")) {
        const v = (c: string) => r.querySelector<HTMLInputElement>(c)!, text = v(".ks-text").value.trim(), einzel = env.money(v(".ks-price").value), menge = Number(v(".ks-qty").value.trim().replace(",", ".")), shop = kept.get(r);
        const bad = (t: string, c: string) => { err.say(t); v(c).focus(); return null; };
        if (!text && !v(".ks-price").value.trim()) continue; // leere Zeile
        if (!text) return bad("Bitte schreib in jede Zeile, was es ist.", ".ks-text");
        if (!menge || menge < 0.001 || menge > 1e6) return bad(`Bitte prüf die Menge bei „${text}“.`, ".ks-qty");
        if (einzel === undefined || (einzel !== null && (einzel < 0 || einzel > 1e6))) return bad(`Bitte prüf den Preis bei „${text}“.`, ".ks-price");
        out.push(shop ? { ...shop, menge } : { text, einheit: v(".ks-unit").value, menge, einzel });
      }
      return out;
    };
    const done = (say: string) => { env.changed(); env.toast(say); if (back) back(); else dlg.close(); };
    const save = () => {
      const zeilen = read(); if (!zeilen) return;
      const e = storeKit({ id: k.id ?? crypto.randomUUID(), name: name.value, stern: star.c.checked, immer: auto.c.checked, zeilen }); if (e) { err.say(e); if (!name.value.trim()) name.focus(); return; }
      done("Der Bausatz ist gespeichert.");
    };
    // Löschen fragt einmal nach, im selben Knopf
    const del = button("Bausatz löschen", { id: "ks-delete" }, () => {
      if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "Wirklich löschen?"; return; }
      const e = saveKits(dropKit(loadKits(), k.id!)); if (e) { err.say(e); return; }
      done("Der Bausatz ist gelöscht. Schon geschriebene Papiere bleiben, wie sie sind.");
    });
    const copy = button("Kopie anlegen", { id: "ks-copy" }, () => { const zeilen = read(); if (zeilen) edit({ name: `${name.value.trim().slice(0, 74)} Kopie`, zeilen }, back); });
    open(h("h2", { text: k.id ? "Bausatz ändern" : "Bausatz anlegen" }), h("p", { class: "help", text: "Stell einmal zusammen, was immer zusammengehört. Danach holst du alles mit einem Tipp ins Angebot oder in die Rechnung und änderst dort nur, was anders ist." }),
      h("label", { class: "field" }, h("span", { text: "Name" }), name), h("h3", { class: "sub-h", text: "Positionen, netto" }), rows, names,
      button("+ Zeile", { id: "ks-add" }, () => { const r = row(); rows.append(r); r.querySelector("input")!.focus(); }), star.el, auto.el,
      h("p", { class: "help", text: "Deine festen Preise sind beim Einfügen immer auf dem Stand von heute. Neue Positionen mit Preis kommen in deine eigenen Artikel. Eine Zeile ohne Preis geht auch, den trägst du dann im Angebot ein." }), err.e,
      ...(k.id ? [h("div", { class: "edge-actions" }, copy, del)] : []),
      h("div", { class: "dialog-actions" }, button(back ? "Zurück" : "Abbrechen", { id: "ks-cancel" }, () => (back ? back() : dlg.close())), button("Speichern", { id: "ks-save", class: "primary" }, save)));
    if (!k.name) name.focus();
  }
  function openList(): void {
    const own = loadOwn(), list = loadKits().liste;
    const star = (k: Kit) => button(k.stern ? "★" : "☆", { class: "ks-star", "aria-label": `„${k.name}“ als Favorit`, "aria-pressed": String(k.stern), title: "Favorit" }, () => { const e = storeKit({ ...k, zeilen: linesNow(k, own), stern: !k.stern }); if (e) env.toast(e, "error"); else env.changed(); openList(); });
    open(h("h2", { text: "Bausätze" }), h("p", { class: "help", text: "Mit dem Stern steht ein Bausatz oben in deinen Favoriten." }),
      ...list.map((k) => { const b = button("", { class: "op-chip ks-open" }, () => edit({ ...k, zeilen: linesNow(k) }, openList)); b.append(h("b", { text: k.name }), h("small", { text: `${count(k.zeilen.length)}${k.immer ? ", immer gleich mit drin" : ""}` })); return h("div", { class: "ks-item" }, b, star(k)); }),
      ...(list.length ? [] : [h("p", { text: "Noch kein Bausatz da." })]),
      h("div", { class: "dialog-actions" }, button("Schließen", { id: "ks-close" }, () => dlg.close()), button("Bausatz anlegen", { id: "ks-new2", class: "primary" }, () => edit({}, openList))));
  }

  const chip = (k: Kit) => {
    const sum = linesNow(k).reduce((n, z) => n + (z.einzel ?? 0) * z.menge, 0), b = button("", { class: "op-chip ks-chip", title: linesNow(k).map((z) => z.text).join(", ") }, () => { b.disabled = true; void insert(k).finally(() => { b.disabled = false; }); });
    b.append(h("b", { text: k.name }), h("small", { text: `Bausatz, ${count(k.zeilen.length)}${sum ? `, ${euro(sum)}` : ""}` })); return b;
  };
  function bar(): HTMLElement {
    const list = loadKits().liste, note = last && last.doc === env.doc() ? last : null;
    const box = h("div", { class: "op-bar", id: "ks-bar", role: "group", "aria-label": "Bausätze" }, h("span", { class: "op-title", text: "Bausätze" }), ...list.filter((k) => !k.stern).slice(0, 8).map(chip),
      button("Bausatz anlegen", { id: "ks-new", class: "op-all" }, () => edit({})), ...(list.length ? [button("Alle ansehen und ändern", { id: "ks-all", class: "op-all" }, openList)] : []));
    if (note) box.append(h("div", { class: "ks-note", id: "ks-note", role: "status" }, h("span", { text: `${note.text} Hier kannst du alles frei ändern, der Bausatz bleibt.` }), button("Wieder rausnehmen", { id: "ks-undo" }, () => { last = null; env.remove(note.ids); })));
    return box;
  }
  return {
    favorites: () => loadKits().liste.filter((k) => k.stern).map(chip), bar, always,
    saveFrom: () => { const zeilen = env.lines(); if (!zeilen.length) { env.toast("Trag zuerst ein, was in den Bausatz soll."); return; } edit({ zeilen }); },
  };
}
