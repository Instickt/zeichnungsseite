/** Auswahl der vier Bereiche: am PC als Leiste neben „Start“ und „Ansicht“, am Handy als Knopf vor den Gruppen mit vier Kacheln. */
import { TRADES, tradeIcon, type Trade, type TradeId } from "../aufmass/trades";
import { area, setArea } from "./areas";

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: Node[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children); return el;
}

export const SOON = "Coming Soon";
export function mountAreas(changed: (id: TradeId) => void): void {
  const pick = (t: Trade) => { if (t.id !== area() && setArea(t.id)) { paint(); changed(t.id); } };
  const bar = h("div", { class: "pl-areas", id: "pl-areas", role: "group", "aria-label": "Bereich" });
  const tile = (t: Trade, cls: string, extra: HTMLElement[]) => {
    const on = t.id === area();
    const b = h("button", { type: "button", class: `${cls}${on ? " on" : ""}`, "data-area": t.id, "aria-pressed": String(on), title: t.ready ? `Bereich ${t.name}: ${t.text}` : `${t.name}: ${t.text}. Kommt bald.` }, tradeIcon(t.id), h("b", { text: t.name }), ...extra, ...(t.ready ? [] : [h("em", { text: SOON })]));
    b.disabled = !t.ready; return b;
  };
  const dlg = h("dialog", { id: "pl-area-dlg", class: "sheet-dialog pl-area-dlg", "aria-label": "Bereich wählen" });
  const chip = h("button", { type: "button", class: "m-chip pl-area-chip", id: "pl-area-chip", "aria-haspopup": "dialog" });
  chip.addEventListener("click", () => { paint(); dlg.showModal(); });
  function paint(): void {
    bar.replaceChildren(...TRADES.map((t) => { const b = tile(t, "pl-area", []); b.addEventListener("click", () => pick(t)); return b; }));
    const x = h("button", { type: "button", text: "Schließen" }); x.addEventListener("click", () => dlg.close());
    dlg.replaceChildren(h("div", { class: "sheet-head" }, h("h2", { text: "Bereich wählen" }), x), h("div", { class: "pl-area-tiles" }, ...TRADES.map((t) => { const b = tile(t, "pl-area-tile", [h("span", { text: t.text })]); b.addEventListener("click", () => { dlg.close(); pick(t); }); return b; })));
    const now = TRADES.find((t) => t.id === area())!;
    chip.setAttribute("aria-label", `Bereich ${now.name}, ändern`); chip.dataset.area = now.id;
    chip.replaceChildren(tradeIcon(now.id), h("span", { text: now.name }), h("span", { class: "m-caret", "aria-hidden": "true", text: "▾" }));
    document.body.dataset.area = now.id;
  }
  paint();
  document.body.append(dlg);
  const ribbon = document.querySelector<HTMLElement>(".bkb-ribbon")!;
  ribbon.querySelector(".bkb-tabs [data-ribbon]:last-of-type")!.after(bar);
  // Das Handy-Dock baut seine Chip-Zeile selbst neu auf; der Bereich steht als eigener Knopf davor
  const dock = () => { const c = ribbon.querySelector(".m-chips"); if (c && !chip.isConnected) { c.before(chip); ribbon.classList.add("has-chip"); } return !!c; };
  if (!dock() && document.documentElement.classList.contains("m")) { const o = new MutationObserver(() => { if (dock()) o.disconnect(); }); o.observe(ribbon, { childList: true }); }
}
