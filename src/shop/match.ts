/**
 * Bedarf aus dem Plan mit den Artikeln aus dem Shop vergleichen. Längen werden nie zu kurz: Jedes gezeichnete Stück
 * kommt am Stück aus einem Zuschnitt oder einer Rolle. Passt nichts, steht das da, es wird nichts Ähnliches untergeschoben.
 */
import { costOf, type Article, type Catalog, type Variant } from "./catalog";
import type { Need, Size } from "./needs";

export interface Take { article: Article; variant: Variant; /** Menge für den Warenkorb, bei Kleinteilen ein Vielfaches der Packung */ count: number; /** Länge eines Artikels in m, 0 = Stückware */ metres: number }
export interface Offer {
  id: string;
  article: Article;
  /** gewählte Ausführung, ohne die Länge */
  choice: string;
  takes: Take[];
  price: number;
  form: "cut" | "roll" | "stick" | "piece";
  /** Meter, die übrig bleiben */
  rest: number;
  note: string;
}
export interface Match {
  need: Need;
  /** passende Artikel, der günstigste zuerst */
  offers: Offer[];
  /** Muss man selbst auswählen (Bauart, Innen- oder Außenecke, andere Größe)? Dann ist nichts vorgewählt. */
  choose: "" | "bauart" | "ecke" | "groesse";
  /** warum es keinen Artikel gibt */
  none: string;
  /** braucht gar keinen Artikel, zum Beispiel ein Bogen bei biegsamer Leitung */
  needless?: boolean;
}

const de = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
const inGroup = (a: Article, ...g: string[]) => a.groups.some((x) => g.some((y) => x.startsWith(`o:${y}`)));
const plain = (t: string) => t.replace(/[”“″]/g, '"').replace(/×/g, "x").replace(/\s+/g, " ");
export const choiceOf = (a: Article, v: Variant, skip = -1) => a.options.map(([, w], i) => (i === skip ? "" : w[v.idx[i]] ?? "")).filter(Boolean).join(", ");
const full = (a: Article, v: Variant) => plain(`${a.name} ${choiceOf(a, v)}`);
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nr = (n: number) => String(n).replace(".", "[.,]");

const LEN = /(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b(?!\s*[²³/])/gi;
/** Karton mit Stangen, deren Stückzahl nur in dieser Regel steht (wie im Shop) */
const carton = (a: Article) => (/^SpeediDuct\s.*70 x 65/.test(a.name) || /^Abflussrohr Ø 32 mm - 2 Meter/.test(a.name) ? 10 : 1);
/** Was steckt in einer Ausführung: Länge je Stück und Zahl der Stücke. Unklare Angaben ergeben null, der Artikel fällt dann weg. */
export function lengthOf(a: Article, v: Variant): { m: number; per: number } | null {
  const choice = choiceOf(a, v), pick = (t: string) => { const l = [...t.replace(/\([^)]*\)/g, "").matchAll(LEN)].map((m) => Number(m[1].replace(",", "."))); return l.length === 1 ? l[0] : null; };
  const stick = /(\d+(?:[.,]\d+)?) m (?:lang|Stangen)/.exec(a.name), pieces = /(\d+) Stück/.exec(a.name);
  if (/Stangen/.test(a.name) && stick) { const total = pick(choice), one = Number(stick[1]); return total ? { m: one, per: Math.round(total / one) } : null; }
  if (stick) return { m: Number(stick[1].replace(",", ".")), per: pieces ? Number(pieces[1]) : carton(a) };
  if (/^SpeediDuct Kanal 70 x 65/.test(a.name)) return { m: 2, per: 10 };
  const m = pick(choice) ?? pick(a.name);
  return m ? { m, per: carton(a) } : null;
}

