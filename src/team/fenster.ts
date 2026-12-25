/** „Wer macht was“ in bkbCAD X: die Tafel als Fenster (Mindmap) oder als Bereich auf der Startseite. */
import "./tafel.css";
import "./cad.css";
import { account, reason } from "../account";
import { actions, button, el } from "../accountUi";
import { tafelDaten } from "./daten";
import { tafel, type Aenderung, type Tafel, type TafelOptionen } from "./tafel";

const SHOP = /(^|\.)shop-bkb\.de$/.test(location.hostname);
/** Aufgabe in der Mindmap zeigen, von einer anderen Seite aus */
export const mapLink = (map: string, topic: string): string => `./struktur.html?konto=${encodeURIComponent(map)}${topic ? `&thema=${encodeURIComponent(topic)}` : ""}`;
export const haken = async (id: string, aufgabe: string, neu: Aenderung): Promise<void> => { try { await account({ art: "haken", id, aufgabe, ...neu }); } catch (e) { throw new Error(reason(e)); } };

let dlg: HTMLDialogElement | null = null, board: Tafel | null = null;
export async function openBoard(x: Pick<TafelOptionen, "oeffne" | "fehler"> & { ticked?(): void }): Promise<void> {
  if (!dlg) { dlg = el("dialog", { id: "team-dialog", class: "sm-dialog team-dialog" }); dlg.addEventListener("close", () => { board?.weg(); board = null; }); document.body.append(dlg); }
  const d = dlg, host = el("div", { class: "team-board" }), wait = el("p", { class: "help", text: "Wird geladen …" });
  d.replaceChildren(el("h2", { text: "Wer macht was" }), el("p", { class: "sm-dialog-sub", text: "Aufgaben aus euren Mindmaps und die Termine aus „Mein Betrieb“." }), wait, host, actions(button("Aktualisieren", () => void load()), button("Schließen", () => d.close(), "primary")));
  const load = async (): Promise<void> => {
    try { const t = await tafelDaten(); if (!d.open || !host.isConnected) return; wait.hidden = true; if (board) board.setze(t); else board = tafel(host, t, { ...options(x), oeffne: (m, a) => { d.close(); x.oeffne(m, a); } }); }
    catch (e) { wait.textContent = reason(e); wait.hidden = false; }
  };
  d.showModal(); await load();
}
const options = (x: Pick<TafelOptionen, "oeffne" | "fehler"> & { ticked?(): void }): TafelOptionen => ({ oeffne: x.oeffne, fehler: x.fehler, haken: async (m, a, neu) => { await haken(m, a, neu); x.ticked?.(); }, ...(SHOP ? { termin: () => window.open("/app#kalender", "_blank") } : {}) });
/** Startseite: Bereich „Dein Team“, nur wenn das Gerät mit dem Konto verbunden ist */
export async function homeBoard(host: HTMLElement): Promise<void> {
  const t = await tafelDaten(); if (!t.mappen.length && !t.termine.length) return;
  const inner = el("div", { class: "team-board" }), note = el("p", { class: "sm-dialog-warn", role: "alert" }); note.hidden = true; host.replaceChildren(el("div", { class: "home-road-head" }, el("h2", { id: "home-team-title", text: "Wer macht was" }), el("p", { text: "Aufgaben aus euren Mindmaps und die Termine aus „Mein Betrieb“." })), note, inner); host.hidden = false;
  const b = tafel(inner, t, options({ oeffne: (m, a) => { location.href = mapLink(m, a); }, fehler: (s) => { note.textContent = s; note.hidden = false; } }));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void tafelDaten().then((n) => b.setze(n), () => {}); });
}
