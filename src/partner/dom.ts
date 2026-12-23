/** kleine Bausteine für die Fenster der Lieferanten-Ansicht */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...kids); return e;
};
export const btn = (text: string, fn: () => void, cls = "", id = "") => { const b = h("button", { type: "button", text, class: cls, ...(id ? { id } : {}) }); b.addEventListener("click", fn); return b; };
export const groupsOf = (l: { group: string }[]): [string, number][] => { const m = new Map<string, number>(); for (const a of l) m.set(a.group, (m.get(a.group) ?? 0) + 1); return [...m]; };
