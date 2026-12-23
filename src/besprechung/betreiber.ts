/**
 * Betreiber-Übersicht der Besprechungen (Code über „Befehl suchen“ oder Link …besprechung.html#betreiber=CODE).
 * Zeigt offene Räume, Meldungen und die Sperrliste. Der Betreiber kann einen Raum beenden, Personen
 * ausschließen und sperren (24 Std., 1 Woche, 1 Monat, für immer), Sperren aufheben und einem Raum
 * sichtbar beitreten („Der Betreiber ist beigetreten“). Mithören oder Mitsehen ohne Beitritt gibt es nicht.
 * Der Code wird auf dem Server geprüft (Geheimnis BETREIBER_CODE), nicht hier im Browser.
 */
import { icon, applyIcons } from "../icons";
import { DAUERN, GRUENDE, ROLLE, dauerText, grundText, opCall, opLink, restZeit, type Person } from "./api";
import { btn, copy, h, toast } from "./ui";
import { LIVE, ROOM_KIND, type RoomKind } from "../live/config";
import { listAllBans, listAllRooms, loadCreds, loadVisits, opClose, opUnban, type OpBan, type OpRoom, type Visits } from "../live/operator";

export const OP_KEY = "bkb-besprechung-betreiber";

interface Room { id: string; title: string; max: number; created: number; count: number; names?: string[]; seen: number }
interface Report { id: string; at: number; offen: boolean; room: string; title: string; reason: string; note: string; by: string; about: { id?: string; name: string } | null; msg: { name: string; text: string; at: number } | null; lines: { name: string; text: string; at: number }[] }
interface Ban { id: string; name: string; reason: string; room: string; at: number; until: number; dauer: string; geraet: boolean; anschluss: boolean }
interface TurnStand { ok: boolean; usedGb?: number; limitGb?: number; reason?: string }
interface Overview { turn?: TurnStand; rooms: Room[]; reports: Report[]; bans: Ban[]; log: { at: number; a: string; name: string; dauer?: string }[] }

const MELDESTELLE = "https://www.internet-beschwerdestelle.de/";
const fmt = (at: number) => new Date(at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const ago = (at: number) => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? "gerade eben" : m < 60 ? `vor ${m} Min.` : `vor ${Math.round(m / 60)} Std.`; };
const since = (at: number) => { const m = Math.round((Date.now() - at) / 60000); return m < 60 ? `seit ${m} Min.` : `seit ${Math.floor(m / 60)} Std. ${m % 60} Min.`; };

/** Räume der anderen Bereiche (Mindmap, Leitungsplan): brauchen den Betreiber-Link auf diesem Gerät */
type LiveStand = { rooms: OpRoom[]; bans: OpBan[]; token: string } | { none: "creds" | "off" } | { err: string };
let live: LiveStand = { none: "off" };
async function loadLive(): Promise<void> {
  if (!LIVE.api) { live = { none: "off" }; return; }
  const c = loadCreds();
  if (!c?.priv) { live = { none: "creds" }; return; }
  try {
    const rooms = await listAllRooms(LIVE.api, c.token, c.priv);
    const bans = await listAllBans(LIVE.api, c.token, rooms).catch(() => [] as OpBan[]);
    live = { rooms, bans, token: c.token };
  } catch (e) { live = { err: (e as Error).message }; }
}
/** Besuche: höchstens alle 20 Sekunden neu holen */
let visits: Visits | null = null, visitsAt = 0, visitsErr = "";
async function refreshVisits(): Promise<void> {
  const c = LIVE.api ? loadCreds() : null;
  if (!c?.token) { visits = null; return; }
  if (Date.now() - visitsAt < 20000) return;
  visitsAt = Date.now();
  try { visits = await loadVisits(LIVE.api, c.token); visitsErr = ""; } catch (e) { visitsErr = (e as Error).message; }
}
const liveRooms = (): OpRoom[] => ("rooms" in live ? live.rooms : []);
const liveBans = (): OpBan[] => ("bans" in live ? live.bans : []);
/** Wo man als Betreiber einem Raum eines anderen Bereichs beitritt */
export const liveJoinUrl = (r: { id: string; kind: RoomKind }): string => `./${ROOM_KIND[r.kind].page}#opraum=${r.id}`;

