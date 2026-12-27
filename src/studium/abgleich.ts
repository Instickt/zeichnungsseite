/**
 * Dieselbe Arbeit auf PC und Handy: Änderungen von zwei Geräten zusammenführen. Reine Funktionen, geholt und geschickt wird in konto.ts.
 * Verglichen wird immer dreifach (gemeinsamer Ausgangsstand, hier, dort). Haben beide denselben Absatz geändert, bleiben beide Fassungen stehen.
 */
import { neueArbeit, pruefeDatei, type Arbeit, type Unterlage } from "./modell";
import { kuerzelFuer } from "./zitate";

/** Platzhalter für Bilder, sie reisen getrennt und nur einmal */
const PLATZ = "data:image/png;base64,AA";
/** Was auf jedem Gerät anders sein darf: Links samt Schlüssel bleiben dort, wo sie erstellt wurden */
const eigen = { freigaben: [], at: 0, gesichert: 0, zuletzt: "" };
/** Interviews und anderes Material bleiben auf dem Gerät, bis man bestätigt, dass man niemanden darin erkennt. */
export const bleibtHier = (u: Unterlage): boolean => u.art === "Material" && !u.anonym;
/** Die Arbeit ohne große Teile, immer in derselben Schreibweise (zum Vergleichen und Verschicken) */
export const duenn = (a: Arbeit): string => JSON.stringify(pruefeDatei({ ...a, ...eigen, bilder: a.bilder.map((b) => ({ ...b, data: PLATZ })), unterlagen: a.unterlagen.filter((u) => !bleibtHier(u)).map((u) => ({ ...u, text: "" })) }));
/** Große Teile: Bilder und der gelesene Text von Unterlagen. Beides ändert sich nie, es kommt nur dazu oder fällt weg. */
export const teile = (a: Arbeit): Map<string, string> => new Map([...a.bilder.map((b): [string, string] => [`b-${b.id}`, b.data]), ...a.unterlagen.filter((u) => u.text && !bleibtHier(u)).map((u): [string, string] => [`u-${u.id}`, u.text])]);
/** Aus dem Konto geholtes prüfen; null = damit kann diese Fassung der App nichts anfangen */
export const lies = (json: string): Arbeit | null => { try { return pruefeDatei(JSON.parse(json)); } catch { return null; } };
/** Setzt die großen Teile wieder ein. `offen` sind die, die noch geholt werden müssen. */
export function fuelle(a: Arbeit, da: Map<string, string>): { a: Arbeit; offen: string[] } {
  const offen: string[] = [], n = (k: string) => { const x = da.get(k); if (x === undefined) offen.push(k); return x ?? ""; };
  return { a: { ...a, bilder: a.bilder.map((b) => ({ ...b, data: n(`b-${b.id}`) })), unterlagen: a.unterlagen.map((u) => ({ ...u, text: n(`u-${u.id}`) })) }, offen };
}
/** Liegt hier schon etwas, das nicht verloren gehen darf? */
export function hatInhalt(a: Arbeit): boolean {
  const roh = (x: Arbeit): string => { const n = JSON.parse(duenn(x)) as Arbeit; return JSON.stringify({ ...n, kapitel: n.kapitel.map((k) => ({ ...k, id: "" })) }); };
  return a.unterlagen.length > 0 || roh(a) !== roh(neueArbeit());
}

