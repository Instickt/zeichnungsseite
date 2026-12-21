/**
 * Oberfläche für Live-Räume (für alle Bereiche gleich): Knopf „Gemeinsam“, Raum-Fenster mit
 * Links und Spielregeln, Leiste „Live · n von 3“, Chat, Sprechen und die gelbe Vorschau
 * für Änderungen ohne Verbindung.
 */
import { allowed, createRoom, DEFAULT_RULES, newLinkCodes, type Choice, type Role, type Rules } from "./client";
import { LIVE, MAX_PEOPLE } from "./config";
import { linkFromHash, linkHash, type RoomLink } from "./crypto";
import { forgetRoom, LiveSession, loadSaved, savedEntries, savedRooms, type Adapter } from "./session";
import { emptyState, diffLocal, packState, type Entry } from "./sync";
import { Voice } from "./voice";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids);
  return e;
}
const ROLE: Record<Role, string> = { owner: "Besitzer", edit: "Bearbeiten", view: "Ansehen" };
const CHOICE: Record<Choice, string> = { alle: "Alle", bearbeiter: "Nur wer bearbeiten darf", aus: "Aus" };
const COLORS = ["#4aa3ff", "#ffa630", "#5cc46a", "#b065e0", "#f2575b"];
const NAME_KEY = "bkbcadx.live.name";

export interface LiveHost {
  /** z. B. „die Mindmap“ */
  what: string;
  button: HTMLElement;
  adapter: Adapter;
  /** Raum betreten: eigenen Stand beiseitelegen (bleibt gespeichert) */
  enter(): void;
  /** Raum verlassen: eigenen Stand wieder zeigen */
  leave(): void;
  /** Bearbeiten an/aus (Ansehen-Link, Spielregeln, Vorschau) */
  lock(readOnly: boolean): void;
  /** Stand als eigene Datei speichern */
  saveCopy(entries: Map<string, Entry>): void;
  toast(msg: string, error?: boolean): void;
}

