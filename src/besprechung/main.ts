/**
 * Besprechung – mit bis zu 6 Personen sprechen, sich per Kamera sehen und chatten.
 * Ablauf: Leitung legt Raum + Spielregeln an → schickt den Link → Gäste geben ihren Namen ein,
 * warten ggf. im Warteraum → im Raum: Ton, Kamera, Bildschirm, Chat, Melden.
 * Leitung und Sitzungsadmins stellen pro Person ein, wer sprechen/chatten/Kamera/Bildschirm darf,
 * schalten stumm, erteilen das Wort, lassen herein und werfen hinaus.
 * Ton und Bild laufen direkt von Gerät zu Gerät (rtc.ts); der Raum-Server (api.ts) verteilt nur
 * Verbindungsdaten und Chat und achtet auf die Spielregeln.
 */
import "../pruefen";
import "../dragPopups";
import "../style.css";
import "../bkb.css";
import "./besprechung.css";
import { applyIcons, icon } from "../icons";
import { setupCommandSearch } from "../ribbon";
import { btn, copy, h, onToast, sw, toast } from "./ui";
import { fernKanal, holeStart, type FernStand } from "./fern";
import "../mobile/shell";
import {
  GRUENDE, MAX_PERSONEN, ROLLE, STANDARD_REGELN, createRoom, deviceId, isMod, leitFor, meine, merke, openSocket, parseHash,
  roomInfo, roomLink, saveName, savedName, vergiss, opCall, STUN_ONLY,
  type ChatZeile, type Person, type Rechte, type Spielregeln,
} from "./api";
import { Mesh, Pegel } from "./rtc";
import { clearActive, keepMeetingOnNavigate, markActive } from "./aktiv";
import { renderBetreiber, OP_KEY } from "./betreiber";
import { codeBox, enterCode, isCode } from "../live/code";
import { liveOn } from "../live/config";
import { openWhatsapp } from "../whatsapp";
import { countVisit } from "../live/visits";
import { reason, stop, syncing } from "../account";
import { askAccount } from "../accountUi";
import { accountHere, forgetMeeting, syncMeetings } from "./accountSync";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const COLORS = ["#3d7fc4", "#7c6cf0", "#e0913c", "#e0609f", "#2fb38a", "#d6b14a", "#4a90d9", "#b065e0"];
const colorOf = (id: string) => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const time = (at: number) => new Date(at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const setDoc = (t: string) => {
  $("doc-title").textContent = t;
  const live = !!S?.me && !S.ended;
  document.title = t === "Besprechung" ? "bkbCAD X – Besprechung" : `${live ? "● " : ""}${t} – Besprechung`;
  if (live && S) markActive(S.room, t);
};
const main = () => $("meet");
const NOTICE = "Der Betreiber kann bei Missbrauch eingreifen (Inhalte entfernen, Teilnehmer ausschließen, den Raum beenden).";

/* ======================================================================= */
/* Zustand */

interface S {
  room: string;
  ws: WebSocket | null;
  me: string;
  role: Person["role"];
  title: string;
  rules: Spielregeln;
  max: number;
  peers: Person[];
  chat: (ChatZeile | { info: string; at: number })[];
  want: { mic: boolean; cam: boolean; screen: boolean; hand: boolean };
  mic: MediaStreamTrack | null;
  cam: MediaStreamTrack | null;
  scr: MediaStreamTrack | null;
  streams: Map<string, MediaStream>;
  mesh: Mesh | null;
  ice: RTCIceServer[];
  /** Verbindungsstand je Gegenüber (new, connecting, connected, failed …) */
  conn: Map<string, string>;
  started: number;
  ended: boolean;
  retries: number;
  op?: string;
  name: string;
  tab: "chat" | "leute";
  unread: number;
}
let S: S | null = null;
const pegel = new Pegel();

/* ======================================================================= */
/* Start: Besprechung anlegen, Einladung öffnen, meine Besprechungen */

function renderStart(): void {
  setDoc("Besprechung");
  const m = main();
  m.className = "meet-main mt-start";
  const rules: Spielregeln = { ...STANDARD_REGELN };
  const title = h("input", { type: "text", id: "mt-title", value: "Besprechung", maxlength: "80", autocomplete: "off" });
  const max = h("select", { id: "mt-max" });
  for (let i = 2; i <= MAX_PERSONEN; i++) max.append(h("option", { value: String(i), text: `${i} Personen`, selected: i === MAX_PERSONEN }));
  const name = h("input", { type: "text", id: "mt-name", value: savedName(), maxlength: "40", placeholder: "z. B. Marcel", autocomplete: "name" });
  const go = btn("Besprechung starten", "mt-btn mt-green", "meet");
  go.id = "mt-create";
  go.addEventListener("click", async () => {
    const n = name.value.trim();
    if (!n) { name.focus(); name.classList.add("invalid"); toast("Bitte deinen Namen eintragen."); return; }
    saveName(n);
    go.disabled = true;
    try {
      const t = title.value.trim() || "Besprechung";
      const r = await createRoom({ title: t, max: Number(max.value), rules });
      merke({ room: r.room, title: t, leit: r.leit, at: Date.now() });
      void refreshMeetings();
      location.hash = `r=${r.room}`;
    } catch (e) {
      toast(`Besprechung konnte nicht angelegt werden: ${(e as Error).message}`);
      go.disabled = false;
    }
  });
  const start = h("section", { class: "mt-card mt-create", "aria-labelledby": "mt-create-h" },
    h("header", { class: "mt-card-h" }, h("span", { class: "mt-live" }, h("i"), "LIVE"), h("h2", { id: "mt-create-h", text: "Besprechung starten" })),
    h("div", { class: "mt-card-b" },
      h("p", { class: "mt-muted", text: "Du bist Sitzungsleitung und legst die Spielregeln fest. Danach bekommst du einen Link zum Verschicken." }),
      h("label", { class: "mt-f", for: "mt-title", text: "Name der Besprechung" }), title,
      h("div", { class: "mt-row2" },
        h("div", {}, h("label", { class: "mt-f", for: "mt-max", text: "Höchstens" }), max),
        h("div", {}, h("label", { class: "mt-f", for: "mt-name", text: "Dein Name" }), name)),
      h("p", { class: "mt-hint", text: "Bis 6 Personen laufen Ton und Bild direkt von Gerät zu Gerät – ohne Medien-Server." }),
      h("h3", { text: "Spielregeln" }),
      sw("Neue kommen erst in den Warteraum (du lässt sie herein)", rules.warteraum, (v) => { rules.warteraum = v; }),
      sw("Neue sind zuerst stumm", rules.neuStumm, (v) => { rules.neuStumm = v; }),
      sw("Alle dürfen chatten", rules.chat, (v) => { rules.chat = v; }),
      sw("Alle dürfen die Kamera einschalten", rules.kamera, (v) => { rules.kamera = v; }),
      sw("Alle dürfen den Bildschirm zeigen", rules.bildschirm, (v) => { rules.bildschirm = v; }),
      h("div", { class: "mt-actions" }, go)));

  const link = h("input", { type: "text", id: "mt-join-link", "aria-label": "Einladungslink oder Code", placeholder: "Einladungslink oder Code", autocomplete: "off" });
  const open = btn("Öffnen", "mt-btn", "link");
  const doOpen = () => {
    const v = link.value.trim();
    if (liveOn() && isCode(v)) { enterCode(v); return; }
    const hash = v.includes("#") ? v.slice(v.indexOf("#")) : `#r=${v}`;
    const p = parseHash(hash);
    if (!p.room) { toast("Das ist kein Einladungslink und kein Raum-Code."); return; }
    location.hash = `r=${p.room}${p.leit ? `&l=${p.leit}` : ""}`;
  };
  open.addEventListener("click", doOpen);
  link.addEventListener("keydown", (e) => { if (e.key === "Enter") doOpen(); });
  const list = h("ul", { class: "mt-mine" });
  const mine = meine(), inAccount = syncing("besprechung");
  if (!mine.length) list.append(h("li", { class: "mt-muted", text: `Noch keine. Besprechungen, die du startest, ${inAccount ? "erscheinen hier, auf deinen anderen Geräten und in „Mein Betrieb“." : "erscheinen hier – nur auf diesem Gerät."}` }));
  for (const b of mine) {
    const go2 = btn("Öffnen", "mt-btn mt-sm mt-green-o");
    go2.addEventListener("click", () => { location.hash = `r=${b.room}`; });
    const cp = btn("Link", "mt-btn mt-sm", "link", "Einladungslink kopieren");
    cp.addEventListener("click", () => void copy(roomLink(b.room)));
    const del = btn("", "mt-btn mt-sm mt-icon", "delete", "Aus der Liste entfernen");
    del.setAttribute("aria-label", "Aus der Liste entfernen");
    del.addEventListener("click", () => { void forgetMeeting(b.room).catch((e) => toast(reason(e))); vergiss(b.room); renderStart(); });
    list.append(h("li", {}, h("span", {}, h("b", { text: b.title }), h("small", { text: ` · angelegt ${new Date(b.at).toLocaleDateString("de-DE")} · ${b.leit ? "du leitest" : "vom Team"}` })), h("span", { class: "mt-mine-a" }, go2, cp, ...(b.leit ? [del] : []))));
  }
  const konto = h("p", { class: "mt-hint mt-konto", id: "mt-konto" });
  void fillAccount(konto);
  const side = h("section", { class: "mt-card", "aria-labelledby": "mt-join-h" },
    h("header", { class: "mt-card-h" }, h("h2", { id: "mt-join-h", text: "Einladung bekommen?" })),
    h("div", { class: "mt-card-b" },
      h("p", { class: "mt-muted", text: "Einfach den Link antippen – oder Link oder Code hier eingeben." }),
      h("div", { class: "mt-inline" }, link, open),
      h("h3", { text: "Meine Besprechungen" }), list, konto));
  const info = h("section", { class: "mt-card mt-info" },
    h("div", { class: "mt-card-b" },
      h("h3", { text: "So funktioniert’s" }),
      h("ol", {},
        h("li", { text: "Besprechung starten und Spielregeln festlegen." }),
        h("li", { text: "Link kopieren und per WhatsApp oder Mail verschicken." }),
        h("li", { text: "Gäste geben nur ihren Namen ein – ohne Konto. Du lässt sie herein." }),
        h("li", { text: "Klick auf eine Person: sprechen, chatten, Kamera erlauben, stumm schalten, Sitzungsadmin machen oder entfernen." })),
      h("h3", { text: "Was wohin geht" }),
      h("p", { class: "mt-muted", text: "Ton und Bild gehen verschlüsselt von Gerät zu Gerät. Klappt die direkte Verbindung nicht (z. B. im Handy-Netz), laufen sie verschlüsselt über den Weiterleitungsdienst (TURN) von Cloudflare, der den Inhalt nicht entschlüsseln kann. Der Raum-Server (Cloudflare, im Auftrag des Betreibers) sieht nur Namen, Chat-Nachrichten und wer im Raum ist. Der Chat wird gelöscht, wenn der Raum leer ist oder beendet wird." }),
      h("p", { class: "mt-muted", text: NOTICE })));
  m.replaceChildren(h("div", { class: "mt-start-grid" }, start, side, info));
  applyIcons(m);
}

/** Zeile unter „Meine Besprechungen“: Liste im Konto von „Mein Betrieb“ sichern */
async function fillAccount(line: HTMLElement): Promise<void> {
  if (!(await accountHere())) return;
  if (syncing("besprechung")) {
    const off = btn("Nicht mehr sichern", "mt-btn mt-sm");
    off.addEventListener("click", () => void stop("besprechung").then(renderStart));
    line.replaceChildren(h("span", { text: "Diese Liste liegt in deinem Konto bei „Mein Betrieb“. " }), off);
    return;
  }
  const on = btn("Im Konto speichern", "mt-btn mt-sm mt-green-o", "cloud", "Diese Liste in „Mein Betrieb“ und auf jedem deiner Geräte sehen");
  on.id = "mt-konto-an"; on.addEventListener("click", () => askAccount("besprechung", () => void refreshMeetings(true)));
  line.replaceChildren(on);
}
/** Liste mit dem Konto abgleichen. Neu gezeichnet wird nur, wenn gerade niemand etwas eintippt. */
async function refreshMeetings(draw = false): Promise<void> {
  try { if (!(await syncMeetings()) && !draw) return; } catch (e) { if (draw) toast(reason(e)); return; }
  if (!document.querySelector(".mt-start-grid") || document.querySelector("dialog[open]")) return;
  const a = document.activeElement; if (!draw && a instanceof HTMLInputElement && main().contains(a)) return;
  renderStart();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && syncing("besprechung")) void refreshMeetings(); });

