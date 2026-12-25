/**
 * „Wer macht was“: Aufgaben aus den Mindmaps, Termine und Leute auf einen Blick (Wunsch des Betreibers, 25.12.2026).
 * Dieselbe Tafel zeigt bkbCAD X und „Mein Betrieb“ (dort als gebündelte Datei), deshalb ohne jede Abhängigkeit.
 * Farben kommen von außen über --tt-…, die Daten vom Konto. Was jemand nicht sehen darf, schickt der Server gar nicht erst.
 */
export type Stand = "offen" | "arbeit" | "erledigt";
export interface Aufgabe { id: string; text: string; ast: number; status: Stand; start: string; ende: string; wer: string; name: string }
export interface Termin { id: string; art: string; arbeit: string; tag: string; bis: string; zeit: string; ende: string; wer: string[]; fertig: boolean; kunde: string; ort: string }
export interface Mappe { id: string; name: string; am: string; offen: boolean; aeste: { text: string; farbe: string }[]; aufgaben: Aufgabe[] }
export interface Mensch { id: string; name: string; farbe: string }
export interface TafelDaten { ich: string; firma: string; heute: string; team: Mensch[]; termine: Termin[]; mappen: Mappe[] }
export interface TafelOptionen {
  /** Mindmap öffnen und zur Aufgabe springen */
  oeffne(mappe: string, aufgabe: string): void;
  /** Stand einer Aufgabe ändern */
  haken(mappe: string, aufgabe: string, status: Stand): Promise<void>;
  /** Termin öffnen. Ohne diese Angabe zeigt die Tafel ihn nur an. */
  termin?(id: string): void;
  fehler(text: string): void;
  /** Jemand wurde aus- oder eingeblendet */
  geblendet?(): void;
}
export interface Tafel { setze(d: TafelDaten): void; weg(): void }

const ARTEN: Record<string, string> = { klima: "Klima", heizung: "Heizung", lueftung: "Lüftung", sanitaer: "Sanitär", elektro: "Elektro", urlaub: "Urlaub", reise: "Dienstreise", schulung: "Schulung", frei: "Nicht da", sonst: "Termin" };
const FEHLT = ["urlaub", "frei"], STAND: Record<Stand, string> = { offen: "Offen", arbeit: "In Arbeit", erledigt: "Erledigt" }, NIEMAND = "-", TAG = 864e5, GRAU = "#7d8894";
const h = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), plus = (t: string, n: number): string => new Date(Date.parse(t) + n * TAG).toISOString().slice(0, 10), zwischen = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / TAG);
const datum = (t: string, o: Intl.DateTimeFormatOptions): string => new Date(`${t}T12:00:00Z`).toLocaleDateString("de-DE", { ...o, timeZone: "Europe/Berlin" }), kurz = (t: string): string => datum(t, { day: "numeric", month: "short" }), wtag = (t: string): string => datum(t, { weekday: "short" }).replace(".", "");
const farbe = (f: string): string => (/^#[0-9a-f]{6}$/i.test(f) ? f : GRAU);
const bild = (d: string): string => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  uhr: bild('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), auge: bild('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), zu: bild('<path d="M3 3l18 18M10 5.300A9.600 9.600 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.700M6.500 6.600A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 5-1.400"/>'),
  auf: bild('<path d="M6 15l6-6 6 6"/>'), ab: bild('<path d="M6 9l6 6 6-6"/>'), vor: bild('<path d="M9 5l7 7-7 7"/>'), zurueck: bild('<path d="M15 5l-7 7 7 7"/>'), ort: bild('<path d="M12 21s7-6.500 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>'),
};
const zeichen = (s: Stand): string => `<svg class="tt-st ${s}" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="1.500" y="1.500" width="15" height="15" rx="4.500"/>${s === "erledigt" ? '<path d="M5 9.300l2.800 2.800L13 6.600"/>' : s === "arbeit" ? '<path d="M7 5.700l5 3.300-5 3.300z"/>' : ""}</svg>`;
const kopfbild = (m: Mensch | undefined): string => `<i class="tt-kopf" style="--f:${farbe(m?.farbe ?? GRAU)}" aria-hidden="true">${m ? h(m.name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase()) : "?"}</i>`;

