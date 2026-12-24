/**
 * Rechenkern der Konfiguratoren (Regale, Scharniere, Streifenvorhang) für die Kunden eines Lieferanten.
 * Neutral: Es zählen nur Maße und die Artikel des Lieferanten. Hat er noch keine passenden, rechnet der Konfigurator mit gängigen
 * Maßen, und der Kunde schickt eine Anfrage ohne Artikelnummern. Alle Maße in mm.
 */
import type { Article } from "../partner/config";
import { rollsFor } from "../partner/match";

export type KonfId = "regale" | "scharniere" | "streifen";
/** Eine Zeile der Anfrage. packs = Verkaufseinheiten, null = der Lieferant klärt die Menge */
export interface Line { key: string; text: string; need: string; options: Article[]; article: Article | null; packs: number | null }
export const de = (n: number, digits = 1): string => n.toLocaleString("de-DE", { maximumFractionDigits: digits });
/** „1200 × 460 × 1800 mm“ → [1200, 460, 1800] */
export const dims = (size: string): number[] => (size.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));
const of = (l: Article[], use: string) => l.filter((a) => a.show && a.use === use), uniq = (l: number[]) => [...new Set(l)].sort((a, b) => a - b);
const pick = (o: Article[], choice: Record<string, string>, key: string): Article | null => o.find((a) => a.no === choice[key]) ?? (o.length === 1 ? o[0] : null);
const line = (key: string, text: string, need: string, options: Article[], choice: Record<string, string>, packs: (a: Article) => number | null): Line => { const article = pick(options, choice, key); return { key, text, need, options, article, packs: article ? packs(article) : null }; };