let poll = 0;
let tab: "raeume" | "besucher" | "meldungen" | "sperren" = "raeume";
let sel = "";

export function renderBetreiber(m: HTMLElement, codeFromLink?: string): void {
  clearInterval(poll);
  const code = codeFromLink ?? sessionStorage.getItem(OP_KEY) ?? "";
  if (codeFromLink) {
    sessionStorage.setItem(OP_KEY, codeFromLink);
    // Code nicht in der Adresszeile stehen lassen
    history.replaceState(null, "", `${location.pathname}${location.search}#betreiber`);
  }
  document.getElementById("doc-title")!.textContent = "Betreiber-Übersicht";
  m.className = "meet-main mt-op";
  if (!code) { askCode(m); return; }
  m.replaceChildren(h("p", { class: "mt-muted mt-center", text: "Prüfe Betreiber-Code …" }));
  void opCall(code, "check").then(() => shell(m, code)).catch((e: Error) => {
    sessionStorage.removeItem(OP_KEY);
    askCode(m, e.message === "code" ? "Der Code stimmt nicht (nach 5 Fehlversuchen 15 Minuten Pause)."
      : e.message === "nocode" ? "Auf dem Server ist noch kein Betreiber-Code hinterlegt. In Cloudflare bei bkb-besprechung → Settings → Variables and Secrets „BETREIBER_CODE“ als Secret anlegen."
      : `Server nicht erreichbar: ${e.message}`);
  });
}

function askCode(m: HTMLElement, err = ""): void {
  const inp = h("input", { type: "password", id: "mt-op-code", inputmode: "numeric", autocomplete: "off", placeholder: "Betreiber-Code" });
  const go = btn("Öffnen", "mt-btn mt-gold");
  const run = () => { if (inp.value.trim()) { sessionStorage.setItem(OP_KEY, inp.value.trim()); renderBetreiber(m); } };
  go.addEventListener("click", run);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  m.replaceChildren(h("div", { class: "mt-card mt-end" }, h("div", { class: "mt-card-b" },
    h("h2", {}, icon("shield", 22), " Betreiber-Zugang"),
    h("p", { class: "mt-muted", text: "Code eingeben, um offene Besprechungen, Meldungen und Sperren zu sehen." }),
    err ? h("p", { class: "mt-err", text: err }) : null,
    h("div", { class: "mt-inline" }, inp, go))));
  setTimeout(() => inp.focus(), 50);
}

