/**
 * „Warenkorb“ in der Leitungsplanung: Beim Zeichnen füllt sich eine Liste mit passenden Artikeln aus dem Shop.
 * In den Warenkorb kommt etwas erst, wenn der Nutzer auf den Knopf tippt.
 */
import { h } from "../klima/dom";
import { icon } from "../icons";
import type { PlanEditor } from "../plan/editor";
import { MIN_ORDER, SHOP, articleUrl, atShop, catalog, costOf, imageUrl, loadCatalog, projectDiscount, searchUrl, type Catalog } from "./catalog";
import { memberKey, programAccount, shopCart, type Wanted } from "./cart";
import { OPEN_KEY, SHARE_KEY, filledBy, openNote, putPlan, settle, shareOf, unsettled, type Doubt, type Older, type Outcome } from "./cartGuard";
import { VAT, loadAccess, withAccess, type Access } from "./access";
import { keepFree, type Drawn } from "./place";
import { choiceOf, chosen, hasColour, isBlack, matchAll, pieceOffer, setCores, type Colour, type Match, type Offer, type Take } from "./match";
import { byWay, inSet, isClimate, setIn, withCompanions, type Way } from "./climate";
import { needsOf } from "./needs";
import { newId } from "../plan/model";
import { NO_ANSWERS, TIERS, advice, choices, partOf, pick, readAnswers, situation, withAnswers, type Answers, type Choice, type Situation } from "./ask";
import { askView, plainChoice } from "./askView";
import "./shop.css";

type Group = "klima" | "geraet" | "kanal" | "rest";
const KEY = "bkbcadx.shop.korb", MAX_PLANS = 30, SPARE: [number, string][] = [[0, "ohne"], [0.5, "0,5 m"], [1, "1 m"]];
interface PlanState { off: string[]; /** selbst gewählte Stückzahlen je Angebot */ amounts: Record<string, number>; /** nur aus älteren Fassungen, heute in cartGuard.ts */ cart: { cart: string; items: Wanted } | null; /** Antworten auf die Fragen vor dem Warenkorb; null = noch nicht gefragt */ ask: Answers | null }
interface Saved { picks: Record<string, string>; colour: Colour; spare: number; way: Way; plans: Record<string, PlanState> }
function load(): Saved {
  const s: Saved = { picks: {}, colour: "weiss", spare: 0, way: "set", plans: {} };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (o) { s.picks = o.picks ?? {}; s.colour = o.colour === "schwarz" ? "schwarz" : "weiss"; s.way = o.way === "einzeln" ? "einzeln" : "set"; s.spare = SPARE.some(([v]) => v === o.spare) ? o.spare! : 0; for (const [k, v] of Object.entries(o.plans ?? {})) s.plans[k] = { off: v.off ?? [], amounts: v.amounts ?? {}, cart: v.cart?.cart ? v.cart : null, ask: readAnswers(v.ask) }; }
  } catch { /* unlesbar: von vorn */ }
  return s;
}
const money = (n: number) => `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`, de = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
const dateDe = (iso: string) => iso.split("-").reverse().join(".");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const choiceText = (o: Offer) => (/^(Überwurfmutter )?JA$/i.test(o.choice) ? "mit Überwurfmutter" : /^(Überwurfmutter )?NEIN$/i.test(o.choice) ? "ohne Überwurfmutter" : o.choice);
const lengths = (mm: number[]) => { const c = new Map<string, number>(); for (const p of mm) { const t = `${de(Math.ceil(p / 10 - 1e-4) / 100)} m`; c.set(t, (c.get(t) ?? 0) + 1); } return [...c].map(([t, n]) => (n > 1 ? `${n} × ${t}` : t)).join(" + "); };
const takeText = (o: Offer) => o.takes.map((t) => (t.metres ? `${t.count} × ${de(t.metres)} m` : t.variant.pack > 1 ? `${plural(t.count / t.variant.pack, "Packung", "Packungen")} zu ${t.variant.pack} Stück` : `${t.count} ×`)).join(" + ");