// ---- Regale ----
export type Wall = "h" | "l" | "r" | "m";
export interface Room { b: number; t: number; tuer: "links" | "mitte" | "rechts"; tb: number; wand: Record<Wall, boolean>; tief: number; hoch: number; boeden: number; mehr: number }
export const ROOM: Room = { b: 3000, t: 2400, tuer: "mitte", tb: 900, wand: { h: true, l: true, r: false, m: false }, tief: 500, hoch: 1800, boeden: 4, mehr: 0 };
export interface Unit { nr: number; w: Wall; x: number; y: number; bx: number; by: number; l: number }
export interface Plan { units: Unit[]; /** schmalster Gang, 0 = kein Gang zwischen Regalen */ gang: number; hints: string[]; /** laufende Meter Boden */ meter: number }
const LEN = [800, 1000, 1200, 1500], DEEP = [400, 500, 600], HIGH = [1800, 2000, 2200], AIR = 20, DOOR = 900, GAP = 5;
/** Was sich auswählen lässt: aus den Artikeln des Lieferanten, sonst gängige Maße */
export function rackSizes(all: Article[], tief = 0, hoch = 0): { own: boolean; tief: number[]; hoch: number[]; lang: number[] } {
  const l = of(all, "k-regal").map((a) => dims(a.size)).filter((d) => d.length >= 3 && d[0] >= 300);
  if (!l.length) return { own: false, tief: DEEP, hoch: HIGH, lang: LEN };
  const ts = uniq(l.map((d) => d[1])), t = ts.includes(tief) ? tief : ts[0], hs = uniq(l.filter((d) => d[1] === t).map((d) => d[2])), h = hs.includes(hoch) ? hoch : hs[0];
  return { own: true, tief: ts, hoch: hs, lang: uniq(l.filter((d) => d[1] === t && d[2] === h).map((d) => d[0])) };
}
/** Wenig Lücke und wenige Regale: Ein Regal mehr lohnt sich erst ab 15 cm mehr Länge. Lange zuerst */
export function fill(space: number, lens: number[]): number[] {
  const n = Math.floor(space); if (n <= 0 || !lens.length) return [];
  const cnt = new Int32Array(n + 1).fill(-1), from = new Int32Array(n + 1); cnt[0] = 0; let best = 0, score = n;
  for (let i = 1; i <= n; i++) { for (const l of lens) { const p = i - l - GAP; if (p >= 0 && cnt[p] >= 0 && (cnt[i] < 0 || cnt[p] + 1 < cnt[i])) { cnt[i] = cnt[p] + 1; from[i] = l; } } if (cnt[i] > 0 && n - i + 150 * cnt[i] <= score + (best ? 0 : 150)) { best = i; score = n - i + 150 * cnt[i]; } }
  const out: number[] = []; while (best > 0) { out.push(from[best]); best -= from[best] + GAP; } return out.sort((a, b) => b - a);
}
export function doorOf(r: Room): { x: number; b: number } { const free = Math.max(0, r.b - r.tb), side = Math.min(150, free / 2); return { x: r.tuer === "links" ? side : r.tuer === "rechts" ? free - side : free / 2, b: Math.min(r.tb, r.b) }; }
/** Blick von der Tür nach hinten: x von links nach rechts, y von der Rückwand zur Tür */
export function place(r: Room, lens: number[]): Plan {
  const units: Unit[] = [], hints: string[] = [], d = r.tief, door = doorOf(r), back = r.wand.h ? AIR + d : 0, on = r.wand;
  const row = (w: Wall, start: number, end: number, at: number) => {
    let p = start; const l = fill(end - start, lens);
    for (const x of l) { units.push({ nr: units.length + 1, w, l: x, ...(w === "h" ? { x: p, y: at, bx: x, by: d } : { x: at, y: p, bx: d, by: x }) }); p += x + GAP; }
    return l.length > 0;
  };
  const name = { h: "hinten", l: "links", r: "rechts", m: "in der Mitte" };
  if (on.h && !row("h", AIR, r.b - AIR, AIR)) hints.push("An der Wand hinten passt kein Regal.");
  for (const w of ["l", "r"] as const) {
    if (!on[w]) continue; const at = w === "l" ? AIR : r.b - AIR - d, near = w === "l" ? door.x < at + d + 60 : door.x + door.b > at - 60;
    if (!row(w, back + AIR, r.t - (near ? DOOR : AIR), at)) hints.push(`An der Wand ${name[w]} passt kein Regal.`); else if (near && !hints.some((h) => h.startsWith("Neben"))) hints.push("Neben der Tür bleiben 90 cm frei.");
  }
  const has = (w: Wall) => units.some((u) => u.w === w), left = has("l") ? AIR + d : 0, right = has("r") ? r.b - AIR - d : r.b; let gang = right - left;
  if (on.m) { const at = (left + right) / 2 - d / 2, way = at - left; if (way >= 700 && row("m", back + 800, r.t - DOOR, at)) gang = way; else hints.push("Für ein Regal in der Mitte ist zu wenig Platz."); }
  if (!has("l") && !has("r") && !has("m")) gang = 0;
  if (gang > 0 && gang < 800) hints.push(`Der Gang ist nur ${de(gang / 10, 0)} cm breit.`);
  return { units, gang, hints, meter: units.reduce((s, u) => s + u.l, 0) / 1000 };
}
export function rackLines(r: Room, p: Plan, all: Article[], choice: Record<string, string>): Line[] {
  const racks = of(all, "k-regal"), boards = of(all, "k-boden"), out: Line[] = [];
  for (const l of uniq(p.units.map((u) => u.l)).reverse()) {
    const n = p.units.filter((u) => u.l === l).length, same = (a: Article, m: number[]) => { const d = dims(a.size); return m.every((x, i) => d[i] === x); }, o = racks.filter((a) => same(a, [l, r.tief, r.hoch]));
    out.push(line(`regal-${l}`, `Regal ${l} × ${r.tief} × ${r.hoch} mm${o.length ? "" : `, ${r.boeden} Böden`}`, `${n} Stück`, o, choice, (a) => Math.ceil(n / a.per - 1e-6)));
    if (r.mehr && o.length) { const b = boards.filter((a) => same(a, [l, r.tief])); if (b.length) out.push(line(`boden-${l}`, `Zusätzlicher Boden ${l} × ${r.tief} mm`, `${n * r.mehr} Stück`, b, choice, (a) => Math.ceil((n * r.mehr) / a.per - 1e-6))); }
  }
  return out;
}
/** Lassen sich zusätzliche Böden bestellen? */
export const canAdd = (r: Room, all: Article[]): boolean => of(all, "k-boden").some((a) => dims(a.size)[1] === r.tief);