function shell(m: HTMLElement, code: string): void {
  const tabs = h("div", { class: "mt-op-tabs", role: "tablist" });
  const body = h("div", { class: "mt-op-body", id: "mt-op-body" });
  const sum = h("span", { class: "mt-op-sum", id: "mt-op-sum" });
  const link = btn("Zugangslink kopieren", "mt-btn mt-sm", "link", "Link mit Code – nur für dich, nicht weitergeben");
  link.addEventListener("click", () => void copy(opLink(code), "Betreiber-Link kopiert – nicht weitergeben."));
  const out = btn("Abmelden", "mt-btn mt-sm", "leave", "Abmelden");
  out.addEventListener("click", () => { sessionStorage.removeItem(OP_KEY); clearInterval(poll); location.hash = ""; });
  m.replaceChildren(h("div", { class: "mt-op-head" }, h("span", { class: "mt-own" }, icon("shield", 16), "Betreiber-Übersicht"), tabs, sum, link, out), body);
  let data: Overview | null = null;
  const paintTabs = () => {
    const open = data?.reports.filter((r) => r.offen).length ?? 0;
    tabs.replaceChildren();
    for (const [k, label] of [["raeume", "Räume"], ["besucher", "Besucher"], ["meldungen", "Meldungen"], ["sperren", "Sperrliste"]] as const) {
      const b = h("button", { type: "button", role: "tab", id: `mt-op-tab-${k}`, "aria-selected": String(tab === k) }, label);
      if (k === "meldungen" && open) b.append(h("span", { class: "mt-dot-n", text: String(open) }));
      if (k === "besucher" && visits) b.append(h("small", { class: "mt-now-n", title: "gerade online", text: ` ${visits.live}` }));
      const nb = (data?.bans.length ?? 0) + liveBans().length;
      if (k === "sperren" && nb) b.append(h("small", { text: ` ${nb}` }));
      b.addEventListener("click", () => { tab = k as typeof tab; paint(); });
      tabs.append(b);
    }
  };
  const load = async () => {
    try { const [o] = await Promise.all([opCall<Overview>(code, "overview"), loadLive(), refreshVisits()]); data = o; paint(); }
    catch (e) { if ((e as Error).message === "code") { sessionStorage.removeItem(OP_KEY); renderBetreiber(m); } }
  };
  const paint = () => {
    if (!data) return;
    paintTabs();
    const people = data.rooms.reduce((a, r) => a + r.count, 0);
    const flagged = new Set(data.reports.filter((r) => r.offen).map((r) => r.room));
    const t = data.turn;
    const turn = !t ? null
      : t.ok ? h("span", { class: "mt-turn ok", title: "Umweg für Ton/Bild über Cloudflare (TURN) – schaltet sich vor der Freigrenze selbst ab", text: ` · Umweg an: ${t.usedGb ?? 0} von ${t.limitGb} GB diesen Monat` })
      : h("span", { class: "mt-turn off", title: "Ohne Umweg klappen Ton/Bild zwischen manchen Netzen nicht; Chat geht immer", text: ` · Umweg aus: ${t.reason || "?"}${t.usedGb != null ? ` (${t.usedGb} GB)` : ""}` });
    const all = data.rooms.length + liveRooms().length;
    sum.replaceChildren(`${all} ${all === 1 ? "Raum" : "Räume"} offen · ${people} in Besprechungen`, flagged.size ? h("span", { class: "mt-red-t", text: ` · ${flagged.size} mit Meldungen` }) : "", turn ?? "");
    if (tab === "raeume") void paintRooms(body, data, code, load);
    else if (tab === "besucher") paintVisits(body);
    else if (tab === "meldungen") paintReports(body, data, code, load);
    else paintBans(body, data, code, load);
    applyIcons(body);
  };
  void load();
  poll = window.setInterval(() => { if (!document.querySelector(".mt-pop")) void load(); }, 6000);
}

