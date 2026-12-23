/**
 * „Warenkorb“ in der Leitungsplanung: Beim Zeichnen füllt sich eine Liste mit passenden Artikeln aus dem Shop.
 * In den Warenkorb kommt etwas erst, wenn der Nutzer auf den Knopf tippt.
 */
import { h } from "../klima/dom";
import { icon } from "../icons";
import type { PlanEditor } from "../plan/editor";
import { MIN_ORDER, SHOP, articleUrl, atShop, catalog, imageUrl, loadCatalog, searchUrl, type Catalog } from "./catalog";
import { putInCart, type Wanted } from "./cart";
import { keepFree, type Drawn } from "./place";
import { chosen, hasColour, isBlack, matchAll, pieceOffer, type Colour, type Match, type Offer, type Take } from "./match";
import { byWay, inSet, isClimate, isSet, withCompanions, type Way } from "./climate";
import { needsOf } from "./needs";
import "./shop.css";

type Group = "klima" | "kanal" | "rest";
const KEY = "bkbcadx.shop.korb", MAX_PLANS = 30, SPARE: [number, string][] = [[0, "ohne"], [0.5, "0,5 m"], [1, "1 m"]];
interface PlanState { off: string[]; /** selbst gewählte Stückzahlen je Angebot */ amounts: Record<string, number>; cart: { cart: string; items: Wanted } | null }
interface Saved { picks: Record<string, string>; colour: Colour; spare: number; way: Way; plans: Record<string, PlanState> }
function load(): Saved {
  const s: Saved = { picks: {}, colour: "weiss", spare: 0, way: "set", plans: {} };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (o) { s.picks = o.picks ?? {}; s.colour = o.colour === "schwarz" ? "schwarz" : "weiss"; s.way = o.way === "einzeln" ? "einzeln" : "set"; s.spare = SPARE.some(([v]) => v === o.spare) ? o.spare! : 0; for (const [k, v] of Object.entries(o.plans ?? {})) s.plans[k] = { off: v.off ?? [], amounts: v.amounts ?? {}, cart: v.cart?.cart ? v.cart : null }; }
  } catch { /* unlesbar: von vorn */ }
  return s;
}
const euro = (n: number) => `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`, de = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
const dateDe = (iso: string) => iso.split("-").reverse().join(".");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const choiceText = (o: Offer) => (/^(Überwurfmutter )?JA$/i.test(o.choice) ? "mit Überwurfmutter" : /^(Überwurfmutter )?NEIN$/i.test(o.choice) ? "ohne Überwurfmutter" : o.choice);
const lengths = (mm: number[]) => { const c = new Map<string, number>(); for (const p of mm) { const t = `${de(Math.ceil(p / 10 - 1e-4) / 100)} m`; c.set(t, (c.get(t) ?? 0) + 1); } return [...c].map(([t, n]) => (n > 1 ? `${n} × ${t}` : t)).join(" + "); };
const takeText = (o: Offer) => o.takes.map((t) => (t.metres ? `${t.count} × ${de(t.metres)} m` : t.variant.pack > 1 ? `${plural(t.count / t.variant.pack, "Packung", "Packungen")} zu ${t.variant.pack} Stück` : `${t.count} ×`)).join(" + ");