/** Einstellung der Tafel, auf diesem Gerät. Im Shop teilen sich Betriebs-App und CAD-Programm denselben Speicher. */
const K = "bkb-tafel-v1";
export interface TafelMerke { weg: string[]; klein: string[]; sicht: "team" | "roadmap"; aufgaben: boolean; termine: boolean; erledigt: boolean; tage: { team: number; roadmap: number } }
export function merke(neu?: Partial<TafelMerke>): TafelMerke {
  let alt: Partial<TafelMerke> = {}; try { alt = (JSON.parse(localStorage.getItem(K) ?? "{}") as Partial<TafelMerke> | null) ?? {}; } catch { /* neu beginnen */ }
  const liste = (l: unknown): string[] => (Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : []), m = { ...alt, ...neu };
  const t = { weg: liste(m.weg), klein: liste(m.klein), sicht: m.sicht === "roadmap" ? "roadmap" as const : "team" as const, aufgaben: m.aufgaben !== false, termine: m.termine !== false, erledigt: m.erledigt === true, tage: { team: m.tage?.team ?? 14, roadmap: m.tage?.roadmap ?? 28 } };
  if (neu) try { localStorage.setItem(K, JSON.stringify(t)); } catch { /* privates Fenster: gilt bis zum Neuladen */ }
  return t;
}

const titel = (t: Termin): string => t.arbeit || ARTEN[t.art] || ARTEN.sonst;
const spanne = (a: { start: string; ende: string }): [string, string] | null => { const v = a.start || a.ende, b = a.ende || a.start; return v ? [v < b ? v : b, b > v ? b : v] : null; };
/** Wo jemand heute ist, soweit es im Kalender steht. Es wird nichts geschätzt: ohne Eintrag steht das auch so da. */
export function wo(d: TafelDaten, id: string, uhr: string): { text: string; art: "da" | "dran" | "weg" } {
  const l = d.termine.filter((t) => t.wer.includes(id) && t.tag <= d.heute && t.bis >= d.heute).sort((a, b) => a.zeit.localeCompare(b.zeit)), weg = l.find((t) => FEHLT.includes(t.art));
  if (weg) return { text: `Heute nicht da${weg.bis > d.heute ? ` bis ${kurz(weg.bis)}` : ""}`, art: "weg" };
  const bei = (t: Termin): string => [t.kunde || titel(t), t.ort].filter(Boolean).join(", "), eintag = (t: Termin): boolean => t.tag === t.bis;
  const jetzt = l.find((t) => !t.fertig && t.zeit && eintag(t) && t.zeit <= uhr && (t.ende || "23:59") > uhr) ?? l.find((t) => !t.fertig && (!t.zeit || !eintag(t))); if (jetzt) return { text: `${jetzt.zeit && eintag(jetzt) ? "Jetzt" : "Heute"}: ${bei(jetzt)}`, art: "dran" };
  const gleich = l.find((t) => !t.fertig && t.zeit > uhr); if (gleich) return { text: `${gleich.zeit} Uhr: ${bei(gleich)}`, art: "dran" };
  return { text: l.length ? "Für heute fertig" : "Heute kein Termin", art: "da" };
}
/** Wie weit eine Mindmap ist. Ohne Aufgaben gibt es keine Zahl. */
export const fortschritt = (m: Mappe): { fertig: number; von: number } => ({ fertig: m.aufgaben.filter((a) => a.status === "erledigt").length, von: m.aufgaben.length });

/** Kleines Bild einer Mindmap: Thema in der Mitte, die ersten acht Äste mit ihren Farben und wie viele Aufgaben dort offen sind. */
export function mindmapBild(m: Mappe): string {
  const l = m.aeste.slice(0, 8), rechts = l.filter((_, i) => i % 2 === 0), links = l.filter((_, i) => i % 2 === 1), reihen = Math.max(rechts.length, links.length, 1), hoch = Math.max(110, reihen * 36 + 30), mitte = hoch / 2, ab = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  const seite = (s: typeof l, r: boolean): string => s.map((a, i) => {
    const y = mitte + (i - (s.length - 1) / 2) * 36, x = r ? 322 : 58, f = farbe(a.farbe), nr = m.aeste.indexOf(a), da = m.aufgaben.filter((q) => q.ast === nr), offen = da.filter((q) => q.status !== "erledigt").length, kante = r ? 236 : 144, ende = r ? x - 50 : x + 50;
    return `<path d="M${kante} ${mitte}C${r ? kante + 20 : kante - 20} ${mitte} ${r ? ende - 20 : ende + 20} ${y} ${ende} ${y}" fill="none" stroke="${f}" stroke-width="2.500"/><rect x="${x - 50}" y="${y - 13}" width="100" height="26" rx="13" fill="${f}" fill-opacity=".2" stroke="${f}" stroke-width="1.500"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11">${h(ab(a.text || "Ohne Namen", 14))}</text>${da.length ? `<circle cx="${r ? x + 46 : x - 46}" cy="${y - 11}" r="8.500" fill="${offen ? "#f57c00" : "#2e8b4f"}"/><text x="${r ? x + 46 : x - 46}" y="${y - 7.4}" text-anchor="middle" font-size="10" font-weight="700" style="fill:#fff">${offen || "✓"}</text>` : ""}`;
  }).join("");
  return `<svg class="tt-mini" viewBox="0 0 380 ${hoch}" role="img" aria-label="Mindmap ${h(m.name)}">${seite(rechts, true)}${seite(links, false)}<rect x="140" y="${mitte - 19}" width="100" height="38" rx="19" fill="#d95f00"/><text x="190" y="${mitte + 4}" text-anchor="middle" font-size="12.500" font-weight="700" style="fill:#fff">${h(ab(m.name, 14))}</text></svg>`;
}