async function paintRooms(body: HTMLElement, data: Overview, code: string, reload: () => Promise<void>): Promise<void> {
  const flagged = (id: string) => data.reports.filter((r) => r.offen && r.room === id).length;
  const rooms = [...data.rooms].sort((a, b) => flagged(b.id) - flagged(a.id) || b.seen - a.seen);
  const others = liveRooms();
  const ids = [...rooms.map((r) => `b:${r.id}`), ...others.map((r) => `l:${r.id}`)];
  if (!sel || !ids.includes(sel)) sel = ids[0] ?? "";
  const list = h("div", { class: "mt-op-list" }, h("h3", {}, "Offene Räume", h("small", { text: "alle Bereiche" })));
  const repaint = () => { void paintRooms(body, data, code, reload); applyIcons(body); };
  list.append(h("div", { class: "mt-op-grp", text: "Besprechung" }));
  if (!rooms.length) list.append(h("p", { class: "mt-muted mt-pad mt-small", text: "Gerade läuft keine Besprechung." }));
  for (const r of rooms) {
    const f = flagged(r.id);
    const it = h("button", { type: "button", class: `mt-op-ri${`b:${r.id}` === sel ? " sel" : ""}${f ? " flag" : ""}`, "data-room": r.id },
      h("b", { text: r.title }), f ? h("span", { class: "mt-flag", text: `${f} ${f === 1 ? "Meldung" : "Meldungen"}` }) : h("span", { class: "mt-muted mt-small", text: "keine Meldung" }),
      h("small", { text: `${r.count} / ${r.max} · ${since(r.created)}` }));
    it.addEventListener("click", () => { sel = `b:${r.id}`; repaint(); });
    list.append(it);
  }
  for (const kind of Object.keys(ROOM_KIND) as RoomKind[]) {
    list.append(h("div", { class: "mt-op-grp", text: ROOM_KIND[kind].label }));
    if ("none" in live || "err" in live) {
      list.append(h("p", { class: "mt-muted mt-pad mt-small", text: "none" in live && live.none === "off" ? "Gemeinsames Arbeiten ist aus." : "–" }));
      continue;
    }
    const mine = others.filter((r) => r.kind === kind);
    if (!mine.length) list.append(h("p", { class: "mt-muted mt-pad mt-small", text: "Gerade kein Raum offen." }));
    for (const r of mine) {
      const it = h("button", { type: "button", class: `mt-op-ri${`l:${r.id}` === sel ? " sel" : ""}`, "data-live-room": r.id },
        h("b", { text: r.title || "Ohne Titel" }), h("span", { class: "mt-muted mt-small", text: "Ende-zu-Ende" }),
        h("small", { text: `${r.people == null ? "" : `${r.people} ${r.people === 1 ? "Person" : "Personen"} · `}angelegt ${fmt(r.created)}` }));
      it.addEventListener("click", () => { sel = `l:${r.id}`; repaint(); });
      list.append(it);
    }
  }
  if ("none" in live && live.none === "creds") list.append(liveHint());
  else if ("err" in live) list.append(h("p", { class: "mt-err mt-pad mt-small", text: `Mindmap/Leitungsplan: ${live.err}` }));
  const det = h("div", { class: "mt-op-det" });
  body.replaceChildren(h("div", { class: "mt-op-split" }, list, det));
  const other = sel.startsWith("l:") ? others.find((r) => `l:${r.id}` === sel) : undefined;
  if (other) { liveDetail(det, other, reload); return; }
  const room = rooms.find((r) => `b:${r.id}` === sel);
  if (!room) return;
  det.append(h("h3", {}, h("span", {}, room.title, h("small", { text: ` · Raum ${room.id}` })), h("span", { class: "mt-live" }, h("i"), `LIVE · ${room.count} / ${room.max}`)));
  for (const r of data.reports.filter((x) => x.offen && x.room === room.id)) det.append(reportBox(r, code, reload, false));
  const peersBox = h("div", { class: "mt-box" }, h("div", { class: "mt-box-h", text: "Im Raum" }));
  const pb = h("div", { class: "mt-box-b" }, h("p", { class: "mt-muted mt-small", text: "Lade …" }));
  peersBox.append(pb);
  det.append(peersBox);
  const join = btn("Sichtbar beitreten als „Betreiber“", "mt-btn mt-green-o", "eye");
  join.id = "mt-op-join";
  join.addEventListener("click", () => { location.hash = `r=${room.id}&op=1`; });
  const end = btn("Raum sofort beenden", "mt-btn mt-red", "power");
  end.id = "mt-op-end";
  end.addEventListener("click", async () => {
    if (end.dataset.armed !== "1") { end.dataset.armed = "1"; end.querySelector("span")!.textContent = "Wirklich beenden? Noch einmal klicken"; return; }
    await opCall(code, "end", { room: room.id }); toast("Raum beendet."); await reload();
  });
  det.append(h("div", { class: "mt-acts" }, end, join), h("p", { class: "mt-muted mt-small mt-pad0", text: "Wenn du beitrittst, sehen alle im Raum „Der Betreiber ist der Besprechung beigetreten“. Ton, Bild und Chat sind sonst nicht einsehbar – nur Raum, Anzahl, Dauer, Namen und Meldungen." }));
  try {
    const res = await opCall<{ peers: Person[] }>(code, "peers", { room: room.id });
    pb.replaceChildren();
    const chips = h("div", { class: "mt-chips" });
    for (const p of res.peers) {
      const reported = data.reports.some((r) => r.offen && r.about?.id === p.id);
      const chip = h("button", { type: "button", class: `mt-chip${reported ? " bad" : ""}`, title: `${p.name} ausschließen und sperren` }, `${p.name}${p.role !== "teil" ? ` · ${ROLLE[p.role]}` : ""}${p.wartet ? " · wartet" : ""}${reported ? " · gemeldet" : ""}`);
      chip.addEventListener("click", () => banDialog(p.name, async (dauer, reason) => { await opCall(code, "ban", { room: room.id, peer: p.id, dauer, reason }); toast(`${p.name} ist gesperrt.`); await reload(); }));
      chips.append(chip);
    }
    if (!res.peers.length) chips.append(h("span", { class: "mt-muted mt-small", text: "Gerade niemand im Raum." }));
    pb.append(chips, h("p", { class: "mt-muted mt-small", text: "Klick auf eine Person: ausschließen und sperren." }));
  } catch { pb.replaceChildren(h("p", { class: "mt-muted mt-small", text: "Raum ist schon beendet." })); }
}

