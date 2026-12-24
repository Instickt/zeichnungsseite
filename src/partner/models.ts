/** Geräte des Lieferanten im Plan: mit Bild auswählen, setzen, und das Modell steht mit richtigen Maßen im Plan und in der Bestellung. */
import type { Device } from "../plan/model";
import { DEVICE_KIND } from "../plan/elements";
import { footprint, MODEL_KINDS, modelKind, modelUse, partner, type Article } from "./config";
import { h } from "./dom";
import { search } from "./match";
import { priceTag } from "./prices";

export const modelsOf = (kind: Device["kind"]): Article[] => (partner()?.supplier.articles ?? []).filter((a) => a.show && a.use === modelUse(kind));
/** Modell auf ein Gerät übernehmen; fehlen die Maße in der Liste, bleiben sie offen */
export function useModel(d: Device, a: Article): void {
  const f = footprint(a.size); d.item = { no: a.no, name: a.name }; d.model = a.name; d.width = f?.width ?? null; d.depth = f?.depth ?? null;
}
const MANY = 12;
/** Kacheln oben in der Geräteauswahl; null = der Lieferant führt keine Geräte */
export function modelTiles(pick: (a: Article) => void): HTMLElement | null {
  const s = partner()?.supplier, all = MODEL_KINDS.flatMap((k) => modelsOf(k)); if (!s || !all.length) return null;
  const grid = h("div", { class: "px-models" }), q = h("input", { type: "search", id: "px-model-q", placeholder: "Modell suchen", "aria-label": "Modell suchen", autocomplete: "off" });
  const draw = () => {
    const hits = q.value.trim() ? search(all, q.value) : all;
    grid.replaceChildren(...(hits.length ? hits.map((a) => {
      const kind = modelKind(a.use)!, b = h("button", { type: "button", class: "px-model", "data-no": a.no }, h("img", { src: (a.pic && s.pics?.[a.pic]) || `./geraete/${kind}.webp`, alt: "", loading: "lazy" }), h("b", { text: a.name }), h("small", { text: [DEVICE_KIND[kind].label.replace(/ \(.*\)/, ""), footprint(a.size) ? a.size : ""].filter(Boolean).join(" · ") }), ...(priceTag(a) ? [h("small", { class: "px-price", text: priceTag(a) })] : []));
      b.addEventListener("click", () => pick(a)); return b;
    }) : [h("p", { text: "Nichts gefunden." })]));
  };
  q.addEventListener("input", draw); draw();
  return h("div", { class: "px-models-box" }, h("p", { class: "px-models-head", text: `Geräte von ${s.short || s.name}` }), ...(all.length > MANY ? [q] : []), grid);
}
