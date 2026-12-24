/** Etwas erst tun, wenn die Seite fertig geladen ist und gerade nichts anderes läuft (frühestens nach `wait` ms) */
export function whenIdle(fn: () => void, wait = 1500): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const go = () => setTimeout(() => ("requestIdleCallback" in window ? window.requestIdleCallback(() => fn(), { timeout: 5000 }) : fn()), wait);
  if (document.readyState === "complete") go(); else window.addEventListener("load", go, { once: true });
}