const AREA_LABEL: Record<string, string> = { start: "Startseite", zeichnen: "Zeichnen", baugruppe: "Baugruppe", mindmap: "Mindmap", leitungsplan: "Leitungsplan", kuehllast: "Kühllast", besprechung: "Besprechung" };
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Besuche: wer gerade da ist (nur Anzahl je Bereich) und die letzten 14 Tage */
function paintVisits(body: HTMLElement): void {
  const wrap = h("div", { class: "mt-op-wide", id: "mt-visits" });
  if (!visits) {
    if (visitsErr) wrap.append(h("p", { class: "mt-err", text: `Besucherzahlen: ${visitsErr}` }));
    else if ("none" in live && live.none === "creds") wrap.append(liveHint());
    else wrap.append(h("p", { class: "mt-muted", text: "Gemeinsames Arbeiten ist aus, deshalb gibt es keine Besucherzahlen." }));
    body.replaceChildren(wrap); return;
  }
  const v = visits, day = (d: string) => v.days.find((x) => x.day === d);
  const oldest = v.days.at(-1)?.day ?? v.today;
  const week = v.days.filter((d) => d.day > plus(v.today, -7)).reduce((a, d) => a + d.visits, 0);
  const tile = (id: string, n: number, label: string, cls = "") => h("div", { class: `mt-vt ${cls}`, id }, h("b", { text: n.toLocaleString("de-DE") }), h("span", { text: label }));
  wrap.append(h("div", { class: "mt-vts" },
    tile("mt-v-live", v.live, "gerade online", "now"), tile("mt-v-today", day(v.today)?.visits ?? 0, "Besuche heute"),
    tile("mt-v-yest", day(plus(v.today, -1))?.visits ?? 0, "Besuche gestern"), tile("mt-v-week", week, "Besuche in 7 Tagen")));
  const row = (name: string, m: Record<string, number>, id: string, none: string) => {
    const l = Object.entries(m).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    return h("div", { class: "mt-box", id }, h("div", { class: "mt-box-h", text: name }), h("div", { class: "mt-box-b mt-va" },
      ...(l.length ? l.map(([a, n]) => h("span", {}, h("b", { text: String(n) }), ` ${AREA_LABEL[a] ?? a}`)) : [h("span", { class: "mt-muted", text: none })])));
  };
  wrap.append(row("Wo gerade jemand ist", v.areas, "mt-v-areas", "Gerade ist niemand da."), row("Heute geöffnet", day(v.today)?.areas ?? {}, "mt-v-opened", "Heute noch nichts."));
  const tb = h("tbody");
  for (let i = 0; i < 14; i++) {
    const d = plus(v.today, -i); if (d < oldest) break;
    const x = day(d);
    tb.append(h("tr", {}, h("td", { text: i === 0 ? "Heute" : new Date(`${d}T12:00:00Z`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }) }),
      ...[x?.visits, x?.pages, x?.max].map((n) => h("td", { text: String(n ?? 0) }))));
  }
  wrap.append(h("table", { class: "mt-bans mt-vd" }, h("thead", {}, h("tr", {}, ...["Tag", "Besuche", "Seiten", "Zugleich"].map((t) => h("th", { text: t })))), tb),
    h("p", { class: "mt-muted mt-small", text: `„Zugleich“ ist der Höchststand an diesem Tag. Gezählt wird ohne Namen und ohne Wiedererkennen: Kommt jemand zweimal am Tag, sind das zwei Besuche. Nicht dabei: du selbst auf Geräten mit deinem Betreiber-Link und Leute, die das Zählen im Browser ablehnen.${day(v.today)?.full ? " Heute ist das Tageslimit erreicht, die Zählung geht morgen weiter." : ""}` }));
  if (visitsErr) wrap.append(h("p", { class: "mt-err mt-small", text: `Gerade nicht aktuell: ${visitsErr}` }));
  body.replaceChildren(wrap);
}

