/**
 * Eigene Konfiguratoren, die ein Lieferant in Auftrag gegeben hat. Sie sind kein Programm, sondern eine Beschreibung (JSON): Felder, Formeln,
 * Liste, Hinweise und einfache Körper für die 3D-Ansicht. Sie liegt nur auf dem Server im Konto dieses Lieferanten und nie in diesem
 * Projekt; niemand sonst bekommt sie. Aufbau und Beispiel: tests/fixtures/eigener-konfigurator.json. Maße in mm.
 */
import type { Article } from "../partner/config";
import { de, type Line } from "./kern";

export type Val = number | string;
export type Feld = { id: string; name: string; gruppe?: string; /** nur zeigen, wenn die Formel stimmt */ wenn?: string } & ({ typ: "zahl"; einheit: string; min: number; max: number; schritt: number; start: number } | { typ: "wahl"; start: Val; werte: { w: Val; name: string; text?: string }[] });
export interface Koerper { form: "kasten" | "rohr"; /** Mitte; y ist oben */ x: string; y: string; z: string; b: string; h: string; t: string; /** #rrggbb, „marke“ oder „glas“ */ farbe?: string; /** Achse beim Rohr */ achse?: "x" | "y" | "z"; /** so oft, „i“ zählt ab 0 */ mal?: string; wenn?: string }
export interface Eigen { id: string; name: string; titel: string; sub: string; felder: Feld[]; rechnung: { id: string; f: string }[]; zeilen: { name: string; nr?: string; menge: string; einheit: string; wenn?: string }[]; hinweise: { text: string; wenn?: string }[]; koerper: Koerper[]; schild?: { x: string; y: string; z: string; b: string; h: string }; artikel: string[] }

// ---- Formeln: eigener kleiner Rechner, es wird nie Programmcode ausgeführt ----
type Env = Map<string, Val>; type Fn = (e: Env) => Val;
const FN: Record<string, (...a: number[]) => number> = { min: Math.min, max: Math.max, auf: Math.ceil, ab: Math.floor, rund: Math.round, betrag: Math.abs, wurzel: Math.sqrt, sin: (g) => Math.sin((g * Math.PI) / 180), cos: (g) => Math.cos((g * Math.PI) / 180) };
const LEVEL: string[][] = [["||"], ["&&"], ["==", "!=", "<=", ">=", "<", ">"], ["+", "-"], ["*", "/", "%"]], cache = new Map<string, Fn>();
const num = (v: Val): number => { const n = typeof v === "number" ? v : Number(v); if (!Number.isFinite(n)) throw new Error("keine Zahl"); return n; };
export function formula(src: string): Fn {
  const known = cache.get(src); if (known) return known;
  if (src.length > 500) throw new Error("Formel zu lang"); const tok = src.match(/\d+(?:\.\d+)?|"[^"]*"|[A-Za-z_][A-Za-z0-9_]*|\|\||&&|[=!<>]=|\S/g) ?? []; let p = 0, deep = 0;
  const eat = (t: string) => { if (tok[p++] !== t) throw new Error(`„${t}“ fehlt in „${src}“`); };
  const atom = (): Fn => {
    const t = tok[p++]; if (t === undefined) throw new Error(`Formel unvollständig: „${src}“`);
    if (/^\d/.test(t)) { const n = Number(t); return () => n; } if (t[0] === '"') { const s = t.slice(1, -1); if (t.length < 2) throw new Error("Anführungszeichen fehlt"); return () => s; }
    if (t === "(") { const f = cond(); eat(")"); return f; } if (t === "-") { const f = atom(); return (e) => -num(f(e)); } if (t === "!") { const f = atom(); return (e) => (f(e) ? 0 : 1); }
    if (!/^[A-Za-z_]/.test(t)) throw new Error(`Unerwartet: „${t}“ in „${src}“`);
    if (tok[p] === "(") { if (!Object.hasOwn(FN, t)) throw new Error(`Unbekannt: ${t}()`); p++; const a = [cond()]; while (tok[p] === ",") { p++; a.push(cond()); } eat(")"); return (e) => FN[t](...a.map((f) => num(f(e)))); }
    return (e) => { const v = e.get(t); if (v === undefined) throw new Error(`Unbekannt: ${t}`); return v; };
  };
  const level = (n: number): Fn => {
    if (n === LEVEL.length) return atom(); let a = level(n + 1);
    while (p < tok.length && LEVEL[n].includes(tok[p])) {
      const o = tok[p++], l = a, r = level(n + 1);
      a = o === "||" ? (e) => (l(e) || r(e) ? 1 : 0) : o === "&&" ? (e) => (l(e) && r(e) ? 1 : 0) : o === "==" ? (e) => (String(l(e)) === String(r(e)) ? 1 : 0) : o === "!=" ? (e) => (String(l(e)) !== String(r(e)) ? 1 : 0) : (e) => { const x = num(l(e)), y = num(r(e)); switch (o) { case "<": return x < y ? 1 : 0; case ">": return x > y ? 1 : 0; case "<=": return x <= y ? 1 : 0; case ">=": return x >= y ? 1 : 0; case "+": return x + y; case "-": return x - y; case "*": return x * y; case "%": return x % y; default: return num(x / y); } };
    }
    return a;
  };
  function cond(): Fn { if (++deep > 60) throw new Error("Formel zu verschachtelt"); const c = level(0); if (tok[p] !== "?") return c; p++; const a = cond(); eat(":"); const b = cond(); return (e) => (c(e) ? a(e) : b(e)); }
  const f = cond(); if (p < tok.length) throw new Error(`Unerwartet: „${tok[p]}“ in „${src}“`); if (cache.size > 2000) cache.clear(); cache.set(src, f); return f;
}
/** „Rohr {laenge} mm“ */
const fillText = (t: string, e: Env): string => t.replace(/\{([^{}]+)\}/g, (_m, f: string) => { const v = formula(f)(e); return typeof v === "number" ? de(v, 2) : v; }), fillNo = (t: string, e: Env): string => t.replace(/\{([^{}]+)\}/g, (_m, f: string) => String(formula(f)(e)));