interface Stueck { von: string; bis: string; /** Beschriftung, um die Breite zu schätzen */ text: string; /** Platz für die Zeichen davor */ vorn: number; html: (stil: string, aussen: string) => string; schluessel: string }
let offenesFenster: HTMLDialogElement | null = null;
export function tafel(host: HTMLElement, start: TafelDaten, x: TafelOptionen): Tafel {
  let d = start, m = merke(), ab = 0, schmal = host.clientWidth < 700; const mehr = new Set<string>();
  const mensch = (id: string): Mensch | undefined => d.team.find((p) => p.id === id), aufgabenVon = (): { m: Mappe; a: Aufgabe }[] => d.mappen.flatMap((q) => q.aufgaben.map((a) => ({ m: q, a })));
  const fertigWeg = (a: Aufgabe): boolean => m.erledigt || a.status !== "erledigt", zuSpaet = (a: Aufgabe): boolean => a.status !== "erledigt" && !!a.ende && a.ende < d.heute;
  const farbeVon = (q: Mappe, a: Aufgabe): string => farbe(q.aeste[a.ast]?.farbe ?? "#d95f00");
  const wann = (a: Aufgabe): string => { const s = spanne(a); if (!s) return "ohne Termin"; if (zuSpaet(a)) return `überfällig seit ${kurz(a.ende)}`; return s[0] === s[1] ? `${a.ende ? "bis" : "ab"} ${kurz(s[0])}` : `${kurz(s[0])} bis ${kurz(s[1])}`; };
  const wannTermin = (t: Termin): string => (t.bis > t.tag ? `${kurz(t.tag)} bis ${kurz(t.bis)}` : `${t.tag === d.heute ? "heute" : `${wtag(t.tag)}, ${kurz(t.tag)}`}${t.zeit ? `, ${t.zeit}${t.ende ? ` bis ${t.ende}` : ""} Uhr` : ", ganztags"}`);

  /* ---------- Bausteine ---------- */
  const knopfA = (q: Mappe, a: Aufgabe, stil = "", mitKopf = false, aussen = ""): string => `<button type="button" class="tt-ding ${a.status}${zuSpaet(a) ? " spaet" : ""}${aussen}" data-tt="aufgabe" data-m="${h(q.id)}" data-a="${h(a.id)}" style="--f:${farbeVon(q, a)};${stil}" title="${h(`${a.text} (${STAND[a.status]}, ${wann(a)})`)}">${zeichen(a.status)}${mitKopf && a.wer ? kopfbild(mensch(a.wer)) : ""}<span>${h(a.text)}</span></button>`;
  const knopfT = (t: Termin, stil = "", aussen = ""): string => `<button type="button" class="tt-ding tt-termin${t.fertig ? " erledigt" : ""}${FEHLT.includes(t.art) ? " fehlt" : ""}${aussen}" data-tt="termin" data-t="${h(t.id)}" style="${stil}" title="${h(`${titel(t)}${t.kunde ? `, ${t.kunde}` : ""} (${wannTermin(t)})`)}">${I.uhr}<span>${t.zeit && t.tag === t.bis ? `<b>${h(t.zeit)}</b> ` : ""}${h(t.kunde || titel(t))}</span></button>`;
  const zeileA = (q: Mappe, a: Aufgabe, mitKopf = false): string => `<button type="button" class="tt-zeile ${a.status}${zuSpaet(a) ? " spaet" : ""}" data-tt="aufgabe" data-m="${h(q.id)}" data-a="${h(a.id)}" style="--f:${farbeVon(q, a)}">${zeichen(a.status)}<span><b>${h(a.text)}</b><small>${h(mitKopf ? wann(a) : `${wann(a)}, ${q.name}`)}</small></span>${mitKopf && a.wer ? kopfbild(mensch(a.wer)) : ""}</button>`;
  const zeileT = (t: Termin): string => `<button type="button" class="tt-zeile tt-termin${t.fertig ? " erledigt" : ""}" data-tt="termin" data-t="${h(t.id)}">${I.uhr}<span><b>${h(t.kunde || titel(t))}</b><small>${h([wannTermin(t), t.kunde ? titel(t) : "", t.ort].filter(Boolean).join(", "))}</small></span></button>`;
  const balken = (p: { fertig: number; von: number }): string => (p.von ? `<span class="tt-weit"><i><u style="width:${(p.fertig / p.von) * 100}%"></u></i>${p.fertig} von ${p.von} erledigt</span>` : `<span class="tt-weit">Noch keine Aufgaben</span>`);
  const von = (): string => plus(d.heute, ab), tage = (): number => (schmal && m.sicht === "team" ? 14 : m.tage[m.sicht]), bis = (): string => plus(von(), tage() - 1);
  const imFenster = (a: string, b: string): boolean => a <= bis() && b >= von();
  /** Balken so in Spuren legen, dass sich nichts überdeckt. Passt die Schrift nicht in den Balken, steht sie daneben. Mehr als fünf Spuren klappen zu. */
  const spuren = (l: Stueck[], schluessel: string): string => {
    const n = tage(), px = Math.max(300, host.clientWidth - 272) / n, enden: number[] = [], alles = mehr.has(schluessel), v = von(), e = bis(); let zuviel = 0, html = "";
    const gelegt = l.map((s) => {
      const a = Math.max(0, zwischen(v, s.von)) * px, b = Math.min(n, zwischen(v, s.bis) + 1) * px, schrift = breit(s.text) + 14, innen = b - a >= s.vorn + schrift, kopf = Math.max(b - a, s.vorn + 14), links = !innen && a + kopf + schrift > n * px && a > schrift;
      return { s, a, b: a + (innen ? b - a : Math.min(kopf, n * px - a)), von: links ? a - schrift : a, bis: innen || links ? b : Math.min(n * px, a + kopf + schrift), aussen: innen ? "" : links ? " links" : " rechts", schrift };
    });
    for (const { s, a, b, von: x1, bis: x2, aussen, schrift } of gelegt.sort((p, q) => p.von - q.von || p.s.schluessel.localeCompare(q.s.schluessel))) {
      let i = enden.findIndex((e2) => e2 <= x1); if (i < 0) i = enden.length; if (i > 4 && !alles) { zuviel++; continue; } enden[i] = x2;
      const g = n * px; html += s.html(`left:calc(${(a / g) * 100}% + 2px);width:calc(${((b - a) / g) * 100}% - 4px);${aussen ? `--s:${Math.round(Math.min(schrift, aussen === " links" ? schrift : g - b))}px;` : ""}top:calc(var(--tt-z) * ${i} + 6px);${s.von < v ? "border-start-start-radius:0;border-end-start-radius:0;" : ""}${s.bis > e ? "border-start-end-radius:0;border-end-end-radius:0;" : ""}`, aussen);
    }
    const hoch = `calc(var(--tt-z) * ${Math.max(1, enden.length)} + 10px)`;
    return `<div class="tt-spur" style="height:${hoch}">${raster()}${html}</div>${zuviel || (alles && enden.length > 5) ? `<button type="button" class="tt-mehr" data-tt="mehr" data-k="${h(schluessel)}">${zuviel ? `${zuviel} weitere zeigen` : "Weniger zeigen"}</button>` : ""}`;
  };
  const stift = document.createElement("canvas").getContext("2d"), breit = (s: string): number => { if (!stift) return s.length * 8; stift.font = `600 14.5px ${getComputedStyle(host).fontFamily}`; return Math.ceil(stift.measureText(s).width * 1.03); };
  const raster = (): string => { const n = tage(), v = von(); let s = ""; for (let i = 0; i < n; i++) { const t = plus(v, i), w = new Date(t).getUTCDay(), we = w === 0 || w === 6; if (we || t === d.heute || (n > 28 ? w === 1 : true)) s += `<i class="${[we && n <= 28 ? "we" : "", t === d.heute ? "heute" : ""].join(" ")}" style="left:${(i / n) * 100}%;width:${100 / n}%"></i>`; } return s; };
  const skala = (): string => { const n = tage(), v = von(); let s = ""; for (let i = 0; i < n; i++) { const t = plus(v, i), w = new Date(t).getUTCDay(); if (n > 28 ? w !== 1 : false) continue; const breit = n > 28 ? Math.min(7, n - i) : 1; s += `<span class="${t === d.heute ? "heute" : ""}${n <= 28 && (w === 0 || w === 6) ? " we" : ""}" style="left:${(i / n) * 100}%;width:${(breit / n) * 100}%">${n > 28 ? `<b>${kurz(t)}</b>` : `<small>${n > 14 ? wtag(t).slice(0, 1) : wtag(t)}</small><b>${+t.slice(8)}</b>`}</span>`; } return s; };
  const kopfzeile = (links: string): string => `<div class="tt-skala"><div>${links}</div><div>${skala()}</div></div>`;

  /* ---------- Team ---------- */
  function reiheMensch(p: Mensch | null): string {
    const id = p?.id ?? NIEMAND, meine = aufgabenVon().filter(({ a }) => (p ? a.wer === p.id : !mensch(a.wer))), zeigA = m.aufgaben ? meine.filter(({ a }) => fertigWeg(a)) : [], termine = m.termine ? d.termine.filter((t) => (p ? t.wer.includes(p.id) : !t.wer.some((w) => mensch(w))) && imFenster(t.tag, t.bis)) : [];
    const offen = meine.filter(({ a }) => a.status !== "erledigt").length, spaet = meine.filter(({ a }) => zuSpaet(a)).length, klein = m.klein.includes(id); if (!p && !zeigA.length && !termine.length) return "";
    const ort = p ? wo(d, p.id, uhr()) : null, zahl = m.aufgaben ? `<small class="tt-zahl">${offen === 1 ? "1 offene Aufgabe" : `${offen} offene Aufgaben`}${spaet ? `, <b class="spaet">${spaet} überfällig</b>` : ""}</small>` : "";
    const name = `<div class="tt-wer">${kopfbild(p ?? undefined)}<div><b>${p ? `${h(p.name)}${p.id === d.ich ? " (du)" : ""}` : "Noch nicht verteilt"}</b>${ort && m.termine ? `<small class="tt-ort ${ort.art}">${ort.art === "dran" ? I.ort : ""}<span>${h(ort.text)}</span></small>` : ""}${klein && m.termine && termine.length ? `<small>${termine.length === 1 ? "1 Termin" : `${termine.length} Termine`} in dieser Zeit</small>` : ""}${zahl}</div><span class="tt-tun"><button type="button" data-tt="klein" data-id="${h(id)}" aria-expanded="${!klein}" aria-label="${h(p?.name ?? "Nicht verteilt")} ${klein ? "groß zeigen" : "klein zeigen"}" title="${klein ? "Groß zeigen" : "Klein machen"}">${klein ? I.ab : I.auf}</button><button type="button" data-tt="weg" data-id="${h(id)}" aria-label="${h(p?.name ?? "Nicht verteilt")} ausblenden" title="Ausblenden">${I.zu}</button></span></div>`;
    if (klein) return `<section class="tt-reihe klein" data-wer="${h(id)}">${name}</section>`;
    const mitZeit = zeigA.filter(({ a }) => { const s = spanne(a); return s && imFenster(...s); }), rest = zeigA.filter((q) => !mitZeit.includes(q) && (!spanne(q.a) || zuSpaet(q.a)));
    if (schmal) {
      const l = [...rest.filter(({ a }) => zuSpaet(a)).map(({ m: q, a }) => ({ t: "", h: zeileA(q, a) })), ...[...mitZeit.map(({ m: q, a }) => ({ t: spanne(a)![0], h: zeileA(q, a) })), ...termine.map((t) => ({ t: t.tag + t.zeit, h: zeileT(t) }))].sort((a, b) => a.t.localeCompare(b.t)), ...rest.filter(({ a }) => !zuSpaet(a)).map(({ m: q, a }) => ({ t: "", h: zeileA(q, a) }))], alles = mehr.has(id);
      return `<section class="tt-reihe" data-wer="${h(id)}">${name}<div class="tt-liste">${l.slice(0, alles ? undefined : 4).map((q) => q.h).join("") || '<p class="tt-leer">In den nächsten Tagen steht hier nichts.</p>'}${l.length > 4 ? `<button type="button" class="tt-mehr" data-tt="mehr" data-k="${h(id)}">${alles ? "Weniger zeigen" : `${l.length - 4} weitere zeigen`}</button>` : ""}</div></section>`;
    }
    const stuecke: Stueck[] = [...mitZeit.map(({ m: q, a }) => { const s = spanne(a)!; return { von: s[0], bis: s[1], schluessel: `a${a.id}`, text: a.text, vorn: 32, html: (stil: string, aussen: string) => knopfA(q, a, stil, false, aussen) }; }), ...termine.map((t) => ({ von: t.tag, bis: t.bis, schluessel: `t${t.zeit}${t.id}`, text: `${t.zeit && t.tag === t.bis ? `${t.zeit} ` : ""}${t.kunde || titel(t)}`, vorn: 32, html: (stil: string, aussen: string) => knopfT(t, stil, aussen) }))];
    return `<section class="tt-reihe" data-wer="${h(id)}">${name}<div class="tt-zeit">${spuren(stuecke, id)}${rest.length ? `<div class="tt-ohne">${rest.map(({ m: q, a }) => knopfA(q, a)).join("")}</div>` : ""}</div></section>`;
  }
  const sichtbar = (): (Mensch | null)[] => [...d.team].sort((a, b) => Number(b.id === d.ich) - Number(a.id === d.ich)).map((p): Mensch | null => p).concat(null).filter((p) => !m.weg.includes(p?.id ?? NIEMAND));
  const teamSicht = (): string => { const s = sichtbar().map(reiheMensch).join(""); return (schmal ? "" : kopfzeile("")) + (s || '<p class="tt-leer">Alle sind ausgeblendet. Tippe oben auf einen Namen.</p>'); };

  /* ---------- Roadmap ---------- */
  function reiheMappe(q: Mappe): string {
    const zeig = q.aufgaben.filter((a) => fertigWeg(a) && !m.weg.includes(mensch(a.wer)?.id ?? NIEMAND)), klein = m.klein.includes(`m:${q.id}`), aeste = [...new Set(zeig.map((a) => a.ast))].sort((a, b) => a - b);
    const kopf = `<div class="tt-wer tt-projekt"><div><b>${h(q.name)}</b>${balken(fortschritt(q))}</div><span class="tt-tun">${q.offen ? `<button type="button" class="tt-text" data-tt="mappe" data-m="${h(q.id)}">Öffnen</button>` : ""}<button type="button" data-tt="klein" data-id="${h(`m:${q.id}`)}" aria-expanded="${!klein}" aria-label="${h(q.name)} ${klein ? "groß zeigen" : "klein zeigen"}">${klein ? I.ab : I.auf}</button></span></div>`;
    if (klein || !zeig.length) return `<section class="tt-bahn">${kopf}</section>`;
    return `<section class="tt-bahn">${kopf}${aeste.map((i) => {
      const l = zeig.filter((a) => a.ast === i), f = farbe(q.aeste[i]?.farbe ?? "#d95f00"), name = `<b class="tt-ast" style="--f:${f}">${h(q.aeste[i]?.text || (q.offen ? q.name : "Deine Aufgaben"))}</b>`, key = `${q.id}/${i}`;
      if (schmal) { const n = tage(); return `<div class="tt-astblock">${name}${l.map((a) => { const s = spanne(a), da = s && imFenster(...s), x1 = da ? Math.max(0, zwischen(von(), s[0])) : 0, x2 = da ? Math.min(n, zwischen(von(), s[1]) + 1) : 0; return zeileA(q, a, true) + (da ? `<i class="tt-strich" style="--f:${f}"><u style="left:${(x1 / n) * 100}%;width:${((x2 - x1) / n) * 100}%"></u></i>` : ""); }).join("")}</div>`; }
      const mit = l.filter((a) => { const s = spanne(a); return s && imFenster(...s); }), rest = l.filter((a) => !mit.includes(a) && (!spanne(a) || zuSpaet(a))), weiter = l.length - mit.length - rest.length;
      return `<div class="tt-astreihe"><div>${name}${weiter ? `<small>${weiter} außerhalb</small>` : ""}</div><div class="tt-zeit">${spuren(mit.map((a) => { const s = spanne(a)!; return { von: s[0], bis: s[1], schluessel: a.id, text: a.text, vorn: a.wer ? 58 : 32, html: (stil: string, aussen: string) => knopfA(q, a, stil, true, aussen) }; }), key)}${rest.length ? `<div class="tt-ohne">${rest.map((a) => knopfA(q, a, "", true)).join("")}</div>` : ""}</div></div>`;
    }).join("")}</section>`;
  }
  const roadmapSicht = (): string => { const mit = d.mappen.filter((q) => q.aufgaben.length); return mit.length ? (schmal ? "" : kopfzeile("")) + mit.map(reiheMappe).join("") : '<p class="tt-leer">Noch keine Aufgaben. Markiere in einer Mindmap ein Thema und tippe auf „Person“, dann steht es hier.</p>'; };

  /* ---------- Kopf ---------- */
  const wahl = (tt: string, l: [string, string][], an: string, name: string): string => `<div class="tt-wahl" role="group" aria-label="${name}">${l.map(([w, t]) => `<button type="button" data-tt="${tt}" data-w="${w}" aria-pressed="${w === an}">${t}</button>`).join("")}</div>`;
  const schalter = (w: "aufgaben" | "termine" | "erledigt", t: string): string => `<button type="button" class="tt-an" data-tt="zeige" data-w="${w}" aria-pressed="${m[w]}">${t}</button>`;
  const uhr = (): string => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  function zeichne(): void {
    const fokus = host.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null, stelle = fokus ? `[data-tt="${fokus.tt}"]${fokus.id ? `[data-id="${CSS.escape(fokus.id)}"]` : ""}${fokus.w ? `[data-w="${fokus.w}"]` : ""}` : "";
    const team = m.sicht === "team", leute: { id: string; p: Mensch | undefined; name: string }[] = [...d.team.map((p) => ({ id: p.id, p, name: p.name })), { id: NIEMAND, p: undefined, name: "Nicht verteilt" }], n = m.tage[m.sicht];
    host.classList.add("tt"); host.classList.toggle("schmal", schmal);
    host.innerHTML = `<div class="tt-leiste">${wahl("sicht", [["team", "Team"], ["roadmap", "Roadmap"]], m.sicht, "Ansicht")}<div class="tt-nav"><button type="button" data-tt="weiter" data-w="-1" aria-label="Früher">${I.zurueck}</button><button type="button" class="tt-text" data-tt="heute"${ab ? "" : " disabled"}>Heute</button><button type="button" data-tt="weiter" data-w="1" aria-label="Später">${I.vor}</button><span>${kurz(von())} bis ${kurz(bis())}</span></div>${schmal && team ? "" : wahl("tage", team ? [["7", "1 Woche"], ["14", "2 Wochen"], ["28", "4 Wochen"]] : [["28", "4 Wochen"], ["91", "3 Monate"], ["182", "6 Monate"]], String(n), "Zeitraum")}</div>
<div class="tt-leute"><div role="group" aria-label="Wen du siehst">${leute.map((q) => { const an = !m.weg.includes(q.id); return `<button type="button" data-tt="weg" data-id="${h(q.id)}" aria-pressed="${an}" title="${an ? "Ausblenden" : "Wieder zeigen"}">${kopfbild(q.p)}<span>${h(q.name)}</span>${an ? "" : I.zu}</button>`; }).join("")}</div><div class="tt-filter">${team ? schalter("aufgaben", "Aufgaben") + schalter("termine", "Termine") : ""}${schalter("erledigt", "Erledigtes")}</div></div>
<div class="tt-tafel ${m.sicht}">${team ? teamSicht() : roadmapSicht()}</div>`;
    if (stelle) host.querySelector<HTMLElement>(`${stelle}:not(:disabled)`)?.focus({ preventScroll: true });
  }
  const setze = (neu: Partial<TafelMerke>): void => { m = merke(neu); zeichne(); };
  const umlegen = (l: string[], id: string): string[] => (l.includes(id) ? l.filter((y) => y !== id) : [...l, id]);

  /* ---------- Fenster zu einer Aufgabe oder einem Termin ---------- */
  function fenster(html: string, tun: (b: HTMLElement, zu: () => void) => void): void {
    offenesFenster?.remove(); const f = document.createElement("dialog"); offenesFenster = f; f.className = "tt tt-fenster"; f.innerHTML = html; document.body.append(f);
    f.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-f]"); if (e.target === f || b?.dataset.f === "zu") f.close(); else if (b) tun(b, () => f.close()); }); f.addEventListener("close", () => f.remove()); f.showModal();
  }
  function zeigAufgabe(q: Mappe, a: Aufgabe): void {
    const p = mensch(a.wer);
    fenster(`<h2>${h(a.text)}</h2><p class="tt-pfad" style="--f:${farbeVon(q, a)}">${h([q.name, q.aeste[a.ast]?.text].filter(Boolean).join(", "))}</p><dl><dt>Wer</dt><dd>${p ? `${kopfbild(p)} ${h(p.name)}` : h(a.name || "Noch nicht verteilt")}</dd><dt>Wann</dt><dd${zuSpaet(a) ? ' class="spaet"' : ""}>${h(wann(a))}</dd></dl><div class="tt-stand" role="group" aria-label="Stand">${(Object.keys(STAND) as Stand[]).map((s) => `<button type="button" data-f="stand" data-s="${s}" aria-pressed="${s === a.status}">${zeichen(s)}${STAND[s]}</button>`).join("")}</div><div class="tt-fuss">${q.offen ? '<button type="button" class="tt-haupt" data-f="oeffne">In der Mindmap zeigen</button>' : ""}<button type="button" data-f="zu">Schließen</button></div>`, (b, zu) => {
      if (b.dataset.f === "oeffne") { zu(); x.oeffne(q.id, a.id); return; }
      const alt = a.status, neu = b.dataset.s as Stand; zu(); if (neu === alt) return; a.status = neu; zeichne(); x.haken(q.id, a.id, neu).catch((e: unknown) => { a.status = alt; zeichne(); x.fehler(e instanceof Error && e.message ? e.message : "Das hat gerade nicht geklappt."); });
    });
  }
  function zeigTermin(t: Termin): void {
    fenster(`<h2>${h(titel(t))}</h2><dl>${t.kunde ? `<dt>Kunde</dt><dd>${h(t.kunde)}</dd>` : ""}${t.ort ? `<dt>Ort</dt><dd>${h(t.ort)}</dd>` : ""}<dt>Wann</dt><dd>${h(wannTermin(t))}</dd><dt>Wer</dt><dd>${t.wer.map(mensch).filter((p): p is Mensch => !!p).map((p) => `<span>${kopfbild(p)} ${h(p.name)}</span>`).join(" ") || "Noch niemand"}</dd>${t.fertig ? "<dt>Stand</dt><dd>Erledigt</dd>" : ""}</dl><div class="tt-fuss">${x.termin ? '<button type="button" class="tt-haupt" data-f="termin">Termin öffnen</button>' : ""}<button type="button" data-f="zu">Schließen</button></div>`, (_, zu) => { zu(); x.termin?.(t.id); });
  }
  const klick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tt]"); if (!b || !host.contains(b)) return; const { tt, w = "", id = "", k = "" } = b.dataset;
    if (tt === "sicht") { ab = 0; setze({ sicht: w === "roadmap" ? "roadmap" : "team" }); } else if (tt === "tage") setze({ tage: { ...m.tage, [m.sicht]: Number(w) } }); else if (tt === "zeige") setze({ [w]: !m[w as "aufgaben"] }); else if (tt === "weiter") { ab += Number(w) * Math.max(7, tage() > 28 ? 28 : tage()); ab = Math.max(-28, Math.min(112, ab)); zeichne(); } else if (tt === "heute") { ab = 0; zeichne(); }
    else if (tt === "weg") { setze({ weg: umlegen(m.weg, id) }); x.geblendet?.(); } else if (tt === "klein") setze({ klein: umlegen(m.klein, id) }); else if (tt === "mehr") { if (!mehr.delete(k)) mehr.add(k); zeichne(); } else if (tt === "mappe") x.oeffne(b.dataset.m ?? "", "");
    else if (tt === "aufgabe") { const q = d.mappen.find((y) => y.id === b.dataset.m), a = q?.aufgaben.find((y) => y.id === b.dataset.a); if (q && a) zeigAufgabe(q, a); } else if (tt === "termin") { const t = d.termine.find((y) => y.id === b.dataset.t); if (t) zeigTermin(t); }
  };
  host.addEventListener("click", klick);
  const breite = new ResizeObserver(() => { const s = host.clientWidth < 700; if (s !== schmal && host.clientWidth) { schmal = s; zeichne(); } }); breite.observe(host);
  zeichne();
  return { setze(neu) { d = neu; zeichne(); }, weg() { breite.disconnect(); host.removeEventListener("click", klick); host.replaceChildren(); } };
}