/* ======================================================================= */
/* Vor dem Beitreten: Name, Mikrofon/Kamera testen */

async function renderLobby(room: string, leitFromLink?: string): Promise<void> {
  setDoc("Besprechung");
  const m = main();
  m.className = "meet-main mt-lobby";
  m.replaceChildren(h("p", { class: "mt-muted mt-center", text: "Einladung wird geladen …" }));
  let info: { title: string; count: number; max: number } | null = null;
  try { info = await roomInfo(room); } catch (e) {
    m.replaceChildren(endCard("Server nicht erreichbar", `Der Besprechungs-Server antwortet gerade nicht (${(e as Error).message}). Bitte später noch einmal versuchen.`));
    return;
  }
  if (!info && leitFor(room)) { void forgetMeeting(room).catch(() => { /* beim nächsten Mal */ }); vergiss(room); }
  if (!info) { m.replaceChildren(endCard("Diese Besprechung gibt es nicht mehr", "Sie wurde beendet, alle hatten sie verlassen, oder der Link ist falsch. Für ein neues Treffen einfach eine neue Besprechung starten.")); return; }
  const leit = leitFromLink ?? leitFor(room);
  if (leitFromLink) { merke({ room, title: info.title, leit: leitFromLink, at: Date.now() }); void refreshMeetings(); }
  const op = sessionStorage.getItem(OP_KEY) && /[#&]op=1/.test(location.hash) ? sessionStorage.getItem(OP_KEY)! : undefined;
  setDoc(info.title);
  const want = { mic: true, cam: false };
  const video = h("video", { class: "mt-prev-v", autoplay: true, muted: true, playsinline: true });
  video.muted = true;
  let stream: MediaStream | null = null;
  const nameIn = h("input", { type: "text", id: "mt-lobby-name", value: savedName(), maxlength: "40", placeholder: "Dein Name", autocomplete: "name" });
  const prevTile = h("div", { class: "mt-prev" }, video, h("div", { class: "mt-av mt-prev-av", text: initials(nameIn.value || "?") }), h("span", { class: "mt-name", text: "Vorschau: deine Kamera" }));
  nameIn.addEventListener("input", () => { prevTile.querySelector(".mt-prev-av")!.textContent = initials(nameIn.value || "?"); });
  const micB = h("button", { type: "button", class: "mt-ctl", id: "mt-lobby-mic" });
  const camB = h("button", { type: "button", class: "mt-ctl", id: "mt-lobby-cam" });
  const paint = () => {
    micB.className = `mt-ctl ${want.mic ? "on" : "off"}`;
    micB.replaceChildren(icon(want.mic ? "mic" : "mic-off", 22), h("span", { text: want.mic ? "Mikro an" : "Mikro aus" }));
    camB.className = `mt-ctl ${want.cam ? "on" : "off"}`;
    camB.replaceChildren(icon(want.cam ? "cam" : "cam-off", 22), h("span", { text: want.cam ? "Kamera an" : "Kamera aus" }));
    prevTile.classList.toggle("has-video", want.cam && !!stream?.getVideoTracks().length);
  };
  const stopPrev = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; };
  camB.addEventListener("click", async () => {
    want.cam = !want.cam;
    if (want.cam) {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } }); video.srcObject = stream; }
      catch { want.cam = false; toast("Kamera nicht verfügbar oder nicht erlaubt."); }
    } else stopPrev();
    paint();
  });
  micB.addEventListener("click", () => { want.mic = !want.mic; paint(); });
  paint();
  const join = btn(op ? "Sichtbar als Betreiber beitreten" : "Besprechung beitreten", "mt-btn mt-green mt-big", op ? "shield" : "meet");
  join.id = "mt-join";
  join.addEventListener("click", () => {
    const n = op ? "Betreiber" : nameIn.value.trim();
    if (!n) { nameIn.focus(); nameIn.classList.add("invalid"); toast("Bitte deinen Namen eintragen."); return; }
    if (!op) saveName(n);
    stopPrev();
    void enterRoom(room, n, { leit, op, mic: want.mic, cam: want.cam });
  });
  nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") join.click(); });
  const full = info.count >= info.max && !leit && !op;
  if (full) { join.disabled = true; }
  const left = h("div", { class: "mt-lobby-l" }, prevTile, h("div", { class: "mt-ctl-row" }, micB, camB));
  const right = h("div", { class: "mt-lobby-r" },
    h("span", { class: "mt-live" }, h("i"), "LIVE · Besprechung"),
    h("h1", { text: info.title }),
    h("p", { class: "mt-muted", text: full ? `Alle ${info.max} Plätze sind belegt. Bitte später noch einmal versuchen.` : `${info.count} von ${info.max} Plätzen belegt` }),
    leit ? h("p", { class: "mt-badge-lead" }, icon("shield", 16), "Du bist Sitzungsleitung") : null,
    op ? null : h("label", { class: "mt-f", for: "mt-lobby-name", text: "Dein Name" }), op ? null : nameIn,
    join,
    leit ? inviteBox(room, leit) : h("p", { class: "mt-muted mt-small", text: "Ohne Konto. Je nach Spielregeln lässt dich die Leitung gleich herein – und du kommst stumm in den Raum." }),
    h("p", { class: "mt-notice" }, icon("shield", 15), NOTICE));
  m.replaceChildren(h("div", { class: "mt-lobby-grid" }, left, right));
  if (!op && !nameIn.value) setTimeout(() => nameIn.focus(), 50);
}

