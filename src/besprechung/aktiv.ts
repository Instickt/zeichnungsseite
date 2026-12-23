/**
 * „Besprechung läuft“ über die Bereiche hinweg.
 * Die Besprechung bleibt in ihrem eigenen Browser-Tab. Wer im Raum auf einen anderen Bereich tippt
 * (z. B. Leitungsplanung), bekommt ihn in einem neuen Tab – die Besprechung läuft weiter.
 * In allen anderen Bereichen zeigt eine grüne Plakette „Besprechung läuft“; ein Tipp darauf holt den Tab nach vorn.
 */

export const AKTIV_KEY = "bkb-besprechung-aktiv";
export const FENSTER = "bkb-besprechung";
const FRISCH_MS = 15000;

export interface Aktiv { room: string; title: string; at: number }

/* ---------- Seite der Besprechung ---------- */

let beat = 0;
export function markActive(room: string, title: string): void {
  const write = () => { try { localStorage.setItem(AKTIV_KEY, JSON.stringify({ room, title, at: Date.now() } satisfies Aktiv)); } catch { /* egal */ } };
  write();
  clearInterval(beat);
  beat = window.setInterval(write, 5000);
  window.name = FENSTER;
}
export function clearActive(): void {
  clearInterval(beat);
  beat = 0;
  try { localStorage.removeItem(AKTIV_KEY); } catch { /* egal */ }
}

export function readActive(now = Date.now(), raw: string | null = safeGet()): Aktiv | null {
  if (!raw) return null;
  try {
    const a = JSON.parse(raw) as Aktiv;
    return a && typeof a.room === "string" && now - a.at < FRISCH_MS ? a : null;
  } catch { return null; }
}
function safeGet(): string | null { try { return localStorage.getItem(AKTIV_KEY); } catch { return null; } }

/** Links in andere Bereiche während der Besprechung in einem neuen Tab öffnen (sonst wäre man draußen) */
export function keepMeetingOnNavigate(isActive: () => boolean, onOpened: () => void): void {
  document.addEventListener("click", (e) => {
    if (!isActive() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname) return; // Sprung innerhalb der Besprechung
    e.preventDefault();
    window.open(url.href, "_blank"); // ohne noopener: der neue Tab findet die Besprechung wieder
    onOpened();
  }, true);
}

/* ---------- alle anderen Seiten ---------- */

export function focusMeeting(): boolean {
  try {
    const op = window.opener as Window | null;
    if (op && !op.closed && op.name === FENSTER) { op.focus(); return true; }
  } catch { /* fremd */ }
  try {
    const w = window.open("", FENSTER);
    if (!w) return false;
    let blank = false;
    try { blank = w.location.href === "about:blank"; } catch { /* fremd = vorhanden */ }
    if (blank) { w.close(); return false; }
    w.focus();
    return true;
  } catch { return false; }
}

function hint(text: string): void {
  let t = document.getElementById("meet-live-hint");
  if (!t) { t = document.createElement("div"); t.id = "meet-live-hint"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = text;
  t.hidden = false;
  clearTimeout(Number(t.dataset.timer));
  t.dataset.timer = String(window.setTimeout(() => { t!.hidden = true; }, 4500));
}

export function installMeetBadge(): void {
  if (typeof document === "undefined" || document.body?.classList.contains("meet-app")) return;
  if (!document.getElementById("area-meet")) return; // nur Seiten mit den Bereichs-Reitern
  const pill = document.createElement("button");
  pill.type = "button";
  pill.id = "meet-live";
  pill.className = "meet-live";
  pill.hidden = true;
  pill.innerHTML = '<i aria-hidden="true"></i><span></span>';
  pill.addEventListener("click", () => {
    if (!focusMeeting()) hint("Die Besprechung läuft in einem anderen Tab deines Browsers – dort mit „●“ im Namen.");
  });
  document.body.append(pill);
  const paint = () => {
    const a = readActive();
    pill.hidden = !a;
    document.documentElement.classList.toggle("meet-is-live", !!a);
    if (a) {
      pill.querySelector("span")!.textContent = `Besprechung läuft: ${a.title}`;
      pill.title = "Zurück zur Besprechung (anderer Tab)";
    }
    const tab = document.getElementById("area-meet");
    tab?.classList.toggle("live", !!a);
  };
  paint();
  window.addEventListener("storage", (e) => { if (e.key === AKTIV_KEY || e.key === null) paint(); });
  window.setInterval(paint, 5000);
  // Reiter „Besprechung“: läuft eine, dorthin wechseln statt eine zweite zu öffnen
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.("#area-meet, [data-area='area-meet']");
    if (!a || !readActive()) return;
    if (focusMeeting()) e.preventDefault();
  }, true);
  const style = document.createElement("style");
  style.textContent = `
.meet-live{position:fixed;left:12px;bottom:34px;z-index:900;display:flex;align-items:center;gap:8px;min-height:40px;max-width:min(420px,calc(100vw - 24px));padding:0 14px;border:1px solid rgba(34,197,94,.55);border-radius:99px;background:#12261a;color:#bff5d2;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45);cursor:pointer}
.meet-live span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meet-live i{flex:none;width:9px;height:9px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 0 rgba(34,197,94,.7);animation:meetPulse 1.6s infinite}
.meet-live[hidden]{display:none}
@keyframes meetPulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.7)}70%{box-shadow:0 0 0 8px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
#area-meet.live::after{content:"";display:inline-block;width:7px;height:7px;margin-left:6px;border-radius:50%;background:#22c55e;vertical-align:middle;animation:meetPulse 1.6s infinite}
html.m .meet-live{left:50%;transform:translateX(-50%);top:calc(60px + env(safe-area-inset-top));bottom:auto;min-height:44px}
#meet-live-hint{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:901;max-width:min(460px,calc(100vw - 24px));padding:10px 14px;border-radius:10px;background:#111418;color:#e6e9ed;font:13px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.5)}
#meet-live-hint[hidden]{display:none}`;
  document.head.append(style);
}