/** Hinweis, wenn der Mindmap-Betreiber-Link auf diesem Gerät noch fehlt */
function liveHint(): HTMLElement {
  return h("div", { class: "mt-box mt-op-hint", id: "mt-op-livehint" }, h("div", { class: "mt-box-b" },
    h("b", { text: "Mindmap und Leitungsplan verbinden" }),
    h("p", { class: "mt-muted mt-small", text: "Deren Räume sind Ende-zu-Ende verschlüsselt. Damit du sie hier siehst, öffne auf diesem Gerät einmal deinen Betreiber-Link aus der Mindmap-Einrichtung (…struktur.html#owner=…). Danach stehen sie hier automatisch mit drin." })));
}

/** Raum aus Mindmap oder Leitungsplan */
function liveDetail(det: HTMLElement, r: OpRoom, reload: () => Promise<void>): void {
  const label = ROOM_KIND[r.kind].label;
  det.append(h("h3", {}, h("span", {}, r.title || "Ohne Titel", h("small", { text: ` · ${label}` })), h("span", { class: "mt-live" }, h("i"), "LIVE")));
  det.append(h("div", { class: "mt-box" }, h("div", { class: "mt-box-h", text: "Raum" }), h("div", { class: "mt-box-b" }, h("div", { class: "mt-kv" },
    h("b", { text: "Bereich" }), h("span", { text: label }),
    h("b", { text: "Im Raum" }), h("span", { text: r.people == null ? "unbekannt" : `${r.people} ${r.people === 1 ? "Person" : "Personen"}` }),
    h("b", { text: "Angelegt" }), h("span", { text: `${fmt(r.created)} (${since(r.created).replace("seit ", "vor ")})` }),
    h("b", { text: "Raum" }), h("span", { text: r.id })))));
  const join = h("a", { class: "mt-btn mt-green-o", id: "mt-op-livejoin", href: liveJoinUrl(r) }, icon("eye", 18), h("span", { text: "Sichtbar beitreten als „Betreiber“" }));
  const end = btn("Raum sofort beenden", "mt-btn mt-red", "power");
  end.id = "mt-op-liveend";
  end.addEventListener("click", async () => {
    if (end.dataset.armed !== "1") { end.dataset.armed = "1"; end.querySelector("span")!.textContent = "Wirklich beenden? Raum wird für alle gelöscht"; return; }
    end.disabled = true;
    const ok = "token" in live && await opClose(LIVE.api, live.token, r).catch(() => false);
    toast(ok ? "Raum beendet." : "Beenden ging nicht – vielleicht ist der Raum schon weg."); await reload();
  });
  det.append(h("div", { class: "mt-acts" }, end, join), h("p", { class: "mt-muted mt-small mt-pad0", text: `Im Raum siehst du alle Personen und kannst sie entfernen und sperren. Alle im Raum sehen, dass der Betreiber da ist. Beenden löscht den Raum für alle.` }));
}