/** Link, mit dem die Leitung auf einem anderen eigenen Gerät (z. B. Handy) mit allen Rechten hineinkommt – nicht weitergeben */
function leitButton(room: string, leit: string): HTMLButtonElement {
  const b = btn("Leitung aufs andere Gerät", "mt-btn mt-sm", "shield", "Link für dich selbst: damit bist du auch am Handy oder PC Sitzungsleitung. Nicht weitergeben.");
  b.id = "mt-leit-link";
  const url = `${roomLink(room)}&l=${leit}`;
  b.addEventListener("click", () => {
    if (navigator.share && document.documentElement.classList.contains("m")) void navigator.share({ text: `Mein Leitungs-Link (nicht weitergeben): ${url}` }).catch(() => {});
    else void copy(url, "Leitungs-Link kopiert – nur für deine eigenen Geräte, nicht weitergeben.");
  });
  return b;
}

function showRoomCode(room: string): void {
  const d = h("dialog", { class: "code-dlg sm-dialog", id: "mt-code-dlg" }), x = btn("Schließen", "mt-btn");
  x.addEventListener("click", () => d.close()); d.addEventListener("close", () => d.remove());
  d.append(h("form", { method: "dialog" }, h("h2", { text: "Raum-Code" }), codeBox({ page: "besprechung.html", hash: `#r=${room}` }), h("div", { class: "dialog-actions" }, x))); document.body.append(d); d.showModal();
}

