/**
 * Erinnerung „Als Datei speichern“ für alle Bereiche (Wunsch des Betreibers, 20.12.2026).
 * Der Browser sichert zwar automatisch, aber nur auf diesem Gerät. Wer länger als 30 Minuten
 * Änderungen hat, ohne eine Datei zu speichern, bekommt unten einen Hinweis mit „Jetzt speichern“.
 * Die gespeicherte Datei lässt sich später über „Öffnen“ wieder laden und weiterbearbeiten.
 */
export const REMIND_MS = 30 * 60 * 1000;

export interface ReminderState { dirty: boolean; since: number }

/** Reine Logik (testbar): wann ist eine Erinnerung fällig? */
export function due(s: ReminderState, now: number, every = REMIND_MS): boolean {
  return s.dirty && now - s.since >= every;
}

export interface SaveReminder {
  /** nach jeder Änderung aufrufen */
  changed(): void;
  /** nach dem Speichern als Datei aufrufen */
  saved(): void;
  /** prüfen (läuft jede Minute von selbst); für Tests mit eigener Uhrzeit */
  check(now?: number): boolean;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...kids);
  return el;
}

/**
 * @param save  speichert den Stand des Bereichs als Datei (wie der Knopf „Speichern“)
 * @param openHint  wo man die Datei wieder öffnet, z. B. „Öffnen“
 */
export function setupSaveReminder(save: () => void, openHint = "„Öffnen“", opt: { name?: string; what?: string } = {}): SaveReminder {
  const sfx = opt.name ? `-${opt.name}` : "";
  const st: ReminderState = { dirty: false, since: Date.now() };
  // Laden beim Öffnen der Seite (Sicherung aus dem Browser) zählt nicht als Änderung
  // (ein erst später geladenes Fenster wie „Angebot / Rechnung“ zählt sofort)
  const ready = Date.now() + (document.readyState === "complete" ? 0 : 2500);
  let bar: HTMLElement | null = null;
  const hide = () => { bar?.remove(); bar = null; };
  const show = () => {
    if (bar && bar.isConnected && !bar.closest("dialog:not([open])")) return;
    hide();
    const later = h("button", { type: "button", id: `save-reminder${sfx}-later`, text: "In 30 Min. erinnern" });
    const now = h("button", { type: "button", id: `save-reminder${sfx}-save`, class: "primary", text: "Jetzt als Datei speichern" });
    bar = h("div", { id: `save-reminder${sfx}`, class: "save-reminder", role: "status" },
      h("div", { class: "save-reminder-text" },
        h("strong", { text: opt.what ? `Zeit zum Speichern: ${opt.what}` : "Zeit zum Speichern" }),
        h("span", { text: ` Seit über 30 Minuten gibt es Änderungen, die nur im Browser gesichert sind. Speichere eine Datei – später lädst du sie über ${openHint} wieder und arbeitest weiter.` })),
      now, later);
    later.addEventListener("click", () => { st.since = Date.now(); hide(); });
    now.addEventListener("click", () => { hide(); save(); api.saved(); });
    // in einem offenen Fenster (Dialog) muss der Hinweis darin liegen, sonst ist er nicht bedienbar
    (document.querySelector("dialog[open]") ?? document.body).append(bar);
  };
  const api: SaveReminder = {
    changed() { if (!st.dirty && Date.now() >= ready) { st.dirty = true; st.since = Date.now(); } },
    saved() { st.dirty = false; st.since = Date.now(); hide(); },
    check(now = Date.now()) { const d = due(st, now); if (d) show(); return d; },
  };
  window.setInterval(() => api.check(), 60_000);
  const w = window as unknown as { __saveReminder?: SaveReminder; __saveReminders?: Record<string, SaveReminder> };
  if (!opt.name) w.__saveReminder = api;
  (w.__saveReminders ??= {})[opt.name ?? "main"] = api;
  return api;
}