const mm = (m: number) => Math.floor(m * 1000 + 1e-4);
/** Stücke der Länge nach auf Rollen verteilen; null = ein Stück ist länger als die Rolle */
function bins(pieces: number[], size: number): number[] | null {
  const free: number[] = [];
  for (const p of [...pieces].sort((a, b) => b - a)) {
    if (p > size) return null;
    const i = free.findIndex((f) => f >= p);
    if (i < 0) free.push(size - p); else free[i] -= p;
  }
  return free;
}
interface Len { variant: Variant; m: number; per: number }
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

/** Stangen dürfen gestoßen werden: volle Stangen je Strecke, die Reste werden aus weiteren Stangen geschnitten */
export function sticksFor(pieces: number[], stick: number): number {
  let n = 0; const left: number[] = [];
  for (const p of pieces) { n += Math.floor(p / stick); if (p % stick > 0.5) left.push(p % stick); }
  return n + (bins(left, stick)?.length ?? 0);
}

/** zu lange Strecken in Stücke teilen, die auf die längste Rolle passen */
const parts = (pieces: number[], max: number) => pieces.flatMap((p) => { const l: number[] = []; for (let r = p; r > 0; r -= max) l.push(Math.min(r, max)); return l; });
function lengthOffer(a: Article, choice: string, list: Len[], exact: number[], form: Offer["form"], split = false): Offer | null {
  const max = Math.max(...list.map((l) => mm(l.m))), joined = split && form !== "stick" && exact.some((p) => p > max), pieces = joined ? parts(exact, max) : exact;
  const count = new Map<Len, number>(), add = (l: Len, n = 1) => count.set(l, (count.get(l) ?? 0) + n);
  const cheapest = (need: number) => list.filter((l) => mm(l.m) * l.per >= need).sort((x, y) => x.variant.price - y.variant.price)[0];
  // Mit Mengenrabatt können mehrere gleiche Längen günstiger sein als die jeweils billigste
  const many = (l: Len, n: number) => costOf(l.variant, n * l.variant.pack), whole = (use: Len[]) => sum([...new Set(use)].map((l) => many(l, use.filter((u) => u === l).length)));
  const better = (a: Len[] | null, b: Len[]) => (!a || whole(b) < whole(a) ? b : a);
  if (form === "stick") {
    const best = list.map((l) => ({ l, n: Math.ceil(sticksFor(pieces, mm(l.m)) / l.per) })).sort((x, y) => many(x.l, x.n) - many(y.l, y.n))[0];
    if (!best) return null;
    add(best.l, best.n);
  } else if (joined) {
    // Teilung ist frei: die Rollengröße, mit der die ganze Länge am günstigsten zusammenkommt
    const total = sum(exact), best = list.map((l) => ({ l, n: Math.ceil(total / mm(l.m)) })).sort((x, y) => many(x.l, x.n) - many(y.l, y.n))[0];
    add(best.l, best.n);
  } else if (form === "cut") {
    const single = pieces.map(cheapest); if (single.some((l) => !l)) return null;
    let use = single as Len[];
    if (list.some((l) => l.variant.steps)) for (const l of list) use = better(use, pieces.map((p, i) => (mm(l.m) * l.per >= p ? l : single[i]!)));
    use.forEach((l) => add(l));
  } else {
    // je Rollengröße verteilen, danach jede Rolle durch die günstigste ersetzen, die für ihre Stücke reicht
    let best: Len[] | null = null;
    for (const l of list) {
      const free = bins(pieces, mm(l.m)); if (!free) continue;
      const use = free.map((f) => cheapest(mm(l.m) - f)!);
      best = better(better(best, use), free.map(() => l));
    }
    if (!best) return null;
    best.forEach((u) => add(u));
  }
  const takes = [...count].map(([l, n]) => ({ article: a, variant: l.variant, count: n * l.variant.pack, metres: l.m * l.per })).sort((x, y) => y.metres - x.metres);
  return { id: `${a.id}|${choice}`, article: a, choice, takes, price: sum(takes.map((t) => costOf(t.variant, t.count))), form, rest: (sum([...count].map(([l, n]) => mm(l.m) * l.per * n)) - sum(pieces)) / 1000, note: noteOf(a, form, joined) };
}
/** Was im Set steckt, steht im Namen des Artikels */
/** Adern im Kabel des Sets. Beim schwarzen Set steht der Typ nur in der Beschreibung (NYM-J 4 x 1,5 mm²), nicht im Namen. */
export const setCores = (a: Article): string | undefined => /NYM-J (\d)\s*x\s*1[,.]5/.exec(a.name)?.[1] ?? (/schwarz.*KlimaSET mit Stromkabel/i.test(a.name) ? "4" : undefined);
const setNote = (a: Article): string => { const k = setCores(a); return `Stromkabel${k ? ` NYM-J ${k} × 1,5 mm²` : ""} und Kondensatleitung sind dabei.`; };
const noteOf = (a: Article, form: Offer["form"], joined: boolean): string =>
  form === "stick" ? "Verbinder zwischen den Stangen sind nicht mitgezählt." : joined ? "Die Länge kommt aus mehreren Stücken. Bitte prüfe die Aufteilung, Verbinder sind nicht mitgezählt."
  : inGroup(a, "leitungen/Sets") ? setNote(a) : /alumini/i.test(a.name) && inGroup(a, "leitungen/") ? "Aluminium statt Kupfer." : inGroup(a, "rohre/Kältekupferrohr") ? "Ohne Isolierung." : "";
