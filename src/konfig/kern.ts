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

// ---- Streifenvorhang und Pendeltor ----
/** fest montiert, seitlich schieben, mit Scheren falten, Pendeltor */
export type Art = "fest" | "schiebe" | "falt" | "tor";
export const ARTEN: { id: Art; name: string; text: string }[] = [
  { id: "fest", name: "Fest", text: "zum Durchgehen" }, { id: "schiebe", name: "Schieben", text: "auf Schienen zur Seite" }, { id: "falt", name: "Falten", text: "klappt schmal zusammen" }, { id: "tor", name: "Pendeltor", text: "schwingt in beide Richtungen" },
];
/** auf: wohin er sich öffnet; gleise: nur beim Schieben; fluegel und blatt (mm): nur beim Pendeltor; kalt: PVC für Minusgrade */
export interface Curtain { b: number; h: number; lage: "in" | "vor"; w: number; s: number; dicht: "wenig" | "normal" | "viel"; art: Art; auf: "links" | "rechts" | "beide"; gleise: number; antrieb: "hand" | "motor"; fluegel: 1 | 2; blatt: number; kalt: boolean }
export const CURTAIN: Curtain = { b: 1500, h: 2200, lage: "vor", w: 200, s: 2, dicht: "normal", art: "fest", auf: "links", gleise: 1, antrieb: "hand", fluegel: 2, blatt: 7, kalt: false };
export const OVER: Record<Curtain["dicht"], number> = { wenig: 0.25, normal: 0.35, viel: 0.5 };
/** So viel steht ein Vorhang vor der Öffnung je Seite über; gefaltet braucht ein Streifen rund 5 cm, neben der Öffnung bleiben 30 cm Reserve */
const SIDE = 100, FOLD = 50, FOLD_SIDE = 300;
export function stripSizes(all: Article[]): { own: boolean; list: [number, number][] } {
  const l = new Map(of(all, "k-streifen").map((a) => dims(a.size)).filter((d) => d.length >= 2 && d[0] >= 50 && d[1] <= 10).map((d) => [`${d[0]}x${d[1]}`, [d[0], d[1]] as [number, number]]));
  return l.size ? { own: true, list: [...l.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]) } : { own: false, list: [[200, 2], [300, 3], [400, 4]] };
}
/** Zum Falten braucht es breite Streifen, schmale verlieren dabei die Überlappung. Hat der Lieferant keine, gibt es die üblichen Größen auf Anfrage */
export const foldSizes = (list: [number, number][]): [number, number][] => [300, 200].map((w) => list.filter((x) => x[0] >= w)).find((l) => l.length) ?? [[300, 3], [400, 4]];
/** Je höher die Öffnung, desto breiter und dicker die Streifen */
export function stripFor(h: number, list: [number, number][]): [number, number] { const w = h <= 2500 ? 200 : h <= 3500 ? 300 : 400; return list.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a)); }
/** Ein Streifen: Mitte in mm von der Mitte der Öffnung, geschlossen (zu) und offen (auf); gleis zählt von der Wand weg */
export interface Strip { zu: number; auf: number; gleis: number }
export interface Hung { n: number; lang: number; /** Länge je Gleis */ schiene: number; step: number; meter: number; /** alle Gleise zusammen */ gleise: number; /** Schiene von/bis, von der Mitte der Öffnung */ von: number; bis: number; /** freie Breite, wenn er offen ist */ frei: number; /** nötige Wandfläche neben der Öffnung */ platz: { links: number; rechts: number }; strips: Strip[] }
/** Unter dem Sturz kann ein Vorhang mit einem Gleis nirgends hin */
export const tracks = (c: Curtain): number => (c.art !== "schiebe" ? 1 : Math.max(c.lage === "in" ? 2 : 1, Math.min(3, c.gleise)));
export function curtain(c: Curtain): Hung {
  const vor = c.lage === "vor", lang = vor ? c.h + 50 : c.h - 20, half = c.b / 2, max = c.w * (1 - OVER[c.dicht]), count = (width: number, step = max) => Math.max(1, Math.ceil((width - c.w) / step - 1e-6) + 1);
  const L = c.auf !== "rechts", R = c.auf !== "links", out = (strips: Strip[], von: number, bis: number, step: number, g: number, frei: number, links: number, rechts: number): Hung => ({ n: strips.length, lang, schiene: bis - von, step, meter: (strips.length * lang) / 1000, gleise: g, von, bis, frei: Math.max(0, frei), platz: { links, rechts }, strips });
  if (c.art === "schiebe") {
    const g = tracks(c), sides = L && R ? 2 : 1, k = g * sides, full = c.b + (vor ? 2 * SIDE : 0), P = Math.max(c.w, (full + (k - 1) * (c.w - max)) / k), gap = k > 1 ? (full - P) / (k - 1) : 0, m = count(P), step = m > 1 ? (P - c.w) / (m - 1) : 0, strips: Strip[] = [];
    for (let j = 0; j < k; j++) { const left = L && (!R || j < g), zu = -full / 2 + j * gap, auf = left ? -half - (vor ? P : 0) : half - (vor ? 0 : P); for (let i = 0; i < m; i++) strips.push({ zu: zu + c.w / 2 + i * step, auf: auf + c.w / 2 + i * step, gleis: left ? j % g : g - 1 - (j % g) }); }
    return out(strips, L && vor ? -half - P : -full / 2, R && vor ? half + P : full / 2, step, g, vor ? c.b : c.b - sides * P, vor ? (L ? P : SIDE) : 0, vor ? (R ? P : SIDE) : 0);
  }
  if (c.art === "falt") {
    // Der Stapel braucht Platz, und dort hängen geschlossen auch Streifen: so oft rechnen, bis es aufgeht
    const need = (n: number) => { const l = L ? (R ? Math.ceil(n / 2) : n) : 0, r = n - l; return { l: l * FOLD, r: r * FOLD, nl: l }; }, side = (st: number) => (st ? st + FOLD_SIDE : SIDE), most = Math.max(90, max); let n = count(c.b, most), full = c.b;
    for (let i = 0; i < 60; i++) { const s = need(n); full = c.b + (vor ? side(s.l) + side(s.r) : 0); const next = count(full, most); if (next <= n) break; n = next; }
    const s = need(n), von = vor ? -half - side(s.l) : -half, bis = von + full, step = n > 1 ? (full - c.w) / (n - 1) : 0;
    return out(Array.from({ length: n }, (_x, i) => ({ zu: von + c.w / 2 + i * step, auf: i < s.nl ? von + FOLD * (i + 0.5) : bis - FOLD * (n - i - 0.5), gleis: 0 })), von, bis, step, 1, vor ? c.b : c.b - s.l - s.r, vor ? side(s.l) : 0, vor ? side(s.r) : 0);
  }
  const full = c.b + (vor ? 2 * SIDE : 0), n = count(full), step = n > 1 ? (full - c.w) / (n - 1) : 0;
  return out(Array.from({ length: n }, (_x, i) => { const x = -full / 2 + c.w / 2 + i * step; return { zu: x, auf: x, gleis: 0 }; }), -full / 2, full / 2, step, 1, c.b, vor ? SIDE : 0, vor ? SIDE : 0);
}
/** Für Minusgrade nur Artikel, bei denen es in der Bezeichnung steht */
const cold = (a: Article): boolean => /polar|minus|tiefk|kälte|frost|[-–−] ?[2-6]\d ?°/i.test(a.name);
/** Steht in der Bezeichnung eine andere Zahl an Flügeln oder eine andere Dicke, passt das Tor nicht */
const gate = (a: Article, c: Curtain): boolean => {
  const n = /(?:\b1|ein)[- ]?fl(?:ü|ue)gel/i.test(a.name) ? 1 : /(?:\b2|zwei|doppel)[- ]?fl(?:ü|ue)gel/i.test(a.name) ? 2 : 0, d = [...a.name.matchAll(/(?<![\d.,]|[x×] ?)(\d{1,2}) ?mm/gi)].map((m) => +m[1]);
  return (!n || n === c.fluegel) && (!d.length || d.includes(c.blatt));
};
export function curtainLines(c: Curtain, all: Article[], choice: Record<string, string>): Line[] {
  const frost = c.kalt ? ", für Minusgrade" : "", fits = (use: string) => of(all, use).filter((a) => !c.kalt || cold(a));
  if (c.art === "tor") { const o = fits("k-tor").filter((a) => gate(a, c)).map((a) => ({ a, d: dims(a.size) })).filter(({ d }) => d[0] >= c.b && d[1] >= c.h).sort((x, y) => x.d[0] * x.d[1] - y.d[0] * y.d[1]); const least = o[0]?.d.join(); return [line("tor", `Pendeltor, ${c.fluegel === 1 ? "ein Flügel" : "zwei Flügel"}, PVC ${c.blatt} mm${frost}`, "1 Stück", o.filter((x) => x.d.join() === least).map((x) => x.a), choice, (a) => Math.ceil(1 / a.per - 1e-6))]; }
  const v = curtain(c), s = fits("k-streifen").filter((a) => { const d = dims(a.size); return d[0] === c.w && d[1] === c.s; }), track = (v.schiene * v.gleise) / 1000, by = (a: Article) => Math.ceil(track / a.per - 1e-6), m = `${de(track, 2)} m`;
  const rolls = (a: Article) => (a.per === 1 ? Math.ceil(v.meter - 1e-6) : a.per * 1000 < v.lang ? null : rollsFor(Array<number>(v.n).fill(v.lang), a.per * 1000).n), rail = c.art === "fest" ? line("schiene", "Schiene zum Aufhängen", m, of(all, "k-schiene"), choice, by) : c.art === "falt" ? line("falt", "Faltschiene mit Scheren", m, of(all, "k-falt"), choice, by) : line("lauf", `Laufschiene${v.gleise > 1 ? `, ${v.gleise} Gleise zu je ${de(v.schiene / 1000, 2)} m` : ""}`, m, of(all, "k-lauf"), choice, by);
  return [line("streifen", `Streifen ${c.w} × ${de(c.s)} mm${frost}`, `${v.n} × ${de(v.lang / 1000, 2)} m`, s, choice, rolls), rail, ...(c.art === "schiebe" ? [line("wagen", "Laufwagen und Halter für die Streifen", "passend dazu", [], choice, () => null)] : []), ...(c.art !== "fest" && c.antrieb === "motor" ? [line("motor", "Elektroantrieb", "1 Satz", [], choice, () => null)] : [])];
}
/** Kurz gesagt, was herauskommt, und die Angaben für die Anfrage */
export function curtainText(c: Curtain): { hints: string[]; facts: [string, string][] } {
  const cm = (n: number) => `${de(n / 10, 0)}\u00a0cm`, size: [string, string] = ["Öffnung", `${de(c.b / 10)} × ${de(c.h / 10)} cm`], frost: [string, string][] = c.kalt ? [["PVC", "für Minusgrade"]] : [];
  if (c.art === "tor") return { hints: [`${c.fluegel === 1 ? "Ein Flügel" : "Zwei Flügel"}, ${c.fluegel === 1 ? "" : "je "}rund ${cm(c.b / c.fluegel)} breit.`, "Es schwingt in beide Richtungen und braucht auf beiden Seiten so viel Platz.", ...(c.b / c.fluegel > 2000 || c.h > 4000 ? ["Das ist sehr groß. Ob es so geht, wird bei der Anfrage geprüft."] : [])], facts: [size, ["Ausführung", `Pendeltor, ${c.fluegel === 1 ? "ein Flügel" : "zwei Flügel"}`], ["PVC", `${c.blatt} mm${c.kalt ? ", für Minusgrade" : ""}`]] };
  const k = curtain(c), base: [string, string][] = [size, ["Montage", c.lage === "vor" ? "vor der Öffnung" : "in der Öffnung"], ["Streifen", `${k.n} × ${de(k.lang / 1000, 2)} m, ${c.w} × ${de(c.s)} mm`], ["Überlappung", `${c.dicht}, rund ${Math.round(c.w * OVER[c.dicht])} mm`]], count = `${k.n} Streifen mit je ${de(k.lang / 1000, 2)} m, zusammen ${de(k.meter)} m.`;
  if (c.art === "fest") return { hints: [count, ...(c.lage === "vor" ? ["Die Schiene steht links und rechts 10 cm über."] : [])], facts: [...base, ...frost] };
  const to = { links: "nach links", rechts: "nach rechts", beide: "zu beiden Seiten" }[c.auf], { links, rechts } = k.platz;
  return { hints: [count, `Offen bleiben ${c.art === "falt" && c.lage === "in" ? "rund " : ""}${cm(k.frei)} frei.`, ...(c.lage === "vor" ? [links === rechts ? `Neben der Öffnung braucht er auf jeder Seite ${cm(links)} freie Wand.` : `Neben der Öffnung braucht er links ${cm(links)} und rechts ${cm(rechts)} freie Wand.`] : [])],
    facts: [...base, ["Ausführung", c.art === "falt" ? "zum Falten" : `zum Schieben, ${k.gleise} ${k.gleise === 1 ? "Gleis" : "Gleise"}`], ["Öffnet", `${to}, ${c.antrieb === "motor" ? "elektrisch" : "von Hand"}`], ["Frei", `rund ${cm(k.frei)}`], ...(c.lage === "vor" ? [["Wand daneben", `links ${cm(links)}, rechts ${cm(rechts)}`] as [string, string]] : []), ...frost] };
}
