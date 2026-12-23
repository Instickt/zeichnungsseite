/**
 * Besprechung auf der Startseite: starten, beitreten und eine laufende Besprechung steuern.
 * Ab 1360 px steht der Kasten links neben dem Inhalt und bleibt beim Scrollen stehen, darunter (und auf Handy und Tablet)
 * liegt er zwischen Begrüßung und Karten. Die Besprechung selbst läuft in ihrem eigenen Tab (src/besprechung/fern.ts).
 */
import { MAX_PERSONEN, ROLLE, isMod, parseHash, roomLink, saveName, savedName } from "../besprechung/api";
import { FENSTER, focusMeeting } from "../besprechung/aktiv";
import { fernKanal, merkeStart, type FernBefehl, type FernStand } from "../besprechung/fern";
import { btn, h } from "../besprechung/ui";
import { icon } from "../icons";
import { enterCode, isCode } from "../live/code";
import { liveOn } from "../live/config";

/** so lange gilt der letzte Stand ohne Antwort (Tab abgestürzt oder geschlossen) */
const STALE = 12_000;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
/** Testserver aus der Adresse mitnehmen (?server=…, siehe api.ts) */
const page = (hash: string) => `./besprechung.html${/[?&]server=/.test(location.search) ? location.search : ""}${hash}`;
export function dauer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), p = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}

/** eigener Tab bzw. eigenes Fenster, damit die Startseite zum Steuern offen bleibt */
function openMeeting(hash: string): void {
  const w = window.open(page(hash), FENSTER);
  if (w) w.focus(); else location.href = page(hash);
}