// ---- Scharniere ----
export type Leaf = "kuehl" | "holz" | "glas" | "stahl";
export interface Door { art: Leaf; b: number; h: number; d: number; kg: number; seite: "links" | "rechts" }
export const DOOR0: Door = { art: "kuehl", b: 900, h: 2000, d: 80, kg: 0, seite: "links" };
/** übliche Dicke und Gewicht je m² bei Dicke d in mm */
export const LEAF: Record<Leaf, { name: string; d: number; text: string; m2(d: number): number }> = {
  kuehl: { name: "Kühltür", d: 80, text: "Blech mit Schaumkern", m2: (d) => (2 * 0.6 * 7.85 + (d / 1000) * 40) * 1.15 }, holz: { name: "Holz", d: 40, text: "Vollspan oder Massivholz", m2: (d) => (d / 1000) * 620 },
  stahl: { name: "Stahl", d: 60, text: "zwei Bleche mit Dämmung", m2: (d) => (2 * 1.2 * 7.85 + (d / 1000) * 120) * 1.15 }, glas: { name: "Glas", d: 10, text: "Ganzglas ohne Rahmen", m2: (d) => d * 2.5 },
};
/** Gewicht, nötige Tragkraft je Paar mit Reserve (breite Türen ziehen stärker) und Anzahl */
export function doorLoad(t: Door): { kg: number; need: number; n: number } {
  const kg = t.kg || Math.max(1, Math.round((t.b / 1000) * (t.h / 1000) * LEAF[t.art].m2(t.d || LEAF[t.art].d))), need = Math.ceil((kg * 1.2 * Math.max(1, t.b / t.h / 0.5)) / 5) * 5;
  return { kg, need, n: t.h > 2200 || kg > 100 ? 3 : 2 };
}
/** Scharniere, die reichen, das kleinste zuerst. Die Größe im Konto ist die Tragkraft je Paar, z. B. „80 kg“ */
export const hinges = (all: Article[], need: number): { a: Article; kg: number }[] => of(all, "k-scharnier").map((a) => ({ a, kg: dims(a.size)[0] ?? 0 })).filter((x) => x.kg >= need).sort((x, y) => x.kg - y.kg);
export function hingeLines(t: Door, all: Article[], no: string): Line[] {
  const { need, n } = doorLoad(t), l = hinges(all, need), a = l.find((x) => x.a.no === no)?.a ?? l[0]?.a ?? null, each = (x: Article) => (/paar/i.test(x.pack) && x.per === 1 ? 2 : x.per);
  return [{ key: "scharnier", text: a ? "Scharnier für deine Tür" : `Scharnier, das als Paar mindestens ${need} kg trägt`, need: `${n} Stück`, options: l.map((x) => x.a), article: a, packs: a ? Math.ceil(n / each(a) - 1e-6) : null }];
}

// ---- Streifenvorhang ----
export interface Curtain { b: number; h: number; lage: "in" | "vor"; w: number; s: number; dicht: "wenig" | "normal" | "viel" }
export const CURTAIN: Curtain = { b: 1500, h: 2200, lage: "vor", w: 200, s: 2, dicht: "normal" };
export const OVER: Record<Curtain["dicht"], number> = { wenig: 0.25, normal: 0.35, viel: 0.5 };
export function stripSizes(all: Article[]): { own: boolean; list: [number, number][] } {
  const l = new Map(of(all, "k-streifen").map((a) => dims(a.size)).filter((d) => d.length >= 2 && d[0] >= 50 && d[1] <= 10).map((d) => [`${d[0]}x${d[1]}`, [d[0], d[1]] as [number, number]]));
  return l.size ? { own: true, list: [...l.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]) } : { own: false, list: [[200, 2], [300, 3], [400, 4]] };
}
/** Je höher die Öffnung, desto breiter und dicker die Streifen */
export function stripFor(h: number, list: [number, number][]): [number, number] { const w = h <= 2500 ? 200 : h <= 3500 ? 300 : 400; return list.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a)); }
export function curtain(c: Curtain): { n: number; lang: number; schiene: number; step: number; meter: number } {
  const schiene = c.b + (c.lage === "vor" ? 200 : 0), lang = c.lage === "vor" ? c.h + 50 : c.h - 20, step = c.w * (1 - OVER[c.dicht]), n = Math.max(1, Math.ceil((schiene - c.w) / step - 1e-6) + 1);
  return { n, lang, schiene, step: n > 1 ? (schiene - c.w) / (n - 1) : 0, meter: (n * lang) / 1000 };
}
export function curtainLines(c: Curtain, all: Article[], choice: Record<string, string>): Line[] {
  const v = curtain(c), s = of(all, "k-streifen").filter((a) => { const d = dims(a.size); return d[0] === c.w && d[1] === c.s; }), rail = of(all, "k-schiene");
  const rolls = (a: Article) => (a.per === 1 ? Math.ceil(v.meter - 1e-6) : a.per * 1000 < v.lang ? null : rollsFor(Array<number>(v.n).fill(v.lang), a.per * 1000).n);
  return [line("streifen", `Streifen ${c.w} × ${de(c.s)} mm`, `${v.n} × ${de(v.lang / 1000, 2)} m`, s, choice, rolls), line("schiene", "Schiene zum Aufhängen", `${de(v.schiene / 1000, 2)} m`, rail, choice, (a) => Math.ceil(v.schiene / 1000 / a.per - 1e-6))];
}