/** Angebote mit Länge: Ausführungen, die sich nur in der Länge unterscheiden, gehören zusammen */
function byLength(list: Article[], fits: (text: string) => boolean, pieces: number[], form?: Offer["form"], split = false): Offer[] {
  const out: Offer[] = [];
  for (const a of list) {
    const lenOpt = a.options.findIndex(([n]) => /^Länge/.test(n)), groups = new Map<string, Len[]>();
    for (const v of a.variants) {
      if (!v.ok || !fits(full(a, v))) continue;
      const l = lengthOf(a, v); if (!l) continue;
      const key = choiceOf(a, v, lenOpt).replace(/,?\s*\d+(?:[.,]\d+)? m\b( Rolle)?( \([^)]*\))?/g, "").trim();
      groups.set(key, [...(groups.get(key) ?? []), { variant: v, ...l }]);
    }
    const kind = form ?? (inGroup(a, "leitungen/Auf Länge") || (inGroup(a, "leitungen/Sets") && lenOpt >= 0) ? "cut" : "roll");
    for (const [choice, l] of groups) { const o = lengthOffer(a, choice, l, pieces, kind, split); if (o) out.push(o); }
  }
  return out.sort((x, y) => x.price - y.price);
}
/** Stückware */
export function pieceOffer(a: Article, v: Variant, n: number): Offer {
  const inside = /(\d+) Stück/.exec(`${choiceOf(a, v)} ${a.name}`), per = inside && !/Rolle/.test(a.name) && inGroup(a, "kanal/", "fittinge/") ? Number(inside[1]) : inGroup(a, "kanal/") ? carton(a) : 1;
  const count = Math.max(0, Math.ceil(n / per / v.pack)) * v.pack;
  return { id: `${a.id}|${v.id}`, article: a, choice: choiceOf(a, v), takes: count ? [{ article: a, variant: v, count, metres: 0 }] : [], price: costOf(v, count), form: "piece", rest: 0, note: per > 1 ? `Karton mit ${per} Stück` : v.pack > 1 ? `Nur in Packungen zu ${v.pack} Stück` : "" };
}
const pieceOffers = (list: Article[], fits: (text: string, a: Article, v: Variant) => boolean, n: number): Offer[] =>
  list.flatMap((a) => a.variants.filter((v) => v.ok && fits(full(a, v), a, v)).map((v) => pieceOffer(a, v, n))).sort((x, y) => x.price - y.price || x.article.variants[0].price - y.article.variants[0].price);

