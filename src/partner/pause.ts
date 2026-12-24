/** Der Vertrag des Lieferanten ruht: Sein Kunde bekommt eine freundliche Seite mit Kontakt und kommt noch an seinen Plan. */
import { btn, h } from "./dom";
import { isLight } from "./logo";

export interface Pause { name: string; short: string; color: string; logo: string; email: string; phone: string }
/** Der zuletzt gezeichnete Plan dieses Kunden, wie ihn die automatische Sicherung abgelegt hat (plan/storage.ts) */
function lastPlan(code: string): Promise<string | null> {
  return new Promise((done) => {
    try {
      const q = indexedDB.open(`planung-${code}`, 1); q.onupgradeneeded = () => q.result.createObjectStore("autosave"); q.onerror = () => done(null);
      q.onsuccess = () => { const g = q.result.transaction("autosave").objectStore("autosave").get("current"), end = (v: string | null) => { q.result.close(); done(v); }; g.onsuccess = () => end(typeof g.result === "string" ? g.result : null); g.onerror = () => end(null); };
    } catch { done(null); }
  });
}
const drawn = (text: string): boolean => { try { const p = (JSON.parse(text) as { project: { pages: { elements?: unknown[]; background?: unknown }[] } }).project; return p.pages.some((g) => g.elements?.length || g.background); } catch { return false; } };
export async function pausePage(note: HTMLElement, code: string, p: Pause): Promise<void> {
  const name = p.short || p.name, plan = await lastPlan(code), has = !!plan && drawn(plan);
  document.title = `${name} Leitungsplaner`; note.classList.add("pause"); note.style.setProperty("--px", p.color); note.classList.toggle("light", isLight(p.color));
  const save = btn("Plan als Datei sichern", () => { const u = URL.createObjectURL(new Blob([plan!], { type: "application/json" })); h("a", { href: u, download: "Mein-Plan.planung.json" }).click(); setTimeout(() => URL.revokeObjectURL(u), 60_000); });
  note.replaceChildren(p.logo ? h("img", { src: p.logo, alt: p.name }) : h("b", { class: "wort", text: name }), h("h1", { text: "Dein Leitungsplaner macht gerade Pause" }), h("p", { text: `Bitte melde dich bei ${p.name}. Dort erfährst du, wie es weitergeht.` }),
    h("div", { class: "weg" }, ...(p.phone ? [h("a", { href: `tel:${p.phone.replace(/[^\d+]/g, "")}`, text: p.phone })] : []), ...(p.email ? [h("a", { href: `mailto:${encodeURIComponent(p.email).replace("%40", "@")}`, text: p.email })] : [])),
    ...(has ? [h("p", { text: "Dein letzter Plan ist noch auf diesem Gerät gespeichert. Du kannst ihn dir als Datei sichern und später im Planer wieder öffnen." }), save] : []),
    btn("Noch einmal versuchen", () => location.reload(), "leise"));
}
