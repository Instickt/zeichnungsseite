/** Bausteine für das Fenster „Heizung“ */
export type Kid = Node | string | null | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids.filter((x): x is Node | string => !!x)); return e;
}
export const svg = (inner: string, box = "0 0 48 48", cls = "") => { const s = h("span", { class: `hz-svg ${cls}`, "aria-hidden": "true" }); s.innerHTML = `<svg viewBox="${box}">${inner}</svg>`; return s; };
export const btn = (text: string, fn: () => void, cls = "", id = "") => { const b = h("button", { type: "button", class: `hz-b ${cls}`, text }); if (id) b.id = id; b.addEventListener("click", fn); return b; };
export const m1 = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const m2 = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const whole = (mm: number) => Math.ceil(mm / 1000 - 1e-6).toLocaleString("de-DE");
/** „3,45“ → mm; leer oder unbrauchbar = null */
export const parse = (t: string): number | null => { const v = Number(t.trim().replace(",", ".")); return t.trim() && Number.isFinite(v) && v >= 0 ? v * 1000 : null; };

/** kleiner Heizkörper: Zeichen für den Bereich Heizung */
export const RADIATOR = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 20v20M39 20v20"/><rect x="11" y="18" width="6.5" height="22" rx="3"/><rect x="20.7" y="18" width="6.5" height="22" rx="3"/><rect x="30.5" y="18" width="6.5" height="22" rx="3"/><path d="M15 12c-3-3 3-4 0-7M24 12c-3-3 3-4 0-7M33 12c-3-3 3-4 0-7" stroke="#ff9d4d"/></g>';
export const COIL = '<g fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 42V8h32v32H16V16h16v16h-8" stroke="#e5534b"/><path d="M3.5 42V3.5h41v41H21" stroke="#4b94ea" opacity=".9"/></g>';
export const PUMP = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="40" height="27" rx="4"/><circle cx="19" cy="23.5" r="9"/><path d="M19 23.5l0-7M19 23.5l6 3.6M19 23.5l-6 3.6M34 17h5M34 23h5M34 29h5M10 37v4M38 37v4"/></g>';
