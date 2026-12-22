/** Kleine Bausteine für die Fenster des Klimabereichs. */
type Attrs = Record<string, string>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...children.filter((c): c is Node | string => c !== null));
  return e;
}
export function svg(markup: string, cls = ""): HTMLElement { const d = h("div", { class: cls }); d.innerHTML = markup; return d; }
export const de = (n: number, digits = 2): string => n.toLocaleString("de-DE", { maximumFractionDigits: digits, useGrouping: false });
/** leer = null, ungültig = undefined */
export function readNum(t: string): number | null | undefined {
  const s = t.trim().replace(/\s/g, "").replace(/−/g, "-").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
export const dateDe = (iso: string): string => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${m[3]}.${m[2]}.${m[1]}` : "offen"; };

export function field(id: string, label: string, value: string, set: (v: string) => void, o: { hold?: string; unit?: string; type?: string; area?: boolean } = {}): HTMLElement {
  const i = o.area ? h("textarea", { id, rows: "2", placeholder: o.hold ?? "offen" }) : h("input", { id, type: o.type ?? "text", autocomplete: "off", placeholder: o.hold ?? "offen" });
  i.value = value; i.dataset.was = value;
  i.addEventListener("change", () => set(i.value.trim()));
  return h("label", { class: "kp-field", for: id }, h("span", { text: label }), i);
}
export function numField(id: string, label: string, unit: string, value: number | null, set: (v: number | null) => void, range: [number, number] = [0, 100_000]): HTMLElement {
  const i = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "offen" }), err = h("small", { class: "kp-err", role: "alert" });
  i.value = value === null ? "" : de(value, 4); i.dataset.was = i.value;
  i.addEventListener("change", () => {
    const n = readNum(i.value), bad = n === undefined || (n !== null && (n < range[0] || n > range[1]));
    err.textContent = bad ? `Bitte eine Zahl zwischen ${de(range[0])} und ${de(range[1])} eintragen.` : "";
    if (!bad) set(n as number | null);
  });
  return h("label", { class: "kp-field", for: id }, h("span", { text: label }), h("span", { class: "kp-num" }, i, h("em", { text: unit })), err);
}
export function chips<T extends string>(id: string, label: string, cur: T | "", list: [T, string][], set: (v: T) => void): HTMLElement {
  return h("div", { class: "kp-chips", role: "group", "aria-label": label }, h("span", { class: "kp-label", text: label }), h("div", {}, ...list.map(([v, t]) => {
    const b = h("button", { type: "button", id: `${id}-${v}`, class: `kp-chip kp-${v}`, "aria-pressed": String(cur === v), text: t });
    b.addEventListener("click", () => set(v));
    return b;
  })));
}
export function sources(list: { text: string; name: string; url: string }[]): HTMLElement {
  return h("details", { class: "kp-src" }, h("summary", { text: "Woher kommen die Werte?" }), h("ul", {}, ...list.map((s) => h("li", {}, `${s.text}: `, h("a", { href: s.url, target: "_blank", rel: "noopener", text: s.name })))));
}
/** Neu zeichnen, ohne dass Fokus oder gerade getippter Text verloren gehen */
export function keepFocus(root: HTMLElement, draw: () => void): void {
  const a = document.activeElement as HTMLInputElement | null, id = a && root.contains(a) ? a.id : "", typed = a && id && "value" in a && a.dataset.was !== undefined && a.value !== a.dataset.was ? a.value : null;
  draw();
  const n = id ? (document.getElementById(id) as HTMLInputElement | null) : null;
  if (!n) return;
  if (typed !== null && "value" in n) n.value = typed;
  n.focus({ preventScroll: true });
}
