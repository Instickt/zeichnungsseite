/** Artikelsuche beim Lieferanten: finden, dazu bestellen oder gleich damit zeichnen. */
import { brandImg } from "./brand";
import { modelKind, type Article, type Supplier } from "./config";
import { btn, groupsOf, h } from "./dom";
import { search } from "./match";
import { priceTag } from "./prices";

/** Artikel, mit denen man sofort im Plan weiterarbeiten kann */
const DRAW = ["pair", "cold", "drain", "pump"];
export interface FindEnv {
  supplier: Supplier;
  /** zusätzlich bestellte Anzahl */ extra(no: string): number; setExtra(a: Article, n: number): void;
  /** aus der Zeichnung heraus schon in der Liste, z. B. „2 × Ring 25 m“ */ planned(no: string): string;
  /** mit diesem Artikel zeichnen; fehlt = geht hier nicht */ draw?(a: Article): void;
}
const STEP = 40;
export function setupFind(env: FindEnv): { open(): void } {
  const all = env.supplier.articles.filter((a) => a.show), groups = groupsOf(all);
  let group = "", shown = STEP;
  const q = h("input", { type: "search", id: "px-q", placeholder: 'Name, Größe oder Nummer, z. B. Muffe 5/8"', "aria-label": "Artikel suchen", autocomplete: "off", enterkeyhint: "search" });
  const chips = h("div", { class: "px-groups", role: "group", "aria-label": "Artikelgruppen" }), list = h("div", { class: "px-found" }), count = h("p", { class: "px-note", role: "status" });
  const dlg = h("dialog", { class: "px-dlg", id: "px-find", "aria-label": `Artikel von ${env.supplier.name}` },
    h("div", { class: "px-head", "data-drag-handle": "" }, brandImg(), h("h2", { text: "Artikel" }), btn("×", () => dlg.close(), "", "px-find-close")),
    h("div", { class: "px-search" }, q, chips), h("div", { class: "px-body" }, count, list));
  document.body.append(dlg);
  function card(a: Article): HTMLElement {
    const pic = a.pic && env.supplier.pics?.[a.pic], n = env.extra(a.no), plan = env.planned(a.no), act = h("div", { class: "px-act" });
    const set = (v: number) => { env.setExtra(a, v); const fresh = card(a); el.replaceWith(fresh); fresh.querySelector<HTMLElement>(".px-act button:last-child")?.focus(); };
    if (env.draw && (DRAW.includes(a.use) || modelKind(a.use))) act.append(btn("Einzeichnen", () => { dlg.close(); env.draw!(a); }, "px-draw"));
    if (n) { const less = btn("−", () => set(n - 1)), plus = btn("+", () => set(n + 1)); less.setAttribute("aria-label", "Eins weniger"); plus.setAttribute("aria-label", "Eins mehr"); act.append(h("span", { class: "px-step" }, less, h("b", { text: String(n) }), plus)); }
    else act.append(btn("Dazubestellen", () => set(1), "px-add"));
    const el = h("article", { class: "px-art", "data-no": a.no }, h("span", { class: "px-pic" }, ...(pic ? [h("img", { src: pic, alt: "", loading: "lazy" })] : [])),
      h("div", {}, h("b", { text: a.name }), h("small", { text: `${a.no} · ${a.pack}` }), ...(priceTag(a) ? [h("small", { class: "px-price", text: priceTag(a) })] : []), ...(plan ? [h("small", { class: "px-plan", text: `Aus deinem Plan schon in der Liste: ${plan}` })] : [])), act);
    return el;
  }
  function draw(): void {
    const hits = search(all, q.value, group);
    chips.replaceChildren(...[["", all.length] as [string, number], ...groups].map(([g, n]) => { const b = btn(`${g || "Alle"} (${n})`, () => { group = g; shown = STEP; draw(); dlg.querySelector(".px-body")!.scrollTop = 0; }, g === group ? "on" : ""); b.setAttribute("aria-pressed", String(g === group)); return b; }));
    count.textContent = hits.length ? `${hits.length} Artikel` : "Nichts gefunden. Versuch es mit weniger Wörtern oder einer anderen Gruppe.";
    list.replaceChildren(...hits.slice(0, shown).map(card), ...(hits.length > shown ? [btn(`Weitere zeigen (${hits.length - shown})`, () => { shown += STEP * 2; draw(); }, "px-more")] : []));
  }
  q.addEventListener("input", () => { shown = STEP; if (q.value.trim() && !search(all, q.value, group).length) group = ""; draw(); });
  return { open: () => { draw(); if (!dlg.open) dlg.showModal(); if (document.documentElement.classList.contains("m")) (document.activeElement as HTMLElement | null)?.blur(); } };
}
