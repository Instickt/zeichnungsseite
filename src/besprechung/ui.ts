/** kleine Bausteine der Besprechungs-Oberfläche */
import { icon } from "../icons";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
type Kid = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "text") e.textContent = String(v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids) if (k) e.append(k);
  return e;
}
export function btn(label: string, cls = "", ic?: string, title?: string): HTMLButtonElement {
  const b = h("button", { type: "button", class: cls, title });
  if (ic) b.append(icon(ic, 20));
  b.append(h("span", { text: label }));
  return b;
}
let heard: (text: string) => void = () => {};
/** Hinweise auch an die Startseite geben, wenn von dort gesteuert wird */
export const onToast = (fn: (text: string) => void): void => { heard = fn; };
export function toast(text: string): void {
  heard(text);
  const t = $("meet-toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout((t as unknown as { _t: number })._t);
  (t as unknown as { _t: number })._t = window.setTimeout(() => { t.hidden = true; }, 3200);
}
export async function copy(text: string, ok = "Link kopiert."): Promise<void> {
  try { await navigator.clipboard.writeText(text); toast(ok); } catch { prompt("Zum Kopieren:", text); }
}
/** Schalter (Checkbox im Stil eines Kippschalters) */
export function sw(label: string, on: boolean, onChange: (v: boolean) => void, iconName?: string, disabled = false): HTMLLabelElement {
  const input = h("input", { type: "checkbox", class: "mt-sw-in", checked: on, disabled });
  input.addEventListener("change", () => onChange(input.checked));
  return h("label", { class: "mt-sw" }, h("span", { class: "mt-sw-l" }, iconName ? icon(iconName, 18) : null, label), input, h("i", { class: "mt-sw-k", "aria-hidden": "true" }));
}
