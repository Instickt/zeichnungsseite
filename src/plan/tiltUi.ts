/** „Winkel ändern“ an einem gewählten Höhensprung: Fenster mit dem grünen Pfeil, Vorschau direkt am Plan. */
import type { PlanEditor } from "./editor";
import { sideView } from "./smartSlope";
import { retilt, tiltAt } from "./tilt";

export interface TiltEnv { host: HTMLElement; editor: PlanEditor; /** Werkzeug „Auswählen“ */ ready: () => boolean; /** solange das Fenster offen ist, verschiebt ein Zug am Plan nur die Ansicht */ hold: (on: boolean) => void; len: (mm: number) => string; render: () => void }
export function setupTilt(env: TiltEnv) {
  const { editor } = env, pop = document.createElement("div");
  pop.className = "pl-bld-pop pl-detect-pop pl-smart-pop"; pop.id = "pl-tilt-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Winkel ändern"); pop.hidden = true;
  env.host.append(pop);
  let held: string | null = null, done: ((ok: boolean) => void) | null = null;
  const one = (): string | null => (editor.multi.length ? null : editor.selection);
  function open(): void {
    if (done) return;
    const id = one(), t = id && tiltAt(editor.page, id);
    if (!t) return;
    const lineId = t.line.id, make = (tag: string, text: string, cls = "") => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e; };
    let angle = t.angle;
    held = id; env.hold(true); editor.beginLive();
    const say = make("p", "", "pl-detect-sum"), min = t.min;
    const view = sideView(t.up, (a) => set([30, 45, 60].find((x) => Math.abs(x - a) < 3) ?? Math.round(a)));
    const chips = [30, 45, 60, 90].filter((a) => a >= min).map((a) => { const b = make("button", a === 90 ? "senkrecht" : `${a}°`) as HTMLButtonElement; b.type = "button"; b.id = `pl-tilt-${a}`; b.addEventListener("click", () => set(a)); return { a, b }; });
    const set = (a: number): void => {
      angle = Math.max(min, a);
      const now = tiltAt(editor.page, lineId); if (now) retilt(editor.page, now, angle);
      view.set(Math.min(angle, 90), env.len(t.rise)); say.textContent = angle >= 89 ? `${env.len(t.rise)} senkrecht` : `${env.len(t.rise / Math.sin((angle * Math.PI) / 180))} schräg`;
      for (const c of chips) c.b.classList.toggle("on", Math.abs(c.a - angle) < 0.05);
      env.render();
    };
    done = (ok) => { done = null; pop.hidden = true; env.hold(false); if (ok) editor.endLive("Winkel ändern", true); else editor.cancelLive(); env.render(); };
    const btn = (id2: string, text: string, ok: boolean) => { const b = make("button", text, ok ? "primary" : "") as HTMLButtonElement; b.type = "button"; b.id = id2; b.addEventListener("click", () => done?.(ok)); return b; };
    const row = make("div", "", "pl-bld-pop-actions"), A = make("div", "", "pl-smart-angles"); A.append(...chips.map((c) => c.b)); row.append(btn("pl-tilt-ok", "Passt", true), btn("pl-tilt-no", "Abbrechen", false));
    pop.style.translate = ""; pop.replaceChildren(make("h4", "Winkel ändern"), view.el, say, make("p", "Dreh den grünen Pfeil oder tipp eine Gradzahl an.", "pl-bld-pop-help"), A, row);
    pop.hidden = false; set(angle);
  }
  return {
    open,
    /** Leitung nicht mehr gewählt: Änderung verwerfen */
    check(): void { if (done && (one() !== held || !env.ready())) done(false); },
    escape(): boolean { if (!done) return false; done(false); return true; },
    get active() { return done !== null; },
  };
}