const gleich = (x: unknown, y: unknown): boolean => x === y || JSON.stringify(x) === JSON.stringify(y);
/** Längste gemeinsame Folge als Paare; null = zu lang zum Vergleichen */
function paare(a: string[], b: string[]): Map<number, number> | null {
  const aus = new Map<number, number>(); let v = 0, h = 0;
  while (v < a.length && v < b.length && a[v] === b[v]) { aus.set(v, v); v++; }
  while (h < a.length - v && h < b.length - v && a[a.length - 1 - h] === b[b.length - 1 - h]) { aus.set(a.length - 1 - h, b.length - 1 - h); h++; }
  const n = a.length - v - h, m = b.length - v - h; if (n * m > 4_000_000) return null;
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[v + i] === b[v + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) if (a[v + i] === b[v + j]) { aus.set(v + i, v + j); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  return aus;
}
/** Zwei Änderungen am selben Ausgangsstand. `streit` entscheidet, wenn beide dieselbe Stelle geändert haben; null = geht nicht. */
function drei(b: string[], m: string[], t: string[], streit: (b: string[], m: string[], t: string[]) => string[] | null): string[] | null {
  const bm = paare(b, m), bt = paare(b, t); if (!bm || !bt) return streit(b, m, t);
  const aus: string[] = []; let i = 0, j = 0, k = 0;
  const stueck = (i2: number, j2: number, k2: number): boolean => {
    const x = b.slice(i, i2), y = m.slice(j, j2), w = t.slice(k, k2), r = gleich(y, x) ? w : gleich(w, x) || gleich(y, w) ? y : streit(x, y, w);
    if (!r) return false; aus.push(...r); return true;
  };
  for (let n = 0; n < b.length; n++) {
    const y = bm.get(n), w = bt.get(n); if (y === undefined || w === undefined) continue;
    if (!stueck(n, y, w)) return null; aus.push(b[n]); i = n + 1; j = y + 1; k = w + 1;
  }
  return stueck(b.length, m.length, t.length) ? aus : null;
}
const inWorte = (s: string): string[] => s.split(/(\s+)/);
/** Text absatzweise, im selben Absatz Wort für Wort. Passt es gar nicht zusammen, stehen beide Absätze untereinander. */
export function text3(b: string, m: string, t: string): string {
  if (m === t || t === b) return m; if (m === b) return t;
  return drei(b.split("\n"), m.split("\n"), t.split("\n"), (x, y, w) => {
    if (x.length === y.length && x.length === w.length) return x.flatMap((z, i) => { if (y[i] === z || y[i] === w[i]) return [w[i]]; if (w[i] === z) return [y[i]]; const r = z.trim() ? drei(inWorte(z), inWorte(y[i]), inWorte(w[i]), () => null) : null; return r ? [r.join("")] : [y[i], w[i]].filter((s) => s.trim()); });
    return [...y, ...w.filter((z) => !z.trim() || !y.includes(z))];
  })!.join("\n");
}
/** Felder mit langem Text: hier wird zusammengeführt statt ersetzt */
const LANG = new Set(["text", "notiz", "kurz", "warum", "frage", "kern"]);
type Ding = Record<string, unknown>;
function wert(name: string, b: unknown, m: unknown, t: unknown): unknown {
  if (gleich(m, b)) return t; if (gleich(t, b) || gleich(m, t)) return m;
  if (LANG.has(name) && [m, t].every((x) => typeof x === "string")) return text3(typeof b === "string" ? b : "", m as string, t as string);
  if (Array.isArray(m) && Array.isArray(t)) { const l = [...m, ...t, ...(Array.isArray(b) ? b : [])]; if (l.length && l.every((x) => (x as Ding | null)?.id)) return liste(Array.isArray(b) ? b as Ding[] : [], m as Ding[], t as Ding[]); if (l.every((x) => typeof x === "number")) { const c = new Set(Array.isArray(b) ? b : []), y = new Set(m), w = new Set(t); return [...new Set(l)].filter((x) => (c.has(x) ? y.has(x) && w.has(x) : true)); } return m; }
  if (m && t && typeof m === "object" && typeof t === "object") return ding((b ?? {}) as Ding, m as Ding, t as Ding);
  return m;
}
function ding(b: Ding, m: Ding, t: Ding): Ding {
  const aus: Ding = {}; for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) { const x = wert(k, b[k], m[k], t[k]); if (x !== undefined) aus[k] = x; } return aus;
}
/** Einträge mit Kennung. Gelöscht wird nur, was das andere Gerät seitdem nicht geändert hat. */
function liste(b: Ding[], m: Ding[], t: Ding[]): Ding[] {
  const B = new Map(b.map((x) => [x.id, x])), M = new Map(m.map((x) => [x.id, x])), T = new Map(t.map((x) => [x.id, x])), aus = new Map<unknown, Ding>();
  for (const id of new Set([...M.keys(), ...T.keys()])) { const x = B.get(id), y = M.get(id), w = T.get(id); if (y && w) aus.set(id, ding(x ?? {}, y, w)); else if (!x || !gleich(y ?? w, x)) aus.set(id, (y ?? w)!); }
  // Reihenfolge: von dem, der umgestellt hat. Was nur der andere hat, kommt hinter seinen bisherigen Vorgänger.
  const beide = (l: Ding[]) => l.map((x) => x.id).filter((id) => B.has(id) && M.has(id) && T.has(id)), [vorn, nach] = gleich(beide(m), beide(b)) ? [t, m] : [m, t], folge = vorn.map((x) => x.id).filter((id) => aus.has(id));
  nach.forEach((x, i) => { if (!aus.has(x.id) || folge.includes(x.id)) return; let p = i - 1; while (p >= 0 && !folge.includes(nach[p].id)) p--; folge.splice(p < 0 ? 0 : folge.indexOf(nach[p].id) + 1, 0, x.id); });
  return folge.map((id) => aus.get(id)!);
}
/**
 * Quellen und Bilder stehen mit ihrem Namen im Text. Haben zwei Geräte verschiedene unter demselben Namen angelegt, bekommt die von hier
 * samt ihren Stellen im Text einen neuen, sonst zeigten beide auf dieselbe.
 */