export function setupShop(o: { editor: PlanEditor; host: HTMLElement; button: HTMLElement; toast: (t: string) => void; help: () => void; viewport: () => { toScreen(p: { x: number; y: number }): { x: number; y: number } } }): { open: () => void } {
  const { editor } = o, saved = load();
  const plan = (): PlanState => (saved.plans[editor.project.pages[0].id] ??= { off: [], amounts: {}, cart: null });
  const store = () => {
    const id = editor.project.pages[0].id, mine = saved.plans[id]; delete saved.plans[id]; if (mine) saved.plans[id] = mine;
    for (const k of Object.keys(saved.plans).slice(0, -MAX_PLANS)) delete saved.plans[k];
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* voll: gilt bis zum Schließen */ }
  };

  interface Row { m: Match; on: boolean; offer: Offer | null; /** selbst gewählte Stücke */ picked: Offer[]; group: Group; /** steckt schon im KlimaSET */ inside: boolean }
  interface Result { rows: Row[]; devices: number; takes: Take[]; want: Wanted; price: number; open: number; /** Klimaleitung im Plan: welcher Weg gilt, was kostet er */ climate: { way: Way; set: number | null; single: number; why: string } | null }
  const read = () => { const n = needsOf(editor.project); return { ...n, items: withCompanions(n.items) }; };
  let result: Result | null = null, needs = read(), failed = "", busy = false, message: { text: string; bad: boolean; total?: number } | null = null, more = new Set<string>();

  const cost = (rows: Row[]) => rows.reduce((n, r) => n + (r.on && !r.inside ? [...(r.offer ? [r.offer] : []), ...r.picked].reduce((k, x) => k + x.price, 0) : 0), 0);
  function rowsFor(all: Match[], way: Way): Row[] {
    const s = plan(), main = all.find((m) => isClimate(m.need)), pair = main ? chosen(byWay(main, way), saved.picks, saved.colour) : null;
    const set = way === "set" && pair && !s.off.includes(main!.need.key) ? pair : null;
    return all.map((x): Row => {
      const m = byWay(x, way), several = m.choose === "bauart" || m.choose === "ecke", offer = several ? null : chosen(m, saved.picks, saved.colour);
      const picked = several ? m.offers.filter((y) => s.amounts[y.id]).map((y) => { const t = y.takes[0]; return pieceOffer(t.article, t.variant, s.amounts[y.id]); }) : [];
      return { m, offer, picked, on: !s.off.includes(m.need.key), group: groupOf(m), inside: !!set && inSet(m.need, set) };
    });
  }
  const groupOf = (m: Match): Group => { const w = m.need.what; return w?.type === "cableduct" || w?.type === "corner" ? "kanal" : isClimate(m.need) || m.need.along ? "klima" : "rest"; };
  function compute(c: Catalog): Result {
    const all = matchAll(needs.items, c, saved.picks, saved.spare, saved.colour), main = all.find((m) => isClimate(m.need));
    const sets = main?.offers.some(isSet), why = !main ? "" : saved.colour === "schwarz" ? "gibt es nur in Weiß" : !sets ? "nicht in dieser Länge" : "", way: Way = main && !why ? saved.way : "einzeln";
    const rows = rowsFor(all, way), climateRows = (l: Row[]) => l.filter((r) => r.group === "klima");
    const climate = main ? { way, set: why ? null : cost(climateRows(rowsFor(all, "set"))), single: cost(climateRows(rowsFor(all, "einzeln"))), why } : null;
    const takes = rows.flatMap((r) => (r.on && !r.inside ? [...(r.offer?.takes ?? []), ...r.picked.flatMap((p) => p.takes)] : [])), want: Wanted = {};
    for (const t of takes) { const k = `${t.article.id}|${t.variant.id}`; want[k] = (want[k] ?? 0) + t.count; }
    return { rows, devices: needs.devices, takes, want, price: takes.reduce((n, t) => n + t.count * t.variant.price, 0), open: rows.filter((r) => r.on && !r.inside && !r.offer && !r.picked.length && (r.m.need.open || r.m.choose)).length, climate };
  }
  /** liegt im Korb noch das, was der Plan jetzt braucht? */
  const inCart = (): "" | "alt" | "aktuell" => {
    const c = plan().cart; if (!c || !Object.keys(c.items).length) return "";
    const w = result?.want ?? {}, keys = new Set([...Object.keys(w), ...Object.keys(c.items)]);
    return [...keys].every((k) => w[k] === c.items[k]) ? "aktuell" : "alt";
  };

  // ---- Knopf auf der Zeichenfläche: erst da, wenn Artikel gefunden sind, und immer an einer freien Stelle ----
  const label = h("span"), pill = h("button", { type: "button", class: "sc-pill", id: "sc-pill" }, label);
  pill.prepend(icon("cart", 18)); pill.hidden = true; o.host.append(pill);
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
  function drawPill(): void {
    const n = result ? Object.keys(result.want).length : 0, state = inCart();
    pill.hidden = !needs.items.length || !(n || state);
    if (pill.hidden) return;
    label.textContent = n ? euro(result!.price) : "Warenkorb";
    const sub = state === "aktuell" ? "liegt im Warenkorb" : n ? `${plural(n, "Artikel", "Artikel")}${result!.open ? `, ${result!.open} offen` : ""}` : "Warenkorb aktualisieren";
    pill.title = `Passende Artikel aus dem Shop ansehen: ${sub}`; pill.setAttribute("aria-label", `Warenkorb, ${label.textContent}, ${sub}`);
    place.settle(true);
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
  const facts = (x: Offer) => [choiceText(x), x.form === "piece" ? "" : x.rest > 0.005 ? `${de(x.rest)} m bleiben übrig` : "geht genau auf"].filter(Boolean).join(" · ");

  function offerCard(r: Row, x: Offer, i: number): HTMLElement {
    const on = r.offer?.id === x.id, b = h("button", { type: "button", class: "sc-offer", "aria-pressed": String(on), id: `sc-o-${needs.items.indexOf(r.m.need)}-${i}` }, picture(x),
      h("span", {}, h("b", { text: x.article.name }), h("small", { text: [takeText(x), facts(x)].join(" · ") }), h("small", { class: "sc-base", text: perMetre(x) }), x.note ? h("small", { class: "sc-note", text: x.note }) : null), h("strong", { text: euro(x.price) }));
    b.addEventListener("click", () => act(() => { saved.picks[r.m.need.key] = x.id; more.delete(r.m.need.key); }));
    return b;
  }
  function stepCard(x: Offer): HTMLElement {
    const s = plan(), n = s.amounts[x.id] ?? 0, pack = x.takes[0].variant.pack, one = pieceOffer(x.takes[0].article, x.takes[0].variant, 1), set = (v: number) => act(() => { if (v > 0) s.amounts[x.id] = v; else delete s.amounts[x.id]; });
    // Bei Ecken zählt der Bedarf in Stück; Kartons und Packungen rechnet das Angebot daraus
    return h("div", { class: `sc-offer sc-step${n ? " on" : ""}` }, picture(x), h("span", {}, link(x), h("small", { text: [x.choice, x.note, `${euro(one.price)}${pack > 1 || x.note ? " je Packung" : ""}`].filter(Boolean).join(" · ") })),
      h("span", { class: "sc-count", role: "group", "aria-label": `Anzahl ${x.article.name}` }, button("−", { "aria-label": "Weniger", ...(n ? {} : { disabled: "" }) }, () => set(n - 1)), h("b", { text: String(n) }), button("+", { "aria-label": "Mehr" }, () => set(n + 1))));
  }
  const needText = (r: Row) => { const n = r.m.need; return n.added ? `${n.spec} · so lang wie die Klimaleitung` : n.qty === null ? n.spec : n.unit === "m" ? `${n.spec} · ${n.pieces.length > 1 && n.pieces.length < 6 ? lengths(n.pieces) : `${de(Math.ceil(n.qty * 100 - 1e-4) / 100)} m`} im Plan` : `${n.spec} · ${de(n.qty)} im Plan`; };

  function rowOf(r: Row, i: number): HTMLElement {
    const { m, offer } = r, key = m.need.key, cb = h("input", { type: "checkbox", id: `sc-on-${i}`, "aria-label": `${m.need.text} in den Warenkorb` }) as HTMLInputElement;
    cb.checked = r.on; cb.addEventListener("change", () => act(() => { const s = plan(); s.off = s.off.filter((x) => x !== key); if (!cb.checked) s.off.push(key); }));
    const head = h("label", { class: "sc-need", for: `sc-on-${i}` }, cb, h("span", {}, h("b", { text: m.need.text }), h("small", { text: needText(r) })));
    const box = h("section", { class: `sc-row${r.on ? "" : " off"}` }, head);
    if (!r.on) return box;
    if (r.inside) { box.append(h("p", { class: "sc-in", text: insideText(m) })); return box; }
    if (offer) {
      box.append(h("div", { class: "sc-pick" }, picture(offer), h("div", {}, link(offer), h("small", { text: facts(offer) }), h("small", { class: "sc-base", text: perMetre(offer) }), saved.colour === "schwarz" && hasColour(m) && !isBlack(offer) && !m.offers.some(isBlack) ? h("small", { class: "sc-note", text: "In Schwarz gibt es das im Shop gerade nicht." }) : null, offer.note ? h("small", { class: "sc-note", text: offer.note }) : null), h("div", { class: "sc-sum" }, h("strong", { text: euro(offer.price) }), h("small", { text: takeText(offer) }))));
      const rest = m.offers.filter((x) => x !== offer);
      if (rest.length) {
        const openNow = more.has(key);
        box.append(button(openNow ? "Auswahl schließen" : `Andere Auswahl (${rest.length})`, { class: "sc-more", id: `sc-more-${i}`, "aria-expanded": String(openNow) }, () => { if (openNow) more.delete(key); else more.add(key); draw(); }));
        if (openNow) box.append(h("div", { class: "sc-offers" }, ...rest.map((x, k) => offerCard(r, x, k))));
      }
    } else if (m.choose === "groesse") {
      box.append(h("p", { class: "sc-ask", text: m.need.what?.type === "cableduct" && !m.need.what.w ? "Im Plan steht noch keine Größe. Welcher Kanal soll es sein?" : "Diese Größe gibt es im Shop nicht. Diese hier sind größer. Passt eine davon?" }), h("div", { class: "sc-offers" }, ...m.offers.map((x, k) => offerCard(r, x, k))));
    } else {
      const all = more.has(key), list = all ? m.offers : m.offers.filter((x, k) => k < 3 || plan().amounts[x.id]);
      box.append(h("p", { class: "sc-ask", text: m.choose === "ecke" ? "Innen oder außen um die Ecke? Wähle, wie viele du wovon brauchst." : "Welche soll es sein? Achte auf Maße und Tragkraft beim Artikel." }), h("div", { class: "sc-offers" }, ...list.map((x) => stepCard(x))));
      if (m.choose === "bauart" && m.need.what?.type === "pump") box.querySelector(".sc-ask")!.textContent = "Welche soll es sein? Achte darauf, dass sie zu deinem Innengerät passt.";
      if (m.offers.length > list.length || all) box.append(button(all ? "Weniger zeigen" : `Alle ${m.offers.length} zeigen`, { class: "sc-more", id: `sc-more-${i}` }, () => { if (all) more.delete(key); else more.add(key); draw(); }));
    }
    return box;
  }

  /** Das Kabel im Set hat vielleicht weniger Adern als im Plan, das steht dann dabei */
  function insideText(m: Match): string {
    const w = m.need.what, set = result!.rows.find((r) => isClimate(r.m.need))?.offer, k = w?.type === "power" && set ? /NYM-J (\d)\s*x\s*1[,.]5/.exec(set.article.name)?.[1] : undefined;
    return k ? `Ist im KlimaSET dabei, dort als NYM-J ${k} × 1,5 mm².` : "Ist im KlimaSET dabei.";
  }

  /** Klimaleitung, Kabelkanal und der Rest stehen getrennt, jeder Teil mit seiner Summe */
  function sections(hits: Row[]): HTMLElement[] {
    const c = result!.climate, parts = (["klima", "kanal", "rest"] as Group[]).map((g) => ({ g, l: hits.filter((r) => r.group === g) })).filter((p) => p.l.length), out: HTMLElement[] = [];
    for (const { g, l } of parts) {
      const title = g === "klima" ? "Klimaleitung" : g === "kanal" ? "Kabelkanal" : "Weiteres Material", rows = l.map((r) => rowOf(r, result!.rows.indexOf(r)));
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

  function draw(): void {
    if (!dlg.open) return;
    const top = body.scrollTop, focus = dlg.contains(document.activeElement) ? document.activeElement!.id : "";
    if (!needs.items.length) { body.replaceChildren(h("p", { class: "sc-empty", text: "Noch ist nichts gezeichnet. Zeichne eine Leitung und gib ihr eine Größe, dann stehen hier die passenden Artikel." })); foot.replaceChildren(); return; }
    if (!result) {
      body.replaceChildren(failed ? h("div", { class: "sc-empty" }, h("p", { text: failed }), button("Noch einmal versuchen", { id: "sc-retry", class: "primary" }, () => { failed = ""; draw(); void fetchCatalog(); })) : h("p", { class: "sc-empty", role: "status", text: "Artikel werden aus dem Shop geladen …" }));
      foot.replaceChildren(); return;
    }
    const c = catalog()!, hits = result.rows.filter((r) => r.m.offers.length), rest = result.rows.filter((r) => !r.m.offers.length), at = atShop();
    const anyLine = hits.some((r) => ["pair", "cold", "drain", "power", "water"].includes(r.m.need.what?.type ?? ""));
    // Farbe umstellen gilt für alles: eigene Auswahl bei Leitungen und Kanälen beginnt dann neu
    const paint = (v: Colour) => act(() => { saved.colour = v; for (const r of result!.rows) if (hasColour(r.m)) delete saved.picks[r.m.need.key]; });
    body.replaceChildren(
      ...(hits.some((r) => hasColour(r.m)) ? [h("div", { class: "sc-spare", role: "group", "aria-label": "Farbe der Leitungen" }, h("span", { text: "Farbe der Leitungen" }), ...([["weiss", "Weiß"], ["schwarz", "Schwarz"]] as [Colour, string][]).map(([v, t]) => button(t, { id: `sc-colour-${v}`, class: `sc-colour ${v}`, "aria-pressed": String(saved.colour === v) }, () => paint(v))))] : []),
      ...(anyLine ? [h("div", { class: "sc-spare", role: "group", "aria-label": "Reserve je Leitungsstück" }, h("span", { text: "Reserve je Leitungsstück" }), ...SPARE.map(([v, t]) => button(t, { id: `sc-spare-${String(v).replace(".", "")}`, "aria-pressed": String(saved.spare === v) }, () => act(() => { saved.spare = v; }))))] : []),
      ...sections(hits),
      ...(rest.length ? [h("section", { class: "sc-rest" }, h("h3", { text: "Noch ohne Artikel" }), h("ul", {}, ...rest.map((r) => h("li", {}, h("b", { text: r.m.need.text }), h("span", { text: needText(r) }), h("small", { text: r.m.none }), r.m.need.open || !/keinen passenden Artikel/.test(r.m.none) ? null : h("a", { href: searchUrl(r.m.need.text), target: "_blank", rel: "noopener", text: "Im Shop suchen" })))))] : []),
      ...(result.devices ? [h("p", { class: "sc-hint", text: `Klima- und Heizgeräte sind nicht dabei (${de(result.devices)} im Plan).` })] : []),
      h("div", { class: "sc-fine" }, ...["Längen kommen aus deiner Zeichnung. Bitte prüfe sie vor der Bestellung.", ...(c.date ? [`Preise vom ${dateDe(c.date)}, es gilt der Preis im Warenkorb.`] : []), ...(at ? ["Der Shop merkt sich den Warenkorb mit einem Cookie. Übertragen werden nur Artikel und Mengen, nicht dein Plan."] : [])].map((text) => h("p", { class: "sc-hint", text }))),
    );
    const n = Object.keys(result.want).length, state = inCart(), long = result.takes.some((t) => t.article.long), small = result.takes.some((t) => t.variant.pack > 1) && result.price < MIN_ORDER;
    const go = button(busy ? "Einen Moment …" : state === "aktuell" ? "Liegt im Warenkorb" : state === "alt" ? "Warenkorb aktualisieren" : "In den Warenkorb", { id: "sc-go", class: "primary", ...(busy || state === "aktuell" || (!n && state !== "alt") ? { disabled: "" } : {}) }, () => void put(c));
    go.prepend(icon("cart", 20));
    foot.replaceChildren(
      ...(message ? [h("p", { class: `sc-msg${message.bad ? " bad" : ""}`, role: "status", text: message.text })] : []),
      h("div", { class: "sc-total" }, h("strong", { text: euro(result.price) }), h("small", { text: `${plural(n, "Artikel", "Artikel")}, inkl. MwSt., zzgl. Versand${long ? " und einmal Zuschlag für Überlänge" : ""}` }), small ? h("small", { text: `Für Kleinteile gilt ein Mindestbestellwert von ${MIN_ORDER} €.` }) : null),
      h("div", { class: "sc-go" }, ...(at ? [...(state ? [h("a", { class: "sc-link", id: "sc-cart", href: `${SHOP}/korb`, target: "_blank", rel: "noopener", text: "Warenkorb öffnen" })] : []), go]
        : [h("small", { text: "In den Warenkorb legen geht im Programm auf shop-bkb.de. Speichere den Plan hier als Datei und öffne ihn dort." }), h("a", { class: "sc-link main", id: "sc-shop", href: `${SHOP}/cad/planung.html`, target: "_blank", rel: "noopener", text: "Programm im Shop öffnen" })])),
    );
    body.scrollTop = top; if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }

  async function put(c: Catalog): Promise<void> {
    if (busy || !result) return;
    const s = plan(), want = { ...result.want }, names = new Map(result.takes.map((t) => [`${t.article.id}|${t.variant.id}`, t.article.name]));
    busy = true; message = null; draw();
    try {
      const r = await putInCart(c.client, s.cart, want);
      s.cart = r.cart ? { cart: r.cart.id, items: r.mine } : null; store();
      const all = r.cart ? `Dein Warenkorb: ${euro(r.cart.total)}.` : "";
      message = r.failed.length ? { bad: true, text: `Das ging nicht: ${r.failed.map((k) => names.get(k) ?? "ein Artikel").join(", ")}. Vielleicht ist es gerade ausverkauft. Alles andere liegt im Warenkorb. ${all}` }
        : { bad: false, text: Object.keys(want).length ? `Liegt im Warenkorb. ${all}` : "Aus diesem Plan liegt nichts mehr im Warenkorb." };
    } catch (e) { console.warn(e); message = { bad: true, text: "Der Warenkorb ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal." }; }
    busy = false; refresh();
  }

  function refresh(): void { const c = catalog(); result = c ? compute(c) : null; drawPill(); draw(); }
  async function fetchCatalog(): Promise<void> {
    try { await loadCatalog(); failed = ""; } catch (e) { console.warn(e); failed = "Die Artikel aus dem Shop lassen sich gerade nicht laden. Bist du mit dem Internet verbunden?"; }
    refresh();
  }
  let timer = 0, tried = false;
  const changed = () => {
    needs = read();
    // Unter der Adresse des Shops laden, sobald etwas gezeichnet ist; woanders erst, wenn man das Fenster öffnet
    if (needs.items.length && !catalog() && !tried && atShop()) { tried = true; void fetchCatalog(); }
    refresh();
  };
  editor.onChange(() => { message = null; clearTimeout(timer); timer = window.setTimeout(changed, 400); });
  function open(): void {
    o.help(); needs = read(); more = new Set(); message = null;
    if (!dlg.open) dlg.showModal();
    refresh();
    if (needs.items.length && !catalog()) void fetchCatalog();
  }
  o.button.addEventListener("click", open);
  changed();
  return { open };
}