export function mountMeetPanel(host: HTMLElement): void {
  let live: FernStand | null = null, at = 0, leaving = false, open = false, note = "", noteTimer = 0, shown = "";
  const want = { mic: true, cam: false };
  const say = (text: string) => { note = text; clearTimeout(noteTimer); noteTimer = window.setTimeout(() => { note = ""; paint(); }, 5000); paint(); };
  const send = fernKanal((m) => {
    if (m.t === "stand") { if (live?.room !== m.room) leaving = false; live = m; at = Date.now(); paint(); }
    else if (m.t === "aus" && live?.room === m.room) { live = null; leaving = false; paint(); }
    else if (m.t === "hinweis" && live?.room === m.room) say(m.text);
  });
  const tell = (was: FernBefehl, id?: string) => { if (live) send({ t: "befehl", room: live.room, was, id }); };

  /* ---------- nichts läuft: starten oder beitreten ---------- */
  const name = h("input", { type: "text", id: "hm-name", maxlength: "40", placeholder: "Dein Name", autocomplete: "name", value: savedName() });
  const title = h("input", { type: "text", id: "hm-title", maxlength: "80", placeholder: "z. B. Montage Büro", autocomplete: "off" });
  const micB = h("button", { type: "button", class: "hm-ctl", id: "hm-want-mic" }), camB = h("button", { type: "button", class: "hm-ctl", id: "hm-want-cam" });
  const paintWant = () => {
    for (const [b, on, ic, label] of [[micB, want.mic, "mic", "Mikro"], [camB, want.cam, "cam", "Kamera"]] as const) {
      b.setAttribute("aria-pressed", String(on)); b.replaceChildren(icon(on ? ic : `${ic}-off`, 20), h("span", { text: `${label} ${on ? "an" : "aus"}` }));
    }
  };
  micB.addEventListener("click", () => { want.mic = !want.mic; paintWant(); });
  camB.addEventListener("click", () => { want.cam = !want.cam; paintWant(); });
  paintWant();
  const go = btn("Besprechung starten", "hm-go", "meet"); go.id = "hm-start"; go.setAttribute("type", "submit");
  const start = h("form", { class: "hm-part" }, h("label", { for: "hm-name", text: "Dein Name" }), name, h("label", { for: "hm-title", text: "Worum geht es?" }), title, h("div", { class: "hm-row" }, micB, camB), go);
  start.addEventListener("submit", (e) => {
    e.preventDefault();
    const n = name.value.trim();
    if (!n) { name.focus(); say("Bitte deinen Namen eintragen."); return; }
    saveName(n);
    merkeStart({ title: title.value.trim(), name: n, ...want, at: Date.now() });
    openMeeting("#neu");
  });
  const link = h("input", { type: "text", id: "hm-link", placeholder: "Link oder Code", autocomplete: "off", "aria-label": "Einladungslink oder Raum-Code" });
  const joinB = h("button", { type: "submit", class: "hm-btn", id: "hm-join", text: "Beitreten" });
  const join = h("form", { class: "hm-part hm-join" }, h("label", { for: "hm-link", text: "Eingeladen?" }), h("div", { class: "hm-row" }, link, joinB),
    h("a", { class: "hm-more", href: page(""), text: "Mit eigenen Spielregeln starten" }));
  join.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = link.value.trim();
    if (liveOn() && isCode(v)) { enterCode(v); return; }
    const p = parseHash(v.includes("#") ? v.slice(v.indexOf("#")) : `#r=${v}`);
    if (!p.room) { link.focus(); say("Das ist kein Einladungslink und kein Raum-Code."); return; }
    openMeeting(`#r=${p.room}${p.leit ? `&l=${p.leit}` : ""}`);
  });
  const openB = btn("Starten oder beitreten", "hm-go hm-open", "meet"); openB.id = "hm-open";
  openB.addEventListener("click", () => { open = true; paint(); (name.value ? title : name).focus(); });
  const msg = h("p", { class: "hm-note", role: "status" });
  const head = h("header", { class: "hm-head" });
  const body = h("div", { class: "hm-body" });
  host.append(head, body, msg);

  /* ---------- läuft: steuern ---------- */
  function ctl(id: string, was: FernBefehl, label: string, ic: string, on: boolean, off = false): HTMLButtonElement {
    const b = h("button", { type: "button", class: `hm-ctl${off ? " off" : ""}`, id, "aria-pressed": String(on) }, icon(ic, 20), h("span", { text: label }));
    b.addEventListener("click", () => tell(was)); return b;
  }
  function act(id: string, label: string, cls: string, fn: () => void, ic?: string): HTMLButtonElement {
    const b = btn(label, cls, ic); b.id = id; b.addEventListener("click", fn); return b;
  }
  function room(s: FernStand): Node[] {
    const back = act("hm-back", s.unread ? `Zur Besprechung (${s.unread} neu)` : "Zur Besprechung", "hm-btn hm-wide", () => { if (!focusMeeting()) say("Die Besprechung läuft in einem anderen Tab, dort mit „●“ im Namen."); }, "meet");
    const leave = act("hm-leave", "Verlassen", "hm-btn hm-red", () => {
      if (s.role === "leitung" && s.people.some((p) => !p.me && p.role !== "betreiber")) { leaving = true; paint(); document.getElementById("hm-leave-me")?.focus(); } else tell("gehen");
    }, "leave");
    if (!s.drin) return [h("p", { class: "hm-sub", text: "Du wirst gleich hereingelassen." }), back, leave];
    const wait = s.waiting.map((p) => {
      const ja = act(`hm-in-${p.id}`, "Einlassen", "hm-btn hm-green", () => tell("einlassen", p.id)), nein = act(`hm-no-${p.id}`, "Abweisen", "hm-btn", () => tell("abweisen", p.id));
      return h("div", { class: "hm-wait" }, h("span", {}, h("b", { text: p.name }), " möchte herein"), h("div", { class: "hm-row" }, ja, nein));
    });
    const people = h("ul", { class: "hm-people" }, ...s.people.map((p) => h("li", {}, h("i", { class: "hm-av", text: initials(p.name) }),
      h("span", { class: "hm-n" }, h("b", { text: p.me ? `${p.name} (du)` : p.name }), p.hand ? h("small", { text: "meldet sich" }) : p.role !== "teil" ? h("small", { text: ROLLE[p.role] }) : null),
      h("span", { class: p.mic ? "hm-mic on" : "hm-mic", title: p.mic ? "Mikro an" : "Mikro aus" }, icon(p.mic ? "mic" : "mic-off", 18)))));
    const copyB = act("hm-copy", "Einladungslink kopieren", "hm-btn hm-wide", () => { void navigator.clipboard.writeText(roomLink(s.room)).then(() => say("Einladungslink kopiert."), () => say("Kopieren ging nicht. Der Link steht in der Besprechung.")); }, "link");
    const all = isMod(s.role) && s.people.length > 1 ? act("hm-mute", "Alle stumm schalten", "hm-btn hm-wide", () => tell("alleStumm"), "mic-off") : null;
    const end = leaving
      ? h("div", { class: "hm-ask" }, h("b", { text: "Besprechung verlassen?" }),
        act("hm-leave-me", "Nur ich gehe", "hm-btn hm-wide", () => tell("gehen")), act("hm-leave-all", "Für alle beenden", "hm-btn hm-wide hm-red", () => tell("beenden")),
        act("hm-stay", "Bleiben", "hm-btn hm-wide", () => { leaving = false; paint(); }))
      : leave;
    return [...wait, h("div", { class: "hm-ctls" },
      ctl("hm-mic", "mic", s.stumm ? "Stumm" : s.mic ? "Mikro an" : "Mikro aus", s.mic ? "mic" : "mic-off", s.mic, !s.mic),
      ctl("hm-cam", "cam", s.cam ? "Kamera an" : "Kamera aus", s.cam ? "cam" : "cam-off", s.cam, !s.cam),
      ctl("hm-hand", "hand", s.hand ? "Hand runter" : "Melden", "hand", s.hand)), people, back, copyB, ...(all ? [all] : []), end];
  }

  function paint(): void {
    const side = document.body.classList.contains("home-side");
    const key = JSON.stringify([live, leaving, side || open]);
    msg.textContent = note; msg.hidden = !note;
    if (key === shown) return;
    shown = key;
    const focus = document.activeElement instanceof HTMLElement && host.contains(document.activeElement) ? document.activeElement.id : "";
    host.classList.toggle("live", !!live);
    host.classList.toggle("folded", !live && !side && !open);
    const s = live;
    head.replaceChildren(h("h2", { id: "hm-h" }, s ? h("i", { class: "hm-dot", "aria-hidden": "true" }) : icon("meet", 22), s ? s.title : "Besprechung"),
      s ? h("p", { class: "hm-sub" }, h("span", { id: "hm-time", text: dauer(Date.now() - s.since) }), s.drin ? ` · ${s.people.filter((p) => p.role !== "betreiber").length} von ${s.max} Personen` : "")
        : h("p", { class: "hm-sub", text: `Mit bis zu ${MAX_PERSONEN} Personen sprechen, ohne Konto.` }));
    body.replaceChildren(...(s ? room(s) : side || open ? [start, join] : [openB]));
    if (focus) document.getElementById(focus)?.focus();
  }

  // Breite Fenster: links neben dem Inhalt; sonst im Inhalt nach der Begrüßung (Handy: nach den App-Symbolen)
  const wide = matchMedia("(min-width: 1360px)"), home = document.getElementById("home-left")!;
  const place = () => {
    const side = wide.matches && !document.documentElement.classList.contains("m");
    document.body.classList.toggle("home-side", side);
    if (side) home.prepend(host); else document.getElementById("recent")?.before(host);
    paint();
  };
  wide.addEventListener("change", place);
  place();

  const ask = () => { if (live && Date.now() - at > STALE) { live = null; leaving = false; paint(); } if (!document.hidden) send({ t: "frage" }); };
  ask();
  window.setInterval(ask, 4000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { at = Math.max(at, Date.now() - STALE + 2000); ask(); } });
  window.setInterval(() => { const t = document.getElementById("hm-time"); if (t && live) t.textContent = dauer(Date.now() - live.since); }, 1000);
}