const token = (s: Size) => (s.inch ? `(?<![\\d/])(?<!\\d )${esc(s.inch)}\\s*"?(?![\\d/])` : `(?<![\\d.,/])${nr(s.d!)}(?![\\d.,/]*\\d)`);
/** Rohr „15 x 1 mm“: Durchmesser muss stimmen, Wandstärke nur wenn sie im Plan steht */
const tube = (s: Size) => (s.d ? new RegExp(`(?<![\\d.,/])${nr(s.d)}\\s*x\\s*${s.s ? `${nr(s.s)}(?:[.,]0)?(?!\\d|[.,][1-9])` : "\\d"}`) : null);
const pairOf = (t: string): [Size, Size] | null => {
  const i = /(\d\/\d)\s*"?\s*\+\s*(\d\/\d)\s*"/.exec(t); if (i) return [{ inch: i[1] }, { inch: i[2] }];
  const m = /leitung (\d{1,2})-(\d{1,2}) /i.exec(t); return m ? [{ d: Number(m[1]) }, { d: Number(m[2]) }] : null;
};
const same = (a: Size, b: Size) => (a.inch ? a.inch === b.inch : !b.inch && a.d === b.d);
const box = (t: string): [number, number] | null => { const m = /(\d+) x (\d+)(?: mm|$)/.exec(t.replace(/x 1000 mm/, "")); return m ? [Number(m[1]), Number(m[2])] : null; };

/** Kabelkanäle (gerade Stücke) mit ihren Maßen */
const channels = (c: Catalog) => c.articles.filter((a) => inGroup(a, "kanal/") && /Kanal\b|Kabelkanal/.test(a.name) && (/2 m lang/.test(a.name) || /^SpeediDuct Kanal 70/.test(a.name)));
/** gleiche Serie und Farbe wie der gewählte Kanal; die Artikelnummer trägt beides (ADP-1200-010) */
const series = (sku: string) => { const m = /([A-Z]{3}-\d{2})\d{2}-(\d{3})/.exec(sku); return m ? { line: m[1], colour: m[2] } : null; };

export interface Picks { /** gewähltes Angebot je Art von Bedarf */ [need: string]: string }
export const pickKey = (n: Need): string => n.key;
export type Colour = "weiss" | "schwarz";
const COLOURED = ["pair", "cold", "drain", "cableduct"];
/** Gibt es diese Art von Artikel überhaupt in verschiedenen Farben? */
export const hasColour = (m: Match): boolean => COLOURED.includes(m.need.what?.type ?? "");
export const isBlack = (o: Offer): boolean => /schwarz/i.test(`${o.article.name} ${o.choice}`);
/** gewähltes Angebot, sonst das günstigste in der gewünschten Farbe; bei „selbst auswählen“ keins */
export function chosen(m: Match, picks: Picks, colour: Colour = "weiss"): Offer | null {
  const own = m.offers.find((o) => o.id === picks[pickKey(m.need)]);
  if (own || m.choose) return own ?? null;
  // Leitung auf Länge: fertig zum Anschließen, wie im Shop vorgewählt
  if (m.offers.length && m.offers.every((o) => inGroup(o.article, "leitungen/Sets"))) return m.offers.find((o) => !/NEIN$/i.test(o.choice)) ?? m.offers[0];
  const usual = m.offers.filter((o) => !/^(Überwurfmutter )?NEIN$/i.test(o.choice) && !inGroup(o.article, "leitungen/Sets", "leitungen/Aluminium", "rohre/Kältekupferrohr"));
  const wanted = hasColour(m) ? usual.find((o) => isBlack(o) === (colour === "schwarz")) : undefined;
  return wanted ?? usual[0] ?? m.offers.find((o) => !inGroup(o.article, "leitungen/Sets")) ?? null;
}