/** Bedarf aus dem Plan mit den Artikeln, die auch in den Warenkorb kämen. Leer: steckt im Set oder ist noch nicht ausgewählt. */
export interface ShopLine { from: string[]; text: string; spec: string; qty: number | null; unit: string; takes: [string, string, number][]; inside: boolean }
export function setupShop(o: { editor: PlanEditor; host: HTMLElement; button: HTMLElement; toast: (t: string) => void; help: () => void; viewport: () => { toScreen(p: { x: number; y: number }): { x: number; y: number } } }): { open: () => void; lines: () => Promise<ShopLine[]> } {
  const { editor } = o, saved = load();
  const plan = (): PlanState => (saved.plans[editor.project.pages[0].id] ??= { off: [], amounts: {}, cart: null, ask: null });
  // ---- Preise des angemeldeten Kunden: im Programm brutto wie im Shop-Warenkorb, Betriebe sehen sie netto ----
  let access: Access | null = null, whose: string | null = null, asking: { key: string; job: Promise<void> } | null = null, unsure = false, priced: { from: Catalog; access: Access | null; list: Catalog } | null = null;
  /** Hier lassen sich die Preise des Kunden abfragen: im Shop und im Windows-Programm */
  const ownPrices = () => atShop() || !!programAccount();
  const net = () => !!access?.kind, euro = (n: number) => money(net() ? n / VAT : n);
  /** Projektrabatt gibt es nur zu den normalen Preisen, nicht mit Betriebszugang oder eigenen Preisen */
  const projects = () => !access && !unsure;
  const listed = (): Catalog | null => { const c = catalog(); if (!c || (ownPrices() && whose === null)) return null; if (priced?.from !== c || priced.access !== access) priced = { from: c, access, list: withAccess(c, access) }; return priced.list; };
  /** Wer ist angemeldet, und welche Preise gelten für dieses Konto? */
  function askAccess(): Promise<void> {
    if (!ownPrices()) return Promise.resolve();
    const key = memberKey(); if (key === whose && !unsure) return Promise.resolve();
    if (asking?.key === key) return asking.job;
    const mine = { key, job: Promise.resolve() }; asking = mine;
    mine.job = loadAccess().then((x) => ({ ...x, bad: false }), (e) => { console.warn(e); return { access: null, key: memberKey(), bad: true }; }).then((x) => {
      if (asking !== mine) return;
      asking = null; whose = x.key; access = x.access; unsure = x.bad;
    });
    return mine.job;
  }
  const store = () => {
    const id = editor.project.pages[0].id, mine = saved.plans[id]; delete saved.plans[id]; if (mine) saved.plans[id] = mine;
    for (const k of Object.keys(saved.plans).slice(0, -MAX_PLANS)) delete saved.plans[k];
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* voll: gilt bis zum Schließen */ }
  };

  interface Row { m: Match; on: boolean; offer: Offer | null; /** selbst gewählte Stücke */ picked: Offer[]; group: Group; /** steckt schon im KlimaSET */ inside: boolean; /** Vorschläge von günstig bis zur besten Lösung */ choices: Choice[] }
  interface Result { rows: Row[]; devices: number; takes: Take[]; want: Wanted; price: number; /** zum normalen Shop-Preis */ before: number; /** Projektrabatt des Shops auf diese Artikel */ project: ReturnType<typeof projectDiscount>; open: number; /** Klimaleitung im Plan: welcher Weg gilt, was kostet er */ climate: { way: Way; set: number | null; single: number; why: string } | null }
  /** Antworten gelten, solange Konsolen und Pumpen im Plan so stehen wie beim Fragen */
  const answered = (s: Situation | null): Answers | null => { const a = plan().ask; return s && a && a.seen === s.seen ? a : null; };
  interface Read { items: ReturnType<typeof withCompanions>; devices: number; about: Situation | null; ask: Answers | null }
  const read = (draft?: Answers): Read => { const n = needsOf(editor.project), about = situation(editor.project, n.items), ask = draft ?? answered(about); return { devices: n.devices, about, ask, items: withAnswers(withCompanions(n.items), about, ask) }; };
  /** offene Fragen: Entwurf der Antworten, bis man weitergeht */
  let draft: Answers | null = null, result: Result | null = null, needs = read(), failed = "", busy = false, message: { text: string; bad: boolean; total?: number } | null = null, more = new Set<string>();

  const cost = (rows: Row[]) => rows.reduce((n, r) => n + (r.on && !r.inside ? [...(r.offer ? [r.offer] : []), ...r.picked].reduce((k, x) => k + x.price, 0) : 0), 0);
  function rowsFor(all: Match[], way: Way, from: Read = needs): Row[] {
    const s = plan(), main = all.find((m) => isClimate(m.need)), pair = main ? chosen(byWay(main, way, saved.colour), saved.picks, saved.colour) : null;
    const set = way === "set" && pair && !s.off.includes(main!.need.key) ? pair : null;
    return all.map((x): Row => {
      const m = byWay(x, way, saved.colour), several = m.choose === "bauart" || m.choose === "ecke", offer = several ? null : chosen(m, saved.picks, saved.colour);
      const part = partOf(m.need), tips = part && from.about ? choices(m, from.about) : [], tier = part ? from.ask?.tier[part] : undefined, tip = tier ? pick(tips, tier) : null;
      const amounts = tip ? { [tip.offer.id]: m.need.qty ?? 1 } : s.amounts;
      const picked = several ? m.offers.filter((y) => amounts[y.id]).map((y) => { const t = y.takes[0]; return pieceOffer(t.article, t.variant, amounts[y.id]); }) : [];
      return { m, choices: tips, offer, picked, on: !s.off.includes(m.need.key), group: groupOf(m), inside: !!set && inSet(m.need, set) };
    });
  }
  const groupOf = (m: Match): Group => { const w = m.need.what; return w?.type === "cableduct" || w?.type === "corner" ? "kanal" : isClimate(m.need) || m.need.along ? "klima" : partOf(m.need) ? "geraet" : "rest"; };
  function compute(c: Catalog): Result {
    const all = matchAll(needs.items, c, saved.picks, saved.spare, saved.colour), main = all.find((m) => isClimate(m.need));
    const sets = main?.offers.some((x) => setIn(x, saved.colour)), blackSet = c.articles.some((a) => /schwarz/i.test(a.name) && a.groups.some((g) => g.startsWith("o:leitungen/Sets"))), why = !main || sets ? "" : saved.colour === "schwarz" && !blackSet ? "gibt es nur in Weiß" : "nicht in dieser Länge", way: Way = main && !why ? saved.way : "einzeln";
    const rows = rowsFor(all, way), climateRows = (l: Row[]) => l.filter((r) => r.group === "klima");
    const climate = main ? { way, set: why ? null : cost(climateRows(rowsFor(all, "set"))), single: cost(climateRows(rowsFor(all, "einzeln"))), why } : null;
    const takes = rows.flatMap((r) => (r.on && !r.inside ? [...(r.offer?.takes ?? []), ...r.picked.flatMap((p) => p.takes)] : [])), want: Wanted = {}, parts = new Map<string, Take["variant"]>();
    for (const t of takes) { const k = `${t.article.id}|${t.variant.id}`; want[k] = (want[k] ?? 0) + t.count; parts.set(k, t.variant); }
    return { rows, devices: needs.devices, takes, want, price: [...parts].reduce((n, [k, v]) => n + costOf(v, want[k]), 0), project: projects() ? projectDiscount(c.project, [...parts].map(([k, v]) => ({ id: k.split("|")[0], price: v.price, count: want[k] }))) : null, before: takes.reduce((n, t) => n + t.count * (t.variant.list ?? t.variant.price), 0), open: rows.filter((r) => r.on && !r.inside && !r.offer && !r.picked.length && (r.m.need.open || r.m.choose)).length, climate };
  }
  const sameWant = (a: Wanted, b: Wanted) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => a[k] === b[k]);
  /** liegt im Korb noch das, was der Plan jetzt braucht? */
  const inCart = (): "" | "alt" | "aktuell" => {
    const c = shareOf(editor.project.pages[0].id, plan().cart); if (!c || !Object.keys(c.items).length) return "";
    return sameWant(result?.want ?? {}, c.items) ? "aktuell" : "alt";
  };

  // ---- Kleines Symbol am Rand der Zeichenfläche: erst da, wenn Artikel gefunden sind. Es füllt sich mit dem Plan; der Preis steht im Hinweis und im Fenster ----
  const label = h("span"), pill = h("button", { type: "button", class: "sc-pill", id: "sc-pill" }, label);
  pill.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><clipPath id="sc-basket"><path d="M6 8h13.6l-1.6 7H7.4z"/></clipPath><g clip-path="url(#sc-basket)"><rect class="sc-fill" x="5" y="8" width="16" height="7" stroke="none"/></g><path d="M3 4h2.5l2 11h10.5l2-8H6.5"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>');
  const fill = pill.querySelector<SVGElement>(".sc-fill")!; pill.hidden = true; o.host.append(pill);
  for (const t of ["pointerdown", "mousedown", "dblclick", "wheel"]) pill.addEventListener(t, (e) => e.stopPropagation());
  pill.addEventListener("click", () => open());
  const drawn = (): Drawn => {
    const v = o.viewport(), r = o.host.getBoundingClientRect(), at = (p: { x: number; y: number }) => { const s = v.toScreen(p); return { x: r.left + s.x, y: r.top + s.y }; };
    const d: Drawn = { boxes: [], lines: [] };
    for (const e of editor.page.elements) {
      if ("points" in e) { const p = e.points.map(at); for (let i = 1; i < p.length; i++) d.lines.push([p[i - 1].x, p[i - 1].y, p[i].x, p[i].y]); }
      else if (e.type === "device" && e.width && e.depth) { const k = Math.max(e.width, e.depth) / 2, a = at({ x: e.at.x - k, y: e.at.y - k }), b = at({ x: e.at.x + k, y: e.at.y + k }); d.boxes.push({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }); }
      else if ("at" in e && e.at) d.boxes.push({ ...at(e.at), w: 1, h: 1 });
    }
    return d;
  };
  const place = keepFree(o.host, pill, drawn);
  /** Leitungen mit ihrer Punktzahl: Kommt eine dazu oder geht eine weiter, ist gerade eine fertig geworden */
  const lineState = () => ({ page: editor.page.id, n: new Map(editor.page.elements.flatMap((e) => (e.type === "pipe" || e.type === "duct" ? [[e.id, e.points.length] as const] : []))) });
  let lines0 = lineState(), finished = false;
  function noticeLines(): void {
    const now = lineState();
    if (now.page !== lines0.page) finished = false; else if ([...now.n].some(([id, k]) => k > (lines0.n.get(id) ?? 0))) finished = true;
    lines0 = now;
  }
  /** Kurz aufleuchten, nur wenn eine Leitung fertig ist */
  function flash(): void { finished = false; pill.classList.remove("sc-flash"); void pill.offsetWidth; pill.classList.add("sc-flash"); }
  pill.addEventListener("animationend", (e) => { if (e.animationName === "sc-flash") pill.classList.remove("sc-flash"); });
  function drawPill(): void {
    const n = result ? Object.keys(result.want).length : 0, state = inCart();
    pill.hidden = !needs.items.length || !(n || state);
    if (pill.hidden) return;
    label.textContent = n ? `${euro(result!.price - (result!.project?.amount ?? 0))}${net() ? " netto" : ""}` : "Warenkorb";
    const sub = openNote() && atShop() ? "Menge bitte prüfen" : state === "aktuell" ? "liegt im Warenkorb" : n ? `${plural(n, "Artikel", "Artikel")}${result!.open ? `, ${result!.open} offen` : ""}` : "Warenkorb aktualisieren";
    pill.title = `Warenkorb${n ? `: ${label.textContent}` : ""}, ${sub}`; pill.setAttribute("aria-label", `Warenkorb, ${label.textContent}, ${sub}`);
    // Füllt sich mit allem, was der Plan braucht, Stück für Stück; ganz voll ist er, wenn alles im Warenkorb liegt
    fill.style.transform = `scaleY(${state === "aktuell" || !result ? 1 : (1 - 0.7 ** result!.rows.filter((r) => r.on).length).toFixed(3)})`;
    place.settle(true); if (finished && n) flash();
  }

  // ---- Fenster ----
  const close = h("button", { type: "button", id: "sc-close", text: "Schließen" }), body = h("div", { class: "sc-body", id: "sc-body" }), foot = h("div", { class: "sc-foot" });
  const dlg = h("dialog", { class: "sheet-dialog sc", id: "sc-dlg", "aria-label": "Warenkorb aus deinem Plan" }, h("div", { class: "sheet-head" }, h("h2", { text: "Warenkorb aus deinem Plan" }), close), body, foot);
  document.body.append(dlg);
  close.addEventListener("click", () => dlg.close());
  const act = (fn: () => void) => { fn(); message = null; store(); refresh(); };
  const button = (text: string, attrs: Record<string, string>, fn: () => void) => { const b = h("button", { type: "button", text, ...attrs }); b.addEventListener("click", fn); return b; };
  const picture = (x: Offer) => { const u = imageUrl(x.article, 160), i = u ? h("img", { src: u, alt: "", loading: "lazy", decoding: "async" }) : h("span", { class: "sc-noimg" }); i.addEventListener("error", () => i.replaceWith(h("span", { class: "sc-noimg" }))); return i; };
  const link = (x: Offer) => h("a", { href: articleUrl(x.article), target: "_blank", rel: "noopener", text: x.article.name });
  /** Grundpreis für alles mit Länge (§ 4 PAngV), bei mehreren Längen je Länge */
  const perMetre = (x: Offer) => { const l = x.takes.filter((t) => t.metres > 0 && t.metres !== 1), one = (t: Take) => euro(t.variant.price / t.metres); return !l.length ? "" : `${l.length === 1 ? one(l[0]) : l.map((t) => `${de(t.metres)} m: ${one(t)}`).join(", ")} pro Meter`; };
  /** Shop-Preis daneben, wenn der Kunde weniger zahlt */
  const before = (x: Offer) => { const n = x.takes.reduce((k, t) => k + t.count * (t.variant.list ?? t.variant.price), 0); return n > x.price + 0.004 ? h("small", { class: "sc-was" }, "statt ", h("s", { text: euro(n) })) : null; };
  const tax = () => (net() ? "netto" : "inkl. MwSt.");
  const facts = (x: Offer) => [choiceText(x), x.form === "piece" ? "" : x.rest > 0.005 ? `${de(x.rest)} m bleiben übrig` : "geht genau auf"].filter(Boolean).join(" · ");

  function offerCard(r: Row, x: Offer, i: number): HTMLElement {
    const on = r.offer?.id === x.id, b = h("button", { type: "button", class: "sc-offer", "aria-pressed": String(on), id: `sc-o-${needs.items.indexOf(r.m.need)}-${i}` }, picture(x),
      h("span", {}, h("b", { text: x.article.name }), h("small", { text: [takeText(x), facts(x)].join(" · ") }), h("small", { class: "sc-base", text: perMetre(x) }), x.note ? h("small", { class: "sc-note", text: x.note }) : null), h("span", { class: "sc-cost" }, h("strong", { text: euro(x.price) }), before(x)));
    b.addEventListener("click", () => act(() => { saved.picks[r.m.need.key] = x.id; more.delete(r.m.need.key); }));
    return b;
  }
  function stepCard(r: Row, x: Offer): HTMLElement {
    const s = plan(), part = partOf(r.m.need), tip = r.choices.find((c) => c.offer.id === x.id), n = r.picked.find((y) => y.id === x.id) ? (needs.ask?.tier[part!] ? r.m.need.qty ?? 1 : s.amounts[x.id] ?? 0) : 0, pack = x.takes[0].variant.pack, one = pieceOffer(x.takes[0].article, x.takes[0].variant, 1), set = (v: number) => act(() => {
      // Ab hier zählt die eigene Auswahl, der Vorschlag wird zur festen Stückzahl
      const tier = part && needs.ask?.tier[part];
      if (part && tier && s.ask) { for (const row of result!.rows) if (partOf(row.m.need) === part) { for (const y of row.m.offers) delete s.amounts[y.id]; for (const y of row.picked) s.amounts[y.id] = row.m.need.qty ?? 1; } delete s.ask.tier[part]; }
      if (v > 0) s.amounts[x.id] = v; else delete s.amounts[x.id]; });
    // Bei Ecken zählt der Bedarf in Stück; Kartons und Packungen rechnet das Angebot daraus
    return h("div", { class: `sc-offer sc-step${n ? " on" : ""}` }, picture(x), h("span", {}, tip ? h("em", { class: `sc-tier ${tip.tier}`, text: TIERS.find(([t]) => t === tip.tier)![1] }) : null, link(x), h("small", { text: [plainChoice(x), x.note, `${euro(one.price)}${pack > 1 || x.note ? " je Packung" : ""}`].filter(Boolean).join(" · ") }), tip ? h("small", { class: "sc-base", text: tip.why }) : null),
      h("span", { class: "sc-count", role: "group", "aria-label": `Anzahl ${x.article.name}` }, button("−", { "aria-label": "Weniger", ...(n ? {} : { disabled: "" }) }, () => set(n - 1)), h("b", { text: String(n) }), button("+", { "aria-label": "Mehr" }, () => set(n + 1))));
  }
  const needText = (r: Row) => { const n = r.m.need; return n.asked ? `${de(n.qty ?? 1)} Stück, nach deinen Antworten` : n.added ? `${n.spec} · so lang wie die Klimaleitung` : n.qty === null ? n.spec : n.unit === "m" ? `${n.spec} · ${n.pieces.length > 1 && n.pieces.length < 6 ? lengths(n.pieces) : `${de(Math.ceil(n.qty * 100 - 1e-4) / 100)} m`} im Plan` : `${n.spec} · ${de(n.qty)} im Plan`; };

  function rowOf(r: Row, i: number): HTMLElement {
    const { m, offer } = r, key = m.need.key, cb = h("input", { type: "checkbox", id: `sc-on-${i}`, "aria-label": `${m.need.text} in den Warenkorb` }) as HTMLInputElement;
    cb.checked = r.on; cb.addEventListener("change", () => act(() => { const s = plan(); s.off = s.off.filter((x) => x !== key); if (!cb.checked) s.off.push(key); }));
    const head = h("label", { class: "sc-need", for: `sc-on-${i}` }, cb, h("span", {}, h("b", { text: m.need.text }), h("small", { text: needText(r) })));
    const box = h("section", { class: `sc-row${r.on ? "" : " off"}` }, head);
    if (!r.on) return box;
    if (r.inside) { box.append(h("p", { class: "sc-in", text: insideText(m) })); return box; }
    if (offer) {
      box.append(h("div", { class: "sc-pick" }, picture(offer), h("div", {}, link(offer), h("small", { text: facts(offer) }), h("small", { class: "sc-base", text: perMetre(offer) }), saved.colour === "schwarz" && hasColour(m) && !isBlack(offer) && !m.offers.some(isBlack) ? h("small", { class: "sc-note", text: "In Schwarz gibt es das im Shop gerade nicht." }) : null, offer.note ? h("small", { class: "sc-note", text: offer.note }) : null), h("div", { class: "sc-sum" }, h("strong", { text: euro(offer.price) }), before(offer), h("small", { text: takeText(offer) }))));
      const rest = m.offers.filter((x) => x !== offer);
      if (rest.length) {
        const openNow = more.has(key);
        box.append(button(openNow ? "Auswahl schließen" : `Andere Auswahl (${rest.length})`, { class: "sc-more", id: `sc-more-${i}`, "aria-expanded": String(openNow) }, () => { if (openNow) more.delete(key); else more.add(key); draw(); }));
        if (openNow) box.append(h("div", { class: "sc-offers" }, ...rest.map((x, k) => offerCard(r, x, k))));
      }
    } else if (m.choose === "groesse") {
      box.append(h("p", { class: "sc-ask", text: m.need.what?.type === "cableduct" && !m.need.what.w ? "Im Plan steht noch keine Größe. Welcher Kanal soll es sein?" : "Diese Größe gibt es im Shop nicht. Diese hier sind größer. Passt eine davon?" }), h("div", { class: "sc-offers" }, ...m.offers.map((x, k) => offerCard(r, x, k))));
    } else {
      const all = more.has(key), tips = r.choices.map((c) => c.offer.id), order = [...m.offers].sort((a, b) => Number(tips.includes(b.id)) - Number(tips.includes(a.id))), list = all ? order : order.filter((x, k) => k < Math.max(3, tips.length) || r.picked.some((y) => y.id === x.id));
      box.append(h("p", { class: "sc-ask", text: m.choose === "ecke" ? "Innen oder außen um die Ecke? Wähle, wie viele du wovon brauchst." : "Welche soll es sein? Achte auf Maße und Tragkraft beim Artikel." }), h("div", { class: "sc-offers" }, ...list.map((x) => stepCard(r, x))));
      if (m.choose === "bauart" && m.need.what?.type === "pump") box.querySelector(".sc-ask")!.textContent = "Welche soll es sein? Achte darauf, dass sie zu deinem Innengerät passt.";
      if (m.offers.length > list.length || all) box.append(button(all ? "Weniger zeigen" : `Alle ${m.offers.length} zeigen`, { class: "sc-more", id: `sc-more-${i}` }, () => { if (all) more.delete(key); else more.add(key); draw(); }));
    }
    return box;
  }

  /** Das Kabel im Set hat vielleicht weniger Adern als im Plan, das steht dann dabei */
  function insideText(m: Match): string {
    const w = m.need.what, set = result!.rows.find((r) => isClimate(r.m.need))?.offer, k = w?.type === "power" && set ? setCores(set.article) : undefined;
    return k ? `Ist im KlimaSET dabei, dort als NYM-J ${k} × 1,5 mm².` : "Ist im KlimaSET dabei.";
  }

  /** Klimaleitung, Kabelkanal und der Rest stehen getrennt, jeder Teil mit seiner Summe */
  function sections(hits: Row[]): HTMLElement[] {
    const c = result!.climate, parts = (["klima", "geraet", "kanal", "rest"] as Group[]).map((g) => ({ g, l: hits.filter((r) => r.group === g) })).filter((p) => p.l.length), out: HTMLElement[] = [];
    for (const { g, l } of parts) {
      const title = g === "klima" ? "Klimaleitung" : g === "geraet" ? "Konsole und Kondensatpumpe" : g === "kanal" ? "Kabelkanal" : "Weiteres Material", rows = l.map((r) => rowOf(r, result!.rows.indexOf(r)));
      if (parts.length === 1 && g === "rest") { out.push(...rows); continue; }
      const box = h("section", { class: "sc-part", id: `sc-part-${g}`, "aria-label": title }, h("div", { class: "sc-title" }, h("h3", { text: title }), h("strong", { text: euro(cost(l)) })));
      if (g === "klima" && c) {
        const way = (v: Way, name: string, text: string, price: number | null) => { const b = button("", { id: `sc-way-${v}`, "aria-pressed": String(c.way === v), ...(price === null ? { disabled: "" } : {}) }, () => act(() => { saved.way = v; })); b.append(h("b", { text: name }), h("small", { text }), ...(price === null ? [] : [h("strong", { text: euro(price) })])); return b; };
        box.append(h("div", { class: "sc-way", role: "group", "aria-label": "KlimaSET oder einzeln" }, way("set", "KlimaSET", c.why || "alles zusammen, auf Länge", c.set), way("einzeln", "Einzeln", "jede Leitung für sich", c.single)));
      }
      if (g === "kanal") box.append(h("p", { class: "sc-hint", text: "Kabelkanal gibt es nur in ganzen Packungen. Du kannst ihn auch abwählen." }));
      box.append(...rows); out.push(box);
    }
    return out;
  }

  // ---- Fragen vor dem Warenkorb ----
  const title = dlg.querySelector("h2")!;
  function ask(): void {
    const s = needs.about; if (!s) return;
    const old = plan().ask, tip = advice(s), own = (part: "bracket" | "pump") => !!old && !old.tier[part] && !!result?.rows.some((r) => partOf(r.m.need) === part && r.picked.length);
    draft = old ? structuredClone(old) : NO_ANSWERS();
    // Der Plan geht vor, wenn dort inzwischen etwas anderes steht
    if (s.drawn && old?.seen !== s.seen) draft.place = s.drawn; draft.place ??= s.drawn || undefined;
    if (draft.place === "plan" && s.drawn !== "plan") draft.place = s.drawn || undefined;
    if (draft.pump === undefined || (s.pumps && old?.seen !== s.seen)) draft.pump = tip.pump;
    for (const part of ["bracket", "pump"] as const) if (!own(part)) draft.tier[part] ??= "empfohlen";
    draft.seen = s.seen; draw(); body.scrollTop = 0;
  }
  function endAsk(save: boolean): void {
    const s = plan(), a = save ? draft! : { ...(answered(needs.about) ?? NO_ANSWERS()), seen: needs.about!.seen }, rows = save ? drafted() : [];
    s.ask = a; draft = null; message = null;
    for (const r of rows) { const part = partOf(r.m.need)!; s.off = s.off.filter((k) => k !== r.m.need.key); if (a.tier[part]) for (const x of r.m.offers) delete s.amounts[x.id]; }
    store(); needs = read(); refresh(); body.scrollTop = 0;
  }
  /** Konsolen und Pumpen, wie sie mit dem Entwurf der Antworten herauskämen */
  function drafted(): Row[] { const n = read(draft!), c = listed(); return c ? rowsFor(matchAll(n.items.filter((x) => partOf(x)), c, saved.picks), "einzeln", n) : []; }
  function drawAsk(): void {
    const rows = drafted(), sum = rows.reduce((n, r) => n + r.picked.reduce((k, x) => k + x.price, 0), 0), open = !draft!.place;
    title.textContent = "Kurz gefragt";
    body.replaceChildren(...askView({ s: needs.about!, draft: draft!, rows, euro, picture, link, change: (fn) => { fn(draft!); draw(); } }));
    foot.replaceChildren(
      h("div", { class: "sc-total" }, h("strong", { text: open && !sum ? "Noch offen" : `+ ${euro(sum)}` }), h("small", { text: open ? "Tipp an, wo das Außengerät hinkommt." : sum ? `für ${["bracket", "pump"].filter((k) => rows.some((r) => partOf(r.m.need) === k && r.picked.length)).map((k) => (k === "pump" ? "Kondensatpumpe" : "Konsole")).join(" und ")}, ${tax()}` : "Es kommt nichts dazu." })),
      h("div", { class: "sc-go" }, button("Überspringen", { id: "sc-ask-skip" }, () => endAsk(false)), button("Weiter zur Liste", { id: "sc-ask-ok", class: "primary", ...(open ? { disabled: "" } : {}) }, () => endAsk(true))));
  }
  /** Zeile über der Liste: was geantwortet wurde, und zurück zu den Fragen */
  function askBar(): HTMLElement[] {
    const s = needs.about, a = needs.ask; if (!s) return [];
    const place = a?.place === "wand" ? "Außengerät an der Wand" : a?.place === "boden" ? "Außengerät auf dem Boden" : a?.place === "plan" ? "Außengeräte wie im Plan" : a?.place === "keine" ? "ohne Konsole" : "", water = a?.pump === undefined ? "" : a.pump ? "Kondenswasser mit Pumpe" : "Kondenswasser mit Gefälle", said = [place, water].filter(Boolean).join(", ");
    return [h("div", { class: "sc-asked" }, h("span", { text: said ? said[0].toUpperCase() + said.slice(1) : "Welche Konsole passt, und brauchst du eine Pumpe?" }), button(said ? "Ändern" : "Fragen beantworten", { id: "sc-ask-again" }, ask))];
  }

  /** Welche Preise hier stehen: Betriebe sehen ihren Rabatt, wer nicht angemeldet ist, den Weg dorthin */
  function priceBar(): HTMLElement[] {
    if (!ownPrices()) return [];
    const note = (title: string, text: string, cls = "") => [h("div", { class: `sc-prices${cls}`, id: "sc-prices", role: "status" }, h("b", { text: title }), h("span", { text }))], saved = result!.before - result!.price;
    if (unsure) return note("Deine eigenen Preise laden gerade nicht.", "Hier stehen die normalen Preise. Hast du einen Rabatt, zieht ihn der Warenkorb trotzdem ab.", " warn");
    if (access?.inCart) return note("Für dein Konto gelten eigene Preise.", "Hier stehen die normalen Preise. Deine siehst du im Warenkorb.");
    const less = saved > 0.004 ? `Dein Rabatt ist schon abgezogen, du sparst ${euro(saved).replace(" ", "\u00a0")}.` : "";
    if (access?.kind) return note(access.kind === "gewerbe" ? "Deine Gewerbepreise" : "Deine Händlerpreise", `${less || "Für diese Artikel hast du gerade keinen Rabatt."} Alle Preise netto.`);
    if (access) return less ? note("Deine Preise", less) : [];
    const program = programAccount();
    if (program && !memberKey()) return [h("p", { class: "sc-hint", id: "sc-login" }, "Kaufst du für deinen Betrieb? Melde dich mit deinem Shop-Konto an, dann stehen hier gleich deine Gewerbepreise. ", button("Anmelden", { id: "sc-signin" }, () => void program.signIn()))];
    return memberKey() ? [] : [h("p", { class: "sc-hint", id: "sc-login" }, "Kaufst du für deinen Betrieb? ", h("a", { href: `${SHOP}/konto`, target: "_blank", rel: "noopener", text: "Melde dich an" }), ", dann stehen hier gleich deine Gewerbepreise.")];
  }

  function draw(): void {
    if (!dlg.open) return;
    if (doubt || blind || older) { const top = body.scrollTop, focus = dlg.contains(document.activeElement) ? document.activeElement!.id : ""; if (older && !doubt && !blind) drawOlder(older); else drawDoubt(); body.scrollTop = top; if (focus) document.getElementById(focus)?.focus({ preventScroll: true }); return; }
    if (draft && result && needs.about) { const top = body.scrollTop, focus = dlg.contains(document.activeElement) ? document.activeElement!.id : ""; drawAsk(); body.scrollTop = top; if (focus) document.getElementById(focus)?.focus({ preventScroll: true }); return; }
    title.textContent = "Warenkorb aus deinem Plan";
    const top = body.scrollTop, focus = dlg.contains(document.activeElement) ? document.activeElement!.id : "";
    if (!needs.items.length) { body.replaceChildren(h("p", { class: "sc-empty", text: "Noch ist nichts gezeichnet. Zeichne eine Leitung und gib ihr eine Größe, dann stehen hier die passenden Artikel." })); foot.replaceChildren(); return; }
    if (!result) {
      body.replaceChildren(failed ? h("div", { class: "sc-empty" }, h("p", { text: failed }), button("Noch einmal versuchen", { id: "sc-retry", class: "primary" }, () => { failed = ""; draw(); void fetchCatalog(); })) : h("p", { class: "sc-empty", role: "status", text: "Artikel werden aus dem Shop geladen …" }));
      foot.replaceChildren(); return;
    }
    const c = listed()!, hits = result.rows.filter((r) => r.m.offers.length), rest = result.rows.filter((r) => !r.m.offers.length), at = atShop();
    const anyLine = hits.some((r) => ["pair", "cold", "drain", "power", "water"].includes(r.m.need.what?.type ?? ""));
    // Farbe umstellen gilt für alles: eigene Auswahl bei Leitungen und Kanälen beginnt dann neu
    const paint = (v: Colour) => act(() => { saved.colour = v; for (const r of result!.rows) if (hasColour(r.m)) delete saved.picks[r.m.need.key]; });
    body.replaceChildren(
      ...priceBar(),
      ...askBar(),
      ...(hits.some((r) => hasColour(r.m)) ? [h("div", { class: "sc-spare", role: "group", "aria-label": "Farbe der Leitungen" }, h("span", { text: "Farbe der Leitungen" }), ...([["weiss", "Weiß"], ["schwarz", "Schwarz"]] as [Colour, string][]).map(([v, t]) => button(t, { id: `sc-colour-${v}`, class: `sc-colour ${v}`, "aria-pressed": String(saved.colour === v) }, () => paint(v))))] : []),
      ...(anyLine ? [h("div", { class: "sc-spare", role: "group", "aria-label": "Reserve je Leitungsstück" }, h("span", { text: "Reserve je Leitungsstück" }), ...SPARE.map(([v, t]) => button(t, { id: `sc-spare-${String(v).replace(".", "")}`, "aria-pressed": String(saved.spare === v) }, () => act(() => { saved.spare = v; }))))] : []),
      ...sections(hits),
      ...(rest.length ? [h("section", { class: "sc-rest" }, h("h3", { text: "Noch ohne Artikel" }), h("ul", {}, ...rest.map((r) => h("li", {}, h("b", { text: r.m.need.text }), h("span", { text: needText(r) }), h("small", { text: r.m.none }), r.m.need.open || !/keinen passenden Artikel/.test(r.m.none) ? null : h("a", { href: searchUrl(r.m.need.text), target: "_blank", rel: "noopener", text: "Im Shop suchen" })))))] : []),
      ...(result.devices ? [h("p", { class: "sc-hint", text: `Klima- und Heizgeräte sind nicht dabei (${de(result.devices)} im Plan).` })] : []),
      h("div", { class: "sc-fine" }, ...["Längen kommen aus deiner Zeichnung. Bitte prüfe sie vor der Bestellung.", ...(c.date ? [`Preise vom ${dateDe(c.date)}, es gilt der Preis im Warenkorb.`] : []), ...(at ? ["Der Shop merkt sich den Warenkorb mit einem Cookie. Übertragen werden nur Artikel und Mengen, nicht dein Plan."] : [])].map((text) => h("p", { class: "sc-hint", text }))),
    );
    const n = Object.keys(result.want).length, state = inCart(), long = result.takes.some((t) => t.article.long), small = result.takes.some((t) => t.variant.pack > 1 && !(access?.kind === "dropshipping" && access.rates.has(t.article.id))) && result.price < MIN_ORDER;
    const off = result.project;
    const go = button(busy ? "Einen Moment …" : state === "aktuell" ? "Liegt im Warenkorb" : state === "alt" ? "Warenkorb aktualisieren" : "In den Warenkorb", { id: "sc-go", class: "primary", ...(busy || state === "aktuell" || (!n && state !== "alt") ? { disabled: "" } : {}) }, () => void put());
    go.prepend(icon("cart", 20));
    foot.replaceChildren(
      ...(message ? [h("p", { class: `sc-msg${message.bad ? " bad" : ""}`, role: "status", text: message.text })] : []),
      h("div", { class: "sc-total" }, ...(off ? [h("div", { class: "sc-less", id: "sc-less" }, h("span", { text: "Artikel" }), h("span", { text: euro(result.price) }), h("b", { text: `Projektrabatt ${de(off.percent)} %` }), h("b", { text: `−${euro(off.amount)}` }))] : []), h("strong", { text: euro(result.price - (off?.amount ?? 0)) }), h("small", { text: `${plural(n, "Artikel", "Artikel")}, ${net() ? "netto, zzgl. Versand" : "inkl. MwSt., zzgl. Versand"}${long ? " und einmal Zuschlag für Überlänge" : ""}` }), off ? h("small", { text: `${off.partly ? "Nicht jeder Artikel ist rabattiert. " : ""}Es gilt der Preis im Warenkorb.` }) : null, net() ? h("small", { text: `Mit ${Math.round((VAT - 1) * 100)} % MwSt. sind es ${money(result.price)}.` }) : null, small ? h("small", { text: `Für Kleinteile gilt ein Mindestbestellwert von ${MIN_ORDER} €${net() ? " inkl. MwSt" : ""}.` }) : null),
      h("div", { class: "sc-go" }, ...(at ? [...(state ? [h("a", { class: "sc-link", id: "sc-cart", href: `${SHOP}/korb`, target: "_blank", rel: "noopener", text: "Warenkorb öffnen" })] : []), go]
        : [h("small", { text: programAccount() ? "In den Warenkorb legen geht im Browser auf shop-bkb.de. Speichere den Plan hier als Datei und öffne ihn dort." : "In den Warenkorb legen geht im Programm auf shop-bkb.de. Speichere den Plan hier als Datei und öffne ihn dort. Angemeldete Betriebe sehen dort auch gleich ihre eigenen Preise." }), h("a", { class: "sc-link main", id: "sc-shop", href: `${SHOP}/cad/planung.html${programAccount() ? "?browser" : ""}`, target: "_blank", rel: "noopener", text: "Programm im Shop öffnen" })])),
    );
    body.scrollTop = top; if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }

  // ---- Keine Antwort vom Shop: nachfragen statt wiederholen (cartGuard.ts) ----
  let doubt: Doubt | null = null, blind = false, totals: Wanted = {};
  const nameOf = (key: string) => doubt?.open.names[key] || fullName(key);
  /** Name mit Länge und Farbe, sonst heißen zwei Zeilen gleich */
  function fullName(key: string): string {
    const [id, vid] = key.split("|"), a = catalog()?.articles.find((x) => x.id === id), v = a?.variants.find((x) => x.id === vid);
    return a ? [a.name, v ? choiceOf(a, v) : ""].filter(Boolean).join(", ") : "Artikel";
  }
  function wonder(d: Doubt | null): void {
    // Kam sichtbar nichts an, steht die gewünschte Menge schon da, sonst das, was im Korb liegt
    doubt = d; blind = false; totals = d ? Object.fromEntries(Object.entries(d.have).map(([k, n]) => [k, n === d.open.before[k] ? d.open.target[k] : n])) : {};
  }
  function drawDoubt(): void {
    title.textContent = "Bitte kurz prüfen";
    const later = button("Später", { id: "sc-doubt-later" }, () => dlg.close());
    if (!doubt) {
      body.replaceChildren(h("p", { class: "sc-q-intro", role: "status", text: "Der Shop hat nicht geantwortet. Ob deine Artikel im Warenkorb angekommen sind, ist noch nicht sicher. Es wird nichts doppelt hineingelegt. Sobald du wieder Internet hast, sieh bitte nach." }));
      foot.replaceChildren(h("div", { class: "sc-total" }), h("div", { class: "sc-go" }, later, button(busy ? "Einen Moment …" : "Nachsehen", { id: "sc-doubt-look", class: "primary", ...(busy ? { disabled: "" } : {}) }, () => void checkDoubt())));
      return;
    }
    const d = doubt, keys = Object.keys(d.open.target);
    body.replaceChildren(
      h("p", { class: "sc-q-intro", text: "Die Verbindung zum Shop ist abgebrochen. Ob alles angekommen ist, lässt sich nicht sicher sagen. Wie viele sollen insgesamt im Warenkorb liegen?" }),
      ...keys.map((k, i) => {
        const set = (n: number) => { totals[k] = Math.max(0, n); draw(); }, n = totals[k];
        return h("div", { class: "sc-offer sc-doubt", "data-key": k }, h("span", {}, h("b", { text: nameOf(k) }), h("small", { text: `Jetzt im Warenkorb: ${d.have[k]}` }), h("small", { class: "sc-base", text: `Vorher: ${d.open.before[k]}, mit deinem Plan: ${d.open.target[k]}` })),
          h("span", { class: "sc-count", role: "group", "aria-label": `Anzahl ${nameOf(k)}` }, button("−", { id: `sc-doubt-${i}-less`, "aria-label": "Weniger", ...(n && !busy ? {} : { disabled: "" }) }, () => set(n - 1)), h("b", { text: String(n) }), button("+", { id: `sc-doubt-${i}-more`, "aria-label": "Mehr", ...(busy ? { disabled: "" } : {}) }, () => set(n + 1))));
      }));
    foot.replaceChildren(
      ...(message ? [h("p", { class: `sc-msg${message.bad ? " bad" : ""}`, role: "status", text: message.text })] : []),
      h("div", { class: "sc-total" }, h("a", { class: "sc-link", id: "sc-cart", href: `${SHOP}/korb`, target: "_blank", rel: "noopener", text: "Warenkorb ansehen" })),
      h("div", { class: "sc-go" }, later, button(busy ? "Einen Moment …" : "Mengen übernehmen", { id: "sc-doubt-ok", class: "primary", ...(busy ? { disabled: "" } : {}) }, () => void cartJob((c) => settle(shopCart(c.client), d, { ...totals }), "Alles klar, so liegt es jetzt im Warenkorb."))));
  }
  // ---- Der Warenkorb wurde schon mit einem anderen Stand dieses Plans gefüllt: nichts von selbst ändern ----
  let older: Older | null = null;
  function drawOlder(d: Older): void {
    title.textContent = "Ist dieser Plan noch aktuell?";
    const keys = [...new Set([...Object.keys(d.items), ...Object.keys(d.want)])].filter((k) => (d.items[k] ?? 0) !== (d.want[k] ?? 0)), off: Record<string, string> = busy ? { disabled: "" } : {};
    body.replaceChildren(
      h("p", { class: "sc-q-intro", text: "Der Warenkorb wurde schon mit einem anderen Stand von diesem Plan gefüllt, zum Beispiel in einem zweiten Fenster. Der Plan hier kann deshalb älter sein. Welche Mengen sollen gelten?" }),
      ...keys.map((k) => h("div", { class: "sc-offer sc-doubt", "data-key": k }, h("span", {}, h("b", { text: fullName(k) }), h("small", { text: `Aus dem Plan im Warenkorb: ${d.items[k] ?? 0}` }), h("small", { text: `Mit dem Plan hier: ${d.want[k] ?? 0}` })))));
    foot.replaceChildren(
      ...(message ? [h("p", { class: `sc-msg${message.bad ? " bad" : ""}`, role: "status", text: message.text })] : []),
      h("div", { class: "sc-total" }, h("a", { class: "sc-link", id: "sc-cart", href: `${SHOP}/korb`, target: "_blank", rel: "noopener", text: "Warenkorb ansehen" })),
      h("div", { class: "sc-go" }, button(busy ? "Einen Moment …" : "Diesen Plan nehmen", { id: "sc-older-take", ...off }, () => void put(d.stand)),
        button("Warenkorb so lassen", { id: "sc-older-keep", class: "primary", ...off }, () => { older = null; message = { bad: false, text: "Der Warenkorb ist unverändert." }; refresh(); })));
  }
  /** Ist von vorhin oder aus einem anderen Fenster noch etwas offen? */
  async function checkDoubt(): Promise<void> {
    const c = catalog(); if (busy || !c || !atShop() || !(openNote() || doubt || blind)) return;
    busy = true; draw();
    try { const d = await unsettled(shopCart(c.client)); if (!d || JSON.stringify(d) !== JSON.stringify(doubt)) wonder(d); } catch (e) { console.warn(e); doubt = null; blind = !!openNote(); }
    busy = false; refresh();
  }
  /** Eine Änderung am Warenkorb, danach die Rückmeldung */
  async function cartJob(run: (c: Catalog) => Promise<Outcome>, good: string): Promise<void> {
    const c = catalog(); if (busy || !c) return;
    const again = !!doubt, names = (l: string[]) => l.map(nameOf).join(", ");
    busy = true; message = null; draw();
    try {
      const x = await run(c);
      older = x.kind === "older" ? x.older : null;
      if (x.kind === "older") wonder(null);
      else if (x.kind === "doubt") { wonder(x.doubt); if (again) message = { bad: true, text: "Der Warenkorb hat sich geändert oder der Shop hat wieder nicht geantwortet. Bitte prüfe die Mengen noch einmal." }; }
      else {
        const all = x.cart ? `Dein Warenkorb: ${euro(x.cart.total)}${net() ? " netto" : ""}.` : "";
        message = x.failed.length ? { bad: true, text: `Das ging nicht: ${names(x.failed)}. Vielleicht ist es gerade ausverkauft. Alles andere liegt im Warenkorb. ${all}` }
          : x.extra.length ? { bad: true, text: `Im Warenkorb liegen mehr Stück als erwartet: ${names(x.extra)}. Bitte prüfe die Menge dort. ${all}` }
          : { bad: false, text: `${good} ${all}`.trim() };
        wonder(null);
      }
    } catch (e) {
      console.warn(e);
      if (openNote()) { doubt = null; blind = true; } else message = { bad: true, text: "Der Warenkorb ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal." };
    }
    busy = false; refresh(); void checkAccess();
  }
  let hold = 0;
  async function put(over?: string): Promise<void> {
    if (busy || !result || performance.now() < hold) return;
    // Der Plan kann sich seit der gezeigten Liste geändert haben (gemeinsamer Raum, Kamera): erst zeigen, dann hineinlegen
    const shown = result.want; clearTimeout(timer); changed();
    if (!result || !sameWant(shown, result.want)) {
      older = null; message = { bad: true, text: "Der Plan hat sich gerade geändert. Es wurde nichts in den Warenkorb gelegt. Bitte prüfe die neue Liste." };
      // Ein Doppelklick soll die neue Liste nicht ungesehen übernehmen
      hold = performance.now() + 700; draw(); return;
    }
    const want = { ...result.want }, names = Object.fromEntries(Object.keys(want).map((k) => [k, fullName(k)])), id = editor.project.pages[0].id, old = plan().cart, at = editor.project.cartFill, next = newId("korb");
    // Die Kennung kommt auch dann in den Plan, wenn die Antwort vom Shop ausbleibt
    const fill = async (c: Catalog) => { try { return await putPlan(shopCart(c.client), id, want, names, old, { at, next, over }); } finally { if (editor.project.pages[0].id === id && filledBy(id, next)) editor.setCartFill(next); } };
    await cartJob(fill, Object.keys(want).length ? "Liegt im Warenkorb." : "Aus diesem Plan liegt nichts mehr im Warenkorb.");
  }
  // Ein anderes Fenster hat den Korb geändert
  window.addEventListener("storage", (e) => { if (e.key !== SHARE_KEY && e.key !== OPEN_KEY && e.key !== null) return; refresh(); if (dlg.open) void checkDoubt(); });

  function refresh(): void { const c = listed(); needs = read(); result = c ? compute(c) : null; drawPill(); draw(); }
  async function fetchCatalog(): Promise<void> {
    try { await Promise.all([loadCatalog(), askAccess()]); failed = ""; } catch (e) { console.warn(e); failed = "Die Artikel aus dem Shop lassen sich gerade nicht laden. Bist du mit dem Internet verbunden?"; }
    refresh(); if (dlg.open) void checkDoubt();
  }
  let timer = 0, tried = false;
  const changed = () => {
    noticeLines(); needs = read(); if (!needs.about) draft = null;
    // Unter der Adresse des Shops laden, sobald etwas gezeichnet ist; woanders erst, wenn man das Fenster öffnet
    if (needs.items.length && !catalog() && !tried && atShop()) { tried = true; void fetchCatalog(); }
    refresh();
  };
  editor.onChange(() => { message = null; older = null; clearTimeout(timer); timer = window.setTimeout(changed, 400); });
  function open(): void {
    o.help(); needs = read(); more = new Set(); message = null; older = null;
    if (!dlg.open) dlg.showModal();
    draft = null; refresh();
    // Klimaanlage im Plan und noch nicht gefragt (oder Konsolen im Plan geändert): erst die Fragen, dann die Liste
    if (needs.about && needs.items.length && !needs.ask) ask();
    if ((needs.items.length || openNote()) && !catalog()) void fetchCatalog(); else { void checkAccess(); void checkDoubt(); }
  }
  /** Inzwischen an- oder abgemeldet, vielleicht in einem anderen Fenster? Dann gelten andere Preise. */
  async function checkAccess(): Promise<void> {
    if (!ownPrices() || !catalog() || (memberKey() === whose && !unsure)) return;
    const old = access, was = unsure; await askAccess();
    if (access !== old || unsure !== was) refresh();
  }
  window.addEventListener("focus", () => void checkAccess());
  programAccount()?.onChange(() => void checkAccess().then(refresh));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void checkAccess(); });
  o.button.addEventListener("click", open);
  changed();
  /** für „Aus dem Leitungsplan“ beim Angebot in der Betriebs-App */
  async function lines(): Promise<ShopLine[]> {
    needs = read(); if (!needs.items.length) return [];
    await Promise.all([loadCatalog(), askAccess()]);
    return compute(listed()!).rows.filter((r) => r.on).map((r) => ({
      from: r.m.need.from ?? [], text: r.m.need.text, spec: r.m.need.spec, qty: r.m.need.qty, unit: r.m.need.unit, inside: r.inside,
      takes: r.inside ? [] : [...(r.offer?.takes ?? []), ...r.picked.flatMap((p) => p.takes)].map((t) => [t.article.id, t.variant.id, t.count]),
    }));
  }
  return { open, lines };
}