export interface Shape { form: "kasten" | "rohr"; x: number; y: number; z: number; b: number; h: number; t: number; farbe: string; achse: "x" | "y" | "z" }
export interface Result { lines: Line[]; hints: string[]; facts: [string, string][]; shapes: Shape[]; sign: { x: number; y: number; z: number; b: number; h: number } | null; /** sichtbare Felder */ felder: Set<string> }
export const startOf = (d: Eigen): Record<string, Val> => Object.fromEntries(d.felder.map((f) => [f.id, f.start]));
/** Gemerkte Eingaben nur nehmen, wenn sie noch passen */
export function valuesFor(d: Eigen, old: Record<string, Val> = {}): Record<string, Val> { return Object.fromEntries(d.felder.map((f) => { const v = old[f.id]; return [f.id, f.typ === "zahl" ? (typeof v === "number" && v >= f.min && v <= f.max ? v : f.start) : f.werte.some((x) => x.w === v) ? v : f.start]; })); }
const MAX_SHAPES = 400;
export function solve(d: Eigen, v: Record<string, Val>, articles: Article[]): Result {
  const e: Env = new Map(Object.entries(v)), yes = (f?: string) => !f || !!formula(f)(e), n = (f: string) => num(formula(f)(e));
  for (const r of d.rechnung) e.set(r.id, formula(r.f)(e));
  const seen = d.felder.filter((f) => yes(f.wenn)), shapes: Shape[] = [];
  const lines = d.zeilen.flatMap((z, i): Line[] => {
    if (!yes(z.wenn)) return []; const menge = n(z.menge); if (menge <= 0) return [];
    const no = z.nr ? fillNo(z.nr, e) : "", a = no ? (articles.find((x) => x.no === no && x.show) ?? null) : null; return [{ key: `eigen-${d.id}-${i}`, text: fillText(z.name, e), need: `${de(menge, 2)} ${z.einheit}`, options: a ? [a] : [], article: a, packs: a ? Math.ceil(menge / a.per - 1e-6) : null }];
  });
  for (const k of d.koerper) {
    if (!yes(k.wenn)) continue; const times = k.mal ? Math.floor(n(k.mal)) : 1; if (shapes.length + times > MAX_SHAPES) throw new Error("Zu viele Körper in der 3D-Ansicht");
    for (let i = 0; i < times; i++) { e.set("i", i); const s = { form: k.form, x: n(k.x), y: n(k.y), z: n(k.z), b: n(k.b), h: n(k.h), t: n(k.t), farbe: k.farbe ?? "#c9ced2", achse: k.achse ?? "y" }; if (s.b > 0 && s.h > 0 && s.t > 0) shapes.push(s); } e.delete("i");
  }
  return { lines, shapes, felder: new Set(seen.map((f) => f.id)), hints: d.hinweise.filter((x) => yes(x.wenn)).map((x) => fillText(x.text, e)), facts: seen.map((f) => [f.name, f.typ === "zahl" ? `${de(v[f.id] as number, 2)} ${f.einheit}` : (f.werte.find((x) => x.w === v[f.id])?.name ?? String(v[f.id]))]), sign: d.schild ? { x: n(d.schild.x), y: n(d.schild.y), z: n(d.schild.z), b: n(d.schild.b), h: n(d.schild.h) } : null };
}
/** Datei prüfen, bevor sie einem Lieferanten zugeordnet wird: Aufbau und alle Formeln, auch an den Grenzen jedes Feldes. Leer = in Ordnung */
export function problems(x: unknown, articles: Article[] = []): string[] {
  const d = x as Eigen, out: string[] = [], text = (v: unknown, n: number) => typeof v === "string" && v.length > 0 && v.length <= n; if (!x || typeof x !== "object") return ["Das ist keine Konfigurator-Datei."];
  if (!/^[a-z0-9-]{2,30}$/.test(d.id ?? "")) out.push("„id“ fehlt oder hat falsche Zeichen (a bis z, 0 bis 9, Bindestrich)."); if (!text(d.name, 40) || !text(d.titel, 80) || !text(d.sub, 160)) out.push("Name, Titel oder Untertitel fehlt oder ist zu lang.");
  for (const k of ["felder", "rechnung", "zeilen", "hinweise", "koerper", "artikel"] as const) if (!Array.isArray(d[k])) return [...out, `„${k}“ fehlt.`]; if (!d.felder.length || !d.zeilen.length) return [...out, "Es braucht mindestens ein Feld und eine Zeile in der Liste."];
  const ids = [...d.felder.map((f) => f.id), ...d.rechnung.map((r) => r.id)]; if (new Set(ids).size < ids.length || ids.some((i) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(i) || i === "i" || Object.hasOwn(FN, i))) out.push("Ein Feld oder eine Rechnung hat einen doppelten oder ungültigen Namen.");
  for (const f of d.felder) if (f.typ === "zahl" ? !(f.min < f.max && f.start >= f.min && f.start <= f.max && f.schritt > 0) : f.typ !== "wahl" || !f.werte?.length || !f.werte.some((w) => w.w === f.start)) out.push(`Feld „${f.name}“: Startwert oder Grenzen passen nicht.`);
  if (out.length) return out;
  const start = startOf(d), sets = [start, ...d.felder.flatMap((f) => (f.typ === "zahl" ? [f.min, f.max] : f.werte.map((w) => w.w)).map((w) => ({ ...start, [f.id]: w }))), Object.fromEntries(d.felder.map((f) => [f.id, f.typ === "zahl" ? f.max : f.start])), Object.fromEntries(d.felder.map((f) => [f.id, f.typ === "zahl" ? f.min : f.start]))];
  for (const s of sets) try { solve(d, s, articles); } catch (e) { const m = (e as Error).message; if (!out.includes(m)) out.push(m); }
  return out.slice(0, 6);
}
/** Artikelnummern, auf die sich die Datei bezieht und die beim Lieferanten fehlen */
export const unknownNos = (d: Eigen, articles: Article[]): string[] => d.artikel.filter((n) => !articles.some((a) => a.no === n && a.show));
