/**
 * Oberfläche für Live-Räume (für alle Bereiche gleich): Knopf „Gemeinsam“, Raum-Fenster mit
 * Links und Spielregeln, Leiste „Live · n von 3“, Chat, Sprechen und die gelbe Vorschau
 * für Änderungen ohne Verbindung.
 */
import { allowed, createRoom, DEFAULT_RULES, newLinkCodes, roomAdmin, roomInfo, type Choice, type Role, type Rules } from "./client";
import { DEFAULT_PEOPLE, LIVE, MAX_PEOPLE, ROOM_KIND, type RoomKind } from "./config";
import { codeBox, codeButton, stopCodes } from "./code";
import { linkFromHash, linkHash, type RoomLink } from "./crypto";
import { forgetRoom, LiveSession, loadSaved, noteRoom, savedEntries, savedRooms, type Adapter } from "./session";
import { openWhatsapp, WA_HINT } from "../whatsapp";
import { emptyState, diffLocal, packState, type Entry } from "./sync";
import { Voice } from "./voice";
import { clearCreds, listAllRooms, loadCreds, makeCreds, OPERATOR_CODE, operatorPubKey, ownerLink, parseOwnerHash, saveCreds, tokenHash, type OpRoom } from "./operator";
import { icon } from "../icons";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids);
  return e;
}
const ROLE: Record<Role, string> = { owner: "Besitzer", edit: "Bearbeiten", view: "Ansehen", op: "Betreiber" };
const CHOICE: Record<Choice, string> = { alle: "Alle", bearbeiter: "Nur wer bearbeiten darf", aus: "Aus" };
const COLORS = ["#4aa3ff", "#ffa630", "#5cc46a", "#b065e0", "#f2575b"];
const NAME_KEY = "bkbcadx.live.name";

export interface LiveHost {
  kind: RoomKind;
  /** Wem-Fall, z. B. „dieser Mindmap“ */
  what: string;
  /** Wortformen des Bereichs für die Texte */
  words: {
    /** „Die Mindmap“ */ the: string;
    /** „deine eigene Mindmap“ (Wer-Fall) */ own: string;
    /** „deine eigene Mindmap“ (Wen-Fall) */ intoOwn: string;
    /** „zur gemeinsamen Mindmap“ */ invite: string;
    /** gezählte Teile, z. B. [„Thema“, „Themen“] */ unit: [string, string];
  };
  button: HTMLElement;
  adapter: Adapter;
  /** Raum betreten: eigenen Stand beiseitelegen (bleibt gespeichert) */
  enter(): void;
  /** Link geöffnet: verschiedene Einstiege anbieten (erster = empfohlen); `entered` sagt, welcher gewählt wurde */
  views?: { id: string; label: string; hint: string }[];
  entered?(view: string): void;
  /** Raum verlassen: eigenen Stand wieder zeigen */
  leave(): void;
  /** Bearbeiten an/aus (Ansehen-Link, Spielregeln, Vorschau) */
  lock(readOnly: boolean): void;
  /** Stand als eigene Datei speichern */
  saveCopy(entries: Map<string, Entry>, link: RoomLink): void;
  /** Datei in den Raum einbringen (nach Abstimmung): Vorschau zeigen bzw. wirklich einfügen → Anzahl neuer Teile, null = passt nicht */
  merge?: { preview(text: string): number | null; apply(text: string): number | null; unit: [string, string]; /** Datei vor der Abstimmung leichter machen (Bilder getrennt hochladen) */ pack?(text: string): Promise<string> };
  toast(msg: string, error?: boolean): void;
  /** Stand eines Raums in die eigene Arbeit übernehmen (mit gelber Vorschau, Übernehmen/Abbrechen) */
  mergeOwn?(entries: Map<string, Entry>, title: string, link: RoomLink): void;
  /** Sitzung beginnt (für Bilder, die getrennt übertragen werden) */
  joined?(s: LiveSession): void;
  /** Teilnehmerliste neu (am PC links anzeigen); leer = nicht im Raum */
  peopleChanged?(panel: HTMLElement): void;
  /** Gäste in freigegebenen Teilen: gehören nicht zu den Plätzen im Raum, stehen aber mit in der Liste */
  guests?(): { id: string; name: string; at: string }[];
}

interface Vote { pid: string; by: string; byName: string; fname: string; text: string; voters: string[]; yes: Set<string>; no: Set<string>; stage: "mine" | "ask" | "preview" | "voted" | "watch"; added?: number }