function reportBox(r: Report, code: string, reload: () => Promise<void>, showRoom = true): HTMLElement {
  const bad = r.reason === "missbrauch";
  const box = h("div", { class: `mt-box${r.offen ? " alarm" : ""}`, "data-report": r.id });
  box.append(h("div", { class: "mt-box-h" }, icon("flag", 16), `${r.offen ? "Meldung" : "Erledigt"} · ${ago(r.at)}`));
  const b = h("div", { class: "mt-box-b" });
  const kv = h("div", { class: "mt-kv" },
    h("b", { text: "Grund" }), h("span", { text: grundText(r.reason) }),
    h("b", { text: "Betrifft" }), h("span", { text: r.about?.name ?? r.msg?.name ?? "–" }),
    h("b", { text: "Gemeldet von" }), h("span", { text: r.by }));
  if (showRoom) kv.append(h("b", { text: "Raum" }), h("span", { text: r.title }));
  if (r.note) kv.append(h("b", { text: "Hinweis" }), h("span", { text: r.note }));
  b.append(kv);
  const lines = r.lines.length ? r.lines : r.msg ? [r.msg] : [];
  if (lines.length) {
    const txt = h("div", { class: "mt-lines" }, ...lines.map((l) => h("div", {}, h("small", { text: `${l.name} · ${fmt(l.at)}` }), h("span", { text: l.text }))));
    if (bad) {
      txt.hidden = true;
      const show = btn("Gemeldeten Text anzeigen", "mt-btn mt-sm");
      const veil = h("div", { class: "mt-veil" }, h("span", { text: "🔒 Gemeldeter Inhalt verdeckt" }), h("small", { text: "Bei diesem Grund Links nicht öffnen und nichts herunterladen. Der Text bleibt hier gesichert." }), show);
      show.addEventListener("click", () => { veil.remove(); txt.hidden = false; });
      b.append(veil);
    }
    b.append(txt);
  }
  const acts = h("div", { class: "mt-acts" });
  if (r.offen) {
    if (r.about) {
      const ban = btn(`„${r.about.name}“ ausschließen und sperren`, "mt-btn mt-red-o", "kick");
      ban.addEventListener("click", () => banDialog(r.about!.name, async (dauer, reason) => {
        try { await opCall(code, "ban", { room: r.room, peer: r.about!.id, dauer, reason }); }
        catch { await opCall(code, "reportban", { id: r.id, dauer, reason }); }
        toast(`${r.about!.name} ist gesperrt.`); await reload();
      }, grundText(r.reason)));
      acts.append(ban);
    }
    const end = btn("Raum sofort beenden", "mt-btn mt-red", "power");
    end.addEventListener("click", async () => {
      if (end.dataset.armed !== "1") { end.dataset.armed = "1"; end.querySelector("span")!.textContent = "Wirklich beenden? Noch einmal klicken"; return; }
      try { await opCall(code, "end", { room: r.room }); } catch { /* schon weg */ }
      toast("Raum beendet."); await reload();
    });
    const done = btn("Erledigt", "mt-btn", "check");
    done.addEventListener("click", async () => { await opCall(code, "reportdone", { id: r.id }); await reload(); });
    acts.append(end, done);
  }
  if (bad) {
    const ext = h("a", { class: "mt-btn", href: MELDESTELLE, target: "_blank", rel: "noopener" }, icon("export", 18), h("span", { text: "An die Meldestelle weitergeben" }));
    acts.append(ext);
  }
  b.append(acts);
  box.append(b);
  return box;
}

function paintReports(body: HTMLElement, data: Overview, code: string, reload: () => Promise<void>): void {
  const wrap = h("div", { class: "mt-op-wide" }, h("h3", { text: "Meldungen" }));
  if (!data.reports.length) wrap.append(h("p", { class: "mt-muted", text: "Keine Meldungen." }));
  for (const r of data.reports.slice(0, 60)) wrap.append(reportBox(r, code, reload));
  body.replaceChildren(wrap);
}