const none = (need: Need, why: string): Match => ({ need, offers: [], choose: "", none: why });
const NOTHING = "Dafür gibt es im Shop gerade keinen passenden Artikel.", TOO_LONG = (m: number) => `Ein Stück ist ${de(m)} m lang. So lang gibt es diese Leitung im Shop nicht am Stück.`;

/** @param spare Reserve je Leitungsstück in m (vom Nutzer gewählt) */
export function matchAll(needs: Need[], c: Catalog, picks: Picks, spare = 0, colour: Colour = "weiss"): Match[] {
  const out: Match[] = [];
  for (const n of needs) out.push(matchOne(n, c, spare, (type) => { const m = out.filter((x) => x.need.what?.type === type); return m.map((x) => chosen(x, picks, colour)).filter((o): o is Offer => !!o); }));
  return out.filter((m) => !m.needless);
}
function matchOne(need: Need, c: Catalog, spare: number, before: (type: string) => Offer[]): Match {
  const w = need.what;
  if (need.open) return none(need, need.open);
  if (!w || need.qty === null) return none(need, NOTHING);
  const exact = need.pieces, extra = w.type === "cableduct" || w.type === "floor" ? 0 : spare * 1000, pieces = exact.map((p) => Math.ceil(p - 1e-4) + extra);
  const from = (...g: string[]) => c.articles.filter((a) => inGroup(a, ...g));
  const lines = (list: Article[], fits: (t: string) => boolean, form?: Offer["form"]): Match => {
    const offers = byLength(list, fits, pieces, form, need.split);
    if (offers.length) return { need, offers, choose: "", none: "" };
    return none(need, list.some((a) => a.variants.some((v) => v.ok && fits(full(a, v)))) ? TOO_LONG(Math.max(...pieces) / 1000) : NOTHING);
  };
  switch (w.type) {
    case "pair": return lines(from("leitungen/"), (t) => { const p = pairOf(t); return !!p && same(p[0], w.liquid) && same(p[1], w.suction); });
    case "cold": {
      const re = new RegExp(token(w.size)), size = tube(w.size);
      const m = lines([...from("leitungen/Einzelleitung", "leitungen/Aluminium"), ...from("rohre/Kältekupferrohr")], (t) => !pairOf(t) && (/Kältekupferrohr/.test(t) ? !!size && size.test(t) : re.test(t.replace(/- \d+ Meter|\d+ m Rolle/g, ""))));
      // isolierte Leitung zuerst, blankes Rohr als weitere Auswahl
      m.offers.sort((a, b) => Number(inGroup(a.article, "rohre/")) - Number(inGroup(b.article, "rohre/")) || a.price - b.price);
      return m;
    }
    case "drain": {
      if (!w.size.d) return none(need, NOTHING);
      const re = new RegExp(`Ø ${nr(w.size.d)} mm`), hose = byLength(from("kondensat/Kondensatleitung"), (t) => re.test(t), pieces, "roll", need.split), hard = byLength(from("kondensat/Abflussrohr").filter((a) => /^Abflussrohr/.test(a.name)), (t) => re.test(t) && /2 m lang|2 Meter/.test(t), pieces, "stick");
      // üblich ist der biegsame Spiralschlauch, starres Rohr steht als weitere Auswahl dahinter
      const offers = [...hose, ...hard];
      return offers.length ? { need, offers, choose: "", none: "" } : none(need, NOTHING);
    }
    case "power": { const re = new RegExp(`(?<![\\d.])${esc(w.cores)}(?=\\s*mm²)`, "i"); return lines(from("elektro/NYM-J", "elektro/Feuchtraumkabel"), (t) => re.test(t.replace(/(\d),(\d)/g, "$1.$2"))); }
    case "floor": { const re = tube(w.size); return re ? lines(from("rohre/Heizrohr"), (t) => re.test(t)) : none(need, NOTHING); }
    case "water": {
      const re = tube(w.size); if (!re) return none(need, NOTHING);
      const mat = w.material ?? (w.size.s && w.size.s >= 2 ? "verbund" : null);
      if (!mat) return none(need, "Werkstoff im Plan noch offen, zum Beispiel Kupfer oder Verbundrohr.");
      if (mat === "edelstahl") return lines(from("rohre/Edelstahlrohr").filter((a) => /Trinkwasser/.test(a.name) === w.drink), (t) => re.test(t), "stick");
      return lines(mat === "verbund" ? from("rohre/Verbundrohr") : from("rohre/Kupferrohr DVGW", "rohre/Ummanteltes Kupferrohr"), (t) => re.test(t));
    }
    case "cableduct": {
      const all = channels(c), hit = (b: [number, number] | null) => !!b && Math.min(...b) === Math.min(w.w, w.h) && Math.max(...b) === Math.max(w.w, w.h);
      const offers = byLength(all.filter((a) => hit(box(a.name))), () => true, pieces, "stick");
      if (offers.length) return { need, offers, choose: "", none: "" };
      const larger = byLength(all.filter((a) => { const b = box(a.name); return !!b && Math.min(...b) >= Math.min(w.w, w.h) && Math.max(...b) >= Math.max(w.w, w.h); }), () => true, pieces, "stick");
      const area = (o: Offer) => { const b = box(o.article.name)!; return b[0] * b[1]; };
      larger.sort((a, b) => area(a) - area(b) || a.price - b.price);
      return larger.length ? { need, offers: larger.slice(0, w.w ? 6 : 12), choose: "groesse", none: "" } : none(need, NOTHING);
    }
    case "corner": {
      const own = before("cableduct")[0]; if (!own) return none(need, "Wähle zuerst den Kabelkanal aus, dann erscheinen die passenden Ecken.");
      const s = series(own.takes[0]?.variant.sku ?? "");
      const near = w.angle > 80 && w.angle < 100 ? /innen(ecke|winkel|kurve)|außen(ecke|winkel)|^(?!.*(vertikal|horizontal|lang)).*bogen 90|flachwinkel|eckbogen/i : w.angle > 40 && w.angle < 50 ? /bogen 45°(?! -)/i : null;
      const offers = s && near ? pieceOffers(from("kanal/"), (t, _a, v) => { const x = series(v.sku); return !!x && x.line === s.line && x.colour === s.colour && near.test(t); }, need.qty) : [];
      return offers.length ? { need, offers, choose: "ecke", none: "" } : none(need, "Zu diesem Kanal gibt es im Shop gerade keine passende Ecke.");
    }
    case "part": return part(need, w, c, before);
    case "pump": { const offers = pieceOffers(from("kondensat/Pumpen", "kondensat/Behälterpumpen"), (t) => /kondensatpumpe|pumpe\b|^Aspen (Silent\+ )?Mini/i.test(t) && !/^(Sensor|Adapter|Ersatz|Ellbogen|Gummi|Kanal|Verlängerung|Reservoir)|Adapter|Verlängerung|Reservoir für|Schalldämpfer|Stecker|Ersatz|Montagefüße|Sensorblock|Schlauch mit Filter|Multitank|Drainstick für|Sensor für|Verbinder|Rücklaufsperre/i.test(t), need.qty);
      // kleine Pumpen für Klimageräte zuerst, Behälterpumpen danach
      offers.sort((a, b) => Number(inGroup(a.article, "kondensat/Behälterpumpen")) - Number(inGroup(b.article, "kondensat/Behälterpumpen")) || a.price - b.price);
      return offers.length ? { need, offers, choose: "bauart", none: "" } : none(need, NOTHING); }
    case "device": return none(need, NOTHING);
    case "bracket": {
      const offers = w.mount === "wand" ? pieceOffers(from("befestigung/Wandkonsolen"), (t) => !/^Stütze|Bodenstütze/.test(t), need.qty) : pieceOffers(from("befestigung/Dämpfungssockel"), (t) => /\bset\b|2 (Stück|Sockel)/i.test(t), need.qty);
      const whole = (o: Offer) => Number(!/Traverse|\bSet\b/i.test(o.article.name));
      offers.sort((a, b) => whole(a) - whole(b) || a.price - b.price);
      return offers.length ? { need, offers, choose: "bauart", none: "" } : none(need, NOTHING);
    }
  }
}