export function setupLive(host: LiveHost): { get session(): LiveSession | null; propose(fname: string, text: string): Promise<void>; people: HTMLElement; /** Raum mit den üblichen Spielregeln anlegen und betreten */ create(): Promise<void>; /** Kasten mit dem Raum-Code (null = hier nicht möglich) */ roomCode(): HTMLElement | null; leave(): void; rename(n: string): void; linkRow(label: string, hint: string, url: string, id: string): HTMLElement; linkUrl(l: RoomLink): string; name(): string; openDialog(): void; guestsChanged(): void } {
  let s: LiveSession | null = null;
  let voice: Voice | null = null;
  let unread = 0;
  const myName = () => localStorage.getItem(NAME_KEY) || "Gast";

  /* ---------- Leiste oben ---------- */
  const bar = h("div", { id: "live-bar", class: "live-bar", role: "status" });
  bar.hidden = true;
  const dot = h("span", { class: "live-dot" });
  const count = h("b", { id: "live-count" });
  const faces = h("span", { class: "live-faces", id: "live-faces" });
  const roleChip = h("span", { class: "live-role", id: "live-role" });
  const chatBtn = h("button", { type: "button", id: "live-chat-btn", class: "live-btn", title: "Chat im Raum" }, "Chat");
  const badge = h("span", { class: "live-badge", id: "live-badge" }); badge.hidden = true; chatBtn.append(badge);
  const voiceBtn = h("button", { type: "button", id: "live-voice-btn", class: "live-btn", title: "Sprechen: Mikrofon ein, die anderen im Raum hören dich" }, "Sprechen");
  const muteBtn = h("button", { type: "button", id: "live-mute", class: "live-btn", title: "Mikrofon stumm/laut" }, "Stumm"); muteBtn.hidden = true;
  const roomBtn = h("button", { type: "button", id: "live-room-btn", class: "live-btn", title: "Links, Teilnehmer und Spielregeln" }, "Raum");
  const leaveBtn = h("button", { type: "button", id: "live-leave", class: "live-btn live-leave", title: `Raum verlassen – ${host.words.own} ist dann wieder da` }, "Verlassen");
  // nur Betreiber-Aufsicht
  const closeBtn = h("button", { type: "button", id: "live-op-close", class: "live-btn live-leave", title: "Raum für alle beenden (eingreifen)" }, "Raum beenden"); closeBtn.hidden = true;
  const overBtn = h("button", { type: "button", id: "live-op-overview", class: "live-btn", title: "Zur Betreiber-Übersicht: alle Räume und Sperren" }, "Übersicht"); overBtn.hidden = true;
  overBtn.addEventListener("click", () => { leave(true); location.href = "./besprechung.html#betreiber"; });
  // nur Handy: dort steckt die ganze Leiste hinter dem kleinen grünen Knopf oben (Wunsch des Betreibers, 21.12.2026)
  const partBtn = h("button", { type: "button", id: "live-people-btn", class: "live-btn live-only-m", title: "Wer ist im Raum?" }, "Teilnehmer");
  bar.append(dot, h("span", { class: "live-word", text: "Live" }), count, faces, roleChip, partBtn, chatBtn, voiceBtn, muteBtn, overBtn, closeBtn, roomBtn, leaveBtn);
  document.body.append(bar);
  // Hinweis am Raum (für normale Teilnehmer): der Betreiber ist als „Betreiber“ sichtbar, wenn er beitritt
  // Kleiner Hinweis nach dem Anlegen eines Raums. Wer beitritt, liest es im Beitreten-Fenster.
  const notice = h("button", { type: "button", id: "live-notice", class: "live-notice", title: "Bei Missbrauch kann der Betreiber den Raum öffnen und sichtbar beitreten. Antippen zum Schließen." }, "ⓘ Bei Missbrauch kann der Betreiber sichtbar beitreten.");
  let noticeTimer = 0;
  const hideNotice = () => { clearTimeout(noticeTimer); notice.hidden = true; };
  notice.addEventListener("click", hideNotice);
  notice.hidden = true;
  /** erst zeigen, wenn kein Fenster mehr davor ist, und nach 6 Sekunden wieder weg */
  function showNotice(): void {
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      if (!s) return;
      if (document.querySelector("dialog[open]")) { showNotice(); return; }
      notice.hidden = false; noticeTimer = window.setTimeout(hideNotice, 6000);
    }, 400);
  }
  document.body.append(notice);
  // Hinweis immer neben der Leiste halten, auch wenn sie am Handy zwei Zeilen hoch ist
  new ResizeObserver(() => document.documentElement.style.setProperty("--live-bar-h", `${bar.offsetHeight}px`)).observe(bar);

  /* ---------- Chat ---------- */
  const chat = h("section", { id: "live-chat", class: "live-chat", "aria-label": "Chat im Raum" });
  chat.hidden = true;
  const chatList = h("div", { class: "live-chat-list", id: "live-chat-list" });
  const chatIn = h("input", { id: "live-chat-in", type: "text", maxlength: "500", placeholder: "Nachricht …", autocomplete: "off" }) as HTMLInputElement;
  const chatSend = h("button", { type: "submit", id: "live-chat-send", class: "primary" }, "Senden");
  const chatForm = h("form", { class: "live-chat-form" }, chatIn, chatSend);
  const chatClose = h("button", { type: "button", class: "live-chat-x", "aria-label": "Chat schließen" }, "×");
  const chatNote = h("p", { class: "live-chat-note", id: "live-chat-note" });
  chat.append(h("header", {}, h("b", { text: "Chat im Raum" }), chatClose), chatList, chatNote, chatForm);
  document.body.append(chat);

  /* ---------- gelbe Vorschau (ohne Verbindung geändert) ---------- */
  const prev = h("div", { id: "live-preview", class: "share-preview live-preview", role: "alert" });
  prev.hidden = true;
  const prevText = h("span", { id: "live-preview-text" });
  const prevOk = h("button", { type: "button", id: "live-preview-ok", class: "primary" }, "Übernehmen");
  const prevDrop = h("button", { type: "button", id: "live-preview-drop" }, "Verwerfen");
  prev.append(prevText, prevOk, prevDrop);
  document.body.append(prev);

  /* ---------- Abstimmung: Datei einbringen ---------- */
  const vbar = h("div", { id: "live-vote", class: "share-preview live-vote", role: "alert" });
  vbar.hidden = true;
  document.body.append(vbar);
  let vote: Vote | null = null;
  const need = (v: Vote) => Math.floor(v.voters.length / 2) + 1;
  const unit = (n: number) => `${n} ${n === 1 ? host.merge?.unit[0] ?? "Teil" : host.merge?.unit[1] ?? "Teile"}`;
  const btn = (id: string, label: string, primary: boolean, fn: () => void) => { const b = h("button", { type: "button", id, ...(primary ? { class: "primary" } : {}) }, label); b.addEventListener("click", fn); return b; };
  const tally = (v: Vote) => `${v.yes.size} dafür · ${v.no.size} dagegen · nötig: ${need(v)} von ${v.voters.length}`;
  function renderVote(): void {
    const v = vote;
    vbar.hidden = !v;
    if (!v || !s) { if (s) s.voting = false; document.body.classList.toggle("share-previewing", !!s?.preview); updateBar(); return; }
    s.voting = v.stage === "preview";
    document.body.classList.toggle("share-previewing", v.stage === "preview" || !!s.preview);
    vbar.replaceChildren();
    const t = h("span", { id: "live-vote-text" });
    const f = `„${v.fname}“`;
    if (v.stage === "mine") { t.innerHTML = ""; t.append(`Du möchtest ${f} einfügen. Warte auf Zustimmung: `, h("b", { text: tally(v) })); vbar.append(t, btn("live-vote-withdraw", "Zurückziehen", false, () => finish(false, "Zurückgezogen."))); }
    else if (v.stage === "ask") { t.append(h("b", { text: v.byName }), ` möchte ${f} in ${host.what} einfügen.`); vbar.append(t, btn("live-vote-look", "Vorschau ansehen", true, () => { v.stage = "preview"; showPreview(); renderVote(); }), btn("live-vote-cancel", "Abbrechen", false, () => cast(false))); }
    else if (v.stage === "preview") { t.append("Vorschau: so käme ", h("b", { text: `${f} – ${unit(v.added ?? 0)} (gelb)` }), " dazu. Einfügen? ", h("small", { text: `(${tally(v)})` })); vbar.append(t, btn("live-vote-yes", "Integrieren", true, () => cast(true)), btn("live-vote-no", "Nicht integrieren", false, () => cast(false))); }
    else if (v.stage === "voted") { t.append(`Deine Stimme ist abgegeben. Warte auf die anderen: `, h("b", { text: tally(v) })); vbar.append(t); }
    else { vbar.hidden = true; }
    updateBar();
  }
  function showPreview(): void {
    if (!vote || !host.merge) return;
    const n = host.merge.preview(vote.text);
    if (n === null) { host.toast("Diese Datei passt nicht hierher.", true); cast(false); return; }
    vote.added = n;
  }
  function endPreview(): void { if (s) { s.voting = false; host.adapter.show(s.entries()); } }
  function cast(yes: boolean): void {
    const v = vote; if (!v || !s) return;
    if (v.stage === "preview") endPreview();
    v.stage = "voted";
    (yes ? v.yes : v.no).add(s.you);
    void s.client.prop({ k: "vote", pid: v.pid, yes });
    renderVote();
  }
  /** nur beim Vorschlagenden: Ergebnis prüfen */
  function check(): void {
    const v = vote; if (!v || v.stage !== "mine") return;
    if (v.yes.size >= need(v)) finish(true);
    else if (v.voters.length - v.no.size < need(v)) finish(false, "Abgelehnt – nicht genug Zustimmung.");
  }
  function finish(ok: boolean, why = ""): void {
    const v = vote; if (!v || !s) return;
    let added = 0;
    if (ok && host.merge) added = host.merge.apply(v.text) ?? 0;
    void s.client.prop({ k: "end", pid: v.pid, ok, yes: v.yes.size, of: v.voters.length });
    vote = null; renderVote();
    host.toast(ok ? `Eingefügt: ${unit(added)} aus „${v.fname}“ (${v.yes.size} von ${v.voters.length} dafür).` : why, !ok);
  }
  async function propose(fname: string, text: string): Promise<void> {
    if (!s || !host.merge) return;
    if (vote) { host.toast("Erst die laufende Abstimmung abwarten.", true); return; }
    if (!s.canEdit) { host.toast("Du darfst in diesem Raum gerade nichts ändern.", true); return; }
    if (host.merge.preview(text) === null) { host.adapter.show(s.entries()); host.toast("Diese Datei passt nicht hierher.", true); return; }
    host.adapter.show(s.entries());
    if (host.merge.pack) { try { text = await host.merge.pack(text); } catch (e) { host.toast((e as Error).message, true); return; } if (!s || vote) return; }
    const voters = s.peers.filter((p) => p.id !== s!.you && p.role !== "op" && allowed(p.role, "edit", s!.rules, p.perm)).map((p) => p.id);
    if (!voters.length) { const n = host.merge.apply(text) ?? 0; host.toast(`Eingefügt: ${unit(n)} aus „${fname}“ (sonst ist niemand zum Abstimmen im Raum).`); return; }
    vote = { pid: Math.random().toString(36).slice(2), by: s.you, byName: s.operator ? "Betreiber" : myName(), fname, text, voters, yes: new Set(), no: new Set(), stage: "mine" };
    renderVote();
    const sent = await s.client.prop({ k: "new", pid: vote.pid, fname, text, voters, byName: vote.byName });
    if (!sent && vote?.stage === "mine") { vote = null; renderVote(); host.toast("Die Datei konnte nicht in den Raum geschickt werden (zu groß oder keine Verbindung).", true); }
  }
  function onProp(from: string, d: { k: string; pid: string; fname?: string; text?: string; voters?: string[]; byName?: string; yes?: boolean; ok?: boolean }): void {
    if (!s) return;
    if (d.k === "new" && typeof d.text === "string" && Array.isArray(d.voters)) {
      if (vote?.stage === "preview") endPreview();
      vote = { pid: d.pid, by: from, byName: d.byName || "Jemand", fname: d.fname || "Datei", text: d.text, voters: d.voters, yes: new Set(), no: new Set(), stage: d.voters.includes(s.you) ? "ask" : "watch" };
      if (vote.stage === "watch") host.toast(`${vote.byName} möchte „${vote.fname}“ einfügen – die anderen stimmen ab.`);
      renderVote(); return;
    }
    if (!vote || vote.pid !== d.pid) return;
    if (d.k === "vote" && vote.voters.includes(from)) { (d.yes ? vote.yes : vote.no).add(from); (d.yes ? vote.no : vote.yes).delete(from); check(); renderVote(); return; }
    if (d.k === "end" && from === vote.by) {
      const v = vote;
      if (v.stage === "preview") endPreview();
      vote = null; renderVote();
      host.toast(d.ok ? `„${v.fname}“ wurde eingefügt – die Mehrheit war dafür.` : `„${v.fname}“ wird nicht eingefügt.`, !d.ok);
    }
  }
  /** jemand ist gegangen: Abstimmung anpassen */
  function votePeers(): void {
    const v = vote; if (!v || !s) return;
    const ids = new Set(s.peers.map((p) => p.id));
    if (!ids.has(v.by)) { if (v.stage === "preview") endPreview(); vote = null; renderVote(); host.toast("Die Abstimmung ist beendet – wer sie gestartet hat, ist gegangen."); return; }
    v.voters = v.voters.filter((id) => ids.has(id));
    for (const id of [...v.yes, ...v.no]) if (!ids.has(id)) { v.yes.delete(id); v.no.delete(id); }
    if (v.stage === "mine" && !v.voters.length) finish(true); else { check(); renderVote(); }
  }

  /* ---------- Teilnehmer: am PC links, am Handy über das Personen-Symbol oben ---------- */
  const people = h("section", { id: "live-people-panel", class: "live-people-panel", "aria-label": "Teilnehmer im Raum" });
  const mBtn = h("button", { type: "button", id: "live-m-people", class: "m-icon-btn live-m-people", "aria-label": "Teilnehmer im Raum" });
  mBtn.hidden = true;
  const peopleDlg = h("dialog", { id: "live-people-dlg", class: "live-dlg sm-dialog" });
  document.body.append(peopleDlg);
  const openBar = (on: boolean): void => { bar.classList.toggle("open", on); mBtn.setAttribute("aria-expanded", String(on)); };
  mBtn.addEventListener("click", () => { if (!s) openRooms(); else openBar(!bar.classList.contains("open")); });
  partBtn.addEventListener("click", () => { renderPeople(); peopleDlg.showModal(); });
  // „Sprechen“ und „Stumm“ lassen das kleine Menü offen, alles andere schließt es
  for (const b of [partBtn, chatBtn, roomBtn, leaveBtn, closeBtn]) b.addEventListener("click", () => openBar(false));
  document.addEventListener("pointerdown", (e) => { const t = e.target as Node; if (bar.classList.contains("open") && !bar.contains(t) && !mBtn.contains(t)) openBar(false); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bar.classList.contains("open")) openBar(false); });
  const guestList = () => (s && !s.rules.guest ? host.guests?.() ?? [] : []);
  const guestCount = () => { const n = guestList().length; return n ? ` + ${n} ${n === 1 ? "Gast" : "Gäste"}` : ""; };
  const guestNote = (at: string) => `Gast in „${at.length > 30 ? `${at.slice(0, 29)}…` : at}“`;
  const guestFace = (name: string) => h("span", { class: "live-face live-face-guest", text: initials(name) });
  const guestRows = () => guestList().map((g) => h("li", {}, h("div", { class: "live-prow live-prow-guest", "data-guest": g.id }, guestFace(g.name),
    h("span", { class: "live-pname" }, h("b", { text: g.name }), h("small", { text: guestNote(g.at), title: g.at })))));
  /** Inhalt des kleinen Knopfs oben am Handy: Punkt (Verbindung), Personen, Mikrofon, neue Nachrichten */
  function renderChip(): void {
    if (!s) return;
    mBtn.classList.add("live-chip-btn");
    mBtn.classList.toggle("off", !s.online);
    mBtn.replaceChildren(h("span", { class: `live-dot${s.online ? "" : " off"}` }), h("span", { class: "live-chip-n" }, h("span", { class: "live-m-n", text: String(s.people.length) }), ...(s.operator || s.rules.guest ? [] : [`/${s.rules.max}`]), ...(guestList().length ? [` +${guestList().length}`] : [])),
      ...(voice?.on ? [h("span", { class: "live-chip-mic", text: voice.muted ? "stumm" : "spricht" })] : []),
      ...(unread ? [h("span", { class: "live-badge", text: String(unread) })] : []));
    mBtn.setAttribute("aria-label", `Raum: ${s.online ? `${s.people.length} Personen online${guestCount()}` : "ohne Verbindung"}${unread ? `, ${unread} neue Nachrichten` : ""}. Antippen für Chat, Sprechen, Raum und Verlassen`);
  }
  let openPerson: string | null = null;
  const LABEL: Record<"edit" | "chat" | "voice", string> = { edit: "darf bearbeiten", chat: "darf schreiben", voice: "darf sprechen" };
  /** Liste der gespeicherten Räume mit Lösch-Frist (rot ab 3 Tagen vorher) */
  function roomList(id: string): HTMLElement | null {
    const rooms = savedRooms();
    if (!rooms.length) return null;
    const list = h("ul", { class: "live-rooms", id });
    for (const r of rooms) {
      // Räume eines anderen Bereichs stehen mit in der Liste; „Betreten“ öffnet dann die passende Seite
      const here = r.kind === host.kind;
      const days = Math.max(0, Math.ceil((r.expires - Date.now()) / 864e5));
      const warn = !r.gone && days <= 3;
      const go = h("button", { type: "button", class: "primary", "data-room-go": r.room }, "Betreten");
      go.addEventListener("click", () => { if (dlg.open) dlg.close(); if (roomsDlg.open) roomsDlg.close(); if (!here) { location.href = `./${ROOM_KIND[r.kind].page}${r.hash}`; return; } const l = linkFromHash(r.hash); if (l) void enterRoom(l); });
      const copy = h("button", { type: "button", "data-room-copy": r.room }, "Kopie speichern");
      copy.addEventListener("click", () => { const sv = loadSaved(r.room); if (sv) host.saveCopy(savedEntries(sv), sv.link); });
      copy.textContent = "Herunterladen"; copy.title = "Stand des Raums als Datei speichern";
      const take = h("button", { type: "button", "data-room-take": r.room, title: `Stand des Raums in ${host.words.intoOwn} einarbeiten – mit gelber Vorschau` }, "In meine übernehmen");
      take.addEventListener("click", () => {
        const sv = loadSaved(r.room); if (!sv || !host.mergeOwn) return;
        if (dlg.open) dlg.close(); if (roomsDlg.open) roomsDlg.close();
        if (s) leave(true);
        host.mergeOwn(savedEntries(sv), r.title, sv.link);
      });
      const del = h("button", { type: "button", "data-room-forget": r.room, title: "Nur von diesem Gerät entfernen" }, r.gone ? "Entfernen" : "Vergessen");
      del.addEventListener("click", () => { if (confirm(r.gone ? `„${r.title}“ aus der Liste entfernen? Deine Kopie auf diesem Gerät ist dann auch weg.` : `„${r.title}“ von diesem Gerät entfernen? Der Raum selbst bleibt für die anderen bestehen.`)) { forgetRoom(r.room); refreshRooms(); } });
      const dd = r.deleted ? new Date(r.deleted.at).toLocaleDateString("de-DE") : "";
      const when = r.gone ? (r.deleted?.why === "abgelaufen" ? `Am ${dd} gelöscht – 30 Tage war niemand drin. Deine letzte Kopie liegt noch hier.` : r.deleted ? `Gelöscht von ${r.deleted.by || "dem Besitzer"} (Besitzer) am ${dd}. Deine letzte Kopie liegt noch hier.` : "Auf dem Server gelöscht – deine letzte Kopie liegt noch hier.") : warn ? `Wird ${days === 0 ? "heute" : days === 1 ? "morgen" : `in ${days} Tagen`} gelöscht! Betreten setzt die Frist zurück – oder herunterladen bzw. in ${host.words.intoOwn} übernehmen.` : `Wird in ${days} Tagen gelöscht, wenn niemand hineingeht.`;
      // Besitzer: „⋯“ → Einstellungen / Raum löschen, ohne hineinzugehen
      const more = h("button", { type: "button", class: "live-room-more", "data-room-more": r.room, title: "Raum verwalten", "aria-label": "Raum verwalten" }, "⋯");
      more.addEventListener("click", (e) => { e.stopPropagation(); roomMenu(more, r.room, r.title); });
      list.append(h("li", { class: `live-room${warn ? " warn" : ""}${r.gone ? " gone" : ""}`, "data-room": r.room },
        ...(r.owner && !r.gone ? [more] : []),
        h("div", { class: "live-room-head" }, h("b", { text: r.title || "Ohne Titel" }), h("small", { text: `${ROOM_KIND[r.kind].label} · ${r.owner ? "dein Raum" : ROLE[r.role ?? "view"]} · zuletzt ${new Date(r.at).toLocaleDateString("de-DE")}` })),
        h("p", { class: "live-room-when", text: when }),
        h("div", { class: "live-room-btns" }, ...(r.gone ? [] : [go]), ...(here ? [...(host.mergeOwn ? [take] : []), copy] : []), del)));
    }
    return list;
  }
  /** Knopf „Räume“ oben in der Menüleiste (grün) → Liste */
  const roomsDlg = h("dialog", { id: "live-rooms-dlg", class: "live-dlg sm-dialog" });
  document.body.append(roomsDlg);
  const roomsBtn = h("button", { type: "button", id: "live-rooms-btn", class: "live-rooms-btn", title: "Meine Räume: gemeinsame Räume wieder betreten" }, icon("people", 16), h("span", { text: "Räume" }), h("b", { class: "live-rooms-n" }));
  roomsBtn.hidden = !LIVE.api;
  document.querySelector(".bkb-titlebar .bkb-search")?.before(roomsBtn);
  function openRooms(): void {
    const list = roomList("live-rooms-dlg-list");
    const f = h("form", { method: "dialog" }, h("h2", { text: "Meine Räume" }), codeButton(() => roomsDlg.close()),
      list ?? h("p", { class: "sm-dialog-sub", text: "Noch keine Räume auf diesem Gerät. Mit „Gemeinsam“ legst du einen an oder du öffnest einen Link oder Code, den du bekommen hast." }),
      h("p", { class: "help", text: `Ein Raum, den 30 Tage niemand betritt, wird gelöscht – 3 Tage vorher ist er rot. „In meine übernehmen“ arbeitet den Stand mit gelber Vorschau in ${host.words.intoOwn} ein.` }),
      h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Schließen")));
    roomsDlg.replaceChildren(f);
    if (!roomsDlg.open) roomsDlg.showModal();
  }
  roomsBtn.addEventListener("click", openRooms);
  roomsDlg.addEventListener("close", () => roomsDlg.replaceChildren());

  /** kleines Menü am Raum (nur Besitzer) */
  function roomMenu(anchor: HTMLElement, room: string, title: string): void {
    document.querySelector(".live-room-menu")?.remove();
    const sv = loadSaved(room); if (!sv?.owner) return;
    const link: RoomLink = { ...sv.link, token: sv.owner };
    const menu = h("div", { class: "live-room-menu", role: "menu" });
    const set = h("button", { type: "button", role: "menuitem", "data-room-settings": room }, "Raumeinstellungen");
    const del = h("button", { type: "button", role: "menuitem", class: "danger", "data-room-delete": room }, "Raum löschen");
    set.addEventListener("click", async () => {
      menu.remove();
      const info = await roomInfo(LIVE.api, link);
      if (!info || info === "gone" || "deleted" in info) { if (info) { noteRoom(room, info); refreshRooms(); } host.toast("Der Server ist gerade nicht erreichbar oder der Raum ist weg.", true); return; }
      let rules: Rules = { ...DEFAULT_RULES, ...(info.rules ?? {}) };
      const f = h("form", { method: "dialog" }, h("h2", { text: `Raumeinstellungen: ${title}` }), h("p", { class: "sm-dialog-sub", text: "Gilt sofort – auch für alle, die gerade im Raum sind." }));
      f.append(rulesBox(rules, true, (x) => (rules = x)));
      const save = h("button", { type: "button", class: "primary", id: "live-admin-save" }, "Speichern");
      save.addEventListener("click", async () => { const ok = await roomAdmin(LIVE.api, link, { action: "rules", rules }); roomsDlg.close(); host.toast(ok ? "Raumeinstellungen gespeichert." : "Speichern ging nicht – Server nicht erreichbar.", !ok); });
      f.append(h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Abbrechen"), save));
      roomsDlg.replaceChildren(f); if (!roomsDlg.open) roomsDlg.showModal();
    });
    del.addEventListener("click", async () => {
      menu.remove();
      if (!confirm(`Raum „${title}“ für alle löschen?\n\nAuf dem Server wird alles entfernt. Die anderen sehen in ihrer Raumliste, dass du ihn gelöscht hast. Deine Kopie auf diesem Gerät bleibt.`)) return;
      if (s?.saved.link.room === room) { void s.client.closeRoom(); return; }
      const ok = await roomAdmin(LIVE.api, link, { action: "close", name: myName() });
      if (ok) { noteRoom(room, { deleted: { at: Date.now(), by: myName(), why: "besitzer" } }); refreshRooms(); host.toast(`Raum „${title}“ gelöscht.`); }
      else host.toast("Löschen ging nicht – Server nicht erreichbar.", true);
    });
    menu.append(set, del);
    anchor.after(menu);
    setTimeout(() => document.addEventListener("click", function off(e) { if (!menu.contains(e.target as Node)) { menu.remove(); document.removeEventListener("click", off); } }), 0);
  }
  /** Fristen beim Server nachfragen (ohne den Raum zu betreten) */
  async function checkRooms(): Promise<void> {
    for (const r of savedRooms()) {
      if (r.gone) continue;
      const l = linkFromHash(r.hash); if (!l) continue;
      const info = await roomInfo(LIVE.api, l);
      if (info) noteRoom(r.room, info);
    }
    refreshRooms();
  }
  function refreshRooms(): void {
    renderPeople(); if (dlg.open && !s) openDialog(); if (roomsDlg.open) openRooms();
    const all = savedRooms(), warn = all.filter((r) => !r.gone && r.expires - Date.now() <= 3 * 864e5).length;
    roomsBtn.querySelector(".live-rooms-n")!.textContent = all.length ? String(all.length) : "";
    roomsBtn.classList.toggle("warn", warn > 0);
    mBtn.classList.toggle("warn", !s && warn > 0);
  }
  /** Sperrliste unter den Teilnehmern: wer ist gesperrt, seit wann, von wem – mit „Entsperren“ */
  function banList(): HTMLElement[] {
    if (!s || !(s.operator || (s.role === "owner" && s.bans.length))) return [];
    const list = h("ul", { class: "live-plist", id: "live-bans" });
    for (const b of s.bans) {
      const un = h("button", { type: "button", "data-unban": b.id }, "Entsperren");
      un.addEventListener("click", () => { if (confirm(`${b.name} wieder in diesen Raum lassen?`)) { s?.client.unban(b.id); host.toast(`${b.name} kann den Raum wieder betreten.`); } });
      const when = b.at ? ` · ${new Date(b.at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "";
      list.append(h("li", { class: "live-ban" }, h("span", { class: "live-pname" }, h("b", { text: b.name }), h("small", { text: `${s.operator ? (b.by === "op" ? "vom Betreiber" : "vom Besitzer") : "gesperrt"}${when}` })), un));
    }
    return [h("header", { class: "live-banhead" }, h("b", { text: "Gesperrt" }), h("span", { text: String(s.bans.length) })),
      s.bans.length ? list : h("p", { class: "help", id: "live-bans-none", text: "In diesem Raum ist niemand gesperrt." })];
  }
  /** „Meine Räume“ links aufgeklappt? */
  let sideOpen = false;
  function renderPeople(): void {
    if (s?.operator) return renderOpPeople();
    if (!s) {
      // Liste ist zu, bis man auf den grünen Knopf drückt
      const list = roomList("live-side-rooms"), rooms = savedRooms();
      const soon = rooms.some((r) => !r.gone && r.expires - Date.now() <= 3 * 864e5);
      const head = h("button", { type: "button", id: "live-side-toggle", class: `live-side-toggle${soon ? " warn" : ""}`, "aria-expanded": String(sideOpen), "aria-controls": "live-side-rooms", title: soon ? "Ein Raum wird bald gelöscht" : sideOpen ? "Räume zuklappen" : "Räume aufklappen" },
        h("span", { class: "live-side-caret", text: "▸" }), h("b", { text: "Meine Räume" }), h("span", { class: "live-side-n", text: String(rooms.length) }));
      head.addEventListener("click", () => { sideOpen = !sideOpen; renderPeople(); document.getElementById("live-side-toggle")?.focus(); });
      people.replaceChildren(...(list ? [head, ...(sideOpen ? [list, h("p", { class: "help", text: "Ein Raum, den 30 Tage niemand betritt, wird gelöscht." })] : [])] : []));
      people.classList.add("rooms");
      mBtn.classList.remove("live-chip-btn", "off");
      mBtn.replaceChildren(icon("people", 21), h("span", { class: "live-m-n", text: String(savedRooms().length || "") }));
      mBtn.setAttribute("aria-label", "Meine Räume");
      host.peopleChanged?.(people);
      return;
    }
    people.classList.remove("rooms");
    const owner = s.role === "owner";
    const list = h("ul", { class: "live-plist" });
    s.people.forEach((p, i) => {
      const me = p.id === s!.you;
      const talking = voice?.talking.has(p.id) || (me && voice?.on);
      const can = (w: "edit" | "chat" | "voice") => allowed(p.role, w, s!.rules, p.perm);
      const chips = [can("edit") ? "bearbeitet" : "sieht zu", can("chat") ? "schreibt" : "", talking ? (p.muted || (me && voice?.muted) ? "stumm" : "spricht") : ""].filter(Boolean);
      const row = h("button", { type: "button", class: "live-prow", "data-person": p.id, ...(owner && !me ? {} : { disabled: "" }) },
        h("span", { class: `live-face${talking ? " talk" : ""}`, style: `background:${COLORS[i % COLORS.length]}`, text: initials(p.name) }),
        h("span", { class: "live-pname" }, h("b", { text: `${p.name}${me ? " (du)" : ""}` }), h("small", { text: `${ROLE[p.role]}${p.perm ? " · angepasst" : ""}` })),
        h("span", { class: "live-picons" }, ...chips.map((c) => h("i", { class: `live-chip live-chip-${c}`, text: c }))));
      const li = h("li", {}, row);
      if (owner && !me) {
        row.addEventListener("click", () => { openPerson = openPerson === p.id ? null : p.id; renderPeople(); });
        if (openPerson === p.id) {
          const box = h("div", { class: "live-pctl", id: `live-pctl-${p.id}` });
          for (const w of ["edit", "chat", "voice"] as const) {
            const cb = h("input", { type: "checkbox", "data-perm": w }) as HTMLInputElement; cb.checked = can(w);
            cb.addEventListener("change", () => { const perm = { ...(p.perm ?? {}), [w]: cb.checked }; s?.client.setPerm(p.id, perm); });
            box.append(h("label", {}, cb, ` ${LABEL[w]}`));
          }
          const reset = h("button", { type: "button", "data-perm-reset": "" }, "Wie Spielregeln");
          reset.addEventListener("click", () => s?.client.setPerm(p.id, null));
          const mute = h("button", { type: "button", "data-mute": "" }, "Stumm schalten");
          mute.disabled = !talking || p.muted;
          mute.addEventListener("click", () => s?.client.mute(p.id));
          const kick = h("button", { type: "button", class: "danger", "data-kick": p.id }, "Rauswerfen");
          kick.addEventListener("click", () => { if (confirm(`${p.name} aus dem Raum werfen? Mit diesem Gerät kommt die Person nicht mehr herein, bis du sie unter „Gesperrt“ wieder entsperrst oder neue Links erzeugst.`)) s?.client.kick(p.id); });
          box.append(h("div", { class: "live-pbtns" }, reset, mute, kick));
          li.append(box);
        }
      }
      list.append(li);
    });
    const head = h("header", {}, h("b", { text: "Im Raum" }), h("span", { text: s.rules.guest ? String(s.people.length) : `${s.peers.length} von ${s.rules.max}${guestCount()}` }));
    list.append(...guestRows());
    const hint = owner ? h("p", { class: "help", text: "Tippe auf eine Person, um ihre Rechte zu ändern, sie stumm zu schalten oder hinauszuwerfen." }) : h("p", { class: "help", text: "Die Rechte legt der Besitzer fest." });
    people.replaceChildren(head, list, hint, ...banList());
    renderChip();
    if (document.documentElement.classList.contains("m") && people.parentElement?.parentElement !== peopleDlg) peopleDlg.replaceChildren(h("form", { method: "dialog" }, people, h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Schließen"))));
    host.peopleChanged?.(people);
  }

  /** Teilnehmerliste aus Sicht des Betreibers: sichtbar mitsehen, bei Bedarf rauswerfen */
  function renderOpPeople(): void {
    if (!s) return;
    people.classList.remove("rooms");
    const list = h("ul", { class: "live-plist" });
    s.people.forEach((p, i) => {
      const me = p.id === s!.you;
      const talking = voice?.talking.has(p.id) || (me && voice?.on);
      const row = h("button", { type: "button", class: "live-prow", "data-person": p.id, ...(me ? { disabled: "" } : {}) },
        h("span", { class: `live-face${talking ? " talk" : ""}`, style: `background:${COLORS[i % COLORS.length]}`, text: initials(p.name) }),
        h("span", { class: "live-pname" }, h("b", { text: `${p.name}${me ? " (du, Betreiber)" : ""}` }), h("small", { text: me ? "Betreiber" : `${ROLE[p.role]}${talking ? " · spricht" : ""}` })));
      const li = h("li", {}, row);
      if (!me) {
        row.addEventListener("click", () => { openPerson = openPerson === p.id ? null : p.id; renderOpPeople(); });
        if (openPerson === p.id) {
          const kick = h("button", { type: "button", class: "danger", "data-kick": p.id }, "Rauswerfen und sperren");
          kick.addEventListener("click", () => { if (confirm(`${p.name} aus dem Raum werfen und sperren? Mit diesem Gerät kommt die Person nicht mehr in diesen Raum.`)) s?.client.kick(p.id); });
          li.append(h("div", { class: "live-pctl", id: `live-pctl-${p.id}` }, h("div", { class: "live-pbtns" }, kick)));
        }
      }
      list.append(li);
    });
    list.append(...guestRows());
    people.replaceChildren(
      h("header", {}, h("b", { text: "Im Raum (Betreiber)" }), h("span", { text: `${s.people.length}${guestCount()}` })),
      list,
      h("p", { class: "help", text: "Du bist als „Betreiber“ sichtbar und kannst mitarbeiten. Tippe eine Person an, um sie bei Missbrauch hinauszuwerfen und zu sperren." }), ...banList());
    renderChip();
    if (document.documentElement.classList.contains("m") && people.parentElement?.parentElement !== peopleDlg) peopleDlg.replaceChildren(h("form", { method: "dialog" }, people, h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Schließen"))));
    host.peopleChanged?.(people);
  }

  /* ---------- Raum-Fenster ---------- */
  const dlg = h("dialog", { id: "live-dlg", class: "live-dlg sm-dialog" });
  document.body.append(dlg);
  const join = h("dialog", { id: "live-join", class: "live-dlg sm-dialog" });
  document.body.append(join);

  function nameField(): HTMLInputElement {
    const i = h("input", { id: "live-name", type: "text", maxlength: "40", placeholder: "z. B. Marcel", autocomplete: "nickname" }) as HTMLInputElement;
    i.value = localStorage.getItem(NAME_KEY) ?? "";
    i.addEventListener("input", () => { localStorage.setItem(NAME_KEY, i.value.trim().slice(0, 40)); void s?.client.rename(); });
    return i;
  }
  function rulesBox(r: Rules, editable: boolean, onChange: (r: Rules) => void): HTMLElement {
    const box = h("fieldset", { class: "live-rules", id: "live-rules" }, h("legend", { text: "Spielregeln" }));
    const ed = h("input", { type: "checkbox", id: "live-r-edit" }) as HTMLInputElement; ed.checked = r.editing; ed.disabled = !editable;
    const sel = (id: string, v: Choice) => { const x = h("select", { id }) as HTMLSelectElement; for (const c of ["alle", "bearbeiter", "aus"] as Choice[]) x.append(h("option", { value: c, text: CHOICE[c] })); x.value = v; x.disabled = !editable; return x; };
    const ch = sel("live-r-chat", r.chat), vo = sel("live-r-voice", r.voice);
    const mx = h("select", { id: "live-r-max" }) as HTMLSelectElement;
    for (let n = 2; n <= MAX_PEOPLE; n++) mx.append(h("option", { value: String(n), text: `${n} Personen${n === DEFAULT_PEOPLE ? " (Grundeinstellung)" : ""}` }));
    mx.value = String(r.max ?? DEFAULT_PEOPLE); mx.disabled = !editable;
    const emit = () => onChange({ editing: ed.checked, chat: ch.value as Choice, voice: vo.value as Choice, max: Number(mx.value) });
    for (const x of [ed, ch, vo, mx]) x.addEventListener("change", emit);
    box.append(
      h("label", { class: "live-check" }, ed, " Mit dem Bearbeiten-Link darf man ändern (aus = alle sehen nur zu)"),
      h("label", {}, h("span", { text: "Chatten dürfen" }), ch),
      h("label", {}, h("span", { text: "Sprechen dürfen" }), vo),
      h("label", {}, h("span", { text: "Personen gleichzeitig" }), mx),
      h("p", { class: "help", text: `Grundeinstellung ${DEFAULT_PEOPLE}, höchstens ${MAX_PEOPLE}. Mit vielen Personen und Sprechen kann es auf älteren Handys ruckeln.` }),
      h("p", { class: "help", text: "Wer den Ansehen-Link hat, kann nie etwas ändern. Du als Besitzer darfst immer alles." }),
    );
    return box;
  }
  const linkUrl = (l: RoomLink) => `${location.origin}${location.pathname}${linkHash(l)}`;
  function linkRow(label: string, hint: string, url: string, id: string): HTMLElement {
    const inp = h("input", { type: "text", readonly: "", id, value: url }) as HTMLInputElement;
    const copy = h("button", { type: "button", class: "primary", "data-copy": id }, "Kopieren");
    copy.addEventListener("click", async () => { inp.select(); try { await navigator.clipboard.writeText(url); copy.textContent = "Kopiert ✓"; } catch { document.execCommand("copy"); copy.textContent = "Kopiert ✓"; } setTimeout(() => (copy.textContent = "Kopieren"), 1800); });
    const wa = h("button", { type: "button", "data-wa": id }, "WhatsApp");
    wa.addEventListener("click", () => { openWhatsapp(`Einladung ${host.words.invite}: ${url}`, true); host.toast(WA_HINT); });
    return h("div", { class: "live-link" }, h("b", { text: label }), h("span", { class: "help", text: hint }), h("div", { class: "live-link-row" }, inp, copy, wa));
  }

  /** Kasten mit dem Raum-Code: wie der Link zum Bearbeiten bzw. der eigene Link; nie mit Besitzer- oder Betreiber-Rechten */
  function roomCode(): HTMLElement | null {
    if (!s || s.operator || s.rules.guest) return null;
    const hash = s.role === "owner" ? (s.saved.links ? new URL(s.saved.links.edit).hash : null) : linkHash(s.saved.link);
    return hash ? codeBox({ page: ROOM_KIND[host.kind].page, hash }) : null;
  }

  /** eigenen Stand als neuen Raum anlegen und hineingehen */
  async function createOwn(rules: Rules): Promise<void> {
    const st = emptyState();
    diffLocal(st, host.adapter.flatten(), "owner");
    const r = await createRoom(LIVE.api, packState(st), rules, host.adapter.title(), host.kind, await operatorPubKey(LIVE.api));
    const link: RoomLink = { room: r.room, key: r.key, token: r.owner };
    const links = { edit: linkUrl({ ...link, token: r.edit }), view: linkUrl({ ...link, token: r.view }) };
    await enterRoom(link, { owner: r.owner, links, title: host.adapter.title() });
    showNotice();
  }
  function openDialog(): void {
    dlg.replaceChildren();
    const form = h("form", { method: "dialog" });
    dlg.append(form);
    if (!s) {
      form.append(
        h("h2", { text: "Gemeinsam bearbeiten" }),
        h("p", { class: "sm-dialog-sub", text: `Bis zu ${MAX_PEOPLE} Personen (du legst die Zahl fest) arbeiten gleichzeitig an ${host.what} – jeder auf seinem eigenen Gerät. Was einer ändert, sehen die anderen sofort.` }),
        h("div", { class: "code-join" }, h("span", { text: "Es gibt schon einen Raum?" }), codeButton(() => dlg.close())),
        h("p", { class: "live-privacy", id: "live-privacy", text: `Der Stand liegt dafür verschlüsselt auf ${LIVE.name}. Der Schlüssel steht im Link, der Server sieht nur Datensalat. Bei Missbrauch kann der Betreiber den Raum öffnen und sichtbar beitreten. Ein Raum, den 30 Tage niemand betritt, wird gelöscht – 3 Tage vorher siehst du ihn rot in deiner Raumliste.` }),
        h("label", { class: "live-namerow" }, h("span", { text: "Dein Name im Raum" }), nameField()),
      );
      let rules: Rules = { ...DEFAULT_RULES };
      form.append(rulesBox(rules, true, (r) => (rules = r)));
      const err = h("p", { class: "sm-dialog-warn", id: "live-err" }); err.hidden = true;
      const create = h("button", { type: "button", id: "live-create", class: "primary" }, "Raum anlegen");
      create.addEventListener("click", async () => {
        create.disabled = true; create.textContent = "Lege Raum an …"; err.hidden = true;
        try {
          await createOwn(rules);
          openDialog(); dlg.scrollTop = 0;
        } catch (e) {
          err.textContent = (e as Error).message === "zu groß" ? `${host.words.the} ist zu groß für einen Raum.` : `Raum konnte nicht angelegt werden: ${(e as Error).message}. Ist der Server eingerichtet?`;
          err.hidden = false; create.disabled = false; create.textContent = "Raum anlegen";
        }
      });
      form.append(err, h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Abbrechen"), create));
      const rooms = roomList("live-rooms");
      if (rooms) form.append(h("h3", { text: "Deine Räume auf diesem Gerät" }), rooms);
    } else {
      const owner = s.role === "owner";
      form.append(h("h2", { text: `Raum: ${host.adapter.title() || "Ohne Titel"}` }));
      const box = roomCode(); if (box) form.append(box);
      if (owner && s.saved.links) {
        form.append(
          linkRow("Link zum Bearbeiten", "Wer diesen Link hat, darf mitarbeiten.", s.saved.links.edit, "live-link-edit"),
          linkRow("Link nur zum Ansehen", "Wer diesen Link hat, sieht nur zu – live.", s.saved.links.view, "live-link-view"),
        );
      } else if (!owner) {
        form.append(h("p", { class: "sm-dialog-sub", id: "live-role-text", text: s.rules.guest ? `Du bist Gast und siehst nur diesen Ast. Du kannst eigene Punkte anlegen, ändern und löschen – die der anderen nicht. ${s.peers.some((p) => p.role === "owner" || (p.role === "view" && p.name === "Haupt-Mindmap")) ? "Deine Punkte stehen sofort in der Haupt-Mindmap." : "Gerade ist niemand in der Haupt-Mindmap: Deine Punkte kommen dort an, sobald sie jemand öffnet, der sie bearbeiten darf."}` : `Du bist im Raum mit dem Recht „${ROLE[s.role]}“. Die Links und Spielregeln legt der Besitzer fest.` }));
      }
      const people = h("ul", { class: "live-people", id: "live-people" });
      s.people.forEach((p, i) => {
        const li = h("li", {}, h("span", { class: "live-face", style: `background:${COLORS[i % COLORS.length]}`, text: initials(p.name) }), h("span", { text: `${p.name}${p.id === s!.you ? " (du)" : ""}` }), h("small", { text: ROLE[p.role] }));
        if (owner && p.id !== s!.you) { const k = h("button", { type: "button", "data-kick": p.id }, "Entfernen"); k.addEventListener("click", () => s?.client.kick(p.id)); li.append(k); }
        people.append(li);
      });
      for (const g of guestList()) people.append(h("li", { "data-guest": g.id }, guestFace(g.name), h("span", { text: g.name }), h("small", { text: guestNote(g.at) })));
      form.append(h("h3", { text: s.rules.guest ? `Im Raum: ${s.people.length}` : `Im Raum: ${s.peers.length} von ${s.rules.max}${guestCount()}` }), people, h("label", { class: "live-namerow" }, h("span", { text: "Dein Name" }), nameField()));
      if (!s.rules.guest) form.append(rulesBox(s.rules, owner, (r) => s?.client.rules(r)));
      const actions = h("div", { class: "dialog-actions live-actions" });
      const copy = h("button", { type: "button", id: "live-copy" }, "Herunterladen");
      copy.addEventListener("click", () => { if (s) host.saveCopy(s.entries(), s.saved.link); });
      actions.append(copy);
      if (host.mergeOwn) {
        const take = h("button", { type: "button", id: "live-take" }, "In meine übernehmen");
        take.title = `Raum verlassen und den Stand mit gelber Vorschau in ${host.words.intoOwn} einarbeiten`;
        take.addEventListener("click", () => { if (!s) return; const e = s.entries(), t = host.adapter.title(), l = s.saved.link; dlg.close(); leave(true); host.mergeOwn!(e, t, l); });
        actions.append(take);
      }
      if (owner) {
        const re = h("button", { type: "button", id: "live-relink" }, "Neue Links erzeugen");
        re.addEventListener("click", async () => {
          if (!s || !confirm("Neue Links erzeugen? Die alten Links gelten dann nicht mehr und alle anderen müssen mit dem neuen Link wieder herein.")) return;
          const c = await newLinkCodes();
          stopCodes(); s.client.relink(c.editHash, c.viewHash);
          s.saved.links = { edit: linkUrl({ ...s.saved.link, token: c.edit }), view: linkUrl({ ...s.saved.link, token: c.view }) };
          s.persistNow(); openDialog();
        });
        const del = h("button", { type: "button", id: "live-close-room", class: "danger" }, "Raum löschen");
        del.addEventListener("click", () => { if (s && confirm("Raum für alle löschen? Auf dem Server wird alles entfernt. Die anderen sehen in ihrer Raumliste, dass du ihn gelöscht hast. Deine Kopie auf diesem Gerät bleibt.")) void s.client.closeRoom(); });
        actions.append(re, del);
      }
      actions.append(h("button", { value: "cancel" }, "Schließen"));
      form.append(actions);
    }
    if (!dlg.open) dlg.showModal();
  }
  host.button.addEventListener("click", openDialog);
  roomBtn.addEventListener("click", openDialog);

  /* ---------- Hinweis unten („Daten bleiben auf diesem Gerät“ stimmt im Raum nicht) ---------- */
  const privacyText = document.querySelector(".privacy")?.firstChild;
  const privacyOrig = privacyText?.textContent ?? "";
  const setPrivacy = (on: boolean) => { if (privacyText) privacyText.textContent = on ? "Live-Raum: verschlüsselt auf dem bkbCAD-X-Server (Cloudflare) · Keine Werbe-Cookies · " : privacyOrig; };

  /* ---------- Raum betreten / verlassen ---------- */
  async function enterRoom(link: RoomLink, extra: Parameters<typeof makeSession>[1] = {}, operator = false): Promise<void> {
    if (s) leave(true);
    host.enter();
    s = makeSession(link, extra, operator);
    host.joined?.(s);
    voice = new Voice(s);
    voice.onUi = () => { updateBar(); renderPeople(); };
    unread = 0; chatList.replaceChildren();
    if (!operator) history.replaceState(null, "", `${location.pathname}${location.search}${linkHash(link)}`);
    bar.hidden = false; document.body.classList.add("live-on"); document.body.classList.toggle("live-operator", operator); setPrivacy(true);
    const top = document.querySelector(".m-top"), tree = top?.querySelector(".m-tree-btn");
    if (top && !mBtn.isConnected) top.insertBefore(mBtn, tree ?? null);
    mBtn.hidden = !top; renderPeople();
    updateBar();
    await s.start();
  }
  function makeSession(link: RoomLink, given: { owner?: string; links?: { edit: string; view: string }; title?: string } = {}, operator = false): LiveSession {
    const extra = { ...given, kind: host.kind };
    const ses = new LiveSession(LIVE.api, link, host.adapter, myName, extra, operator);
    ses.propHandler = (from, d) => onProp(from, d as Parameters<typeof onProp>[1]);
    ses.onUi = (what, data) => {
      if (what === "remote" && vote?.stage === "preview") { showPreview(); renderVote(); }
      if (what === "peers") votePeers();
      if (what === "chat") { addChat(data as { from: string; at: number; name: string; text: string }); if (chat.hidden) { unread++; } }
      if (what === "hello") { chatList.replaceChildren(); ses.chat.forEach(addChat); }
      if (what === "peers") voice?.peersChanged();
      if (!ses.operator && (what === "rules" || what === "peers") && voice) {
        if (voice.on && !ses.can("voice")) { voice.stop(); host.toast("Sprechen wurde vom Besitzer abgeschaltet."); }
        else voice.dropWhere((id) => { const p = ses.peers.find((x) => x.id === id); return !p || !allowed(p.role, "voice", ses.rules, p.perm); });
      }
      if (!ses.operator && what === "muted" && voice?.on) { voice.mute(true); host.toast("Der Besitzer hat dich stumm geschaltet. Mit „Laut“ sprichst du wieder."); }
      if (what === "peers" || what === "rules" || what === "hello" || what === "bans") renderPeople();
      if (what === "denied") host.toast(data === "size" ? "Zu viele Änderungen auf einmal. Sie werden beim nächsten Verbinden noch einmal geschickt." : data === "edit" ? "Du darfst in diesem Raum gerade nichts ändern." : data === "chat" ? "Chatten ist in diesem Raum gerade aus." : "Das darf in diesem Raum nur der Besitzer.", true);
      if (what === "kicked") host.toast("Die Person ist draußen und gesperrt. Sie steht jetzt unter „Gesperrt“.");
      if (what === "end") ended(String(data));
      updateBar();
      if (!ses.operator && dlg.open && (what === "peers" || what === "rules" || what === "hello")) openDialog();
    };
    return ses;
  }
  function ended(why: string): void {
    if (s?.operator) { const byMe = s.client.deleted?.by === myName(); voice?.stop(); leave(true); host.toast(why === "gone" ? (byMe ? "Raum beendet." : "Der Raum wurde beendet.") : "Betreiber verlassen."); return; }
    const fullMax = s?.client.fullMax || DEFAULT_PEOPLE;
    const msg: Record<string, string> = {
      full: s?.client.fullGuest ? "Es sind gerade schon genug Gäste da. Versuche es später noch einmal." : `Der Raum ist voll (${fullMax} von ${fullMax}). Versuche es später noch einmal.`,
      gone: `Diesen Raum gibt es nicht mehr. Dein letzter Stand liegt noch auf diesem Gerät. Unter „Räume“ kannst du ihn herunterladen oder in ${host.words.intoOwn} übernehmen.`,
      kicked: "Du wurdest aus diesem Raum genommen und kannst ihn nicht mehr betreten.",
      relink: "Der Besitzer hat neue Links erzeugt. Lass dir den neuen Link schicken.",
      link: "Dieser Link gilt nicht (mehr). Lass dir vom Besitzer einen neuen schicken.",
    };
    voice?.stop();
    const byMe = why === "gone" && s?.role === "owner" && s.client.deleted?.by === myName();
    const link = s?.saved.link;
    const keep = why === "gone" && s && !byMe ? savedEntries(s.saved) : null;
    if (s && why === "gone" && s.client.deleted) msg.gone = `Der Raum wurde von ${s.client.deleted.by || "dem Besitzer"} gelöscht. Deine letzte Kopie liegt noch auf diesem Gerät.`;
    if (byMe) msg.gone = "Raum gelöscht. Deine Kopie liegt noch in „Räume“.";
    if (why === "full" || why === "link" || why === "relink" || why === "kicked") { const room = s?.saved.link.room; leave(true); if (room && why !== "full") forgetRoom(room); }
    else leave(true);
    if (keep?.size) { if (confirm(`${msg.gone}\n\nJetzt als eigene Kopie speichern?`) && link) host.saveCopy(keep, link); }
    else host.toast(msg[why] ?? "Raum beendet.", true);
  }
  function leave(silent = false): void {
    stopCodes(); voice?.stop(); voice = null;
    vote = null; vbar.hidden = true;
    s?.leave(); s = null;
    openBar(false);
    bar.hidden = true; chat.hidden = true; prev.hidden = true; hideNotice();
    document.body.classList.remove("live-on", "share-previewing", "live-operator"); setPrivacy(false);
    if (peopleDlg.open) peopleDlg.close(); renderPeople(); void checkRooms();
    if (linkFromHash(location.hash)) history.replaceState(null, "", `${location.pathname}${location.search}`);
    host.leave(); host.lock(false);
    if (!silent) host.toast("Raum verlassen. Dein Stand bleibt auf diesem Gerät, über „Räume“ oben kommst du wieder hinein.");
  }
  leaveBtn.addEventListener("click", () => leave());

  /* ---------- Betreiber-Aufsicht ---------- */
  const opDlg = h("dialog", { id: "live-op-dlg", class: "live-dlg sm-dialog" });
  document.body.append(opDlg);
  async function enterOperator(room: OpRoom): Promise<void> {
    const creds = loadCreds();
    if (!creds) return;
    if (opDlg.open) opDlg.close();
    if (room.kind !== host.kind) { location.href = `./${ROOM_KIND[room.kind].page}#opraum=${room.id}`; return; }
    await enterRoom({ room: room.id, key: room.key, token: creds.token }, {}, true);
  }
  function copyField(label: string, hint: string, value: string, id: string): HTMLElement {
    const inp = h("input", { type: "text", readonly: "", id, value }) as HTMLInputElement;
    const copy = h("button", { type: "button", class: "primary" }, "Kopieren");
    copy.addEventListener("click", async () => { inp.select(); try { await navigator.clipboard.writeText(value); } catch { document.execCommand("copy"); } copy.textContent = "Kopiert ✓"; setTimeout(() => (copy.textContent = "Kopieren"), 1600); });
    return h("div", { class: "live-link" }, h("b", { text: label }), h("span", { class: "help", text: hint }), h("div", { class: "live-link-row" }, inp, copy));
  }
  async function openOperator(): Promise<void> {
    let creds = loadCreds();
    const f = h("form", { method: "dialog" });
    opDlg.replaceChildren(f);
    if (!creds) {
      // erstes Mal: Betreiber-Link und die zwei Cloudflare-Werte erzeugen
      creds = await makeCreds();
      saveCreds(creds);
      const hash = await tokenHash(creds.token);
      f.append(
        h("h2", { text: "Betreiber-Aufsicht einrichten" }),
        h("p", { class: "sm-dialog-sub", text: "Einmalig. Bewahre den Betreiber-Link sicher auf – nur damit siehst du alle Räume und kannst eingreifen." }),
        copyField("Dein Betreiber-Link", "Öffnest du diesen Link (oder gibst den Code ein), kommst du in die Aufsicht. Gut aufbewahren!", ownerLink(creds), "live-op-link"),
        h("h3", { text: "Einmal bei Cloudflare hinterlegen" }),
        h("p", { class: "help", text: "Trage diese zwei Werte beim bkb-live-Worker ein (Settings → Add variable, bei beiden das Häkchen „Secret“ setzen). Ohne sie kennt der Server keinen Betreiber." }),
        copyField("OPERATOR_TOKEN_HASH", "Prüfsumme deines Codes.", hash, "live-op-hash"),
        copyField("OPERATOR_PUBKEY", "Dein öffentlicher Schlüssel.", creds.pub, "live-op-pub"),
        h("div", { class: "dialog-actions" }, h("button", { value: "cancel", class: "primary" }, "Fertig – weiter zur Raumliste")),
      );
      opDlg.showModal();
      opDlg.addEventListener("close", () => void openOperator(), { once: true });
      return;
    }
    f.append(h("h2", { text: "Betreiber-Aufsicht" }), h("p", { class: "sm-dialog-sub", text: "Alle Räume auf deinem Server. Du trittst sichtbar als „Betreiber“ bei, um bei Missbrauch einzugreifen." }));
    const listBox = h("div", { id: "live-op-rooms" }, h("p", { class: "help", text: "Lade Räume …" }));
    f.append(listBox);
    try {
      const rooms = await listAllRooms(LIVE.api, creds.token, creds.priv);
      listBox.replaceChildren();
      if (!rooms.length) listBox.append(h("p", { class: "sm-dialog-sub", text: "Gerade gibt es keine Räume." }));
      const ul = h("ul", { class: "live-rooms live-op-list" });
      for (const r of rooms) {
        const go = h("button", { type: "button", class: "primary", "data-op-join": r.id }, "Als Betreiber beitreten");
        go.addEventListener("click", () => void enterOperator(r));
        ul.append(h("li", { class: "live-room" }, h("div", { class: "live-room-head" }, h("b", { text: r.title || "Ohne Titel" }), h("small", { text: `${ROOM_KIND[r.kind].label} · angelegt ${new Date(r.created).toLocaleString("de-DE")}` })), h("div", { class: "live-room-btns" }, go)));
      }
      listBox.append(ul);
    } catch (e) {
      listBox.replaceChildren(h("p", { class: "sm-dialog-warn", text: (e as Error).message }));
    }
    const forget = h("button", { type: "button", id: "live-op-forget" }, "Betreiber-Link von diesem Gerät entfernen");
    forget.addEventListener("click", () => { if (confirm("Betreiber-Link hier entfernen? Du brauchst ihn dann wieder, um die Aufsicht zu öffnen.")) { clearCreds(); opDlg.close(); } });
    f.append(h("div", { class: "dialog-actions live-actions" }, forget, h("button", { value: "cancel" }, "Schließen")));
    if (!opDlg.open) opDlg.showModal();
  }
  // Code in „Befehl suchen“ öffnet die Aufsicht; ein Betreiber-Link in der Adresse ebenfalls
  const cmd = document.getElementById("cmd-search") as HTMLInputElement | null;
  cmd?.addEventListener("input", () => {
    // eingerichtet: die gemeinsame Betreiber-Übersicht (Befehlssuche) übernimmt; nur die Ersteinrichtung bleibt hier
    if (cmd.value.trim() === OPERATOR_CODE && !loadCreds()) { cmd.value = ""; cmd.blur(); void openOperator(); }
  });
  function operatorFromHash(): void {
    // Raum eines anderen Bereichs aus der Betreiber-Liste: hier sichtbar beitreten
    const other = /[#&]opraum=([A-Za-z0-9]{10,24})/.exec(location.hash), creds = other && LIVE.api ? loadCreds() : null;
    if (other && creds) {
      history.replaceState(null, "", `${location.pathname}${location.search}`);
      void listAllRooms(LIVE.api, creds.token, creds.priv).then((l) => { const x = l.find((q) => q.id === other[1]); if (x) void enterOperator(x); else host.toast("Diesen Raum gibt es nicht mehr.", true); }).catch((e) => host.toast((e as Error).message, true));
      return;
    }
    const o = parseOwnerHash(location.hash);
    if (!o || !LIVE.api) return;
    saveCreds({ ...(loadCreds() ?? { pub: "" }), token: o.token, priv: o.priv });
    history.replaceState(null, "", `${location.pathname}${location.search}`);
    void openOperator();
  }

  /* ---------- Leiste aktualisieren ---------- */
  function updateOpBar(): void {
    if (!s) return;
    count.textContent = s.online ? `${s.people.length} im Raum${guestCount()}` : "verbinde …";
    faces.replaceChildren(...s.people.map((p, i) => {
      const talk = voice?.talking.has(p.id) || (p.id === s!.you && voice?.on);
      const f = h("span", { class: `live-face${talk ? " talk" : ""}`, style: `background:${COLORS[i % COLORS.length]}`, title: `${p.name} – ${ROLE[p.role]}`, text: initials(p.name) });
      return f;
    }));
    roleChip.textContent = "Betreiber";
    roleChip.classList.add("op");
    roleChip.classList.toggle("ro", !voice?.on);
    chatBtn.hidden = false; badge.hidden = unread === 0; badge.textContent = String(unread);
    chatIn.disabled = chatSend.disabled = !s.online;
    chatNote.textContent = s.online ? "Du schreibst als „Betreiber“." : "Ohne Verbindung – Nachrichten gehen gerade nicht."; chatNote.hidden = false;
    voiceBtn.hidden = false; voiceBtn.textContent = voice?.on ? "Nicht mehr sprechen" : "Sprechen"; voiceBtn.classList.toggle("on", !!voice?.on);
    muteBtn.hidden = !voice?.on; muteBtn.textContent = voice?.muted ? "Laut" : "Stumm"; muteBtn.classList.toggle("on", !!voice?.muted);
    closeBtn.hidden = overBtn.hidden = false; roomBtn.hidden = true;
    prev.hidden = true;
    host.lock(!s.canEdit);
  }
  closeBtn.addEventListener("click", () => { if (s && confirm("Diesen Raum für alle beenden? Alle Teilnehmer fliegen raus und der Rauminhalt wird gelöscht.")) void s.client.closeRoom(); });

  /* ---------- Leiste aktualisieren (normal) ---------- */
  function updateBar(): void {
    if (!s) return;
    dot.classList.toggle("off", !s.online);
    renderChip();
    if (s.operator) return updateOpBar();
    closeBtn.hidden = overBtn.hidden = true;
    count.textContent = s.online ? (s.rules.guest ? `${s.people.length} online` : `${s.peers.length} von ${s.rules.max}${guestCount()}`) : "ohne Verbindung";
    faces.replaceChildren(...s.people.map((p, i) => {
      const f = h("span", { class: "live-face", style: `background:${COLORS[i % COLORS.length]}`, title: `${p.name} – ${ROLE[p.role]}${voice?.talking.has(p.id) || (p.id === s!.you && voice?.on) ? " – spricht mit" : ""}`, text: initials(p.name) });
      if (voice?.talking.has(p.id) || (p.id === s!.you && voice?.on)) f.classList.add("talk");
      return f;
    }));
    const canEdit = s.can("edit");
    roleChip.textContent = s.role === "owner" ? "Besitzer" : s.rules.guest && canEdit ? "Gast" : canEdit ? "Bearbeiten" : s.role === "view" && !s.myPerm ? "Nur ansehen" : "Gesperrt – nur ansehen";
    roleChip.classList.toggle("ro", !canEdit);
    const canChat = s.can("chat"), canTalk = s.can("voice");
    chatBtn.hidden = s.rules.chat === "aus" && s.role !== "owner";
    chatIn.disabled = chatSend.disabled = !canChat || !s.online;
    chatNote.textContent = !canChat ? "Du darfst hier nur mitlesen." : !s.online ? "Ohne Verbindung – Nachrichten gehen gerade nicht." : "";
    chatNote.hidden = !chatNote.textContent;
    badge.hidden = unread === 0; badge.textContent = String(unread);
    voiceBtn.hidden = !canTalk && !voice?.on;
    voiceBtn.textContent = voice?.on ? "Auflegen" : "Sprechen";
    voiceBtn.classList.toggle("on", !!voice?.on);
    muteBtn.hidden = !voice?.on;
    muteBtn.textContent = voice?.muted ? "Laut" : "Stumm";
    muteBtn.classList.toggle("on", !!voice?.muted);
    // gelbe Vorschau
    const p = s.preview;
    prev.hidden = !p;
    document.body.classList.toggle("share-previewing", !!p || vote?.stage === "preview");
    if (p) prevText.innerHTML = `Ohne Verbindung geändert: <b>${p.changed} ${p.changed === 1 ? host.words.unit[0] : host.words.unit[1]} (gelb)</b>${p.removed ? `, ${p.removed} gelöscht` : ""}. Übernehmen?`;
    host.lock(!s.canEdit);
  }
  prevOk.addEventListener("click", () => { s?.settlePreview(true); host.toast("Deine Änderungen sind jetzt im Raum."); });
  prevDrop.addEventListener("click", () => { s?.settlePreview(false); host.toast("Verworfen – du siehst den Stand des Raums."); });

  /* ---------- Chat ---------- */
  function addChat(c: { from: string; at: number; name: string; text: string }): void {
    const mine = c.from === s?.you;
    const t = new Date(c.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    chatList.append(h("div", { class: `live-msg${mine ? " mine" : ""}` }, h("small", { text: `${mine ? "Du" : c.name} · ${t}` }), h("span", { text: c.text })));
    chatList.scrollTop = chatList.scrollHeight;
  }
  chatBtn.addEventListener("click", () => { chat.hidden = !chat.hidden; if (!chat.hidden) { unread = 0; chatIn.focus(); } updateBar(); });
  chatClose.addEventListener("click", () => { chat.hidden = true; });
  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = chatIn.value.trim();
    if (!v || !s) return;
    void s.client.chat(v.slice(0, 500)); chatIn.value = "";
  });
  chatIn.addEventListener("keydown", (e) => e.stopPropagation());

  /* ---------- Sprechen ---------- */
  voiceBtn.addEventListener("click", async () => {
    if (!voice || !s) return;
    if (voice.on) { voice.stop(); return; }
    const ok = localStorage.getItem("bkbcadx.live.voiceOk") === "1" || confirm("Sprechen einschalten?\n\nDer Browser fragt gleich nach dem Mikrofon. Der Ton geht verschlüsselt direkt zu den anderen Geräten im Raum. Damit sich die Geräte finden, fragt der Browser nur den Verbindungsdienst (STUN) von Cloudflare nach der eigenen Internet-Adresse – kein Ton, keine Inhalte.");
    if (!ok) return;
    localStorage.setItem("bkbcadx.live.voiceOk", "1");
    try { await voice.start(); host.toast(s.operator ? "Du sprichst jetzt – die anderen hören dich als Betreiber." : "Mikrofon an – die anderen hören dich, sobald sie auch „Sprechen“ drücken."); }
    catch { host.toast("Kein Mikrofon erlaubt. Im Browser oben links beim Schloss das Mikrofon erlauben.", true); }
  });
  muteBtn.addEventListener("click", () => { if (!voice) return; voice.mute(!voice.muted); if (!voice.muted) s?.client.unmuted(); });

  /* ---------- Link geöffnet ---------- */
  function fromLink(): void {
    const l = linkFromHash(location.hash);
    if (!l || !LIVE.api || s?.saved.link.room === l.room) return;
    const old = loadSaved(l.room);
    if (old && old.link.token === l.token && localStorage.getItem(NAME_KEY)) { void enterRoom(l); return; }
    join.replaceChildren();
    const f = h("form", { method: "dialog" });
    const go = h("button", { type: "button", id: "live-join-go", class: "primary" }, "Raum betreten");
    const no = h("button", { value: "cancel", id: "live-join-no" }, "Nicht jetzt");
    f.append(
      h("h2", { text: "Gemeinsamer Raum" }),
      h("p", { class: "sm-dialog-sub", text: `Du wurdest eingeladen, gemeinsam an ${host.what} zu arbeiten (der Raum hat eine feste Zahl an Plätzen).` }),
      h("p", { class: "live-privacy", text: `Deine eigene Arbeit auf diesem Gerät bleibt unverändert gespeichert und ist nach „Verlassen“ wieder da. Der Raum liegt verschlüsselt auf ${LIVE.name}. Bei Missbrauch kann der Betreiber den Raum öffnen und sichtbar beitreten.` }),
      h("label", { class: "live-namerow" }, h("span", { text: "Dein Name im Raum" }), nameField()),
      ...(host.views ? [h("div", { class: "live-views" }, ...host.views.map((v, i) => {
        const b = h("button", { type: "button", class: `live-view${i ? "" : " primary"}`, "data-view": v.id, ...(v.id === "plan" ? { id: "live-join-go" } : {}) }, h("b", { text: v.label }), h("span", { text: v.hint }));
        b.addEventListener("click", () => { join.close(); host.entered?.(v.id); void enterRoom(l); }); return b;
      })), h("div", { class: "dialog-actions" }, no)] : [h("div", { class: "dialog-actions" }, no, go)]),
    );
    go.addEventListener("click", () => { join.close(); void enterRoom(l); });
    no.addEventListener("click", () => history.replaceState(null, "", `${location.pathname}${location.search}`));
    join.append(f);
    join.showModal();
  }
  // erst nach dem Start der Seite (eigener Stand geladen), sonst würde der den Raum überschreiben
  setTimeout(() => {
    if (LIVE.api) {
      const top = document.querySelector(".m-top");
      if (top && !mBtn.isConnected) top.insertBefore(mBtn, top.querySelector(".m-tree-btn"));
      mBtn.hidden = !top;
      renderPeople(); void checkRooms();
    }
    fromLink();
    operatorFromHash();
  }, 0);
  window.addEventListener("hashchange", fromLink);
  window.addEventListener("pagehide", () => s?.persistNow());

  return { get session() { return s; }, propose, people, create: () => createOwn({ ...DEFAULT_RULES }), linkRow, roomCode, linkUrl, name: myName, openDialog, leave: () => leave(),
    rename: (n: string) => { localStorage.setItem(NAME_KEY, n.trim().slice(0, 40)); void s?.client.rename(); },
    /** Gäste sind gekommen oder gegangen */
    guestsChanged: () => { if (s) { renderPeople(); updateBar(); if (!s.operator && dlg.open && !dlg.contains(document.activeElement?.closest("input") ?? null)) openDialog(); } } };
}

function initials(n: string): string {
  const p = n.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "?") + (p[1]?.[0] ?? "")).toUpperCase();
}
