/**
 * Lieferantenkataster: Konten der Lieferanten, ihre Artikel und die Links ihrer Kunden.
 *
 * Hier liegen NUR Einstellungen des Lieferanten und seine Kundenliste (Name, Kundennummer, E-Mail).
 * Pläne und Bestellungen bleiben auf dem Gerät des Kunden und kommen nie hierher.
 *
 * Zwei Arten von Durable Objects:
 *   Konto        – ein Lieferant mit Artikeln, Bildern und Kunden.
 *   Verzeichnis  – eine einzige Instanz: welcher Code und welcher Schlüssel zu welchem Lieferanten gehört, Fehlversuche.
 *
 * Wege:
 *   GET  /k/<code>     → Ansicht für einen Kunden (nur eingeschaltete Artikel, nie andere Kunden)
 *   GET  /f/<code>     → Konfiguratoren des Lieferanten, ein Link für alle seine Kunden (nur die Artikel, die dazugehören)
 *   GET  /konto        → Konto des Lieferanten      (Kopfzeile Authorization: Bearer <Schlüssel>)
 *   PUT  /konto        → Konto speichern { rev, supplier }; 409, wenn inzwischen woanders gespeichert wurde
 *   POST /konto/abo | /konto/kuendigen → Vertrag durch den Lieferanten selbst, mit dem Preis, den er gesehen hat { cent, plan }
 *   Beides steht danach mit Nummer im Verlauf (meta.log): der Lieferant hat seine Bestätigung, der Betreiber eine neue Meldung.
 *   POST /konto/konf { tu: test|abo|kuendigen, was, cent, einmal } → Konfiguratoren: ein Test für alle, danach je Konfigurator (was) ein eigener kleiner Vertrag, unabhängig vom Leitungsplaner
 *   POST /konto/auftrag { wish, cent } → nimmt das Angebot des Betreibers für einen eigenen Konfigurator an, zum angezeigten Preis
 *   POST /konto/wunsch { kind, text } → Wunsch oder Feedback an den Betreiber
 *   POST /shop/{anmelden,anfragen,verbinden} { token } → wer im Shop angemeldet ist, bekommt einen Einmal-Code für sein Konto
 *   POST /eintritt { code } → tauscht den Einmal-Code (2 Minuten gültig) gegen eine Sitzung (12 Stunden); POST /abmelden beendet sie
 *   POST /shop/verwaltung → {token} vom Master-Konto des Shops, gibt einen Einmal-Code; POST /eintritt/verwaltung → {code}, gibt eine Sitzung für X-Betreiber
 *   POST /op/<aktion>  → Betreiber (Kopfzeile X-Betreiber = Geheimnis BETREIBER_CODE): neu, liste, stand, preis, bezahlt, wunsch, gesehen, tarife, konf, konfpreis, eigen, schluessel, loeschen
 *
 * Stand eines Kontos: „neu“ (Lieferant richtet ein, Links noch zu), „test“ (30 Tage ab Start durch den Betreiber),
 * „abo“, „ende“ (gekündigt, Links laufen noch 30 Tage), „gesperrt“. Aus dem Test wird nie von allein ein Abo.
 * Preise: entweder ein eigener Preis je Lieferant oder die Preisstufen, die der Betreiber für alle festlegt (nach Zahl der Kunden, je Monat
 * oder im Jahr). Solange er keine gespeichert hat, gibt es keine. Ein laufender Vertrag behält immer seinen vereinbarten Preis.
 * Konfiguratoren: meta.konf hält den Test (30 Tage, alle zusammen). Danach hat jeder bestellte Konfigurator seinen eigenen Vertrag in
 * meta.konf.einzeln[<id>], aufgebaut wie der Vertrag selbst: monatlich kündbar, danach noch 30 Tage offen. Dazu kommt einmalig ein Betrag, fällig mit
 * dem ersten bezahlten Monat: Wer im Test kündigt, zahlt nichts, wer später wieder bestellt, zahlt ihn nicht noch einmal. Eigene Konfiguratoren
 * („e-<id>“) sind mit ihrem Auftrag schon bezahlt und kosten nur den Monat. Alte Verträge über alle zusammen (meta.konf.contracts) laufen unverändert weiter.
 * Nach dem Ende wird nichts gelöscht: Bestellt der Lieferant wieder, gehen dieselben Links mit denselben Artikeln auf.
 * Bestellt der Lieferant schon im Test, beginnt der erste bezahlte Monat erst nach den 30 Tagen. Hier wird nur festgehalten, welche
 * Monate fällig und bezahlt sind. Abgebucht wird nichts, und ein offener Monat schließt keine Links von allein.
 */
const DAY = 86_400_000, WAIT = 15 * 60_000;
const CODE_RE = /^[a-z0-9]{8,24}$/, SID_RE = /^[a-z0-9]{12}$/, KEY_RE = /^[A-Za-z0-9]{32}$/;
const AREAS = ["klima", "heizung", "elektro", "lueftung"], FEATURES = ["kamera", "d3", "stueckliste", "angebot", "protokoll", "schall", "montage", "preise"];
const KINDS = ["wunsch", "zusatz", "feedback", "konfigurator"], WISH_STATES = ["neu", "pruefung", "geplant", "fertig", "nein"];
/** Eigene Konfiguratoren: im Auftrag eines Lieferanten gebaut, liegen nur in seinem Konto (Speicher „eigen:<id>“) */
const EID_RE = /^[a-z0-9-]{2,30}$/, MAX_EIGEN = 12, MAX_DEF = 100_000;
export function cleanEigen(d) {
  if (!isObj(d) || !EID_RE.test(d.id ?? "") || !str(d.name, 40)) return null; const l = {};
  for (const k of ["felder", "rechnung", "zeilen", "hinweise", "koerper", "artikel"]) { if (!Array.isArray(d[k]) || d[k].length > 300) return null; l[k] = d[k]; }
  const out = { id: d.id, name: str(d.name, 40), titel: str(d.titel, 80), sub: str(d.sub, 160), ...l, ...(isObj(d.schild) ? { schild: d.schild } : {}) }; return JSON.stringify(out).length > MAX_DEF || !l.artikel.every((x) => typeof x === "string") ? null : out;
}
/** Konfiguratoren und wozu ein Artikel darin gehören kann */
/** Preise, solange der Betreiber keine eigenen gespeichert hat. Ausgeschaltet heißt gespeichert als leer bzw. 0. Ein Objekt, denn reine Zahlen darf ein Worker nicht exportieren. */
export const START = { konf: { cent: 9900, einmal: 45000 }, tiers: [{ id: "s10", max: 10, cent: 4999, year: false }, { id: "s20", max: 20, cent: 6999, year: false }, { id: "s0", max: 0, cent: 9999, year: false }, { id: "s0j", max: 0, cent: 99900, year: true }] };
const KONF_NAMES = { regale: "Regale", scharniere: "Scharniere", streifen: "Streifenvorhang" };
export const KONF = { regale: ["k-regal", "k-boden"], scharniere: ["k-scharnier"], streifen: ["k-streifen", "k-schiene", "k-lauf", "k-falt", "k-tor"] };
/** Bauarten beim Streifenvorhang (gleich wie ARTEN in src/konfig/kern.ts) */
export const VORHANG = ["fest", "schiebe", "falt", "tor"];
const STAND = ["neu", "test", "abo", "ende", "gesperrt"];
const MAX_BODY = 6_000_000, MAX_ARTICLES = 5000, MAX_CLIENTS = 5000, MAX_WISHES = 100, WISHES_A_DAY = 10, PART = 900_000;