export function setupLive(host: LiveHost): { get session(): LiveSession | null } {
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
  const leaveBtn = h("button", { type: "button", id: "live-leave", class: "live-btn live-leave", title: "Raum verlassen – deine eigene Mindmap ist dann wieder da" }, "Verlassen");
  bar.append(dot, h("span", { class: "live-word", text: "Live" }), count, faces, roleChip, chatBtn, voiceBtn, muteBtn, roomBtn, leaveBtn);
  document.body.append(bar);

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
    const emit = () => onChange({ editing: ed.checked, chat: ch.value as Choice, voice: vo.value as Choice });
    for (const x of [ed, ch, vo]) x.addEventListener("change", emit);
    box.append(
      h("label", { class: "live-check" }, ed, " Mit dem Bearbeiten-Link darf man ändern (aus = alle sehen nur zu)"),
      h("label", {}, h("span", { text: "Chatten dürfen" }), ch),
      h("label", {}, h("span", { text: "Sprechen dürfen" }), vo),
      h("p", { class: "help", text: "Wer den Ansehen-Link hat, kann nie etwas ändern. Du als Besitzer darfst immer alles." }),
    );
    return box;
  }
  const linkUrl = (l: RoomLink) => `${location.origin}${location.pathname}${linkHash(l)}`;
  function linkRow(label: string, hint: string, url: string, id: string): HTMLElement {
    const inp = h("input", { type: "text", readonly: "", id, value: url }) as HTMLInputElement;
    const copy = h("button", { type: "button", class: "primary", "data-copy": id }, "Kopieren");
    copy.addEventListener("click", async () => { inp.select(); try { await navigator.clipboard.writeText(url); copy.textContent = "Kopiert ✓"; } catch { document.execCommand("copy"); copy.textContent = "Kopiert ✓"; } setTimeout(() => (copy.textContent = "Kopieren"), 1800); });
    return h("div", { class: "live-link" }, h("b", { text: label }), h("span", { class: "help", text: hint }), h("div", { class: "live-link-row" }, inp, copy));
  }

  function openDialog(): void {
    dlg.replaceChildren();
    const form = h("form", { method: "dialog" });
    dlg.append(form);
    if (!s) {
      form.append(
        h("h2", { text: "Gemeinsam bearbeiten" }),
        h("p", { class: "sm-dialog-sub", text: `Bis zu ${MAX_PEOPLE} Personen arbeiten gleichzeitig an ${host.what} – jeder auf seinem eigenen Gerät. Was einer ändert, sehen die anderen sofort.` }),
        h("p", { class: "live-privacy", id: "live-privacy", text: `Der Stand liegt dafür verschlüsselt auf ${LIVE.name}. Der Schlüssel steht nur im Link – der Server sieht nur Datensalat. Ein Raum, den 90 Tage niemand öffnet, wird gelöscht.` }),
        h("label", { class: "live-namerow" }, h("span", { text: "Dein Name im Raum" }), nameField()),
      );
      let rules: Rules = { ...DEFAULT_RULES };
      form.append(rulesBox(rules, true, (r) => (rules = r)));
      const err = h("p", { class: "sm-dialog-warn", id: "live-err" }); err.hidden = true;
      const create = h("button", { type: "button", id: "live-create", class: "primary" }, "Raum anlegen");
      create.addEventListener("click", async () => {
        create.disabled = true; create.textContent = "Lege Raum an …"; err.hidden = true;
        try {
          const st = emptyState();
          diffLocal(st, host.adapter.flatten(), "owner");
          const r = await createRoom(LIVE.api, packState(st), rules);
          const link: RoomLink = { room: r.room, key: r.key, token: r.owner };
          const links = { edit: linkUrl({ ...link, token: r.edit }), view: linkUrl({ ...link, token: r.view }) };
          await enterRoom(link, { owner: r.owner, links, title: host.adapter.title() });
          openDialog();
        } catch (e) {
          err.textContent = (e as Error).message === "zu groß" ? "Die Mindmap ist zu groß für einen Raum." : `Raum konnte nicht angelegt werden: ${(e as Error).message}. Ist der Server eingerichtet?`;
          err.hidden = false; create.disabled = false; create.textContent = "Raum anlegen";
        }
      });
      form.append(err, h("div", { class: "dialog-actions" }, h("button", { value: "cancel" }, "Abbrechen"), create));
      const rooms = savedRooms();
      if (rooms.length) {
        const list = h("ul", { class: "live-rooms", id: "live-rooms" });
        for (const r of rooms) {
          const go = h("button", { type: "button", class: "primary" }, "Betreten");
          go.addEventListener("click", () => { dlg.close(); const l = linkFromHash(r.hash); if (l) void enterRoom(l); });
          const del = h("button", { type: "button" }, "Vergessen");
          del.addEventListener("click", () => { if (confirm(`„${r.title}“ von diesem Gerät entfernen? Der Raum selbst bleibt für die anderen bestehen.`)) { forgetRoom(r.room); openDialog(); } });
          list.append(h("li", {}, h("span", {}, h("b", { text: r.title || "Ohne Titel" }), h("small", { text: ` · ${r.owner ? "dein Raum" : ROLE[r.role ?? "view"]} · zuletzt ${new Date(r.at).toLocaleDateString("de-DE")}` })), go, del));
        }
        form.append(h("h3", { text: "Deine Räume auf diesem Gerät" }), list);
      }
    } else {
      const owner = s.role === "owner";
      form.append(h("h2", { text: `Raum: ${host.adapter.title() || "Ohne Titel"}` }));
      if (owner && s.saved.links) {
        form.append(
          linkRow("Link zum Bearbeiten", "Wer diesen Link hat, darf mitarbeiten.", s.saved.links.edit, "live-link-edit"),
          linkRow("Link nur zum Ansehen", "Wer diesen Link hat, sieht nur zu – live.", s.saved.links.view, "live-link-view"),
        );
      } else if (!owner) {
        form.append(h("p", { class: "sm-dialog-sub", text: `Du bist im Raum mit dem Recht „${ROLE[s.role]}“. Die Links und Spielregeln legt der Besitzer fest.` }));
      }
      const people = h("ul", { class: "live-people", id: "live-people" });
      s.peers.forEach((p, i) => {
        const li = h("li", {}, h("span", { class: "live-face", style: `background:${COLORS[i % COLORS.length]}`, text: initials(p.name) }), h("span", { text: `${p.name}${p.id === s!.you ? " (du)" : ""}` }), h("small", { text: ROLE[p.role] }));
        if (owner && p.id !== s!.you) { const k = h("button", { type: "button", "data-kick": p.id }, "Entfernen"); k.addEventListener("click", () => s?.client.kick(p.id)); li.append(k); }
        people.append(li);
      });
      form.append(h("h3", { text: `Im Raum: ${s.peers.length} von ${MAX_PEOPLE}` }), people, h("label", { class: "live-namerow" }, h("span", { text: "Dein Name" }), nameField()));
      form.append(rulesBox(s.rules, owner, (r) => s?.client.rules(r)));
      const actions = h("div", { class: "dialog-actions live-actions" });
      const copy = h("button", { type: "button", id: "live-copy" }, "Als eigene Kopie speichern");
      copy.addEventListener("click", () => { if (s) host.saveCopy(s.entries()); });
      actions.append(copy);
      if (owner) {
        const re = h("button", { type: "button", id: "live-relink" }, "Neue Links erzeugen");
        re.addEventListener("click", async () => {
          if (!s || !confirm("Neue Links erzeugen? Die alten Links gelten dann nicht mehr und alle anderen müssen mit dem neuen Link wieder herein.")) return;
          const c = await newLinkCodes();
          s.client.relink(c.editHash, c.viewHash);
          s.saved.links = { edit: linkUrl({ ...s.saved.link, token: c.edit }), view: linkUrl({ ...s.saved.link, token: c.view }) };
          s.persistNow(); openDialog();
        });
        const del = h("button", { type: "button", id: "live-close-room", class: "danger" }, "Raum löschen");
        del.addEventListener("click", () => { if (s && confirm("Raum für alle löschen? Auf dem Server wird alles entfernt. Jeder behält nur, was er als eigene Kopie gespeichert hat.")) s.client.closeRoom(); });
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
  const setPrivacy = (on: boolean) => { if (privacyText) privacyText.textContent = on ? "Live-Raum: verschlüsselt auf deinem Cloudflare-Server · Keine Cookies · " : privacyOrig; };

  /* ---------- Raum betreten / verlassen ---------- */
  async function enterRoom(link: RoomLink, extra: Parameters<typeof makeSession>[1] = {}): Promise<void> {
    if (s) leave(true);
    host.enter();
    s = makeSession(link, extra);
    voice = new Voice(s);
    voice.onUi = updateBar;
    unread = 0; chatList.replaceChildren();
    history.replaceState(null, "", `${location.pathname}${location.search}${linkHash(link)}`);
    bar.hidden = false; document.body.classList.add("live-on"); setPrivacy(true);
    updateBar();
    await s.start();
  }
  function makeSession(link: RoomLink, extra: { owner?: string; links?: { edit: string; view: string }; title?: string } = {}): LiveSession {
    const ses = new LiveSession(LIVE.api, link, host.adapter, myName, extra);
    ses.onUi = (what, data) => {
      if (what === "chat") { addChat(data as { from: string; at: number; name: string; text: string }); if (chat.hidden) { unread++; } }
      if (what === "hello") { chatList.replaceChildren(); ses.chat.forEach(addChat); }
      if (what === "peers") voice?.peersChanged();
      if (what === "rules" && voice) {
        if (voice.on && !allowed(ses.role, "voice", ses.rules)) { voice.stop(); host.toast("Sprechen wurde vom Besitzer abgeschaltet."); }
        else voice.dropWhere((id) => { const p = ses.peers.find((x) => x.id === id); return !p || !allowed(p.role, "voice", ses.rules); });
      }
      if (what === "denied") host.toast(data === "edit" ? "Du darfst in diesem Raum gerade nichts ändern." : data === "chat" ? "Chatten ist in diesem Raum gerade aus." : "Das darf in diesem Raum nur der Besitzer.", true);
      if (what === "end") ended(String(data));
      updateBar();
      if (dlg.open && (what === "peers" || what === "rules" || what === "hello")) openDialog();
    };
    return ses;
  }
  function ended(why: string): void {
    const msg: Record<string, string> = {
      full: `Der Raum ist voll (${MAX_PEOPLE} von ${MAX_PEOPLE}). Versuche es später noch einmal.`,
      gone: "Diesen Raum gibt es nicht mehr. Dein letzter Stand liegt noch auf diesem Gerät – „Als eigene Kopie speichern“ im Raum-Fenster sichert ihn.",
      kicked: "Der Besitzer hat dich aus dem Raum genommen.",
      relink: "Der Besitzer hat neue Links erzeugt. Lass dir den neuen Link schicken.",
      link: "Dieser Link gilt nicht (mehr). Lass dir vom Besitzer einen neuen schicken.",
    };
    voice?.stop();
    const keep = why === "gone" && s ? savedEntries(s.saved) : null;
    if (why === "full" || why === "link" || why === "relink" || why === "kicked") { const room = s?.saved.link.room; leave(true); if (room && why !== "full") forgetRoom(room); }
    else leave(true);
    if (keep?.size) { if (confirm(`${msg.gone}\n\nJetzt als eigene Kopie speichern?`)) host.saveCopy(keep); }
    else host.toast(msg[why] ?? "Raum beendet.", true);
  }
  function leave(silent = false): void {
    voice?.stop(); voice = null;
    s?.leave(); s = null;
    bar.hidden = true; chat.hidden = true; prev.hidden = true;
    document.body.classList.remove("live-on", "share-previewing"); setPrivacy(false);
    if (linkFromHash(location.hash)) history.replaceState(null, "", `${location.pathname}${location.search}`);
    host.leave(); host.lock(false);
    if (!silent) host.toast("Raum verlassen. Dein Stand bleibt auf diesem Gerät, über „Gemeinsam“ kommst du wieder hinein.");
  }
  leaveBtn.addEventListener("click", () => leave());

  /* ---------- Leiste aktualisieren ---------- */
  function updateBar(): void {
    if (!s) return;
    dot.classList.toggle("off", !s.online);
    count.textContent = s.online ? `${s.peers.length} von ${MAX_PEOPLE}` : "ohne Verbindung";
    faces.replaceChildren(...s.peers.map((p, i) => {
      const f = h("span", { class: "live-face", style: `background:${COLORS[i % COLORS.length]}`, title: `${p.name} – ${ROLE[p.role]}${voice?.talking.has(p.id) || (p.id === s!.you && voice?.on) ? " – spricht mit" : ""}`, text: initials(p.name) });
      if (voice?.talking.has(p.id) || (p.id === s!.you && voice?.on)) f.classList.add("talk");
      return f;
    }));
    const canEdit = allowed(s.role, "edit", s.rules);
    roleChip.textContent = s.role === "view" ? "Nur ansehen" : !canEdit ? "Gesperrt – nur ansehen" : s.role === "owner" ? "Besitzer" : "Bearbeiten";
    roleChip.classList.toggle("ro", !canEdit);
    const canChat = allowed(s.role, "chat", s.rules), canTalk = allowed(s.role, "voice", s.rules);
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
    document.body.classList.toggle("share-previewing", !!p);
    if (p) prevText.innerHTML = `Ohne Verbindung geändert: <b>${p.changed} ${p.changed === 1 ? "Thema" : "Themen"} (gelb)</b>${p.removed ? `, ${p.removed} gelöscht` : ""}. Übernehmen?`;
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
    try { await voice.start(); host.toast("Mikrofon an – die anderen hören dich, sobald sie auch „Sprechen“ drücken."); }
    catch { host.toast("Kein Mikrofon erlaubt. Im Browser oben links beim Schloss das Mikrofon erlauben.", true); }
  });
  muteBtn.addEventListener("click", () => voice?.mute(!voice.muted));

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
      h("p", { class: "sm-dialog-sub", text: `Du wurdest eingeladen, gemeinsam an ${host.what} zu arbeiten (höchstens ${MAX_PEOPLE} Personen gleichzeitig).` }),
      h("p", { class: "live-privacy", text: `Deine eigene Arbeit auf diesem Gerät bleibt unverändert gespeichert und ist nach „Verlassen“ wieder da. Der Raum liegt verschlüsselt auf ${LIVE.name}.` }),
      h("label", { class: "live-namerow" }, h("span", { text: "Dein Name im Raum" }), nameField()),
      h("div", { class: "dialog-actions" }, no, go),
    );
    go.addEventListener("click", () => { join.close(); void enterRoom(l); });
    no.addEventListener("click", () => history.replaceState(null, "", `${location.pathname}${location.search}`));
    join.append(f);
    join.showModal();
  }
  // erst nach dem Start der Seite (eigener Stand geladen), sonst würde der den Raum überschreiben
  setTimeout(fromLink, 0);
  window.addEventListener("hashchange", fromLink);
  window.addEventListener("pagehide", () => s?.persistNow());

  return { get session() { return s; } };
}

function initials(n: string): string {
  const p = n.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "?") + (p[1]?.[0] ?? "")).toUpperCase();
}