function paintBans(body: HTMLElement, data: Overview, code: string, reload: () => Promise<void>): void {
  const bans = [...data.bans].sort((a, b) => (a.until || Infinity) - (b.until || Infinity));
  const wrap = h("div", { class: "mt-op-wide" }, h("h3", {}, "Gesperrte Personen", h("small", { text: " · sortiert nach Ablauf" })));
  const tbl = h("table", { class: "mt-bans", id: "mt-bans" }, h("thead", {}, h("tr", {}, ...["Wer", "Grund", "Dauer", "Gesperrt am", "Läuft ab", ""].map((t) => h("th", { text: t })))));
  const tb = h("tbody");
  for (const b of bans) {
    const un = btn("Entsperren", "mt-btn mt-sm mt-green-o");
    un.addEventListener("click", async () => { await opCall(code, "unban", { id: b.id }); toast(`${b.name} ist entsperrt.`); await reload(); });
    tb.append(h("tr", { "data-ban": b.id },
      h("td", {}, h("b", { text: b.name }), h("small", { text: `Besprechung · ${[b.geraet ? "Gerät" : "", b.anschluss ? "Anschluss" : ""].filter(Boolean).join(" + ")} gesperrt` })),
      h("td", { text: b.reason || "–" }),
      h("td", {}, h("span", { class: `mt-dur d-${b.dauer}`, text: dauerText(b.dauer) })),
      h("td", { text: fmt(b.at) }),
      h("td", { text: b.until === 0 ? "–" : restZeit(b.until) }),
      h("td", {}, un)));
  }
  for (const b of liveBans()) {
    const un = btn("Entsperren", "mt-btn mt-sm mt-green-o");
    un.addEventListener("click", async () => {
      const ok = "token" in live && await opUnban(LIVE.api, live.token, b).catch(() => false);
      toast(ok ? `${b.name} ist entsperrt.` : "Entsperren ging nicht."); await reload();
    });
    tb.append(h("tr", { "data-live-ban": `${b.room}:${b.who}` },
      h("td", {}, h("b", { text: b.name }), h("small", { text: `${ROOM_KIND[b.kind].label} · ${b.title || "Ohne Titel"}` })),
      h("td", { text: b.by === "op" ? "vom Betreiber" : "vom Raum-Besitzer" }),
      h("td", {}, h("span", { class: "mt-dur d-perma", text: "bis Entsperren" })),
      h("td", { text: b.at ? fmt(b.at) : "–" }),
      h("td", { text: "–" }),
      h("td", {}, un)));
  }
  if (!bans.length && !liveBans().length) tb.append(h("tr", {}, h("td", { colspan: "6", class: "mt-muted", text: "Niemand ist gesperrt." })));
  tbl.append(tb);
  wrap.append(tbl, h("p", { class: "mt-muted mt-small", text: "Besprechung: Gesperrt werden Gerät und Internet-Anschluss, abgelaufene Sperren verschwinden von selbst. Mindmap und Leitungsplan: Die Sperre gilt für den jeweiligen Raum, bis du sie aufhebst. „Entsperren“ hebt eine Sperre sofort auf." }));
  if (data.log.length) {
    wrap.append(h("h3", { text: "Verlauf" }), h("ul", { class: "mt-log" }, ...data.log.slice(0, 15).map((l) => h("li", { text: `${fmt(l.at)} · ${l.name} ${l.a === "sperre" ? `gesperrt (${dauerText(l.dauer ?? "")})` : "entsperrt"}` }))));
  }
  body.replaceChildren(wrap);
}

/** Fenster „ausschließen und sperren“ mit Dauer */
export function banDialog(name: string, run: (dauer: string, reason: string) => Promise<void>, reason0 = ""): void {
  document.querySelector(".mt-pop")?.remove();
  document.querySelector(".mt-pop-back")?.remove();
  let dauer = "24h";
  const grid = h("div", { class: "mt-dur-grid", role: "radiogroup" });
  for (const [k, label] of DAUERN) {
    const b = h("button", { type: "button", role: "radio", "aria-checked": String(k === dauer), "data-dauer": k, text: label });
    b.addEventListener("click", () => { dauer = k; for (const x of grid.children) x.setAttribute("aria-checked", String(x === b)); });
    grid.append(b);
  }
  const reason = h("select", { id: "mt-ban-reason" });
  for (const [, label] of GRUENDE) reason.append(h("option", { text: label, selected: label === reason0 }));
  const go = btn("Rauswerfen und sperren", "mt-btn mt-red");
  go.id = "mt-ban-go";
  const cancel = btn("Abbrechen", "mt-btn");
  const pop = h("div", { class: "mt-pop mt-ban sheet-always", role: "dialog", "aria-label": "Sperren" },
    h("div", { class: "mt-ban-h", text: `„${name}“ ausschließen und sperren` }),
    h("div", { class: "mt-pad" }, grid, h("label", { class: "mt-f", for: "mt-ban-reason", text: "Grund (nur für dich)" }), reason,
      h("div", { class: "mt-actions" }, cancel, go)));
  const back = h("div", { class: "mt-pop-back dim" });
  const close = () => { pop.remove(); back.remove(); };
  back.addEventListener("click", close);
  cancel.addEventListener("click", close);
  go.addEventListener("click", async () => { go.disabled = true; try { await run(dauer, reason.value); close(); } catch (e) { toast(`Sperren ging nicht: ${(e as Error).message}`); go.disabled = false; } });
  document.body.append(back, pop);
  applyIcons(pop);
}
