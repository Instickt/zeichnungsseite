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

let poll = 0;
let tab: "raeume" | "meldungen" | "sperren" = "raeume";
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
  const out = btn("Abmelden", "mt-btn mt-sm");
  out.addEventListener("click", () => { sessionStorage.removeItem(OP_KEY); clearInterval(poll); location.hash = ""; });
  m.replaceChildren(h("div", { class: "mt-op-head" }, h("span", { class: "mt-own" }, icon("shield", 16), "Betreiber-Übersicht"), tabs, sum, link, out), body);
  let data: Overview | null = null;
  const paintTabs = () => {
    const open = data?.reports.filter((r) => r.offen).length ?? 0;
    tabs.replaceChildren();
    for (const [k, label] of [["raeume", "Räume"], ["meldungen", "Meldungen"], ["sperren", "Sperrliste"]] as const) {
      const b = h("button", { type: "button", role: "tab", id: `mt-op-tab-${k}`, "aria-selected": String(tab === k) }, label);
      if (k === "meldungen" && open) b.append(h("span", { class: "mt-dot-n", text: String(open) }));
      if (k === "sperren" && data?.bans.length) b.append(h("small", { text: ` ${data.bans.length}` }));
      b.addEventListener("click", () => { tab = k as typeof tab; paint(); });
      tabs.append(b);
    }
  };
  const load = async () => {
    try { data = await opCall<Overview>(code, "overview"); paint(); }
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
    sum.replaceChildren(`${data.rooms.length} ${data.rooms.length === 1 ? "Raum" : "Räume"} offen · ${people} Personen`, flagged.size ? h("span", { class: "mt-red-t", text: ` · ${flagged.size} mit Meldungen` }) : "", turn ?? "");
    if (tab === "raeume") void paintRooms(body, data, code, load);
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
  if (!sel || !rooms.some((r) => r.id === sel)) sel = rooms[0]?.id ?? "";
  const list = h("div", { class: "mt-op-list" }, h("h3", {}, "Offene Räume", h("small", { text: "Meldungen zuerst" })));
  if (!rooms.length) list.append(h("p", { class: "mt-muted mt-pad", text: "Gerade läuft keine Besprechung." }));
  for (const r of rooms) {
    const f = flagged(r.id);
    const it = h("button", { type: "button", class: `mt-op-ri${r.id === sel ? " sel" : ""}${f ? " flag" : ""}`, "data-room": r.id },
      h("b", { text: r.title }), f ? h("span", { class: "mt-flag", text: `${f} ${f === 1 ? "Meldung" : "Meldungen"}` }) : h("span", { class: "mt-muted mt-small", text: "keine Meldung" }),
      h("small", { text: `${r.count} / ${r.max} · ${since(r.created)}` }));
    it.addEventListener("click", () => { sel = r.id; void paintRooms(body, data, code, reload); applyIcons(body); });
    list.append(it);
  }
  const det = h("div", { class: "mt-op-det" });
  body.replaceChildren(h("div", { class: "mt-op-split" }, list, det));
  const room = rooms.find((r) => r.id === sel);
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
      h("td", {}, h("b", { text: b.name }), h("small", { text: [b.geraet ? "Gerät" : "", b.anschluss ? "Anschluss" : ""].filter(Boolean).join(" + ") + " gesperrt" })),
      h("td", { text: b.reason || "–" }),
      h("td", {}, h("span", { class: `mt-dur d-${b.dauer}`, text: dauerText(b.dauer) })),
      h("td", { text: fmt(b.at) }),
      h("td", { text: b.until === 0 ? "–" : restZeit(b.until) }),
      h("td", {}, un)));
  }
  if (!bans.length) tb.append(h("tr", {}, h("td", { colspan: "6", class: "mt-muted", text: "Niemand ist gesperrt." })));
  tbl.append(tb);
  wrap.append(tbl, h("p", { class: "mt-muted mt-small", text: "Abgelaufene Sperren verschwinden von selbst. „Entsperren“ hebt eine Sperre sofort auf. Gesperrt werden das Gerät und der Internet-Anschluss; wer beides wechselt, kommt ohne Konto trotzdem wieder hinein." }));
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
