/**
 * Fehlersuche am Handy: Adresse mit „?diag“ öffnen. Unten erscheint ein kleines Protokoll,
 * was beim Antippen ankommt (Berührung, Zeiger, Klick) und ob etwas den Klick verhindert.
 * Nur sichtbar, wenn ausdrücklich angefordert; nichts wird gesendet.
 */
export function setupDiag(): void {
  if (!/[?&]diag\b/.test(location.search)) return;
  const box = document.createElement("pre");
  box.id = "m-diag";
  box.style.cssText = "position:fixed;left:4px;right:4px;top:60px;z-index:99999;max-height:42vh;overflow:auto;margin:0;padding:6px 8px;background:rgba(0,0,0,.85);color:#9f9;font:11px/1.35 ui-monospace,monospace;border-radius:8px;pointer-events:none;white-space:pre-wrap";
  const lines: string[] = [];
  const log = (s: string) => { lines.unshift(`${(performance.now() / 1000).toFixed(2)} ${s}`); lines.length = Math.min(lines.length, 40); box.textContent = lines.join("\n"); };
  const name = (t: EventTarget | null) => {
    const e = t as Element | null;
    if (!e || !e.tagName) return String(t && (t as Node).nodeName);
    return e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
  };
  log(`${navigator.userAgent}`);
  log(`html.${document.documentElement.className} ${innerWidth}×${innerHeight} vv=${Math.round(visualViewport?.height ?? 0)} dpr=${devicePixelRatio}`);
  for (const t of ["touchstart", "touchend", "pointerdown", "pointerup", "pointercancel", "mousedown", "click"]) {
    window.addEventListener(t, (e) => {
      const p = (e as PointerEvent).clientX !== undefined ? ` @${Math.round((e as PointerEvent).clientX)},${Math.round((e as PointerEvent).clientY)}` : (e as TouchEvent).changedTouches?.[0] ? ` @${Math.round((e as TouchEvent).changedTouches[0].clientX)},${Math.round((e as TouchEvent).changedTouches[0].clientY)}` : "";
      setTimeout(() => log(`${t}${p} → ${name(e.target)}${e.defaultPrevented ? " [verhindert]" : ""}`), 0);
    }, true);
  }
  addEventListener("error", (e) => log(`FEHLER ${e.message}`));
  addEventListener("unhandledrejection", (e) => log(`FEHLER ${(e.reason as Error)?.message ?? e.reason}`));
  document.body.append(box);
}