function inviteBox(room: string, leit?: string): HTMLElement {
  const url = roomLink(room);
  const cp = btn("Kopieren", "mt-btn mt-sm", "link");
  cp.id = "mt-copy-link";
  cp.addEventListener("click", () => void copy(url));
  const share = btn("Teilen", "mt-btn mt-sm", "share");
  share.hidden = !navigator.share;
  share.addEventListener("click", () => { void navigator.share?.({ text: `Einladung zur Besprechung: ${url}` }).catch(() => {}); });
  const wa = btn("WhatsApp", "mt-btn mt-sm", "chat", "Einladung in WhatsApp öffnen");
  wa.id = "mt-wa";
  wa.addEventListener("click", () => openWhatsapp(`Einladung zur Besprechung: ${url}`, false));
  return h("div", { class: "mt-invite" }, h("span", { class: "mt-f", text: "Einladungslink" }), h("div", { class: "mt-linkbox" }, icon("link", 18), h("code", { text: url.replace(/^https?:\/\//, "") }), h("div", { class: "mt-linkbtns" }, cp, wa, share)),
    liveOn() ? codeBox({ page: "besprechung.html", hash: `#r=${room}` }) : null,
    leit ? h("p", { class: "mt-muted mt-small mt-leit-hint" }, leitButton(room, leit), " Willst du die Besprechung am Handy leiten? Diesen Link nur an dich selbst schicken – wer ihn hat, ist Leitung.") : null);
}

function endCard(title: string, text: string, again?: () => void): HTMLElement {
  const home = btn("Zur Übersicht", "mt-btn", "meet");
  home.addEventListener("click", () => { location.hash = ""; });
  const card = h("div", { class: "mt-card mt-end" }, h("div", { class: "mt-card-b" }, h("h2", { text: title }), h("p", { class: "mt-muted", text }), h("div", { class: "mt-actions" }, home)));
  if (again) { const b = btn("Noch einmal versuchen", "mt-btn mt-green"); b.addEventListener("click", again); card.querySelector(".mt-actions")!.prepend(b); }
  return card;
}

/* ======================================================================= */
/* Verbindung */

async function enterRoom(room: string, name: string, o: { leit?: string; op?: string; mic: boolean; cam: boolean }): Promise<void> {
  leaveRoom(false);
  S = {
    room, ws: null, me: "", role: "teil", title: "", rules: STANDARD_REGELN, max: MAX_PERSONEN, peers: [], chat: [],
    want: { mic: o.mic, cam: o.cam, screen: false, hand: false }, mic: null, cam: null, scr: null, streams: new Map(), mesh: null, ice: STUN_ONLY, conn: new Map(),
    started: Date.now(), ended: false, retries: 0, op: o.op, name, tab: "chat", unread: 0,
  };
  main().className = "meet-main mt-lobby";
  main().replaceChildren(h("p", { class: "mt-muted mt-center", text: "Verbinde …" }));
  connect(o.leit);
}

function connect(leit?: string): void {
  const s = S;
  if (!s) return;
  const ws = openSocket(s.room);
  s.ws = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: "hello", name: s.name, dev: deviceId(), leit, op: s.op }));
  ws.onmessage = (e) => { if (S === s) void onMessage(JSON.parse(e.data)); };
  ws.onclose = (e) => {
    if (S !== s || s.ended) return;
    if (e.code >= 4000) return; // vom Server bewusst beendet – Grund kam schon als Nachricht
    if (s.retries++ < 4) { toast("Verbindung unterbrochen – verbinde neu …"); setTimeout(() => { if (S === s && !s.ended) connect(leit); }, 1500 * s.retries); }
    else showEnd("Verbindung verloren", "Die Verbindung zum Besprechungs-Server ist abgebrochen.", true);
  };
}
const send = (m: unknown) => { if (S?.ws?.readyState === WebSocket.OPEN) S.ws.send(JSON.stringify(m)); };

function showEnd(title: string, text: string, again = false): void {
  const s = S;
  if (s) s.ended = true;
  stopMedia();
  s?.mesh?.close();
  try { s?.ws?.close(); } catch { /* egal */ }
  const room = s?.room;
  S = null;
  if (room) fernAus(room);
  if (closeAfter) { closeAfter = false; window.close(); } // von der Startseite aus beendet: der Tab wird nicht mehr gebraucht
  setDoc("Besprechung");
  main().className = "meet-main mt-lobby";
  main().replaceChildren(endCard(title, text, again && room ? () => { void renderLobby(room); } : undefined));
  applyIcons(main());
}

const WHY: Record<string, [string, string]> = {
  full: ["Die Besprechung ist voll", "Alle Plätze sind belegt. Bitte später noch einmal versuchen."],
  banned: ["Kein Zutritt", "Du bist vom Betreiber für Besprechungen gesperrt."],
  kicked: ["Du wurdest entfernt", "Die Leitung hat dich aus dieser Besprechung entfernt."],
  abgewiesen: ["Nicht hereingelassen", "Die Leitung hat dich nicht hereingelassen."],
  code: ["Betreiber-Code falsch", "Der Code stimmt nicht oder es gab zu viele Versuche. Bitte in 15 Minuten noch einmal."],
  ended: ["Die Besprechung ist beendet", "Diese Besprechung gibt es nicht mehr."],
  name: ["Name fehlt", "Bitte einen Namen eintragen."],
};

async function onMessage(m: Record<string, unknown> & { t: string }): Promise<void> {
  const s = S!;
  switch (m.t) {
    case "denied": {
      const [t, x] = WHY[m.why as string] ?? ["Kein Zutritt", "Der Raum lässt dich gerade nicht herein."];
      const until = m.until as number | undefined;
      showEnd(t, m.why === "banned" && until ? `${x} Die Sperre endet am ${new Date(until).toLocaleString("de-DE")}.` : x);
      return;
    }
    case "ended":
      showEnd("Die Besprechung ist beendet", m.by === "betreiber" ? "Der Betreiber hat die Besprechung beendet."
        : m.by === "leer" ? "Alle hatten die Besprechung verlassen, darum hat sie sich geschlossen. Für ein neues Treffen einfach eine neue Besprechung starten."
        : m.by === "zeit" ? "Die Besprechung wurde lange nicht benutzt und hat sich geschlossen."
        : "Die Leitung hat die Besprechung für alle beendet.");
      return;
    case "wait": renderWait(); fernMelden(); return;
    case "welcome": {
      s.retries = 0;
      s.me = m.you as string;
      s.role = m.role as Person["role"];
      s.title = m.title as string;
      s.rules = m.rules as Spielregeln;
      s.max = m.max as number;
      s.chat = (m.chat as ChatZeile[]) ?? [];
      s.started = Date.now();
      setDoc(s.title);
      markActive(s.room, s.title);
      s.mesh?.close();
      // Wege kommen mit dem Einlass: TURN nur für eingelassene Teilnehmer (sonst nur STUN)
      s.ice = Array.isArray(m.ice) && (m.ice as RTCIceServer[]).length ? m.ice as RTCIceServer[] : STUN_ONLY;
      clearInterval(iceTimer);
      iceTimer = window.setInterval(() => { if (S === s && !s.ended) send({ t: "ice" }); else clearInterval(iceTimer); }, 2 * 3600 * 1000);
      s.conn.clear();
      s.mesh = new Mesh(s.me, (to, data) => send({ t: "rtc", to, data }), (id, stream) => { s.streams.set(id, stream); paintTile(id); },
        (id, state) => { s.conn.set(id, state); paintTile(id); }, s.ice);
      renderRoom();
      await applyMedia();
      return;
    }
    case "peers": {
      s.peers = m.peers as Person[];
      if (!s.me) return;
      const meP = s.peers.find((p) => p.id === s.me);
      if (meP) {
        const before = s.role;
        s.role = meP.role;
        if (before !== s.role && s.role === "admin") toast("Du bist jetzt Sitzungsadmin.");
      }
      s.mesh?.sync(s.peers.filter((p) => !p.wartet).map((p) => p.id));
      for (const id of [...s.streams.keys()]) if (!s.peers.some((p) => p.id === id)) { s.streams.delete(id); pegel.forget(id); }
      await applyMedia();
      paintRoom();
      return;
    }
    case "chat": s.chat.push(m as unknown as ChatZeile); if (s.tab !== "chat" || isNarrow()) s.unread++; paintChat(); paintBar(); return;
    case "info": s.chat.push({ info: m.text as string, at: m.at as number }); paintChat(); return;
    case "ice": if (Array.isArray(m.iceServers) && m.iceServers.length) { s.ice = m.iceServers as RTCIceServer[]; s.mesh?.setIce(s.ice); } return;
    case "rtc": await s.mesh?.signal(m.from as string, m.data as never); return;
    case "left": s.mesh?.drop(m.id as string); s.streams.delete(m.id as string); s.conn.delete(m.id as string); return;
    case "rules": s.rules = m.rules as Spielregeln; s.title = m.title as string; setDoc(s.title); paintBar(); return;
    case "no": toast(m.what === "chat" ? "Du darfst gerade nicht chatten." : "Dafür fehlen dir die Rechte."); return;
    case "reported": toast("Danke. Die Meldung ist beim Betreiber angekommen."); return;
  }
}

/* ---------- eigene Geräte ---------- */

const meP = (): Person | undefined => S?.peers.find((p) => p.id === S!.me);
function allowed(): { mic: boolean; cam: boolean; screen: boolean } {
  const p = meP();
  if (!p) return { mic: false, cam: false, screen: false };
  return { mic: p.r.sprechen && !p.stumm, cam: p.r.kamera, screen: p.r.bildschirm };
}
async function getTrack(kind: "mic" | "cam" | "screen"): Promise<MediaStreamTrack | null> {
  try {
    if (kind === "mic") return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })).getAudioTracks()[0] ?? null;
    if (kind === "cam") return (await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 24, facingMode: facing } })).getVideoTracks()[0] ?? null;
    if (pendingImage) { const img = pendingImage; pendingImage = null; return imageTrack(img); }
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks()[0] ?? null;
    if (t) t.onended = () => { if (S) { S.want.screen = false; void applyMedia(); } };
    return t;
  } catch {
    toast(kind === "mic" ? "Mikrofon nicht verfügbar oder nicht erlaubt." : kind === "cam" ? "Kamera nicht verfügbar oder nicht erlaubt." : "Bildschirm zeigen wurde abgebrochen.");
    return null;
  }
}
/* ---------- „Bild zeigen“: Ersatz fürs Bildschirm-Teilen, wo der Browser es nicht kann (Android) ---------- */
const canShareScreen = (): boolean => !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices;
let pendingImage: HTMLImageElement | null = null;
/** Bild (Foto, Bildschirmfoto) als Videobild für die anderen – wie ein geteilter Bildschirm */
function imageTrack(img: HTMLImageElement): MediaStreamTrack | null {
  const c = document.createElement("canvas");
  // Handy-Bildschirmfotos sind hochkant: dann auch das Bild hochkant, sonst wird es winzig
  const tall = img.naturalHeight > img.naturalWidth;
  const W = tall ? 720 : 1280, H = tall ? 1280 : 720;
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  if (!g || !("captureStream" in c)) return null;
  const draw = () => {
    g.fillStyle = "#111418"; g.fillRect(0, 0, W, H);
    const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * k, hh = img.naturalHeight * k;
    g.drawImage(img, (W - w) / 2, (H - hh) / 2, w, hh);
  };
  draw();
  const t = c.captureStream(2).getVideoTracks()[0] ?? null;
  if (!t) return null;
  // regelmäßig neu zeichnen, damit auch später Dazukommende sofort ein Bild bekommen
  const iv = window.setInterval(() => { if (t.readyState === "ended") clearInterval(iv); else draw(); }, 1000);
  return t;
}
function pickImage(): void {
  const inp = h("input", { type: "file", accept: "image/*" }) as HTMLInputElement;
  inp.addEventListener("change", () => {
    const f = inp.files?.[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => { pendingImage = img; if (S) { S.want.screen = true; void applyMedia(); } };
    img.onerror = () => toast("Das Bild ließ sich nicht öffnen.");
    img.src = URL.createObjectURL(f);
  });
  inp.click();
}

/** TURN-Zugänge gelten 3 Stunden; alle 2 Stunden neue holen */
let iceTimer = 0;

/** Handy: vordere oder hintere Kamera */
let facing: "user" | "environment" = "user";
async function flipCamera(): Promise<void> {
  const s = S;
  if (!s?.cam) return;
  const before = facing;
  facing = facing === "user" ? "environment" : "user";
  s.cam.stop(); // viele Handys können nicht zwei Kameras gleichzeitig öffnen
  s.cam = null;
  await applyMedia();
  if (!s.cam && S === s) { // andere Kamera ging nicht: zurück zur bisherigen
    facing = before;
    s.want.cam = true;
    await applyMedia();
    toast("Die andere Kamera lässt sich auf diesem Gerät nicht öffnen.");
  }
}
let applying = false;
let applyAgain = false;
/** Wunsch + Rechte → Mikrofon/Kamera/Bildschirm ein- oder aushängen und dem Raum melden */
async function applyMedia(): Promise<void> {
  if (applying) { applyAgain = true; return; }
  applying = true;
  try {
    do {
      applyAgain = false;
      const s = S;
      if (!s || !s.mesh) return;
      const ok = allowed();
      // Mikrofon
      if (s.want.mic && ok.mic) {
        if (!s.mic || s.mic.readyState !== "live") { s.mic = await getTrack("mic"); if (!s.mic) s.want.mic = false; }
        if (s.mic) s.mic.enabled = true;
      } else if (s.mic) { s.mic.enabled = false; }
      // Bild: Bildschirm hat Vorrang vor der Kamera
      if (s.want.screen && ok.screen) { if (!s.scr || s.scr.readyState !== "live") { s.scr = await getTrack("screen"); if (!s.scr) s.want.screen = false; } }
      else if (s.scr) { s.scr.stop(); s.scr = null; }
      if (s.want.cam && ok.cam) { if (!s.cam || s.cam.readyState !== "live") { s.cam = await getTrack("cam"); if (!s.cam) s.want.cam = false; } }
      else if (s.cam) { s.cam.stop(); s.cam = null; }
      if (S !== s) return;
      await s.mesh.setAudio(s.mic && s.mic.enabled ? s.mic : null);
      await s.mesh.setVideo(s.scr ?? s.cam ?? null);
      const mine = new MediaStream([...(s.scr ? [s.scr] : s.cam ? [s.cam] : []), ...(s.mic ? [s.mic] : [])]);
      s.streams.set(s.me, mine);
      const state = { mic: !!(s.mic?.enabled && ok.mic), cam: !!s.cam && ok.cam, screen: !!s.scr, hand: s.want.hand };
      const p = meP();
      if (p && (p.mic !== state.mic || p.cam !== state.cam || p.screen !== state.screen || p.hand !== state.hand)) send({ t: "me", ...state });
      paintTile(s.me);
      paintBar();
    } while (applyAgain);
  } finally { applying = false; }
}
function stopMedia(): void {
  clearInterval(iceTimer);
  clearActive();
  soundAsk?.remove();
  for (const t of [S?.mic, S?.cam, S?.scr]) t?.stop();
}
function leaveRoom(render = true): void {
  if (!S) return;
  const s = S;
  s.ended = true;
  stopMedia();
  s.mesh?.close();
  try { s.ws?.close(1000); } catch { /* egal */ }
  S = null;
  fernAus(s.room);
  if (render) location.hash = "";
}

/* ======================================================================= */
/* Warteraum */

function renderWait(): void {
  const s = S!;
  main().className = "meet-main mt-lobby";
  const cancel = btn("Abbrechen", "mt-btn");
  cancel.addEventListener("click", () => leaveRoom());
  main().replaceChildren(h("div", { class: "mt-card mt-end", id: "mt-wait" }, h("div", { class: "mt-card-b" },
    h("div", { class: "mt-spinner", "aria-hidden": "true" }),
    h("h2", { text: "Du bist im Warteraum" }),
    h("p", { class: "mt-muted", text: `Hallo ${s.name}! Die Leitung lässt dich gleich herein.` }),
    h("div", { class: "mt-actions" }, cancel))));
}

/* ======================================================================= */
/* Im Raum */

const isNarrow = () => document.documentElement.classList.contains("m") || window.innerWidth < 900;
let timer = 0;

function renderRoom(): void {
  const s = S!;
  const m = main();
  m.className = "meet-main mt-room";
  const head = h("div", { class: "mt-head" },
    h("span", { class: "mt-live" }, h("i"), "LIVE"),
    h("b", { class: "mt-head-t", id: "mt-head-title", text: s.title }),
    h("span", { class: "mt-timer", id: "mt-timer" }),
    h("span", { class: "mt-pill", id: "mt-count" }));
  const invite = btn("Link einladen", "mt-btn mt-sm mt-green-o", "link");
  invite.id = "mt-invite";
  invite.addEventListener("click", () => void copy(roomLink(s.room), "Einladungslink kopiert."));
  head.append(invite);
  if (liveOn()) { const code = btn("Code", "mt-btn mt-sm mt-green-o", "people", "Raum-Code zeigen: sechs Ziffern statt Link"); code.id = "mt-code"; code.addEventListener("click", () => showRoomCode(s.room)); head.append(code); }
  const stage = h("div", { class: "mt-stage", id: "mt-stage" });
  const tabs = h("div", { class: "mt-tabs", role: "tablist" });
  const tChat = h("button", { type: "button", role: "tab", id: "mt-tab-chat", text: "Chat" });
  const tLeute = h("button", { type: "button", role: "tab", id: "mt-tab-leute" });
  tChat.addEventListener("click", () => { s.tab = "chat"; s.unread = 0; paintSide(); paintBar(); });
  tLeute.addEventListener("click", () => { s.tab = "leute"; paintSide(); });
  tabs.append(tChat, tLeute);
  const closeSide = h("button", { type: "button", class: "mt-side-x", "aria-label": "Schließen" }, icon("delete", 18));
  closeSide.replaceChildren(h("span", { text: "✕" }));
  closeSide.addEventListener("click", () => m.classList.remove("side-open"));
  const chat = h("div", { class: "mt-chat", id: "mt-chat" });
  const leute = h("div", { class: "mt-leute", id: "mt-leute" });
  const input = h("input", { type: "text", id: "mt-chat-in", maxlength: "2000", placeholder: "Nachricht an alle …", autocomplete: "off" });
  const sendB = btn("Senden", "mt-btn mt-green mt-sm");
  sendB.id = "mt-chat-send";
  const doSend = () => { const t = input.value.trim(); if (!t) return; send({ t: "chat", text: t }); input.value = ""; };
  sendB.addEventListener("click", doSend);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") doSend(); });
  const compose = h("div", { class: "mt-compose", id: "mt-compose" }, input, sendB);
  const side = h("aside", { class: "mt-side", id: "mt-side", "aria-label": "Chat und Teilnehmer" }, h("div", { class: "mt-side-h" }, tabs, closeSide), chat, leute, compose);
  const bar = h("div", { class: "mt-bar", id: "mt-bar" });
  m.replaceChildren(h("div", { class: "mt-room-grid" }, h("div", { class: "mt-center-col" }, head, stage), side), bar);
  clearInterval(timer);
  timer = window.setInterval(tick, 200);
  paintRoom();
  applyIcons(m);
}

function tick(): void {
  const s = S;
  if (!s || !s.me) { clearInterval(timer); return; }
  const sec = Math.floor((Date.now() - s.started) / 1000);
  const t = $("mt-timer");
  if (t) t.textContent = `${String(Math.floor(sec / 3600)).padStart(2, "0")}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  // grüner Rand bei dem, der gerade spricht
  for (const p of s.peers) {
    const tile = document.querySelector<HTMLElement>(`.mt-tile[data-id="${p.id}"]`);
    if (!tile) continue;
    const lvl = p.mic && !p.stumm && p.r.sprechen ? pegel.level(p.id, s.streams.get(p.id) ?? null) : 0;
    tile.classList.toggle("speak", lvl > 0.035);
  }
}

function paintRoom(): void {
  const s = S;
  if (!s || !document.getElementById("mt-stage")) return;
  const inRoom = s.peers.filter((p) => !p.wartet);
  $("mt-count").textContent = `${inRoom.filter((p) => p.role !== "betreiber").length} / ${s.max} Personen`;
  // Kacheln: vorhandene behalten (Video soll nicht flackern), fehlende anlegen
  const stage = $("mt-stage");
  const order = [...inRoom].sort((a, b) => Number(b.id === s.me) - Number(a.id === s.me) || a.seit - b.seit);
  const keep = new Set(order.map((p) => p.id));
  for (const t of stage.querySelectorAll<HTMLElement>(".mt-tile")) if (!keep.has(t.dataset.id!)) t.remove();
  stage.querySelector(".mt-free")?.remove();
  for (const p of order) {
    let t = stage.querySelector<HTMLElement>(`.mt-tile[data-id="${p.id}"]`);
    if (!t) t = makeTile(p.id);
    stage.append(t);
    paintTile(p.id);
  }
  const free = s.max - inRoom.filter((p) => p.role !== "betreiber").length;
  if (free > 0 && isMod(s.role)) {
    const f = h("button", { type: "button", class: "mt-free" }, h("b", { text: "＋" }), h("span", { text: free === 1 ? "1 Platz frei" : `${free} Plätze frei` }), h("small", { text: "Link einladen" }));
    f.addEventListener("click", () => void copy(roomLink(s.room), "Einladungslink kopiert."));
    stage.append(f);
  }
  const n = order.length + (stage.querySelector(".mt-free") ? 1 : 0);
  stage.dataset.n = String(n);
  paintSide();
  paintBar();
}

function makeTile(id: string): HTMLElement {
  const v = h("video", { autoplay: true, playsinline: true });
  const a = h("audio", { autoplay: true });
  const tile = h("div", { class: "mt-tile", "data-id": id, tabindex: "0", role: "button" }, v, a, h("div", { class: "mt-av" }), h("div", { class: "mt-st" }), h("div", { class: "mt-name" }));
  tile.addEventListener("click", (e) => openPersonPop(id, tile, e));
  tile.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPersonPop(id, tile); } });
  return tile;
}

/** Blockiert der Browser das Abspielen (z. B. iPhone ohne eigenes Mikrofon), einmal antippen lassen */
let soundAsk: HTMLElement | null = null;
function askForSound(): void {
  if (soundAsk?.isConnected) return;
  const b = btn("Ton einschalten", "mt-btn mt-green mt-sound", "mic");
  b.id = "mt-sound";
  b.addEventListener("click", () => {
    for (const el of document.querySelectorAll<HTMLMediaElement>(".mt-tile audio, .mt-tile video")) if (el.srcObject) void el.play().catch(() => {});
    b.remove();
  });
  soundAsk = b;
  document.body.append(b);
  applyIcons(b);
}

function paintTile(id: string): void {
  const s = S;
  if (!s) return;
  const tile = document.querySelector<HTMLElement>(`.mt-tile[data-id="${id}"]`);
  const p = s.peers.find((x) => x.id === id);
  if (!tile || !p) return;
  const me = id === s.me;
  const stream = s.streams.get(id) ?? null;
  const v = tile.querySelector("video")!;
  const a = tile.querySelector("audio")!;
  const showVideo = (p.cam || p.screen) && !!stream?.getVideoTracks().some((t) => t.readyState === "live");
  if (v.srcObject !== stream) v.srcObject = stream;
  v.muted = true;
  if (stream && v.paused) void v.play().catch(() => { /* Bild kommt mit dem nächsten Antippen */ });
  tile.classList.toggle("has-video", showVideo);
  tile.classList.toggle("screen", p.screen);
  tile.classList.toggle("me", me);
  tile.classList.toggle("rear", me && facing === "environment" && !s.scr); // Rückkamera nicht spiegeln
  // Ton anderer: nur hörbar, wenn sie sprechen dürfen und nicht stumm sind (hält jedes Gerät selbst ein)
  if (!me) {
    if (a.srcObject !== stream) a.srcObject = stream;
    a.muted = !(p.r.sprechen && !p.stumm && p.mic);
    if (stream && a.paused) void a.play().catch(() => askForSound());
  }
  const c = me ? "connected" : s.conn.get(id) ?? "new";
  tile.classList.toggle("mt-conn-wait", !me && c !== "connected" && c !== "failed");
  tile.classList.toggle("mt-conn-fail", !me && c === "failed");
  tile.dataset.conn = c;
  const av = tile.querySelector<HTMLElement>(".mt-av")!;
  av.textContent = initials(p.name);
  av.style.setProperty("--ac", colorOf(p.id));
  const st = tile.querySelector<HTMLElement>(".mt-st")!;
  st.replaceChildren();
  if (!me && c === "failed") st.append(h("span", { class: "conn fail", title: "Keine Verbindung zu diesem Gerät – Ton und Bild kommen nicht an" }, h("b", { text: "Keine Verbindung" })));
  else if (!me && c !== "connected") st.append(h("span", { class: "conn", title: "Ton und Bild werden verbunden" }, h("b", { text: "Verbinde …" })));
  if (p.hand) st.append(h("span", { class: "hand", title: "Meldet sich" }, icon("hand", 16)));
  if (!p.mic || p.stumm || !p.r.sprechen) st.append(h("span", { class: "off", title: p.stumm ? "Stumm geschaltet" : "Mikro aus" }, icon("mic-off", 16)));
  const nm = tile.querySelector<HTMLElement>(".mt-name")!;
  nm.replaceChildren(h("span", { text: me ? `${p.name} (du)` : p.name }));
  if (p.role !== "teil") nm.append(h("span", { class: `mt-tag t-${p.role}`, text: ROLLE[p.role] }));
  tile.setAttribute("aria-label", `${p.name}${p.role !== "teil" ? `, ${ROLLE[p.role]}` : ""}`);
}

function paintSide(): void {
  const s = S;
  if (!s || !document.getElementById("mt-side")) return;
  const waiting = s.peers.filter((p) => p.wartet);
  const inRoom = s.peers.filter((p) => !p.wartet);
  const tChat = $("mt-tab-chat"), tLeute = $("mt-tab-leute");
  tChat.setAttribute("aria-selected", String(s.tab === "chat"));
  tLeute.setAttribute("aria-selected", String(s.tab === "leute"));
  tLeute.replaceChildren(`Teilnehmer (${inRoom.length})`);
  if (waiting.length && isMod(s.role)) tLeute.append(h("span", { class: "mt-dot-n", text: String(waiting.length) }));
  $("mt-chat").hidden = s.tab !== "chat";
  $("mt-compose").hidden = s.tab !== "chat";
  $("mt-leute").hidden = s.tab !== "leute";
  const canChat = !!meP()?.r.chatten;
  const ci = $("mt-chat-in") as HTMLInputElement;
  ci.disabled = !canChat;
  ci.placeholder = canChat ? "Nachricht an alle …" : "Chatten ist für dich gerade gesperrt";
  ($("mt-chat-send") as HTMLButtonElement).disabled = !canChat;
  paintChat();
  // Teilnehmer
  const list = $("mt-leute");
  list.replaceChildren();
  if (waiting.length && isMod(s.role)) {
    list.append(h("p", { class: "mt-cap", text: `Im Warteraum (${waiting.length})` }));
    for (const p of waiting) {
      const ja = btn("Einlassen", "mt-btn mt-sm mt-green");
      ja.addEventListener("click", () => send({ t: "einlassen", id: p.id, ja: true }));
      const nein = btn("Abweisen", "mt-btn mt-sm");
      nein.addEventListener("click", () => send({ t: "einlassen", id: p.id, ja: false }));
      list.append(h("div", { class: "mt-pi wait", "data-id": p.id }, h("span", { class: "mt-av sm", style: `--ac:${colorOf(p.id)}`, text: initials(p.name) }), h("span", { class: "n" }, h("b", { text: p.name }), h("small", { text: "wartet" })), ja, nein));
    }
    list.append(h("p", { class: "mt-cap", text: "Im Raum" }));
  }
  for (const p of inRoom) {
    const row = h("button", { type: "button", class: "mt-pi", "data-id": p.id },
      h("span", { class: "mt-av sm", style: `--ac:${colorOf(p.id)}`, text: initials(p.name) }),
      h("span", { class: "n" }, h("b", { text: p.id === s.me ? `${p.name} (du)` : p.name }), h("small", { text: ROLLE[p.role] + (p.hand ? " · meldet sich" : "") })),
      h("span", { class: "ic" }, p.hand ? icon("hand", 16) : null, icon(p.mic && !p.stumm ? "mic" : "mic-off", 16), icon(p.cam ? "cam" : "cam-off", 16), p.r.chatten ? null : icon("chat", 16)));
    row.querySelector(".ic")!.classList.toggle("muted", p.stumm);
    row.addEventListener("click", (e) => openPersonPop(p.id, row, e));
    list.append(row);
  }
  if (isMod(s.role)) {
    const all = btn("Alle stumm schalten", "mt-btn mt-sm", "mic-off");
    all.addEventListener("click", () => send({ t: "alleStumm" }));
    list.append(h("div", { class: "mt-leute-a" }, all));
  }
}

function paintChat(): void {
  const s = S;
  const box = document.getElementById("mt-chat");
  if (!s || !box) return;
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren();
  if (!s.chat.length) box.append(h("p", { class: "mt-muted mt-center mt-small", text: "Noch keine Nachrichten." }));
  for (const c of s.chat) {
    if ("info" in c) { box.append(h("div", { class: "mt-sys", text: c.info })); continue; }
    const mine = c.from === s.me;
    const rep = h("button", { type: "button", class: "mt-rep", title: "Diese Nachricht melden", "aria-label": "Nachricht melden" }, icon("flag", 14));
    rep.addEventListener("click", () => openReport({ about: c.from, msg: c.id, label: `Nachricht von „${c.name}“, ${time(c.at)}` }));
    box.append(h("div", { class: `mt-msg${mine ? " me" : ""}` }, h("small", { text: `${mine ? "Du" : c.name} · ${time(c.at)}` }), h("div", { class: "mt-bubble" }, h("span", { text: c.text }), mine ? null : rep)));
  }
  if (atEnd || s.chat.length < 3) box.scrollTop = box.scrollHeight;
}

function ctl(id: string, label: string, ic: string, state: "on" | "off" | "", onClick: () => void, disabled = false, title = label): HTMLButtonElement {
  const b = h("button", { type: "button", id, class: `mt-ctl ${state}`, title, "aria-pressed": state === "on" ? "true" : state === "off" ? "false" : undefined, disabled });
  b.append(icon(ic, 22), h("span", { text: label }));
  b.addEventListener("click", onClick);
  return b;
}

const micIsOn = (s: S): boolean => !!(s.mic?.enabled && allowed().mic && s.want.mic);
const camIsOn = (s: S): boolean => !!s.cam && allowed().cam;
function toggleMic(): void {
  const s = S; if (!s) return;
  if (!allowed().mic) { toast(meP()?.stumm ? "Du bist stumm geschaltet. Melde dich, dann kann dir die Leitung das Wort erteilen." : "Sprechen ist für dich gerade nicht erlaubt."); return; }
  s.want.mic = !micIsOn(s); void applyMedia();
}
function toggleCam(): void {
  const s = S; if (!s) return;
  if (!allowed().cam) { toast("Die Kamera ist für dich gerade nicht erlaubt."); return; }
  s.want.cam = !camIsOn(s); void applyMedia();
}
function toggleHand(): void { if (S) { S.want.hand = !S.want.hand; void applyMedia(); } }

function paintBar(): void {
  const s = S;
  const bar = document.getElementById("mt-bar");
  if (!s || !bar) return;
  const p = meP();
  const ok = allowed();
  const micOn = micIsOn(s);
  const camOn = camIsOn(s);
  const items: HTMLElement[] = [];
  fernMelden();
  items.push(ctl("mt-mic", micOn ? "Mikro" : p?.stumm ? "Stumm" : "Mikro aus", micOn ? "mic" : "mic-off", micOn ? "on" : "off", toggleMic, false, p?.stumm ? "Du bist stumm geschaltet" : "Mikrofon ein/aus"));
  items.push(ctl("mt-cam", camOn ? "Kamera" : "Kamera aus", camOn ? "cam" : "cam-off", camOn ? "on" : "off", toggleCam));
  if (camOn && !s.scr && document.documentElement.classList.contains("m")) {
    items.push(ctl("mt-flip", "Drehen", "rotate", "", () => { void flipCamera(); }, false, facing === "user" ? "Zur Rückkamera wechseln" : "Zur Frontkamera wechseln"));
  }
  if (canShareScreen()) {
    // PC und neuere iPhones/iPads: echter Bildschirm
    items.push(ctl("mt-screen", "Bildschirm", "screen", s.scr ? "on" : "", () => {
      if (!ok.screen) { toast("Bildschirm zeigen ist für dich gerade nicht erlaubt."); return; }
      s.want.screen = !s.scr; void applyMedia();
    }, false, ok.screen ? "Bildschirm zeigen" : "Bildschirm zeigen ist nicht erlaubt"));
  } else if (document.documentElement.classList.contains("m")) {
    // Android-Browser können den Bildschirm nicht teilen: stattdessen Bildschirmfoto oder Foto zeigen
    items.push(ctl("mt-screen", s.scr ? "Bild aus" : "Bild zeigen", "image", s.scr ? "on" : "", () => {
      if (!ok.screen) { toast("Bildschirm oder Bilder zeigen ist für dich gerade nicht erlaubt."); return; }
      if (s.scr) { s.want.screen = false; void applyMedia(); return; }
      toast("Dieser Browser kann den Bildschirm nicht teilen. Wähle ein Bildschirmfoto oder Foto – alle sehen es groß.");
      pickImage();
    }, false, "Bildschirmfoto oder Foto für alle zeigen"));
  }
  items.push(ctl("mt-hand", s.want.hand ? "Hand runter" : "Melden", "hand", s.want.hand ? "on" : "", toggleHand, false, "Sich melden (Hand heben)"));
  const chatB = ctl("mt-chat-b", "Chat", "chat", s.tab === "chat" && main().classList.contains("side-open") ? "on" : "", () => openSide("chat"));
  if (s.unread) chatB.append(h("span", { class: "mt-dot-n", text: String(s.unread) }));
  items.push(chatB);
  const waiting = s.peers.filter((x) => x.wartet).length;
  const leuteB = ctl("mt-leute-b", "Teilnehmer", "people", "", () => openSide("leute"));
  if (waiting && isMod(s.role)) leuteB.append(h("span", { class: "mt-dot-n", text: String(waiting) }));
  items.push(leuteB);
  if (s.role === "leitung") items.push(ctl("mt-rules-b", "Regeln", "lock", "", () => openRulesPop(document.getElementById("mt-rules-b") ?? bar), false, "Spielregeln der Besprechung ändern"));
  const leave = ctl("mt-leave", "Verlassen", "leave", "", () => {
    const others = s.peers.filter((x) => x.id !== s.me && !x.wartet && x.role !== "betreiber").length;
    if (s.role === "leitung" && others > 0) openLeavePop(document.getElementById("mt-leave") ?? bar);
    else leaveRoom();
  });
  leave.classList.add("leave");
  items.push(leave);
  const right = h("span", { class: "mt-bar-r" });
  if (s.role === "leitung" || s.role === "betreiber") {
    const end = btn("Für alle beenden", "mt-btn mt-red-o", "power");
    end.id = "mt-end";
    end.addEventListener("click", () => { if (confirmEnd()) send({ t: "end" }); });
    right.append(end);
  }
  const left = h("span", { class: "mt-bar-l", text: s.rules.warteraum ? "Nur mit Einladungslink · Warteraum an" : "Nur mit Einladungslink" });
  bar.replaceChildren(left, h("span", { class: "mt-bar-c" }, ...items), right);
}
let endArmed = 0;
function confirmEnd(): boolean {
  if (Date.now() - endArmed < 4000) return true;
  endArmed = Date.now();
  toast("Noch einmal tippen: Die Besprechung endet dann für alle.");
  return false;
}

function openSide(tab: "chat" | "leute"): void {
  const s = S!;
  const m = main();
  if (isNarrow()) {
    const open = m.classList.contains("side-open") && s.tab === tab;
    m.classList.toggle("side-open", !open);
  }
  s.tab = tab;
  if (tab === "chat") s.unread = 0;
  paintSide();
  paintBar();
  if (tab === "chat" && !isNarrow()) ($("mt-chat-in") as HTMLInputElement).focus();
}

/* ---------- kleines Fenster an der Person ---------- */

function closePop(): void { document.querySelector(".mt-pop")?.remove(); document.querySelector(".mt-pop-back")?.remove(); }

function openPersonPop(id: string, anchor: HTMLElement, ev?: Event): void {
  ev?.stopPropagation();
  const s = S;
  if (!s) return;
  const p = s.peers.find((x) => x.id === id);
  if (!p) return;
  closePop();
  const me = id === s.me;
  const canEdit = isMod(s.role) && !me && p.role !== "betreiber" && !(p.role === "leitung" && s.role !== "betreiber") && !(p.role === "admin" && s.role === "admin");
  const pop = h("div", { class: "mt-pop", role: "dialog", "aria-label": `Einstellungen für ${p.name}` });
  pop.append(h("div", { class: "mt-pop-h" }, h("span", { class: "mt-av sm", style: `--ac:${colorOf(p.id)}`, text: initials(p.name) }), h("span", {}, h("b", { text: me ? `${p.name} (du)` : p.name }), h("small", { text: ROLLE[p.role] + (p.hand ? " · meldet sich ✋" : "") }))));
  const set = (r: Partial<Rechte>) => send({ t: "set", id, r });
  if (canEdit) {
    pop.append(
      sw("Darf sprechen", p.r.sprechen, (v) => set({ sprechen: v }), "mic"),
      sw("Ist gerade stumm", p.stumm, (v) => send({ t: "stumm", id, on: v }), "mic-off"),
      sw("Darf chatten", p.r.chatten, (v) => set({ chatten: v }), "chat"),
      sw("Darf Kamera einschalten", p.r.kamera, (v) => set({ kamera: v }), "cam"),
      sw("Darf Bildschirm zeigen", p.r.bildschirm, (v) => set({ bildschirm: v }), "screen"),
      h("div", { class: "mt-sep" }));
    if (p.stumm || p.hand) {
      const wort = btn("Wort erteilen (Stummschaltung aufheben)", "mt-act g", "mic");
      wort.addEventListener("click", () => { send({ t: "stumm", id, on: false }); closePop(); });
      pop.append(wort);
    }
    if (s.role !== "admin") {
      const adm = btn(p.role === "admin" ? "Sitzungsadmin entziehen" : "Zum Sitzungsadmin machen", "mt-act g", "shield");
      adm.addEventListener("click", () => { send({ t: "admin", id, on: p.role !== "admin" }); closePop(); });
      pop.append(adm);
    }
    const kick = btn("Aus der Besprechung entfernen", "mt-act r", "kick");
    kick.addEventListener("click", () => { send({ t: "kick", id }); closePop(); });
    pop.append(kick);
    if (s.role === "betreiber" && s.op) {
      const ban = btn("Sperren …", "mt-act r", "shield");
      ban.addEventListener("click", () => { closePop(); void import("./betreiber").then((b) => b.banDialog(p.name, async (dauer, reason) => { await opCall(s.op!, "ban", { room: s.room, peer: id, dauer, reason }); toast(`${p.name} ist gesperrt.`); })); });
      pop.append(ban);
    }
  } else if (me) {
    pop.append(h("p", { class: "mt-muted mt-small mt-pad", text: p.stumm ? "Du bist stumm geschaltet. Mit „Melden“ unten bittest du ums Wort." : "Das bist du." }));
  }
  if (!me) {
    const rep = btn("Melden …", "mt-act", "flag");
    rep.addEventListener("click", () => { closePop(); openReport({ about: id, label: `${p.name}` }); });
    pop.append(rep);
  }
  if (canEdit) pop.append(h("p", { class: "mt-pop-foot", text: "Nur Leitung und Sitzungsadmins sehen dieses Fenster." }));
  const back = h("div", { class: "mt-pop-back" });
  back.addEventListener("click", closePop);
  document.body.append(back, pop);
  placePop(pop, anchor);
  applyIcons(pop);
}

function placePop(pop: HTMLElement, anchor: HTMLElement): void {
  if (isNarrow()) { pop.classList.add("sheet"); return; }
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, hh = pop.offsetHeight;
  let x = r.left + r.width / 2 - w / 2;
  let y = r.top + Math.min(r.height * 0.35, 80);
  x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
  y = Math.max(8, Math.min(window.innerHeight - hh - 8, y));
  pop.style.left = `${x}px`;
  pop.style.top = `${y}px`;
}

/* ---------- Leitung geht: für alle beenden oder nur selbst gehen ---------- */

function openLeavePop(anchor: HTMLElement): void {
  const s = S;
  if (!s) return;
  closePop();
  const pop = h("div", { class: "mt-pop mt-leave-pop", role: "dialog", "aria-label": "Besprechung verlassen" });
  const all = btn("Für alle beenden", "mt-act r", "power");
  all.id = "mt-leave-all";
  all.addEventListener("click", () => { closePop(); send({ t: "end" }); });
  const me = btn("Nur ich gehe – die anderen bleiben", "mt-act", "leave");
  me.id = "mt-leave-me";
  me.addEventListener("click", () => { closePop(); leaveRoom(); });
  const admins = s.peers.filter((x) => x.role === "admin" && !x.wartet).length;
  pop.append(
    h("div", { class: "mt-pop-h" }, h("span", {}, h("b", { text: "Besprechung verlassen?" }), h("small", { text: "Du bist Sitzungsleitung" }))),
    all, me,
    h("p", { class: "mt-pop-foot", text: admins
      ? "Gehst nur du, leiten die Sitzungsadmins weiter. Du kannst mit deinem Link jederzeit zurückkommen."
      : "Gehst nur du, bleibt die Besprechung ohne Leitung offen; du kannst mit deinem Link jederzeit zurückkommen. Haben alle den Raum verlassen, schließt er sich nach 2 Minuten von selbst." }));
  const back = h("div", { class: "mt-pop-back" });
  back.addEventListener("click", closePop);
  document.body.append(back, pop);
  placePop(pop, anchor);
  applyIcons(pop);
}

/* ---------- Spielregeln im laufenden Raum (nur Leitung) ---------- */

function openRulesPop(anchor: HTMLElement): void {
  const s = S;
  if (!s || s.role !== "leitung") return;
  closePop();
  const r = { ...s.rules };
  const pop = h("div", { class: "mt-pop mt-rules-pop", role: "dialog", "aria-label": "Spielregeln" });
  const title = h("input", { type: "text", id: "mt-rules-title", value: s.title, maxlength: "80", "aria-label": "Titel der Besprechung" });
  const ok = btn("Übernehmen", "mt-act g", "check");
  ok.id = "mt-rules-ok";
  ok.addEventListener("click", () => { send({ t: "rules", rules: r, title: title.value.trim() || s.title }); closePop(); toast("Spielregeln übernommen."); });
  pop.append(
    h("div", { class: "mt-pop-h" }, h("span", {}, h("b", { text: "Spielregeln" }), h("small", { text: "Gelten ab sofort für alle Neuen und den Raum" }))),
    h("label", { class: "mt-pad mt-rules-t" }, h("span", { class: "mt-small mt-muted", text: "Titel" }), title),
    sw("Neue kommen erst in den Warteraum", r.warteraum, (v) => { r.warteraum = v; }, "people"),
    sw("Neue sind zuerst stumm", r.neuStumm, (v) => { r.neuStumm = v; }, "mic-off"),
    sw("Alle dürfen chatten", r.chat, (v) => { r.chat = v; }, "chat"),
    sw("Alle dürfen die Kamera einschalten", r.kamera, (v) => { r.kamera = v; }, "cam"),
    sw("Alle dürfen den Bildschirm zeigen", r.bildschirm, (v) => { r.bildschirm = v; }, "screen"),
    h("div", { class: "mt-sep" }), ok);
  const leit = leitFor(s.room);
  if (leit) { const lb = leitButton(s.room, leit); lb.className = "mt-act"; pop.append(lb); }
  pop.append(h("p", { class: "mt-pop-foot", text: "Einzelne Personen stellst du ein, indem du ihre Kachel oder ihren Namen unter „Teilnehmer“ antippst." }));
  const back = h("div", { class: "mt-pop-back" });
  back.addEventListener("click", closePop);
  document.body.append(back, pop);
  placePop(pop, anchor);
  applyIcons(pop);
}

/* ---------- Melden ---------- */

function openReport(o: { about?: string; msg?: string; label: string }): void {
  closePop();
  let reason = "";
  const note = h("textarea", { id: "mt-rep-note", rows: "2", maxlength: "500", placeholder: "Was ist passiert? (freiwillig)" });
  const go = btn("Melden", "mt-btn mt-red mt-big");
  go.id = "mt-rep-send";
  go.disabled = true;
  const radios = h("div", { class: "mt-radios", role: "radiogroup" });
  for (const [k, label] of GRUENDE) {
    const r = h("input", { type: "radio", name: "mt-rep", value: k });
    r.addEventListener("change", () => { reason = k; go.disabled = false; });
    radios.append(h("label", { class: "mt-radio" }, r, h("span", { text: label })));
  }
  const cancel = btn("Abbrechen", "mt-btn");
  const pop = h("div", { class: "mt-pop mt-report sheet-always", role: "dialog", "aria-label": "Etwas melden" },
    h("div", { class: "mt-pad" },
      h("h3", { text: "Etwas melden" }),
      h("p", { class: "mt-muted mt-small", text: `Betrifft: ${o.label}` }),
      radios, note,
      h("p", { class: "mt-muted mt-small", text: "Die Meldung geht an den Betreiber, zusammen mit den letzten Chat-Nachrichten dieser Person. Die anderen im Raum erfahren nicht, wer gemeldet hat." }),
      h("div", { class: "mt-actions" }, cancel, go)));
  const back = h("div", { class: "mt-pop-back dim" });
  back.addEventListener("click", closePop);
  cancel.addEventListener("click", closePop);
  go.addEventListener("click", () => { send({ t: "report", about: o.about, msg: o.msg, reason, note: note.value }); closePop(); });
  document.body.append(back, pop);
  applyIcons(pop);
}

/* ======================================================================= */
/* Steuern von der Startseite aus (fern.ts) */

let closeAfter = false;
let fernSoon = false;
function fernMelden(): void {
  if (fernSoon) return;
  fernSoon = true;
  queueMicrotask(() => { fernSoon = false; const f = fernStand(); if (f) fern(f); });
}
const fernAus = (room: string) => fern({ t: "aus", room });
function fernStand(): FernStand | null {
  const s = S;
  if (!s || s.ended) return null;
  const inRoom = s.peers.filter((p) => !p.wartet).sort((a, b) => Number(b.id === s.me) - Number(a.id === s.me) || a.seit - b.seit);
  return {
    t: "stand", room: s.room, title: s.title || "Besprechung", role: s.role, max: s.max, since: s.started, drin: !!s.me,
    mic: micIsOn(s), cam: camIsOn(s), hand: s.want.hand, stumm: !!meP()?.stumm, unread: s.unread,
    people: s.me ? inRoom.map((p) => ({ id: p.id, name: p.name, role: p.role, mic: p.mic && !p.stumm && p.r.sprechen, hand: p.hand, me: p.id === s.me })) : [],
    waiting: isMod(s.role) ? s.peers.filter((p) => p.wartet).map((p) => ({ id: p.id, name: p.name })) : [],
  };
}
const fern = fernKanal((m) => {
  if (m.t === "frage") { fernMelden(); return; }
  if (m.t !== "befehl" || !S || S.ended || m.room !== S.room) return;
  switch (m.was) {
    case "mic": toggleMic(); return;
    case "cam": toggleCam(); return;
    case "hand": toggleHand(); return;
    case "alleStumm": send({ t: "alleStumm" }); return;
    case "einlassen": case "abweisen": send({ t: "einlassen", id: m.id, ja: m.was === "einlassen" }); return;
    case "beenden": closeAfter = true; send({ t: "end" }); return;
    case "gehen": leaveRoom(); window.close(); return; // schließt nur Tabs, die die Startseite geöffnet hat
  }
});
onToast((text) => { if (S) fern({ t: "hinweis", room: S.room, text }); });

/** Von der Startseite gestartet (#neu): Raum anlegen und gleich hineingehen */
async function startNow(): Promise<void> {
  const w = holeStart();
  if (!w) { history.replaceState(null, "", location.pathname + location.search); renderStart(); return; }
  main().className = "meet-main mt-lobby";
  main().replaceChildren(h("p", { class: "mt-muted mt-center", text: "Besprechung wird gestartet …" }));
  try {
    const title = w.title || "Besprechung";
    const r = await createRoom({ title, max: MAX_PERSONEN, rules: { ...STANDARD_REGELN } });
    merke({ room: r.room, title, leit: r.leit, at: Date.now() });
    void refreshMeetings();
    history.replaceState(null, "", `#r=${r.room}`);
    await enterRoom(r.room, w.name, { leit: r.leit, mic: w.mic, cam: w.cam });
  } catch (e) {
    main().replaceChildren(endCard("Besprechung konnte nicht starten", `Der Besprechungs-Server antwortet gerade nicht (${(e as Error).message}). Bitte später noch einmal versuchen.`));
  }
}