function entzerre(b: Arbeit, m: Arbeit, t: Arbeit): Arbeit {
  let s = JSON.stringify(m); const um = (alt: string, neu: string, vorn: string, hinten: string) => { const j = (x: string) => JSON.stringify(x).slice(1, -1); s = s.split(vorn + j(alt) + hinten).join(vorn + j(neu) + hinten); };
  const neue = <T extends { id: string }>(l: (x: Arbeit) => T[], name: (x: T) => string) => l(m).filter((x) => !(l(b) ?? []).some((y) => y.id === x.id) && l(t).some((y) => y.id !== x.id && name(y) === name(x)));
  const kuerzel = [...m.quellen, ...t.quellen].map((q) => q.kuerzel), titel = [...m.bilder, ...t.bilder].map((x) => x.titel);
  for (const q of neue((x) => x.quellen, (x) => x.kuerzel)) { const neu = kuerzelFuer(q, kuerzel); kuerzel.push(neu); for (const v of ["[", "[vgl. "]) for (const h of ["]", ", S. "]) um(q.kuerzel, neu, v, h); um(q.kuerzel, neu, '"kuerzel":"', '"'); }
  for (const x of neue((y) => y.bilder, (y) => y.titel)) { let n = 2; while (titel.includes(`${x.titel} (${n})`)) n++; const neu = `${x.titel} (${n})`; titel.push(neu); um(x.titel, neu, "[Bild: ", "]"); const y = JSON.parse(s) as Arbeit; y.bilder.find((z) => z.id === x.id)!.titel = neu; s = JSON.stringify(y); }
  return JSON.parse(s) as Arbeit;
}
/** Beide Stände zusammen; alle drei in der Schreibweise von `duenn` */
export function fuehreZusammen(basis: string, hier: string, dort: string): Arbeit {
  const b = JSON.parse(basis) as Arbeit, t = JSON.parse(dort) as Arbeit; return pruefeDatei(ding(b as unknown as Ding, entzerre({ ...b, quellen: b.quellen ?? [], bilder: b.bilder ?? [] }, JSON.parse(hier) as Arbeit, t) as unknown as Ding, t as unknown as Ding))!;
}

/** Wohin rückt der Schreibzeiger, wenn sich der Text darunter ändert? */
export function zeiger(alt: string, neu: string, p: number): number {
  let v = 0; while (v < alt.length && v < neu.length && alt[v] === neu[v]) v++; if (p <= v) return p;
  let h = 0; while (h < alt.length - v && h < neu.length - v && alt[alt.length - 1 - h] === neu[neu.length - 1 - h]) h++;
  return p >= alt.length - h ? p + neu.length - alt.length : Math.min(p, neu.length - h);
}