const local = (o) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
const originOk = (o, env) => String(env.ORIGINS ?? "").split(/\s+/).filter(Boolean).includes(o) || (env.LOKAL === "1" && local(o));
const json = (b, s = 200, h = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const random = (n, a) => { let r = ""; while (r.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - (256 % a.length) && r.length < n) r += a[b % a.length]; return r; };
/** Nummer auf der Bestätigung */
const newNr = () => random(8, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
const newSid = () => random(12, "abcdefghjkmnpqrstuvwxyz23456789"), newKey = () => random(32, "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789");
async function sha256(s) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join(""); }

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v, n) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
/** wie str, aber Absätze bleiben */
const lines = (v, n) => (typeof v === "string" ? v : "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const url = (v) => { const t = str(v, 300); return /^https?:\/\/[^\s"'<>]+$/.test(t) ? t : ""; };
const image = (v, n) => (typeof v === "string" && v.length <= n && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");
function rights(r) { const pick = (l, all) => all.filter((x) => Array.isArray(l) && l.includes(x)), areas = pick(r?.areas, AREAS); return { areas: areas.length ? areas : ["klima"], features: pick(r?.features, FEATURES) }; }
/** nur bekannte Felder in erlaubter Länge; alles andere fällt weg */
export function cleanSupplier(s) {
  if (!isObj(s) || !Array.isArray(s.articles) || !Array.isArray(s.clients)) return null;
  if (s.articles.length > MAX_ARTICLES || s.clients.length > MAX_CLIENTS) return null;
  const nos = new Set(), codes = new Set(), articles = [], clients = [], pics = {};
  for (const a of s.articles) {
    const no = str(a?.no, 60), name = str(a?.name, 200), per = Number(a?.per), pic = str(a?.pic, 20), cent = cleanCent(a?.cent);
    if (!no || !name || nos.has(no)) continue; nos.add(no);
    articles.push({ no, name, group: str(a.group, 60), use: str(a.use, 30), size: str(a.size, 40), pack: str(a.pack, 40) || "Stück", per: per > 0 && per < 100_000 ? per : 1, show: a.show !== false, ...(cent ? { cent } : {}), ...(pic ? { pic } : {}) });
  }
  for (const c of s.clients) {
    const code = str(c?.code, 24), name = str(c?.name, 120);
    if (!CODE_RE.test(code) || !name || codes.has(code)) return null; codes.add(code);
    clients.push({ code, name, customerNo: str(c.customerNo, 40), email: str(c.email, 120), blocked: c.blocked === true, ...(isObj(c.own) ? { own: rights(c.own) } : {}) });
  }
  if (isObj(s.pics)) for (const [k, v] of Object.entries(s.pics).slice(0, 2000)) if (/^[A-Za-z0-9_-]{1,20}$/.test(k) && image(v, 60_000)) pics[k] = v;
  return {
    ...(isObj(s.konf) && CODE_RE.test(s.konf.code) && !codes.has(s.konf.code) ? { konf: { code: s.konf.code, an: Object.keys(KONF).filter((x) => Array.isArray(s.konf.an) && s.konf.an.includes(x)), preise: s.konf.preise === true, eigen: (Array.isArray(s.konf.eigen) ? s.konf.eigen : []).filter((x) => typeof x === "string" && EID_RE.test(x)).slice(0, MAX_EIGEN), ...(Array.isArray(s.konf.vorhang) && VORHANG.some((x) => s.konf.vorhang.includes(x)) ? { vorhang: VORHANG.filter((x) => s.konf.vorhang.includes(x)) } : {}) } } : {}),
    ...(isObj(s.bill) ? { bill: { firma: str(s.bill.firma, 120), strasse: str(s.bill.strasse, 120), ort: str(s.bill.ort, 120), ust: str(s.bill.ust, 30), mail: str(s.bill.mail, 120) } } : {}),
    name: str(s.name, 80), short: str(s.short, 20), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#1f6fb2", logo: image(s.logo, 900_000), email: str(s.email, 120), phone: str(s.phone, 40),
    imprint: url(s.imprint), privacy: url(s.privacy), note: str(s.note, 300), source: str(s.source, 200), rights: rights(s.rights), ...(/^\d{4}-\d\d-\d\d$/.test(s.priced) ? { priced: s.priced } : {}), articles, pics, clients,
  };
}
/** Ein Jahresabo endet von allein; danach laufen die Links wie nach einer Kündigung noch 30 Tage */
export function settle(m, now = Date.now()) { const c = m?.contracts?.at(-1); return m?.stand === "abo" && c?.end && now >= c.end ? { ...m, stand: "ende", until: c.end + 30 * DAY } : m; }
/** Sind die Kundenlinks gerade offen? */
export function isOpen(meta, now = Date.now()) { const m = settle(meta, now); return !!m && (m.stand === "abo" || ((m.stand === "test" || m.stand === "ende") && now < m.until)); }
/** Preisstufen des Betreibers: höchstens so viele Kunden (0 = beliebig viele), Preis netto in Cent, je Monat oder im Jahr. null = ungültig */
export function cleanTiers(l) {
  if (!Array.isArray(l) || l.length > 6) return null; const out = [];
  for (const x of l) { const max = x?.max, cent = cleanCent(x?.cent); if (!Number.isInteger(max) || max < 0 || max > MAX_CLIENTS || !cent) return null; out.push({ id: `s${max}${x.year === true ? "j" : ""}`, max, cent, year: x.year === true }); }
  return new Set(out.map((x) => x.id)).size === out.length ? out : null;
}
/** Was dieser Lieferant bestellen kann: seinen eigenen Preis, sonst die Preisstufen */
export const offersFor = (m, tiers) => (m?.cent ? [{ id: "eigen", max: 0, cent: m.cent, year: false }] : tiers ?? []);
/** Kunden mit offenem Link */
export const active = (s) => s.clients.filter((c) => !c.blocked).length;
/** So viele Kunden sind im Vertrag enthalten; 0 = beliebig viele. Beim Wechsel zählt sofort die größere Stufe. */
export function limitOf(meta, now = Date.now()) { const m = settle(meta, now); if (m?.stand !== "abo") return 0; const l = (m.contracts ?? []).filter((c) => !c.end || c.end > now).map((c) => c.max ?? 0); return !l.length || l.includes(0) ? 0 : Math.max(...l); }
/** Neuen Wunsch vorn einsortieren. null = keine gültige Angabe; „viele“ = heute schon zu viele; „voll“ = alles noch offen */
export function addWish(list, d, id, now = Date.now()) {
  const text = lines(d?.text, 1500); if (!text || !KINDS.includes(d.kind)) return null;
  if (list.filter((w) => now - w.at < DAY).length >= WISHES_A_DAY) return "viele";
  const next = [{ id, kind: d.kind, text, at: now, state: "neu", answer: "" }, ...list];
  // Platz machen: der älteste erledigte Eintrag fällt weg, offene nie
  if (next.length > MAX_WISHES) { const i = next.findLastIndex((w) => w.state === "fertig" || w.state === "nein"); if (i < 0) return "voll"; next.splice(i, 1); }
  return next;
}
/** Monatspreis netto in Cent, den der Betreiber eingetragen hat; 0 = noch keiner, null = keine gültige Angabe */
export const cleanCent = (v) => (v === undefined || v === null ? 0 : Number.isInteger(v) && v >= 0 && v <= 10_000_000 ? v : null);
/** Vereinbarter Preis des laufenden Vertrags (auch gesperrt oder gekündigt, solange die Kündigung noch zurückgenommen werden kann), sonst 0 */
export function agreed(meta, now = Date.now()) { const m = settle(meta, now), c = m?.contracts?.at(-1); return c && (!c.end || now < c.end || canReopen(m, now)) ? c.cent : 0; }
/** Gekündigtes Monatsabo, dessen Links noch laufen: Die Kündigung lässt sich zurücknehmen */
export function canReopen(m, now = Date.now()) { const c = m?.contracts?.at(-1); return m?.stand === "ende" && !!c?.end && !c.year && now < m.until; }
/** Der Preis, der gerade gilt: der vereinbarte, sonst der eingetragene */
export const priceOf = (m, now = Date.now()) => agreed(m, now) || m?.cent || 0;
/** Beginn des n-ten Monats; aus dem 31. wird in kurzen Monaten der letzte Tag */
export function monthStart(from, n) { const d = new Date(from), y = d.getUTCFullYear(), m = d.getUTCMonth() + n, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes()); }
/** Beginn des nächsten noch nicht begonnenen Monats (beim Jahresabo: Jahres) */
const nextFrom = (c, now) => { let n = 0, t = c.from; while (t <= now) t = monthStart(c.from, ++n * (c.year ? 12 : 1)); return t; };
/** Alle bisher begonnenen Vertragsmonate (beim Jahresabo: Jahre) mit dem Preis, der dafür vereinbart wurde */
export function months(m, now = Date.now()) {
  const out = [];
  for (const c of m?.contracts ?? []) for (let n = 0, t = c.from; t <= now && (!c.end || t < c.end); t = monthStart(c.from, ++n * (c.year ? 12 : 1))) { const id = new Date(t).toISOString().slice(0, 10); out.push({ id, cent: c.cent, paid: (m.paid ?? []).includes(id), ...(c.year ? { year: true } : {}), ...(c.einmal && !n ? { einmal: c.einmal } : {}) }); }
  return out;
}
const contract = (from, o, at) => ({ from, cent: o.cent, at, ...(o.einmal ? { einmal: o.einmal } : {}), ...(o.max ? { max: o.max } : {}), ...(o.year ? { year: true, end: monthStart(from, 12) } : {}) });
/**
 * Abo bestellen oder die Stufe wechseln (offer = Preis in Cent oder Angebot { cent, max, year }):
 * im Test ab dessen Ende, bei laufendem Vertrag ab dem nächsten Monat, sonst sofort. Eine Kündigung innerhalb der 30 Tage wird
 * zurückgenommen, ohne einen Monat doppelt zu rechnen. Ein Jahresabo endet nach dem Jahr von allein.
 */
export function subscribe(meta, offer, now = Date.now()) {
  const m = settle(meta, now), o = typeof offer === "number" ? { cent: offer } : offer, c = [...(m.contracts ?? [])], last = c.at(-1), done = (l) => ({ ...m, stand: "abo", until: 0, contracts: l });
  if (canReopen(m, now)) { const { end: _e, ...open } = last; return done([...c.slice(0, -1), open]); }
  if (last && (!last.end || now < last.end) && m.stand !== "ende") {
    if (typeof offer === "number") return done(c); // Betreiber gibt ein gesperrtes Konto wieder frei
    if (now < last.from) return done([...c.slice(0, -1), contract(last.from, o, now)]);
    const from = last.year ? last.end : nextFrom(last, now); return done([...c.slice(0, -1), { ...last, end: from }, contract(from, o, now)]);
  }
  return done([...c, contract(m.stand === "test" && now < m.until ? m.until : now, o, now)]);
}
/** Lässt sich hier etwas kündigen? Ein laufendes Jahr ohne Folgevertrag endet von allein. */
export function canCancel(meta, now = Date.now()) { const m = settle(meta, now), c = m?.contracts?.at(-1); return (m?.stand === "abo" || m?.stand === "gesperrt") && !!c && (!c.end || now < c.from); }
/** Kündigen: vor dem ersten bezahlten Monat geht der Test einfach weiter, sonst laufen die Links noch 30 Tage, mindestens bis zum Ende des bezahlten Monats. Ein gesperrtes Konto bleibt zu. */
export function cancel(meta, now = Date.now()) {
  const m = settle(meta, now), c = [...(m.contracts ?? [])]; let last = c.at(-1), popped = false;
  const shut = m.stand === "gesperrt";
  if (last && now < last.from) { c.pop(); popped = true; const start = last.from; last = c.at(-1); if (!last || last.end <= now) return shut ? { ...m, contracts: c } : { ...m, stand: "test", until: start, contracts: c }; }
  if (last?.year) return { ...m, contracts: c }; // das bezahlte Jahr läuft zu Ende
  const paid = last ? (popped ? last.end : last.end ? 0 : nextFrom(last, now)) : 0;
  if (last && !last.end) c[c.length - 1] = { ...last, end: now };
  return shut ? { ...m, contracts: c } : { ...m, stand: "ende", until: Math.max(now + 30 * DAY, paid), contracts: c };
}
/** Bestellung, Wechsel oder Kündigung in den Verlauf schreiben (Neuestes oben). until = so lange sind die Links noch offen. */
export function note(before, next, kind, by, nr, now = Date.now()) {
  const off = kind === "gekuendigt", c = (off ? before : next).contracts?.at(-1), year = off && next.stand === "abo" ? next.contracts?.at(-1)?.end : 0;
  const e = { nr, at: now, kind, by, cent: c?.cent ?? 0, ...(!off && kind === "bestellt" && c?.einmal ? { einmal: c.einmal } : {}), ...(c?.max ? { max: c.max } : {}), ...(c?.year ? { year: true } : {}), ...(off ? { until: year ? year + 30 * DAY : next.until, ...(next.stand === "test" ? { test: true } : {}) } : { from: c?.from ?? now }), ...(by === "betreiber" ? { seen: true } : {}) };
  return { ...next, log: [e, ...(before.log ?? [])].slice(0, 60) };
}
/** Was ist diese Bestellung: neu, eine zurückgenommene Kündigung oder ein Wechsel der Stufe? */
export function orderKind(meta, now = Date.now()) { const m = settle(meta, now); return canReopen(m, now) ? "zurueck" : m.stand === "abo" ? "wechsel" : "bestellt"; }
/** Was ein Kunde bekommt: seine eigenen Angaben, nur eingeschaltete Artikel und nur deren Bilder. Preise nur, wenn der Lieferant sie ihm zeigt. */
export function viewFor(s, code) {
  const client = s.clients.find((c) => c.code === code); if (!client || client.blocked) return null;
  const prices = (client.own ?? s.rights).features.includes("preise");
  const articles = s.articles.filter((a) => a.show).map((a) => { if (prices) return a; const { cent: _p, ...open } = a; return open; }), used = new Set(articles.map((a) => a.pic)), { clients: _c, source: _s, bill: _b, konf: _k, priced, pics, ...rest } = s;
  return { ...rest, ...(prices && priced ? { priced } : {}), articles, pics: Object.fromEntries(Object.entries(pics).filter(([k]) => used.has(k))), clients: [client] };
}
/** Was jemand über den Link der Konfiguratoren bekommt: Aussehen, Kontakt und nur die Artikel, die in einen eingeschalteten Konfigurator gehören */
export function konfView(voll, code, eigene = [], offen = null) {
  if (!voll?.konf || voll.konf.code !== code) return null; const s = offen ? { ...voll, konf: { ...voll.konf, an: voll.konf.an.filter((x) => offen.includes(x)), eigen: (voll.konf.eigen ?? []).filter((x) => offen.includes(`e-${x}`)) } } : voll, eigen = eigene.filter((x) => (s.konf.eigen ?? []).includes(x.id)), nos = new Set(eigen.flatMap((x) => x.artikel)); if (!s.konf.an.length && !eigen.length) return null;
  const uses = s.konf.an.flatMap((x) => KONF[x]), articles = s.articles.filter((a) => a.show && (uses.includes(a.use) || nos.has(a.no))).map((a) => { if (s.konf.preise) return a; const { cent: _p, ...open } = a; return open; }), used = new Set(articles.map((a) => a.pic));
  return { name: s.name, short: s.short, color: s.color, logo: s.logo, email: s.email, phone: s.phone, imprint: s.imprint, privacy: s.privacy, ...(s.konf.preise && s.priced ? { priced: s.priced } : {}), konf: s.konf, ...(eigen.length ? { eigen } : {}), articles, pics: Object.fromEntries(Object.entries(s.pics).filter(([k]) => used.has(k))) };
}
/** Vertrag über die Konfiguratoren; vor dem ersten Test „neu“ */
export const konfOf = (meta) => meta?.konf ?? { stand: "neu", until: 0 };
/** Offene Konfiguratoren: null = alle (Test oder alter Vertrag über alle zusammen), sonst nur die bestellten. Ein gesperrtes Konto zeigt keine. */
export function konfOffen(meta, now = Date.now()) { if (meta?.stand === "gesperrt") return []; const k = konfOf(meta); return isOpen(k, now) ? null : Object.keys(k.einzeln ?? {}).filter((x) => isOpen(k.einzeln[x], now)); }
export const konfOpen = (meta, now = Date.now()) => konfOffen(meta, now)?.length !== 0;
const KID_RE = /^(e-[a-z0-9-]{2,30}|regale|scharniere|streifen)$/;
/** Vertrag über einen einzelnen Konfigurator; ohne Bestellung zählt der gemeinsame Test */
const einzelOf = (k, id) => k.einzeln?.[id] ?? { stand: k.stand === "test" ? "test" : "ende", until: k.until };
/** Preis für diesen Lieferanten: sein eigener, sonst der Standardpreis { cent, einmal } */
const konfPreis = (k, preis) => (k.preis?.cent ? k.preis : preis?.cent ? preis : { cent: 0, einmal: 0 });
/** Was eine Bestellung jetzt kosten würde. Der einmalige Betrag kommt nie ein zweites Mal und nie bei eigenen Konfiguratoren. */
function einzelPreis(k, id, preis, now) {
  const e = einzelOf(k, id), p = konfPreis(k, preis); if (canReopen(e, now)) return { cent: agreed(e, now), einmal: 0 };
  return { cent: p.cent, einmal: p.cent && !id.startsWith("e-") && !e.contracts?.length ? p.einmal ?? 0 : 0 };
}
/** Test starten, einen Konfigurator (d.was) bestellen oder kündigen. preis = Standardpreis des Betreibers, name = so heißt der Konfigurator. Text = geht nicht. */
export function konfStep(meta, d, preis, by, nr, now = Date.now(), name = KONF_NAMES[d.was]) {
  const k = settle(konfOf(meta), now), no = "Das geht im Moment nicht.", shut = by === "lieferant" && ["neu", "gesperrt"].includes(meta.stand);
  const log = (before, next, kind, more) => [{ ...note({ ...before, log: [] }, next, kind, by, nr, now).log[0], konf: true, ...more }, ...(meta.log ?? [])].slice(0, 60);
  // alter Vertrag über alle zusammen
  if (d.tu === "kuendigen" && !d.was) { if (!canCancel(k, now)) return no; const next = cancel(k, now); return { ...meta, konf: next, log: log(k, next, "gekuendigt") }; }
  if (d.tu === "test") return !shut && k.stand === "neu" && !k.tested && konfPreis(k, preis).cent ? { ...meta, konf: { ...k, stand: "test", tested: now, until: now + 30 * DAY } } : no;
  if (!KID_RE.test(d.was ?? "") || !name) return no;
  const e = einzelOf(k, d.was), put = (next, kind) => ({ ...meta, konf: { ...k, einzeln: { ...k.einzeln, [d.was]: { ...next, name } } }, log: log(e, next, kind, { was: name }) });
  if (d.tu === "kuendigen") return canCancel(e, now) ? put(cancel(e, now), "gekuendigt") : no;
  // Erst nach dem Start des Tests, und nie zusätzlich zu einem alten Vertrag, der noch läuft
  if (shut || d.tu !== "abo" || k.stand === "neu" || (k.stand !== "test" && isOpen(k, now)) || !["test", "ende"].includes(e.stand)) return no;
  const p = einzelPreis(k, d.was, preis, now); if (!p.cent || d.cent !== p.cent || (d.einmal ?? 0) !== p.einmal) return "Preis";
  return put(subscribe(e, p, now), orderKind(e, now));
}
/** Stand der Konfiguratoren für Konto und Verwaltung. preis = was gilt, eigen = eigener Preis dieses Lieferanten, einzeln = je Konfigurator Vertrag und Preis einer Bestellung */
export function konfInfo(meta, preis = null, now = Date.now(), eigene = []) {
  const k = settle(konfOf(meta), now), ids = [...new Set([...Object.keys(KONF), ...eigene.map((x) => `e-${x.id}`), ...Object.keys(k.einzeln ?? {})])];
  const one = (id) => { const e = einzelOf(k, id), p = einzelPreis(k, id, preis, now), has = !!k.einzeln?.[id]?.contracts?.length; return { name: eigene.find((x) => `e-${x.id}` === id)?.name ?? k.einzeln?.[id]?.name ?? KONF_NAMES[id], stand: has ? e.stand : "ohne", until: e.until, open: has && meta?.stand !== "gesperrt" && isOpen(e, now), ...p, vertrag: agreed(e, now), from: e.contracts?.at(-1)?.from ?? 0, zurueck: canReopen(e, now), kuendbar: canCancel(e, now), months: months(e, now) }; };
  return { stand: k.stand, until: k.until, open: konfOpen(meta, now), eigen: k.preis ?? null, preis: konfPreis(k, preis), vertrag: agreed(k, now), from: k.contracts?.at(-1)?.from ?? 0, tested: !!k.tested, kuendbar: canCancel(k, now), months: months(k, now), einzeln: Object.fromEntries(ids.map((id) => [id, one(id)])) };
}

export class Konto {
  constructor(ctx) { this.store = ctx.storage; }
  /** ein Wert im Speicher darf höchstens 2 MB groß sein, deshalb in Teilen */
  async read() { const n = await this.store.get("n"); if (!n) return null; let t = ""; for (let i = 0; i < n; i++) t += await this.store.get(`d${i}`); return JSON.parse(t); }
  async write(s, meta) {
    const t = JSON.stringify(s), n = Math.ceil(t.length / PART) || 1, old = (await this.store.get("n")) ?? 0, put = { n, meta };
    // Zeichen über U+00FF kosten zwei Bytes: diese Teile bleiben sicher unter der Grenze
    for (let i = 0; i < n; i++) put[`d${i}`] = t.slice(i * PART, (i + 1) * PART);
    await this.store.transaction(async (tx) => { await tx.put(put); for (let i = n; i < old; i++) await tx.delete(`d${i}`); });
  }
  async eigene() { return [...(await this.store.list({ prefix: "eigen:" })).values()]; }
  async fetch(request) {
    const path = new URL(request.url).pathname, d = await request.json(), meta = settle(await this.store.get("meta"));
    if (path === "/neu") { if (meta) return json({ error: "gibt es schon" }, 409); await this.write(d.supplier, { stand: "neu", until: 0, rev: 1, created: Date.now(), cent: d.cent }); return json({ ok: true }, 201); }
    if (!meta) return json({ error: "weg" }, 404);
    if (path === "/lesen") return json({ meta, supplier: await this.read(), wishes: (await this.store.get("wishes")) ?? [], eigen: await this.eigene() });
    if (path === "/eigen") {
      const old = await this.eigene();
      if (d.weg) { const e = konfOf(meta).einzeln?.[`e-${d.weg}`]; if (e && (isOpen(e) || canCancel(e))) return json({ error: "Dafür läuft noch ein Vertrag. Bitte zuerst kündigen und das Ende abwarten." }, 409); await this.store.delete(`eigen:${d.weg}`); return json({ ok: true }); }
      if (old.length >= MAX_EIGEN && !old.some((x) => x.id === d.def.id)) return json({ error: "Mehr eigene Konfiguratoren gehen nicht." }, 409); await this.store.put(`eigen:${d.def.id}`, d.def); return json({ ok: true });
    }
    if (path === "/auftrag") {
      const list = (await this.store.get("wishes")) ?? [], w = list.find((x) => x.id === d.wish); if (!w || w.kind !== "konfigurator" || !w.cent || w.ok || w.state === "nein" || meta.stand === "gesperrt") return json({ error: "Das geht im Moment nicht." }, 409);
      if (d.cent !== w.cent) return json({ error: "Preis", cent: w.cent }, 409);
      const now = Date.now(), wishes = list.map((x) => (x === w ? { ...x, ok: now, state: "geplant" } : x)), next = { ...meta, log: [{ nr: newNr(), at: now, kind: "auftrag", by: "lieferant", cent: w.cent, text: w.text.slice(0, 200) }, ...(meta.log ?? [])].slice(0, 60) };
      await this.store.put({ wishes, meta: next }); return json({ meta: next, wishes });
    }
    if (path === "/wunsch") {
      const wishes = addWish((await this.store.get("wishes")) ?? [], d, newSid());
      if (!wishes) return json({ error: "Format" }, 400); if (typeof wishes === "string") return json({ error: wishes }, 429);
      await this.store.put("wishes", wishes); return json({ wishes }, 201);
    }
    if (path === "/antwort") {
      const list = (await this.store.get("wishes")) ?? []; if (d.cent && list.some((w) => w.id === d.wish && (w.ok || w.kind !== "konfigurator") && w.cent !== d.cent)) return json({ error: "Der Preis lässt sich nicht mehr ändern, der Auftrag ist schon erteilt." }, 409); if (!list.some((w) => w.id === d.wish)) return json({ error: "Diesen Eintrag gibt es nicht mehr." }, 404);
      const wishes = list.map((w) => (w.id === d.wish ? { ...w, state: d.state, answer: d.answer, ...(w.ok || d.cent === undefined ? {} : { cent: d.cent }) } : w)); await this.store.put("wishes", wishes); return json({ wishes });
    }
    if (path === "/pruefen") return json({ ok: d.rev === meta.rev, rev: meta.rev });
    if (path === "/speichern") {
      if (d.rev !== meta.rev) return json({ error: "veraltet", rev: meta.rev }, 409);
      // Über der Grenze kommt niemand Neues dazu; wer schon einen Link hat, behält ihn immer
      const limit = limitOf(meta), n = active(d.supplier); if (limit && n > limit && n > active(await this.read())) return json({ error: "grenze", limit }, 409);
      const next = { ...meta, rev: meta.rev + 1 }; await this.write(d.supplier, next); return json({ meta: next });
    }
    if (path === "/kunde") { 
      const s = await this.read(), v = viewFor(s, d.code); if (!v) return json({ error: "nicht aktiv" }, 404);
      if (isOpen(meta)) return json({ rev: meta.rev, supplier: v, ...(meta.stand === "ende" ? { bis: meta.until } : {}) });
      // Der Link stimmt, der Vertrag ruht: Der Kunde erfährt nur, an wen er sich wenden kann, nie den Grund
      return json({ error: "pause", pause: { name: s.name, short: s.short, color: s.color, logo: s.logo, email: s.email, phone: s.phone } }, 404);
    }
    if (path === "/konf") {
      const s = await this.read(), v = konfView(s, d.code, await this.eigene()); if (!v) return json({ error: "nicht aktiv" }, 404);
      const offen = konfOffen(meta), auf = offen ? konfView(s, d.code, await this.eigene(), offen) : v; // nur, was bezahlt ist oder im Test läuft
      return auf ? json({ rev: meta.rev, supplier: auf }) : json({ error: "pause", pause: { name: s.name, short: s.short, color: s.color, logo: s.logo, email: s.email, phone: s.phone } }, 404);
    }
    if (path === "/konfvertrag") {
      const eigen = String(d.was ?? "").startsWith("e-") ? (await this.eigene()).find((x) => `e-${x.id}` === d.was)?.name ?? (d.tu === "kuendigen" ? konfOf(meta).einzeln?.[d.was]?.name : "") : undefined;
      const next = konfStep(meta, d, d.preis, d.by, newNr(), Date.now(), eigen); if (typeof next === "string") return json({ error: next }, 409);
      await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/konfcent") { const next = { ...meta, konf: { ...konfOf(meta), preis: d.cent ? { cent: d.cent, einmal: d.einmal } : undefined } }; await this.store.put("meta", next); return json({ meta: next }); }
    if (path === "/kuendigen") {
      if (!canCancel(meta)) return json({ error: "Das geht im Moment nicht." }, 409);
      const next = note(meta, cancel(meta), "gekuendigt", "lieferant", newNr()); await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/abo") {
      if (!["test", "ende", "abo"].includes(meta.stand)) return json({ error: "Das geht im Moment nicht." }, 409);
      // Es gilt nur der Preis, den der Lieferant beim Bestellen gesehen hat
      const again = canReopen(meta), o = again ? { cent: agreed(meta) } : offersFor(meta, d.tiers).find((x) => x.id === (d.plan || "eigen")); if (!o?.cent || d.cent !== o.cent) return json({ error: "Preis", cent: o?.cent ?? 0 }, 409);
      const last = meta.contracts?.at(-1); if (meta.stand === "abo" && last && last.cent === o.cent && (last.max ?? 0) === o.max && !!last.year === o.year && (!last.year || Date.now() < last.from)) return json({ error: "Das hast du schon." }, 409);
      if (o.max && active(await this.read()) > o.max) return json({ error: "grenze", limit: o.max }, 409);
      const next = note(meta, subscribe(meta, again ? o.cent : o), orderKind(meta), "lieferant", newNr()); await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/bezahlt" && d.konf) {
      const k = konfOf(meta), e = d.was ? k.einzeln?.[d.was] : k; if (!e || !months(e).some((x) => x.id === d.month)) return json({ error: "Diesen Monat gibt es nicht." }, 409);
      const done = { ...e, paid: [...(e.paid ?? []).filter((x) => x !== d.month), ...(d.paid === false ? [] : [d.month])] }, next = { ...meta, konf: d.was ? { ...k, einzeln: { ...k.einzeln, [d.was]: done } } : done }; await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/bezahlt") {
      if (!months(meta).some((x) => x.id === d.month)) return json({ error: "Diesen Monat gibt es nicht." }, 409);
      const next = { ...meta, paid: [...(meta.paid ?? []).filter((x) => x !== d.month), ...(d.paid === false ? [] : [d.month])] }; await this.store.put("meta", next); return json({ meta: next, months: months(next) });
    }
    if (path === "/gesehen") { const next = { ...meta, log: (meta.log ?? []).map((e) => (e.nr === d.nr ? { ...e, seen: true } : e)) }; await this.store.put("meta", next); return json({ meta: next }); }
    // Ein laufender Vertrag behält seinen vereinbarten Preis, der neue gilt ab der nächsten Bestellung
    if (path === "/preis") { const next = { ...meta, cent: d.cent }; await this.store.put("meta", next); return json({ meta: next }); }
    if (path === "/stand") {
      const now = Date.now();
      const last = meta.contracts?.at(-1), runs = !!last && (!last.end || now < last.end);
      if (d.stand === "abo") {
        if (!runs && !priceOf(meta)) return json({ error: "Bitte trag zuerst einen eigenen Preis ein, oder der Lieferant bestellt selbst eine Preisstufe." }, 409);
        const next = runs ? { ...meta, stand: "abo", until: 0 } : note(meta, subscribe(meta, priceOf(meta)), orderKind(meta), "betreiber", newNr()); await this.store.put("meta", next); return json({ meta: next });
      }
      if (d.stand === "ende" && meta.stand !== "ende") { const c = cancel(meta), next = note(meta, { ...c, stand: "ende", until: Math.max(now + 30 * DAY, c.until) }, "gekuendigt", "betreiber", newNr()); await this.store.put("meta", next); return json({ meta: next }); }
      const next = { ...meta, stand: d.stand, until: d.stand === "test" || d.stand === "ende" ? now + 30 * DAY : 0 };
      if (d.stand === "test" && meta.tested) return json({ error: "Die Testphase gibt es nur einmal." }, 409);
      if (d.stand === "test") next.tested = now;
      await this.store.put("meta", next); return json({ meta: next });
    }
    if (path === "/loeschen") { await this.store.deleteAll(); return json({ ok: true }); }
    return json({ error: "nicht gefunden" }, 404);
  }
}

export class Verzeichnis {
  constructor(ctx, env) { this.store = ctx.storage; this.env = env; }
  /** Fehlversuche je Anschluss, damit niemand Codes durchprobiert */
  async blocked(kind, ip, max) { const t = await this.store.get(`t:${kind}:${ip}`); return !!t && Date.now() - t.at < WAIT && t.n >= max; }
  async miss(kind, ip) {
    const k = `t:${kind}:${ip}`, t = await this.store.get(k), now = Date.now(); await this.store.put(k, { n: t && now - t.at < WAIT ? t.n + 1 : 1, at: t && now - t.at < WAIT ? t.at : now });
    if (!(await this.store.getAlarm())) await this.store.setAlarm(now + DAY);
  }
  async alarm() {
    const now = Date.now(); let left = false;
    for (const [k, t] of await this.store.list({ prefix: "t:" })) if (now - t.at > WAIT) await this.store.delete(k); else left = true;
    for (const p of ["ein:", "ses:", "bein:", "bses:"]) for (const [k, t] of await this.store.list({ prefix: p })) if (now > t.until) await this.store.delete(k); else left = true;
    if (left) await this.store.setAlarm(now + DAY);
  }
  async ticket(k, sid, ms) { await this.store.put(k, { sid, until: Date.now() + ms }); if (!(await this.store.getAlarm())) await this.store.setAlarm(Date.now() + DAY); }
  /** alle Sitzungen und offenen Einmal-Codes eines Kontos beenden */
  async logoutAll(sid) { for (const p of ["ein:", "ses:"]) for (const [k, t] of await this.store.list({ prefix: p })) if (t.sid === sid) await this.store.delete(k); }
  async fetch(request) {
    const path = new URL(request.url).pathname, d = await request.json();
    if (path === "/tarife") { if (d.tiers) await this.store.put("tarife", d.tiers); return json({ tiers: (await this.store.get("tarife")) ?? START.tiers }); }
    if (path === "/konfpreis") { if (d.cent !== undefined) await this.store.put("konfjepreis", { cent: d.cent, einmal: d.einmal ?? 0 }); return json((await this.store.get("konfjepreis")) ?? START.konf); }
    // Master-Konto des Shops: Einmal-Code (2 Minuten) und danach eine Sitzung (12 Stunden), getrennt von denen der Lieferanten
    if (path === "/master") { if (await this.blocked("master", d.ip, 10)) return json({ error: "warten" }, 429); if (!d.ok) { await this.miss("master", d.ip); return json({ error: "kein Master" }, 403); } await this.ticket(`bein:${d.code}`, "betreiber", 120_000); return json({ ok: true }); }
    if (path === "/mastereintritt") {
      if (await this.blocked("ein", d.ip, 10)) return json({ error: "warten" }, 429);
      const t = d.code ? await this.store.get(`bein:${d.code}`) : null; if (t) await this.store.delete(`bein:${d.code}`);
      if (!t || Date.now() > t.until) { await this.miss("ein", d.ip); return json({ error: "abgelaufen" }, 404); }
      await this.ticket(`bses:${d.session}`, "betreiber", 12 * 3_600_000); return json({ ok: true });
    }
    if (path === "/masterende") { await this.store.delete(`bses:${d.session}`); return json({ ok: true }); }
    if (path === "/op") {
      if (d.session) { const t = await this.store.get(`bses:${d.session}`); if (t && Date.now() < t.until) return json({ ok: true }); }
      if (await this.blocked("op", d.ip, 5)) return json({ error: "warten" }, 429);
      if ((await sha256(`c:${d.code}`)) === (await sha256(`c:${this.env.BETREIBER_CODE}`))) return json({ ok: true });
      // Abgelaufene Sitzungen (32 zufällige Zeichen) zählen nicht als Rateversuch, sonst sperrt sich der Betreiber selbst aus.
      if (!d.session) await this.miss("op", d.ip); return json({ error: "code" }, 401);
    }
    if (path === "/code" || path === "/key") {
      const kind = path.slice(1);
      // Kundencodes sind kurz: nach zu vielen Fehlversuchen ist ganz Schluss. Ein gültiger Schlüssel (32 Zeichen, nicht zu erraten)
      // geht trotzdem, sonst sperrt ein Kollege im selben Netz den Lieferanten aus.
      const stop = await this.blocked(kind, d.ip, kind === "key" ? 10 : 30); if (stop && kind === "code") return json({ error: "warten" }, 429);
      let sid = d.value ? await this.store.get(`${kind}:${d.value}`) : null;
      if (!sid && kind === "key" && d.value) { const t = await this.store.get(`ses:${d.value}`); if (t && Date.now() < t.until) sid = t.sid; else if (t) return json({ error: "abgelaufen" }, 404); }
      if (sid) return json({ sid }); if (stop) return json({ error: "warten" }, 429); await this.miss(kind, d.ip); return json({ error: "nicht aktiv" }, 404);
    }
    if (path === "/mitglied") {
      const sid = await this.store.get(`mid:${d.mid}`); if (!sid) return json({ error: "kein Konto" }, 404);
      await this.ticket(`ein:${d.code}`, sid, 120_000); return json({ ok: true });
    }
    if (path === "/anfrage") { if (await this.store.get(`mid:${d.mid}`)) return json({ error: "gibt es schon" }, 409); if (await this.blocked("anfrage", d.ip, 3)) return json({ error: "warten" }, 429); await this.miss("anfrage", d.ip); return json({ ok: true }); }
    if (path === "/binden") {
      const e = await this.store.get(`sid:${d.sid}`), has = await this.store.get(`mid:${d.mid}`); if (!e) return json({ error: "weg" }, 404);
      if ((has && has !== d.sid) || (e.mid && e.mid !== d.mid)) return json({ error: "schon verbunden" }, 409);
      await this.store.put({ [`mid:${d.mid}`]: d.sid, [`sid:${d.sid}`]: { ...e, mid: d.mid } }); return json({ ok: true });
    }
    if (path === "/eintritt") {
      if (await this.blocked("ein", d.ip, 10)) return json({ error: "warten" }, 429);
      const t = d.code ? await this.store.get(`ein:${d.code}`) : null; if (t) await this.store.delete(`ein:${d.code}`);
      if (!t || Date.now() > t.until) { await this.miss("ein", d.ip); return json({ error: "abgelaufen" }, 404); }
      await this.ticket(`ses:${d.session}`, t.sid, 12 * 3_600_000); return json({ ok: true });
    }
    if (path === "/abmelden") { await this.store.delete(`ses:${d.value}`); return json({ ok: true }); }
    if (path === "/neu") { await this.store.put({ [`sid:${d.sid}`]: { name: d.name, key: d.key }, [`key:${d.key}`]: d.sid }); return json({ ok: true }); }
    if (path === "/schluessel") { const e = await this.store.get(`sid:${d.sid}`); if (!e) return json({ error: "weg" }, 404); await this.logoutAll(d.sid); await this.store.delete(`key:${e.key}`); await this.store.put({ [`sid:${d.sid}`]: { ...e, key: d.key }, [`key:${d.key}`]: d.sid }); return json({ ok: true }); }
    if (path === "/liste") return json({ list: [...(await this.store.list({ prefix: "sid:" }))].map(([k, v]) => ({ id: k.slice(4), name: v.name, shop: !!v.mid })) });
    if (path === "/codes") {
      const e = await this.store.get(`sid:${d.sid}`); if (!e) return json({ error: "weg" }, 404);
      const old = (await this.store.get(`codes:${d.sid}`)) ?? [], keep = new Set(d.codes), fresh = d.codes.filter((c) => !old.includes(c));
      for (const c of fresh) if (await this.store.get(`code:${c}`)) return json({ error: "code vergeben" }, 409);
      await this.store.transaction(async (tx) => { for (const c of fresh) await tx.put(`code:${c}`, d.sid); for (const c of old) if (!keep.has(c)) await tx.delete(`code:${c}`); await tx.put({ [`codes:${d.sid}`]: d.codes, [`sid:${d.sid}`]: { ...e, name: d.name } }); });
      return json({ ok: true });
    }
    if (path === "/loeschen") { const e = await this.store.get(`sid:${d.sid}`); for (const c of (await this.store.get(`codes:${d.sid}`)) ?? []) await this.store.delete(`code:${c}`); if (e) await this.store.delete(`key:${e.key}`); if (e?.mid) await this.store.delete(`mid:${e.mid}`); await this.logoutAll(d.sid); await this.store.delete(`codes:${d.sid}`); await this.store.delete(`sid:${d.sid}`); return json({ ok: true }); }
    return json({ error: "nicht gefunden" }, 404);
  }
}

/**
 * Wer ist im Shop angemeldet? Wix prüft das Token selbst; danach zählt nur noch, ob es aus unserem Shop stammt (WIX_CLIENT).
 * Das Token wird nirgends gespeichert.
 */
async function member(token, env, client = env.WIX_CLIENT) {
  if (typeof token !== "string" || token.length < 20 || token.length > 6000 || /[^\w.\-+/=]/.test(token) || !client) return null;
  const r = await fetch(`${(env.LOKAL === "1" && env.WIX_API) || "https://www.wixapis.com"}/members/v1/members/my?fieldsets=FULL`, { headers: { Authorization: token } });
  if (r.status >= 500 || r.status === 429) throw new Error("wix"); if (!r.ok) return null;
  try {
    const part = token.split(".")[token.startsWith("OauthNG.JWS.") ? 3 : 1].replace(/-/g, "+").replace(/_/g, "/"), data = JSON.parse(JSON.parse(atob(part)).data);
    if (data.instance.appDefId !== client) return null;
    const m = (await r.json()).member; return m?.id ? { mid: str(m.id, 60), mail: str(m.loginEmail, 120) } : null;
  } catch { return null; }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname, origin = request.headers.get("Origin") ?? "", good = originOk(origin, env);
    const h = { ...(good ? { "Access-Control-Allow-Origin": origin } : {}), "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Betreiber", "Access-Control-Max-Age": "86400", Vary: "Origin", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (!good) return json({ error: "Herkunft" }, 403, h);
    const post = (stub, p, b) => stub.fetch(`https://x${p}`, { method: "POST", body: JSON.stringify(b) }), pass = async (r) => json(await r.json(), r.status, h);
    const dir = env.VERZEICHNIS.get(env.VERZEICHNIS.idFromName("eins")), konto = (sid) => env.KONTO.get(env.KONTO.idFromName(sid)), ip = await sha256(`ip:${request.headers.get("CF-Connecting-IP") ?? "lokal"}`);
    const body = async () => { if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return null; const t = await request.text(); if (t.length > MAX_BODY) return null; try { const v = JSON.parse(t || "{}"); return isObj(v) ? v : null; } catch { return null; } };

    const tiers = async () => (await (await post(dir, "/tarife", {})).json()).tiers;
    const konfPrice = async () => (await post(dir, "/konfpreis", {})).json();
    const make = async (name, short, email, cent = 0) => {
      const sid = newSid(), key = newKey(), supplier = cleanSupplier({ name, short: short || name.slice(0, 20), email, articles: [], clients: [], rights: { areas: ["klima"], features: ["kamera", "d3", "stueckliste", "protokoll"] }, note: "Bitte bestätigen Sie Preis und Liefertermin." });
      const r = await post(konto(sid), "/neu", { supplier, cent }); if (!r.ok) return null; await post(dir, "/neu", { sid, name, key: await sha256(`k:${key}`) }); return { id: sid, key };
    };
    // Der Betreiber kommt aus dem Master-Konto des Shops herein. Wer er ist, sagt Wix; hier steht nur die Prüfsumme seiner Mitgliedsnummer.
    if (path === "/shop/verwaltung" && request.method === "POST") {
      const d = await body(); let m; try { m = await member(d?.token, env, env.MASTER_CLIENT); } catch { return json({ error: "Shop" }, 502, h); }
      const code = newKey(), r = await post(dir, "/master", { ok: !!m && !!env.MASTER && (await sha256(`m:${m.mid}`)) === env.MASTER, code: await sha256(`be:${code}`), ip });
      return r.ok ? json({ code }, 200, h) : pass(r);
    }
    if (path === "/eintritt/verwaltung" && request.method === "POST") {
      const d = await body(), session = newKey(), r = await post(dir, "/mastereintritt", { code: KEY_RE.test(d?.code ?? "") ? await sha256(`be:${d.code}`) : "", session: await sha256(`bs:${session}`), ip });
      return r.ok ? json({ session }, 200, h) : pass(r);
    }
    const shop = /^\/shop\/(anmelden|anfragen|verbinden)$/.exec(path);
    if (shop && request.method === "POST") {
      const d = await body(); let m; try { m = await member(d?.token, env); } catch { return json({ error: "Shop" }, 502, h); }
      if (!m) return json({ error: "anmelden" }, 401, h);
      if (shop[1] === "anfragen") {
        const name = str(d.name, 80); if (!name) return json({ error: "Name fehlt" }, 400, h);
        const ok = await post(dir, "/anfrage", { mid: m.mid, ip }); if (!ok.ok) return pass(ok);
        const a = await make(name, "", m.mail); if (!a) return json({ error: "Konto" }, 500, h);
        const b = await post(dir, "/binden", { mid: m.mid, sid: a.id }); if (!b.ok) { await post(dir, "/loeschen", { sid: a.id }); await post(konto(a.id), "/loeschen", {}); return pass(b); }
      }
      if (shop[1] === "verbinden") {
        const r = await post(dir, "/key", { value: KEY_RE.test(d.key ?? "") ? await sha256(`k:${d.key}`) : "", ip }); if (!r.ok) return json({ error: "Schlüssel" }, r.status === 429 ? 429 : 403, h);
        const b = await post(dir, "/binden", { mid: m.mid, sid: (await r.json()).sid }); if (!b.ok) return pass(b);
      }
      const code = newKey(), r = await post(dir, "/mitglied", { mid: m.mid, code: await sha256(`e:${code}`) }); return r.ok ? json({ code }, 200, h) : pass(r);
    }
    if (path === "/eintritt" && request.method === "POST") {
      const d = await body(), session = newKey(), r = await post(dir, "/eintritt", { code: KEY_RE.test(d?.code ?? "") ? await sha256(`e:${d.code}`) : "", session: await sha256(`k:${session}`), ip });
      return r.ok ? json({ session }, 200, h) : pass(r);
    }
    const f = /^\/f\/([^/]+)$/.exec(path);
    if (f && request.method === "GET") {
      const r = await post(dir, "/code", { value: CODE_RE.test(f[1]) ? f[1] : "", ip }); if (!r.ok) return pass(r);
      return pass(await post(konto((await r.json()).sid), "/konf", { code: f[1] }));
    }
    const k = /^\/k\/([^/]+)$/.exec(path);
    if (k && request.method === "GET") {
      const r = await post(dir, "/code", { value: CODE_RE.test(k[1]) ? k[1] : "", ip }); if (!r.ok) return pass(r);
      return pass(await post(konto((await r.json()).sid), "/kunde", { code: k[1] }));
    }
    if (/^\/(konto(\/(abo|kuendigen|wunsch|konf|auftrag))?|abmelden)$/.test(path)) {
      const key = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "", r = await post(dir, "/key", { value: KEY_RE.test(key) ? await sha256(`k:${key}`) : "", ip });
      if (!r.ok) return json({ error: r.status === 429 ? "warten" : "anmelden" }, r.status === 429 ? 429 : 401, h);
      const { sid } = await r.json();
      if (path === "/abmelden") return request.method === "POST" ? pass(await post(dir, "/abmelden", { value: await sha256(`k:${key}`) })) : json({ error: "nicht gefunden" }, 404, h);
      if (path !== "/konto") {
        if (request.method !== "POST") return json({ error: "nicht gefunden" }, 404, h);
        if (path === "/konto/kuendigen") return pass(await post(konto(sid), "/kuendigen", {}));
        if (path === "/konto/wunsch") { const d = await body(); return d ? pass(await post(konto(sid), "/wunsch", { kind: d.kind, text: d.text })) : json({ error: "Format" }, 400, h); }
        if (path === "/konto/auftrag") { const d = await body(); return d ? pass(await post(konto(sid), "/auftrag", { wish: str(d.wish, 12), cent: d.cent })) : json({ error: "Format" }, 400, h); }
        if (path === "/konto/konf") { const d = await body(); return d ? pass(await post(konto(sid), "/konfvertrag", { tu: d.tu, was: str(d.was, 32), cent: d.cent, einmal: d.einmal, preis: await konfPrice(), by: "lieferant" })) : json({ error: "Format" }, 400, h); }
        const b = await body(); return pass(await post(konto(sid), "/abo", { cent: b?.cent, plan: str(b?.plan, 12), tiers: await tiers() }));
      }
      if (request.method === "GET") { const a = await (await post(konto(sid), "/lesen", {})).json(); return json({ ...a, cent: priceOf(a.meta), months: months(a.meta), offers: offersFor(a.meta, await tiers()), limit: limitOf(a.meta), konf: konfInfo(a.meta, await konfPrice(), Date.now(), a.eigen) }, 200, h); }
      if (request.method === "PUT") {
        const d = await body(), supplier = d && cleanSupplier(d.supplier); if (!supplier) return json({ error: "Format" }, 400, h);
        // erst prüfen, ob der Stand passt, dann die Codes eintragen, dann speichern
        const c = await (await post(konto(sid), "/pruefen", { rev: d.rev })).json(); if (!c.ok) return json({ error: "veraltet", rev: c.rev }, 409, h);
        const n = await post(dir, "/codes", { sid, name: supplier.name, codes: [...supplier.clients.map((x) => x.code), ...(supplier.konf ? [supplier.konf.code] : [])] }); if (!n.ok) return pass(n);
        return pass(await post(konto(sid), "/speichern", { rev: d.rev, supplier }));
      }
    }
    const o = /^\/op\/([a-z]+)$/.exec(path);
    if (o && request.method === "POST") {
      if (!env.BETREIBER_CODE) return json({ error: "nocode" }, 503, h);
      const given = request.headers.get("X-Betreiber") ?? "", session = KEY_RE.test(given) ? await sha256(`bs:${given}`) : "";
      const a = await post(dir, "/op", { code: given, session, ip }); if (!a.ok) return pass(a);
      if (o[1] === "abmelden") return pass(await post(dir, "/masterende", { session }));
      const d = await body(); if (!d) return json({ error: "Format" }, 400, h);
      if (o[1] === "liste") { const kp = await konfPrice(), { list } = await (await post(dir, "/liste", {})).json(); return json({ list: await Promise.all(list.map(async (x) => { const r = await post(konto(x.id), "/lesen", {}); if (!r.ok) return x; const { meta, supplier: s, wishes, eigen } = await r.json(); return { ...x, stand: meta.stand, until: meta.until, open: isOpen(meta), cent: meta.cent ?? 0, vertrag: agreed(meta), months: months(meta), articles: s.articles.length, clients: s.clients.length, wishes, log: meta.log ?? [], bill: s.bill, active: active(s), limit: limitOf(meta), jahr: meta.contracts?.at(-1)?.year ? meta.contracts.at(-1).end : 0, konf: konfInfo(meta, kp, Date.now(), eigen), eigen }; })), tiers: await tiers(), konfpreis: kp }, 200, h); }
      if (o[1] === "tarife") { const l = cleanTiers(d.tiers); return l ? pass(await post(dir, "/tarife", { tiers: l })) : json({ error: "Diese Preise gehen nicht. Jede Stufe braucht einen Betrag und eine eigene Grenze." }, 400, h); }
      if (o[1] === "konfpreis") { const cent = cleanCent(d.cent), einmal = cleanCent(d.einmal); return cent === null || einmal === null ? json({ error: "Dieser Preis geht nicht." }, 400, h) : pass(await post(dir, "/konfpreis", { cent, einmal })); }
      if (o[1] === "neu") {
        const name = str(d.name, 80); if (!name) return json({ error: "Name fehlt" }, 400, h);
        const cent = cleanCent(d.cent); if (cent === null) return json({ error: "Dieser Preis geht nicht." }, 400, h);
        const a = await make(name, str(d.short, 20), "", cent); return a ? json(a, 201, h) : json({ error: "Konto" }, 500, h);
      }
      if (!SID_RE.test(d.id ?? "")) return json({ error: "Konto" }, 400, h);
      if (o[1] === "stand") return STAND.includes(d.stand) ? pass(await post(konto(d.id), "/stand", { stand: d.stand })) : json({ error: "Stand" }, 400, h);
      if (o[1] === "preis") { const cent = d.staffel === true ? 0 : cleanCent(d.cent); return cent || d.staffel === true ? pass(await post(konto(d.id), "/preis", { cent })) : json({ error: "Dieser Preis geht nicht." }, 400, h); }
      if (o[1] === "konf") {
        if (d.tu === "preis") { const cent = cleanCent(d.cent), einmal = cleanCent(d.einmal); return cent === null || einmal === null ? json({ error: "Dieser Preis geht nicht." }, 400, h) : pass(await post(konto(d.id), "/konfcent", { cent, einmal })); }
        return ["test", "kuendigen"].includes(d.tu) ? pass(await post(konto(d.id), "/konfvertrag", { tu: d.tu, was: str(d.was, 32), preis: await konfPrice(), by: "betreiber" })) : json({ error: "Format" }, 400, h);
      }
      if (o[1] === "wunsch") return WISH_STATES.includes(d.state) ? pass(await post(konto(d.id), "/antwort", { wish: str(d.wish, 12), state: d.state, answer: lines(d.answer, 1000), ...(cleanCent(d.cent) !== null && d.cent !== undefined ? { cent: d.cent } : {}) })) : json({ error: "Stand" }, 400, h);
      if (o[1] === "eigen") {
        if (d.weg !== undefined) return EID_RE.test(d.weg) ? pass(await post(konto(d.id), "/eigen", { weg: d.weg })) : json({ error: "Format" }, 400, h);
        const def = cleanEigen(d.def); return def ? pass(await post(konto(d.id), "/eigen", { def })) : json({ error: "Diese Datei ist kein gültiger Konfigurator oder zu groß." }, 400, h);
      }
      if (o[1] === "gesehen") return pass(await post(konto(d.id), "/gesehen", { nr: str(d.nr, 8) }));
      if (o[1] === "bezahlt") return pass(await post(konto(d.id), "/bezahlt", { month: str(d.month, 10), konf: d.konf === true, was: str(d.was, 32), paid: d.paid !== false }));
      if (o[1] === "schluessel") { const key = newKey(), r = await post(dir, "/schluessel", { sid: d.id, key: await sha256(`k:${key}`) }); return r.ok ? json({ key }, 200, h) : pass(r); }
      if (o[1] === "loeschen") { await post(dir, "/loeschen", { sid: d.id }); return pass(await post(konto(d.id), "/loeschen", {})); }
    }
    return json({ error: "nicht gefunden" }, 404, h);
  },
};