/* ======================================================================= */
/* Weiterleitung nach der Adresse */

function route(): void {
  closePop();
  const p = parseHash(location.hash);
  if (p.betreiber || /^#betreiber\b/.test(location.hash)) { leaveRoom(false); renderBetreiber(main(), p.betreiber); return; }
  if (p.room) {
    if (S && S.room === p.room && !S.ended) return;
    leaveRoom(false);
    void renderLobby(p.room, p.leit);
    return;
  }
  leaveRoom(false);
  if (location.hash === "#neu") { void startNow(); return; }
  renderStart();
}

window.addEventListener("hashchange", route);
window.addEventListener("beforeunload", () => { if (S) { try { S.ws?.close(1000); } catch { /* egal */ } } });
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
window.addEventListener("resize", () => { const pop = document.querySelector<HTMLElement>(".mt-pop:not(.sheet-always)"); if (pop) closePop(); });
setupCommandSearch($("cmd-search") as HTMLInputElement, $("cmd-results") as HTMLUListElement);
applyIcons();
route();
void refreshMeetings();
if (/[?&]konto\b/.test(location.search)) { // aus „Mein Betrieb“ geöffnet: gleich fragen, statt erst suchen zu lassen
  history.replaceState(null, "", location.pathname + location.hash);
  void accountHere().then((ok) => { if (ok && !syncing("besprechung")) askAccount("besprechung", () => void refreshMeetings(true)); });
}

/** nur für Tests */
(window as unknown as { __meet: () => S | null }).__meet = () => S;

// Andere Bereiche während der Besprechung in einem neuen Tab öffnen – sonst wäre man draußen
const inMeeting = () => !!S && !S.ended && !!S.ws;
keepMeetingOnNavigate(inMeeting, () => toast("Neuer Tab geöffnet – die Besprechung läuft hier weiter. Oben in jedem Bereich siehst du „Besprechung läuft“."));
window.addEventListener("beforeunload", (e) => { if (S?.me && !S.ended) { e.preventDefault(); e.returnValue = ""; } });
window.addEventListener("pagehide", () => { if (S?.me) clearActive(); });

countVisit("besprechung");
