/** Lieferanten-Konto: Kundenlinks, Rechte, Artikel und Aussehen. Vorschau, gespeichert wird nur in diesem Browser. */
import "../dragPopups";
import "./portal.css";
import { prepareLogo } from "../branding";
import { TRADES } from "../aufmass/trades";
import { btn as plain, groupsOf, h } from "./dom";
import { importFile, importPrices, today } from "./importer";
import { logosOf } from "./logo";
import { search } from "./match";
import { ASK, priceCent } from "./prices";
import { API, SHOP, accountKey, changeContract, enterFromShop, keepView, leave, linkFor, openAccount, saver, sendWish, setAccountKey, type Account } from "./remote";
import { KINDS, stateFor } from "./wish";
import { FEATURES, TRAININGS, USES, footprint, load, logoOf, modelKind, newCode, sample, save, setActive, type Article, type Client, type Rights } from "./config";

const btn = (text: string, fn: () => void, cls = "k") => plain(text, fn, cls);
const account = API ? await enter() : null, store = account && saver(account);
const s = account?.supplier ?? load(), linkOf = (c: Client) => linkFor(c.code);
/** Anmeldung über das Shop-Konto oder mit dem Schlüssel vom Betreiber */
async function enter(): Promise<Account> {
  let hint = ""; try { await enterFromShop(); } catch (e) { hint = (e as Error).message; }
  if (accountKey()) try { const a = await openAccount(); if (a) return a; setAccountKey(""); } catch (e) { hint = (e as Error).message; }
  return new Promise((done) => {
    const k = h("input", { type: "password", id: "key", autocomplete: "current-password", required: "" }), no = h("p", { class: "g", role: "alert", text: hint }), go = h("button", { class: "k", text: "Anmelden" });
    const f = h("form", { style: "grid-template-columns:minmax(0,440px)" }, h("label", { class: "f" }, "Dein Zugangsschlüssel", k), go, no);
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); go.disabled = true; no.textContent = ""; setAccountKey(k.value.trim());
      try { const a = await openAccount(); if (a) { done(a); return; } setAccountKey(""); no.textContent = "Dieser Schlüssel stimmt nicht."; } catch (x) { no.textContent = (x as Error).message; }
      go.disabled = false;
    });
    document.getElementById("konto")!.replaceChildren(h("header", { class: "top" }, h("div", { class: "w" }, h("img", { src: "./brand/shop-bkb-logo.png", alt: "Shop-BKB" }), h("b", { text: "Mein Konto" }))), h("main", {}, h("div", { class: "w" }, h("h1", { text: "Leitungsplaner für deine Kunden" }), ...(SHOP ? [h("p", {}, h("a", { class: "k", href: SHOP, id: "shop-login", text: "Über mein Shop-Konto anmelden" })), h("p", { class: "g", text: "Oder mit dem Zugangsschlüssel, den du von uns bekommen hast:" })] : []), f)));
  });
}
const euro = (cent: number) => (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" }), date = (t: number | string) => new Date(t).toLocaleDateString("de-DE");
const phase = (): string => {
  if (!account) return "Testphase: 30 Tage kostenlos";
  const day = new Date(account.until).toLocaleDateString("de-DE"), over = account.until > 0 && Date.now() >= account.until;
  return account.stand === "neu" ? "Du kannst alles einrichten. Die Links öffnen sich mit dem Start." : account.stand === "test" ? (over ? "Deine Testphase ist vorbei. Die Links sind zu." : `Testphase bis ${day}`) : account.stand === "ende" ? (over ? "Dein Vertrag ist beendet. Die Links sind zu." : `Gekündigt. Die Links laufen noch bis ${day}.`) : account.stand === "abo" ? (Date.now() < account.from ? `Testphase bis ${date(account.from)}, danach Abo` : "Abo aktiv") : "Dein Konto ist gesperrt.";
};
const say = h("div", { id: "say", role: "status", hidden: "" }); let st = 0;
const tell = (t: string) => { say.textContent = t; say.hidden = false; clearTimeout(st); st = window.setTimeout(() => (say.hidden = true), 3200); };
const keep = (t = "Gespeichert") => store ? void store.save().then(() => tell(t), (e: Error) => tell(e.message)) : tell(save(s) ? t : "Konnte nicht gespeichert werden. Bitte ein kleineres Logo nehmen.");
const TABS = { kunden: "Kunden und Links", sehen: "Was Kunden sehen", artikel: "Artikel", aussehen: "Logo und Farbe", bestellung: "Bestellung", schulung: "Schulung", ...(API ? { wuensche: "Wünsche", vertrag: "Vertrag" } : {}) } as Record<"kunden" | "sehen" | "artikel" | "aussehen" | "bestellung" | "schulung" | "wuensche" | "vertrag", string>;
type Tab = keyof typeof TABS;
let find = { q: "", group: "", n: 50 };
let tab: Tab = (Object.keys(TABS) as Tab[]).find((t) => `#${t}` === location.hash) ?? "kunden";

async function preview(c: Client): Promise<void> {
  if (store) { try { await store.idle(); } catch (e) { tell((e as Error).message); return; } /* auch vor dem Start ansehen, wenn die Links noch zu sind */ keepView(c.code, { ...s, clients: [c], articles: s.articles.filter((a) => a.show) }); } else save(s);
  const key = accountKey(); sessionStorage.clear(); setAccountKey(key); setActive(c.code); sessionStorage.setItem("px.vorschau", "plan"); location.href = `./planung.html?k=${c.code}`;
}
function toggles(r: Rights, changed: () => void): HTMLElement {
  const t = (name: string, text: string, on: boolean, set: (v: boolean) => void, id: string) => { const i = h("input", { type: "checkbox", role: "switch", id }); i.checked = on; i.addEventListener("change", () => { set(i.checked); changed(); }); return h("label", { class: "t" }, h("span", {}, h("b", { text: name }), h("small", { text })), i); };
  const flip = <T,>(l: T[], v: T, on: boolean) => { const i = l.indexOf(v); if (on && i < 0) l.push(v); if (!on && i >= 0) l.splice(i, 1); };
  return h("div", { class: "tg" }, ...TRADES.filter((x) => x.ready).map((x) => t(`Bereich ${x.name}`, x.text, r.areas.includes(x.id), (v) => { if (!v && r.areas.length === 1) { tell("Ein Bereich muss offen bleiben."); draw(); return; } flip(r.areas, x.id, v); }, `r-${x.id}`)), ...FEATURES.map((f) => t(f.name, f.text, r.features.includes(f.id), (v) => flip(r.features, f.id, v), `r-${f.id}`)));
}
function rightsDialog(c: Client): void {
  const own: Rights = structuredClone(c.own ?? s.rights), d = h("dialog", { "aria-label": `Rechte für ${c.name}` });
  const shut = () => { d.close(); d.remove(); draw(); };
  d.append(h("h2", { text: `Was ${c.name} sieht` }), h("div", { class: "row", style: "margin-top:12px" }, ...(c.own ? [btn("Wie alle anderen", () => { delete c.own; keep(); shut(); }, "k w2")] : [])), toggles(own, () => undefined), h("div", { class: "row" }, btn("Speichern", () => { c.own = own; keep(); shut(); }), btn("Abbrechen", shut, "k w2")));
  document.body.append(d); d.showModal();
}
const input = (label: string, value: string, set: (v: string) => void, attrs: Record<string, string> = {}) => { const i = h("input", { type: "text", value, ...attrs }); i.addEventListener("change", () => { set(i.value.trim()); keep(); }); return h("label", { class: "f" }, label, i); };

/** Was bis zum ersten Kunden noch fehlt, in der besten Reihenfolge; verschwindet, wenn alles da ist */
function firstSteps(): HTMLElement[] {
  const all: [Tab, string, string, boolean][] = [["bestellung", "E-Mail für Bestellungen eintragen", "Dorthin schicken deine Kunden ihre Bestellung.", !!s.email], ["aussehen", "Logo hochladen", "Es steht im Programm, auf den Geräten und auf jeder Bestellung.", !!s.logo], ["artikel", "Artikel hochladen", "Dann füllt sich die Bestellliste beim Zeichnen von allein.", s.articles.length > 0], ["kunden", "Ersten Kunden anlegen", "Du bekommst seinen Link und siehst das Programm wie er.", s.clients.length > 0]];
  const done = all.filter((x) => x[3]).length; if (!account || done === all.length) return [];
  const next = all.find((x) => !x[3])!;
  return [h("section", { class: "los", id: "los" }, h("h2", { text: done ? `Noch ${all.length - done} von ${all.length} Schritten` : "In 4 Schritten startklar" }), h("ol", {}, ...all.map((x) => h("li", { class: x[3] ? "ok" : x === next ? "jetzt" : "" }, h("span", {}, h("b", { text: x[1] }), h("small", { text: x[3] ? "Erledigt" : x[2] })), ...(x[3] ? [] : [btn("Los", () => { tab = x[0]; history.replaceState(null, "", `#${tab}`); draw(); (tab === "bestellung" ? document.getElementById("b-mail") : tab === "kunden" ? document.getElementById("n-name") : null)?.focus(); }, x === next ? "k" : "k w2")])))))];
}
const VIEW: Record<Tab, () => HTMLElement[]> = {
  kunden: () => {
    const n = h("input", { type: "text", id: "n-name", required: "" }), no = h("input", { type: "text", id: "n-no", required: "" }), m = h("input", { type: "email", id: "n-mail" });
    const f = h("form", {}, h("label", { class: "f" }, "Name des Kunden", n), h("label", { class: "f" }, "Kundennummer bei dir", no), h("label", { class: "f" }, "E-Mail (freiwillig)", m), h("button", { class: "k", text: "Kunde anlegen und Link erstellen" }));
    f.addEventListener("submit", (e) => { e.preventDefault(); s.clients.unshift({ code: newCode(), name: n.value.trim(), customerNo: no.value.trim(), email: m.value.trim(), blocked: false }); keep("Link ist fertig"); draw(); });
    return [...firstSteps(), h("h2", { text: "Neuer Kunde" }), f, h("h2", { text: "Deine Kunden" }), h("p", { class: "g", text: "Jeder Kunde hat seinen eigenen Link. Daran erkennt ihn das Programm und trägt seine Kundennummer in die Bestellung ein." }),
      h("div", {}, ...s.clients.map((c) => h("div", { class: `cl${c.blocked ? " off" : ""}` }, h("div", {}, h("b", { text: c.name }), h("div", { class: "g", text: `Kundennummer ${c.customerNo} · ${c.blocked ? "gesperrt" : c.own ? "eigene Einstellungen" : "sieht dasselbe wie alle"}` }), h("code", { text: linkOf(c) })),
        h("div", { class: "row" }, ...(c.blocked ? [] : [btn("Link kopieren", () => { navigator.clipboard.writeText(linkOf(c)).then(() => tell("Link kopiert"), () => tell("Bitte den Link markieren und kopieren")); }, "k w2"), btn("Rechte", () => rightsDialog(c), "k w2")]), btn(c.blocked ? "Freigeben" : "Sperren", () => { c.blocked = !c.blocked; keep(c.blocked ? "Link gesperrt" : "Link freigegeben"); draw(); }, "k w2"), ...(c.blocked ? [] : [btn("Ansehen", () => void preview(c))])))))];
  },
  sehen: () => [h("h2", { text: "Das sehen deine Kunden" }), h("p", { class: "g", text: "Gilt für alle. Für einzelne Kunden änderst du es unter „Kunden und Links“ bei „Rechte“." }), toggles(s.rights, () => keep())],
  artikel: () => {
    const f = h("input", { type: "file", accept: ".json,.csv,text/csv,application/json", hidden: "", id: "a-file" });
    f.addEventListener("change", async () => { const x = f.files?.[0]; f.value = ""; if (!x) return; try { const t = await importFile(x, s); find = { q: "", group: "", n: 50 }; keep(t); draw(); } catch (e) { tell((e as Error).message); } });
    const pf = h("input", { type: "file", accept: ".csv,text/csv", hidden: "", id: "a-preise" });
    pf.addEventListener("change", async () => { const x = pf.files?.[0]; pf.value = ""; if (!x) return; try { keep(await importPrices(x, s)); draw(); } catch (e) { tell((e as Error).message); } });
    const see = h("input", { type: "checkbox", role: "switch", id: "a-zeigen" }); see.checked = s.rights.features.includes("preise");
    see.addEventListener("change", () => { s.rights.features = s.rights.features.filter((x) => x !== "preise"); if (see.checked) s.rights.features.push("preise"); keep(see.checked ? "Kunden sehen deine Preise" : "Preise sind ausgeblendet"); });
    const has = h("small"), counted = () => { const l = s.articles.filter((a) => a.show), n = l.filter((a) => a.cent).length; has.textContent = `${n} von ${l.length} Artikeln haben einen Preis. Beim Rest steht „${ASK}“. Preise sind netto.${s.priced ? ` Stand ${date(`${s.priced}T12:00`)}.` : ""}`; };
    const q = h("input", { type: "search", id: "a-q", placeholder: "Name, Größe oder Nummer", "aria-label": "Artikel suchen", value: find.q }), g = h("select", { id: "a-group", "aria-label": "Gruppe" }, h("option", { value: "", text: "Alle Gruppen" }), ...groupsOf(s.articles).map(([v, n]) => h("option", { value: v, text: `${v} (${n})` })));
    g.value = find.group; const tb = h("tbody"), more = h("div"), hits = h("p", { class: "g", role: "status" });
    const row = (a: Article) => {
      const u = h("select", { "aria-label": `${a.no} gehört im Plan zu` }, ...USES.map((x) => h("option", { value: x.id, text: x.name }))), z = h("input", { type: "text", value: a.size, "aria-label": `${a.no} Größe`, placeholder: "Größe" }), sized = () => { z.hidden = ["", "pump", "boden", "wand"].includes(a.use); z.placeholder = modelKind(a.use) ? "Breite × Tiefe in mm" : "Größe"; };
      u.value = a.use; sized(); u.addEventListener("change", () => { a.use = u.value as string; if (["", "pump", "boden", "wand"].includes(a.use) || (modelKind(a.use) && !footprint(a.size))) a.size = z.value = ""; sized(); keep(); }); z.addEventListener("change", () => { a.size = z.value.trim(); keep(); });
      const c = h("input", { type: "checkbox", role: "switch", "aria-label": `${a.no} anzeigen` }); c.checked = a.show; c.addEventListener("change", () => { a.show = c.checked; counted(); keep(c.checked ? "Kunden sehen den Artikel" : "Artikel ausgeblendet"); });
      const eur = () => (a.cent ? (a.cent / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }) : ""), e = h("input", { type: "text", inputmode: "decimal", value: eur(), placeholder: "auf Anfrage", "aria-label": `${a.no} Preis netto in Euro` });
      e.addEventListener("change", () => { const v = e.value.trim(), n = v ? priceCent(v) : null; if (v && n === null) { tell("Bitte einen Preis wie 129,00 eintragen."); e.value = eur(); return; } if (n) a.cent = n; else delete a.cent; e.value = eur(); s.priced = today(); counted(); keep(); });
      const pic = a.pic && s.pics?.[a.pic];
      return h("tr", {}, h("td", {}, h("b", { text: a.no }), h("small", { text: a.pack })), h("td", {}, h("div", { class: "art" }, ...(pic ? [h("img", { src: pic, alt: "", loading: "lazy" })] : []), h("span", { text: a.name }))), h("td", {}, h("div", { class: "use" }, u, z)), h("td", {}, c), h("td", { class: "eur" }, h("label", {}, h("span", { text: "Preis netto" }), e, h("small", { text: `€ je ${a.pack}` }))));
    };
    const fill = () => { const l = search(s.articles, find.q, find.group); hits.textContent = l.length === s.articles.length ? "" : `${l.length} gefunden`; tb.replaceChildren(...l.slice(0, find.n).map(row)); more.replaceChildren(...(l.length > find.n ? [btn(`Weitere zeigen (${l.length - find.n})`, () => { find.n += 100; fill(); }, "k w2")] : [])); };
    q.addEventListener("input", () => { find.q = q.value; find.n = 50; fill(); }); g.addEventListener("change", () => { find.group = g.value; find.n = 50; fill(); }); fill(); counted();
    return [h("div", { class: "row sp" }, h("h2", { text: `${s.articles.length} Artikel` }), h("div", { class: "row" }, f, pf, btn("Artikelliste hochladen", () => f.click()), ...(s.articles.length ? [btn("Preisliste hochladen", () => pf.click(), "k w2")] : []))),
      ...(s.articles.length ? [h("label", { class: "t preise" }, h("span", {}, h("b", { text: "Kunden sehen deine Preise und die Summe" }), has), see)] : []),
      h("p", { class: "g", text: `${s.source ? `${s.source}. ` : ""}Als CSV-Liste mit Artikelnummer und Bezeichnung oder als fertige Lieferantendatei. Das Programm schlägt vor, wozu jeder Artikel im Plan gehört. Deine Kunden können nur mit Größen zeichnen, für die hier ein Artikel eingeschaltet ist. Für Preise reicht eine Liste mit Artikelnummer und Preis netto. Alles andere bleibt dann, wie es ist.` }),
      h("div", { class: "find" }, q, g), hits, h("table", {}, h("thead", {}, h("tr", {}, ...["Artikelnummer", "Bezeichnung", "Gehört im Plan zu", "Anzeigen", "Preis netto"].map((x) => h("th", { text: x })))), tb), more];
  },
  aussehen: () => {
    const pre = h("div", { class: "pre" }), show = () => { const l = logoOf(s); pre.innerHTML = `<div class="bar"><img alt=""><span>Leitungsplan</span></div><svg viewBox="0 0 520 280" aria-hidden="true"><path d="M0 40h520M0 90h520M0 140h520M0 190h520M0 240h520M40 0v280M110 0v280M180 0v280M250 0v280M320 0v280M390 0v280M460 0v280" stroke="#2b3036"/><path d="M130 106V60h230v96" fill="none" stroke-width="7"/><rect x="50" y="106" width="170" height="54" rx="9" fill="#f3f5f6"/><path d="M62 146h146" stroke="#98a2ab" stroke-width="5"/><rect x="290" y="150" width="190" height="112" rx="8" fill="#f3f5f6"/><circle cx="352" cy="206" r="43" fill="#39414a"/><circle cx="352" cy="206" r="30" fill="none" stroke="#cfd4d8" stroke-width="3"/><circle cx="352" cy="206" r="14" fill="none" stroke="#cfd4d8" stroke-width="3"/><image class="a" x="60" y="112" width="70" height="24" preserveAspectRatio="xMidYMid meet"/><image class="b" x="404" y="182" width="66" height="30" preserveAspectRatio="xMidYMid meet"/></svg>`; void logosOf(l).then((x) => { if (l !== logoOf(s)) return; pre.querySelector("img")!.src = x.dark; pre.querySelectorAll("image").forEach((i) => i.setAttribute("href", x.clear)); }); pre.querySelector("path[fill=none]")!.setAttribute("stroke", s.color); };
    const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/svg+xml", hidden: "", id: "logo" });
    file.addEventListener("change", async () => { const x = file.files?.[0]; if (!x) return; try { s.logo = (await prepareLogo(x)).dataUrl; keep("Logo übernommen"); draw(); } catch (e) { tell((e as Error).message); } });
    const col = h("input", { type: "color", value: s.color, id: "farbe" }); col.addEventListener("input", () => { s.color = col.value; show(); }); col.addEventListener("change", () => keep());
    show();
    return [h("h2", { text: "So sieht dein Kunde das Programm" }), h("div", { class: "look" }, h("div", { class: "form" }, input("Firmenname", s.name, (v) => { s.name = v; draw(); }, { id: "firma" }), input("Kurzname", s.short, (v) => { s.short = v; draw(); }, { id: "kurz" }), h("label", { class: "f" }, "Farbe", col), h("div", { class: "row" }, file, btn("Logo hochladen", () => file.click()), ...(s.logo ? [btn("Logo entfernen", () => { s.logo = ""; keep(); draw(); }, "k w2")] : [])), h("p", { class: "g", text: "Ohne eigenes Logo nimmt die Vorschau den Kurznamen als Schriftzug." })), pre)];
  },
  bestellung: () => [h("h2", { text: "Wohin gehen die Bestellungen?" }), h("div", { class: "form" }, input("E-Mail für Bestellungen", s.email, (v) => (s.email = v), { type: "email", id: "b-mail" }), input("Telefon", s.phone, (v) => (s.phone = v), { id: "b-tel" }), input("Satz unter der Bestellung", s.note, (v) => (s.note = v), { id: "b-note" }), input("Link zu deinem Impressum", s.imprint, (v) => (s.imprint = /^https?:\/\//.test(v) ? v : ""), { type: "url", placeholder: "https://", id: "b-imp" }), input("Link zu deinem Datenschutz", s.privacy, (v) => (s.privacy = /^https?:\/\//.test(v) ? v : ""), { type: "url", placeholder: "https://", id: "b-dat" })),
    h("p", { class: "g", text: "Der Kunde prüft seine Liste und schickt sie selbst als PDF ab. Bestellt wird bei dir, der Shop ist daran nicht beteiligt." }), h("div", {}, account ? btn("Abmelden", () => void leave().then(() => location.reload()), "k w2") : btn("Vorschau zurücksetzen", () => { Object.assign(s, { pics: undefined, source: undefined }, sample()); keep("Beispiel wiederhergestellt"); draw(); }, "k w2"))],
  schulung: () => {
    const make = (id: keyof typeof TRAININGS) => { const b = btn("PDF laden", async () => {
      b.disabled = true; b.textContent = "Wird erstellt …";
      try { const { trainingPdf } = await import("./schulung"), f = await trainingPdf(s, id), url = URL.createObjectURL(f); h("a", { href: url, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(url), 120_000); tell("Die PDF ist fertig"); } catch (e) { tell((e as Error).message); }
      b.disabled = false; b.textContent = "PDF laden";
    }); b.dataset.schulung = id; return b; };
    const own = TRADES.filter((t) => t.ready && TRAININGS[t.id] && (s.rights.areas.includes(t.id) || s.clients.some((c) => c.own?.areas.includes(t.id))));
    return [h("h2", { text: "Schulungsunterlagen für deine Kunden" }), h("p", { class: "g", text: "Schritt für Schritt mit Bildern, mit deinem Logo, deiner Farbe und deinen Kontaktdaten. Schick die PDF einem Kunden, der nicht weiterkommt, oder nimm sie für eine Schulung." }),
      h("div", { id: "s-liste" }, ...own.map((t) => h("div", { class: "cl" }, h("div", {}, h("b", { text: TRAININGS[t.id]! }), h("div", { class: "g", text: `Bereich ${t.name}` })), h("div", { class: "row" }, make(t.id))))),
      h("p", { class: "g", text: `Die PDF wird bei jedem Laden neu erstellt. Änderst du Logo, Farbe oder Kontakt, oder ändert sich etwas am Programm, lade sie einfach noch einmal.${s.phone && s.email ? "" : " Telefon und E-Mail trägst du unter „Bestellung“ ein."}` })];
  },
  wuensche: () => {
    const a = account; if (!a) return [];
    const kind = h("select", { id: "w-art" }, ...Object.entries(KINDS).map(([v, t]) => h("option", { value: v, text: t }))), text = h("textarea", { id: "w-text", rows: "5", maxlength: "1500", required: "", placeholder: "Was brauchst du, und wobei hilft es dir oder deinen Kunden?" }), err = h("p", { class: "g", role: "alert" }), go = h("button", { class: "k", text: "Absenden" });
    const f = h("form", { class: "wu" }, h("label", { class: "f" }, "Worum geht es?", kind), h("label", { class: "f" }, "Deine Nachricht", text), go, err);
    f.addEventListener("submit", async (e) => { e.preventDefault(); if (!text.value.trim()) { text.value = ""; text.reportValidity(); return; } go.disabled = true; err.textContent = ""; try { await sendWish(a, kind.value, text.value); draw(); tell("Danke, ist angekommen"); } catch (x) { err.textContent = (x as Error).message; go.disabled = false; } });
    return [h("h2", { text: "Was fehlt dir?" }), h("p", { class: "g", text: "Schreib uns, was du dir für dich oder deine Kunden wünschst. Wir lesen alles und antworten dir hier. Nicht jeden Wunsch können wir umsetzen. Kostet etwas extra, sprechen wir vorher mit dir." }), f,
      ...(a.wishes.length ? [h("h2", { text: "Deine Nachrichten" }), h("div", { id: "w-liste" }, ...a.wishes.map((w) => h("article", { class: "wl" }, h("div", { class: "row sp" }, h("b", { text: KINDS[w.kind] ?? w.kind }), h("span", { class: `wst ${w.state}`, text: stateFor(w) })), h("p", { class: "wt", text: w.text }), ...(w.answer ? [h("p", { class: "wa" }, h("b", { text: "Antwort: " }), w.answer)] : []), h("small", { class: "g", text: date(w.at) }))))] : [])];
  },
  vertrag: () => {
    const a = account; if (!a) return [];
    const price = `${euro(a.cent)} netto im\u00a0Monat`, later = a.stand === "abo" && Date.now() < a.from, text: Record<string, string> = {
      neu: `Du kannst schon alles einrichten. Den Start geben wir frei, erst dann beginnen deine 30 kostenlosen Tage.${a.cent ? ` Danach kostet es ${price}, wenn du weitermachen möchtest.` : ""}`,
      test: a.cent ? `Du testest kostenlos. Danach kostet es ${price}. Ohne Bestellung endet der Test von allein und kostet nichts.` : "Du testest kostenlos. Der Test endet von allein und kostet nichts. Willst du weitermachen, bekommst du von uns ein Angebot.",
      abo: later ? `Du hast das Abo bestellt. Bis zum ${date(a.from)} bleibt alles kostenlos.` : `Dein Abo läuft und kostet ${price}. Du kannst es jederzeit kündigen.`,
      ende: "Du hast gekündigt. Es kommen keine neuen Monate mehr dazu.",
    };
    const ask = (order: boolean) => {
      const d = h("dialog", { "aria-label": order ? "Abo bestellen" : "Abo kündigen" }), shut = () => { d.close(); d.remove(); };
      const starts = a.stand === "test" && Date.now() < a.until ? a.until : 0;
      const go = btn(order ? "Zahlungspflichtig bestellen" : "Abo kündigen", async () => { go.disabled = true; try { await changeContract(a, order); shut(); draw(); tell(order ? "Abo bestellt" : "Abo gekündigt"); } catch (e) { err.textContent = (e as Error).message; go.disabled = false; } }), err = h("p", { class: "g", role: "alert" });
      d.append(h("h2", { text: order ? "Abo bestellen" : "Abo kündigen?" }), h("p", { text: order ? `${price}, zuzüglich Umsatzsteuer. ${starts ? `Der erste bezahlte Monat beginnt am ${date(starts)}.` : a.stand === "ende" && Date.now() < a.until ? "Deine Kündigung wird zurückgenommen, das Abo läuft weiter." : "Der erste Monat beginnt heute."} Du kannst jederzeit kündigen.` : later ? `Der Test läuft bis zum ${date(a.from)} weiter und kostet nichts.` : "Die Links deiner Kunden laufen noch 30 Tage. So können sie ihre Pläne sichern." }), err, h("div", { class: "row" }, go, btn("Zurück", shut, "k w2")));
      document.body.append(d); d.showModal();
    };
    return [h("h2", { text: "Dein Vertrag" }), h("p", { text: text[a.stand] ?? "Dein Konto ist gesperrt. Bitte melde dich bei uns." }),
      h("div", { class: "row" }, ...(a.cent && ["test", "ende"].includes(a.stand) ? [btn("Abo bestellen", () => ask(true))] : []), ...(a.stand === "abo" ? [btn("Kündigen", () => ask(false), "k w2")] : [])),
      ...(a.months.length ? [h("h2", { text: "Deine Monate" }), h("ul", { id: "monate" }, ...a.months.map((m) => h("li", { text: `ab ${date(m.id)}: ${euro(m.cent)} netto, ${m.paid ? "bezahlt" : "offen"}` })))] : [])];
  },
};
function draw(): void {
  const nav = h("nav", { role: "tablist" }, ...(Object.keys(TABS) as Tab[]).map((t) => { const b = btn(TABS[t], () => { tab = t; history.replaceState(null, "", `#${t}`); draw(); }, ""); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(t === tab)); b.dataset.tab = t; return b; }));
  document.getElementById("konto")!.replaceChildren(h("header", { class: "top" }, h("div", { class: "w" }, h("img", { src: "./brand/shop-bkb-logo.png", alt: "Shop-BKB" }), h("b", { text: "Mein Konto" }), h("span", { text: s.name }))),
    h("div", { class: "band" }, h("div", { class: "w" }, h("h1", { text: `Leitungsplaner für Kunden von ${s.short || s.name}` }), h("span", { class: "test", text: phase() }), nav)), h("main", {}, h("div", { class: "w" }, ...VIEW[tab]())));
  const nav2 = document.querySelector<HTMLElement>("nav")!, on = nav2.querySelector<HTMLElement>('[aria-selected="true"]')!; nav2.scrollLeft = on.offsetLeft - nav2.offsetLeft - 16;
}
draw(); document.body.append(say);