function part(need: Need, w: Extract<Need["what"], { type: "part" }>, c: Catalog, before: (type: string) => Offer[]): Match {
  const n = need.qty!, name = w.part === "bogen" ? (w.angle > 80 && w.angle < 100 ? "90" : w.angle > 40 && w.angle < 50 ? "45" : "") : w.part;
  if (w.line.startsWith("kaelte")) return { ...none(need, "Kältemittelrohr wird gebogen, dafür braucht es kein Formteil."), needless: w.part === "bogen" };
  if (!name) return none(need, `Einen Bogen mit ${w.angle}° gibt es im Shop nicht.`);
  const list = (g: string, names: Record<string, RegExp>, size: RegExp): Match => {
    const offers = pieceOffers(c.articles.filter((a) => inGroup(a, g)), (t, a, v) => names[name].test(a.name) && size.test(plain(choiceOf(a, v)) || t), n);
    return offers.length ? { need, offers, choose: "", none: "" } : none(need, NOTHING);
  };
  if (w.line === "kondensat") {
    const pipe = before("drain").find((o) => new RegExp(`Ø ${w.size.d} mm`).test(`${o.article.name} ${o.choice}`));
    if (pipe && pipe.form !== "stick") return { ...none(need, w.part === "bogen" ? "Die gewählte Kondensatleitung lässt sich biegen, dafür braucht es keinen Bogen." : NOTHING), needless: w.part === "bogen" };
    return w.size.d === 32
      ? list("kondensat/Abflussrohr", { "90": /^Kniestück 90°.*32/, "45": /^Kniestück 45°.*32/, "t-stueck": /^T-Stück für Ø 32/, verbinder: /^Installationsverbindung für Ø 32/ }, /./)
      : list("kondensat/Abflussrohr", { "90": /^Abflussrohr Bogen 90°/, "45": /^Abflussrohr Winkel 45°/, "t-stueck": /^Abflussrohr T-Stück/, verbinder: /^Abflussrohr Muffe/ }, new RegExp(`Ø ${w.size.d} mm`));
  }
  if (!w.size.d) return none(need, NOTHING);
  const d = nr(w.size.d), one = new RegExp(`^${d} mm\\*?$`);
  if (w.material === "kupfer") return list("fittinge/Kupfer löten", { "90": /^Bogen 90°.*i x i/, "45": /^Bogen 45°.*i x i/, "t-stueck": /^T-Stück, Lötfitting/, verbinder: /^Muffe mit Anschlag/ }, w.part === "t-stueck" ? new RegExp(`^${d} x ${d} x ${d} mm`) : one);
  if (w.material === "edelstahl") return list("fittinge/Edelstahl", { "90": /^Bogen 90° \(i x i\)/, "45": /^Bogen 45° \(i x i\)/, "t-stueck": /^T-Stück \(i x i x i\)/, verbinder: /^Muffe \(i x i\)/ }, one);
  if (w.material === "verbund" || (w.size.s && w.size.s >= 2)) return list("fittinge/Verbundrohr", { "90": /^(Press|Steck|Schraub)-Winkel 90°$/i, "45": /^(?!)/, "t-stueck": /^(Press|Steck|Schraub)-T-Stück$/i, verbinder: /^(Press|Steck|Schraub)-Kupplung$/i }, new RegExp(`^${d} x ${w.size.s ? nr(w.size.s) : "\\d"}(?![\\d.,])`));
  return none(need, "Werkstoff im Plan noch offen, zum Beispiel Kupfer oder Verbundrohr.");
}
