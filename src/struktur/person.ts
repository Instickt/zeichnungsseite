/**
 * „Person“: Wer übernimmt die Aufgabe? Kleines Fenster direkt am Thema. Mit „Mein Betrieb“ stehen dort die Leute aus dem
 * eigenen Team, sonst trägt man einen Namen ein. Jede Wahl gilt sofort und lässt sich rückgängig machen.
 */
import { accountPossible, reachable, syncing } from "../account";
import { el, button } from "../accountUi";
import { teamNow, type Mensch } from "../team/daten";
import { initials } from "./render";
import type { Topic } from "./model";

export interface PersonHooks {
  /** Thema ändern, als ein Schritt zum Rückgängigmachen */
  commit(change: (t: Topic) => void): void;
  topic(): Topic | null;
  /** Namen, die in dieser Mindmap schon vorkommen */
  names(): string[];
  /** Wo das Thema gerade auf dem Bildschirm steht */
  at(): { x: number; y: number } | null;
  /** Mindmap ins Konto legen */
  account(): void;
}
let dlg: HTMLDialogElement | null = null;
export const face = (m: Mensch): HTMLElement => { const i = el("i", { class: "tt-kopf", style: `--f:${m.farbe}`, "aria-hidden": "true" }); i.textContent = initials(m.name); return i; };
/** Wen meint ein eingetippter Name? Der ganze Name oder der Vorname, aber nur, wenn er auf genau eine Person im Team passt (wie in „Mein Betrieb“). */
export function byName<T extends { name: string }>(team: T[], text: string): T | null {
  const plain = (s: string): string => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("de"), n = plain(text), full = n ? team.filter((m) => plain(m.name) === n) : [], hit = full.length || !n ? full : team.filter((m) => plain(m.name).split(" ")[0] === n);
  return hit.length === 1 ? hit[0]! : null;
}
/** Aufgabe verteilen. Ohne Status wird das Thema dabei zur offenen Aufgabe, sonst stünde sie nirgends. */
export function assign(t: Topic, m: Mensch | null, own = ""): void {
  if (m) { t.who = m.id; t.owner = m.name; } else { delete t.who; if (own.trim()) t.owner = own.trim().slice(0, 200); else delete t.owner; }
  if (t.owner && !t.status) t.status = "offen";
}
export function openPerson(x: PersonHooks): void {
  if (!x.topic()) return;
  if (!dlg) { dlg = el("dialog", { id: "sm-person-dialog", class: "sm-person tt" }); dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg!.close(); }); document.body.append(dlg); }
  const d = dlg, list = el("div", { class: "sm-person-list", role: "group", "aria-label": "Person wählen" }), note = el("p", { class: "help", id: "sm-person-note" });
  const own = el("input", { type: "text", id: "sm-person-own", list: "sm-person-names", placeholder: "Name eintragen", maxlength: "200", autocomplete: "off" }), names = el("datalist", { id: "sm-person-names" });
  const date = (id: string, key: "start" | "end") => { const i = el("input", { type: "date", id }); i.value = x.topic()?.[key] ?? ""; i.addEventListener("change", () => { x.commit((t) => { if (i.value) t[key] = i.value; else delete t[key]; if (!t.status) t.status = "offen"; }); }); return i; };
  let team: Mensch[] = [], state: "laden" | "da" | "ohne" = reachable() ? "laden" : "ohne";
  const draw = (): void => {
    const t = x.topic(); if (!t) { d.close(); return; }
    const pick = (m: Mensch | null, label: string): HTMLButtonElement => { const on = m ? t.who === m.id : !t.owner, b = button("", () => { x.commit((q) => assign(q, m)); own.value = ""; draw(); }); b.append(m ? face(m) : el("i", { class: "tt-kopf niemand", "aria-hidden": "true", text: "–" }), el("span", { text: label })); b.setAttribute("aria-pressed", String(on)); if (m) b.dataset.who = m.id; return b; };
    list.replaceChildren(...team.map((m) => pick(m, m.name)), pick(null, "Niemand"));
    if (t.owner && !t.who) own.value = t.owner;
    names.replaceChildren(...x.names().filter((n) => !team.some((m) => m.name === n)).map((n) => el("option", { value: n })));
    note.replaceChildren(); note.hidden = false;
    if (state === "laden") note.textContent = "Dein Team wird geladen …";
    else if (team.length > 1 && !syncing("mindmap")) note.append("Damit dein Team die Aufgabe sieht, muss die Mindmap ins Konto. ", button("Im Konto speichern", () => { d.close(); x.account(); }, "sm-link"));
    else if (team.length > 1) note.textContent = "Wen du hier auswählst oder mit Namen einträgst, der bekommt die Aufgabe mit Text und Termin in „Mein Betrieb“. Die ganze Mindmap sieht er erst, wenn du sie fürs Team freigibst.";
    else if (team.length) note.textContent = "Dein Team legst du in „Mein Betrieb“ unter „Team“ an. Danach stehen die Leute hier.";
    else if (state === "ohne" && accountPossible()) note.textContent = "Verbindest du „Mein Betrieb“ über „Im Konto“, wählst du hier dein Team aus.";
    else note.hidden = true;
  };
  own.addEventListener("change", () => { x.commit((t) => assign(t, byName(team, own.value), own.value)); draw(); });
  own.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); own.blur(); d.close(); } });
  d.replaceChildren(el("h2", { text: "Wer macht das?" }), el("p", { class: "sm-dialog-sub", text: x.topic()!.text || "Ohne Namen" }), list,
    el("label", { class: "sm-field" }, el("span", { text: "Jemand anders" }), own), names,
    el("div", { class: "sm-row2" }, el("label", { class: "sm-field" }, el("span", { text: "Beginn" }), date("sm-person-start", "start")), el("label", { class: "sm-field" }, el("span", { text: "Fertig bis" }), date("sm-person-end", "end"))),
    note, el("div", { class: "dialog-actions" }, button("Fertig", () => d.close(), "primary", "sm-person-ok")));
  draw(); d.style.left = d.style.top = d.style.translate = ""; d.showModal();
  // neben das Thema; am Handy steht es unten über dem Dock (mobile.css)
  // und rückt nach, wenn mit dem Team mehr Zeilen kommen, damit „Fertig“ immer zu sehen ist
  const place = (): void => { const p = x.at(); if (p && !document.documentElement.classList.contains("m")) { const w = d.offsetWidth, hh = d.offsetHeight; d.style.margin = "0"; d.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, p.x + 24))}px`; d.style.top = `${Math.max(40, Math.min(innerHeight - hh - 8, p.y - 60))}px`; } else d.style.margin = ""; };
  place();
  if (state === "laden") void teamNow().then((l) => { team = l; state = "da"; }, () => { state = "ohne"; }).then(() => { if (d.open && list.isConnected) { draw(); place(); } });
}
