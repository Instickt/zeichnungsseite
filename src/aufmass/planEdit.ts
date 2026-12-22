/** Im Leitungsplan: Maße eines Kamera-Aufmaßes berichtigen. Nummern im Plan zeigen, welche Strecke gemeint ist. */
import { legList, ratios, refit, setLength, totalLength, type Survey } from "./survey";
import { fmt, parseM } from "./text";

export interface PlanEditHost {
  /** Aufmaß des gerade gezeigten Blatts, null = keins mehr */
  survey(): Survey | null;
  /** Änderung als ein Rückgängig-Schritt */
  apply(label: string, fn: (s: Survey) => void): void;
  closed(): void;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function openPlanEdit(host: PlanEditHost): { refresh(): void; close(): void } {
  const box = el("section", "pl-survey-edit"); box.id = "pl-survey-edit"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Maße anpassen");
  const head = el("header"), x = el("button", "", "✕"); x.type = "button"; x.setAttribute("aria-label", "Schließen"); x.id = "pl-survey-close"; head.append(el("h3", "", "Maße anpassen"), x);
  const info = el("p"), fitRow = el("label", "pl-survey-fit"), fit = el("input"), list = el("div", "pl-survey-list"); info.id = "pl-survey-info"; info.setAttribute("role", "status");
  fit.type = "checkbox"; fit.id = "pl-survey-fit"; fitRow.append(fit, "Andere Kameramaße im Verhältnis mitrechnen");
  box.append(head, info, fitRow, list); document.body.append(box);
  const close = () => { box.remove(); host.closed(); };
  x.addEventListener("click", close);
  fit.addEventListener("change", () => host.apply("Kameramaße im Verhältnis", (s) => { s.fit = fit.checked; refit(s); }));
  function refresh(): void {
    const s = host.survey(); if (!s) { close(); return; }
    const k = ratios(s), pct = (v: number) => `${v >= 1 ? "+" : "−"}${Math.abs(Math.round((v - 1) * 100))} %`;
    info.textContent = `Gesamt ≈ ${fmt(totalLength(s))}. ${s.fit && k.count ? `Andere Strecken angepasst: waagrecht ${pct(k.flat)}, senkrecht ${pct(k.up)}.` : "Echtes Maß eintippen. Alles dahinter rückt mit."}`;
    fit.checked = !!s.fit;
    const keep = (document.activeElement as HTMLElement | null)?.id;
    list.replaceChildren(...legList(s).map((l) => {
      const row = el("label"), i = el("input"), n = el("b", "", String(l.n)), text = fmt(l.mm).replace(" m", "");
      i.type = "text"; i.inputMode = "decimal"; i.autocomplete = "off"; i.value = text; i.id = `pl-leg-${l.n}`;
      i.addEventListener("change", () => { const mm = parseM(i.value); if (!mm) { i.value = text; return; } host.apply(`Strecke ${l.n} berichtigen`, (q) => setLength(q, l.run, l.i, mm)); });
      row.append(n, el("span", "", `${l.name}${l.typed ? " ✓" : ""}`), i, "m"); return row;
    }));
    if (keep) document.getElementById(keep)?.focus();
  }
  refresh();
  return { refresh, close };
}
