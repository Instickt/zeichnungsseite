/**
 * Programmteil erst laden, wenn der Plan schon benutzbar ist. Wer den Knopf dazu vorher antippt, muss nicht noch einmal tippen:
 * Der Teil wird sofort geholt, und der Knopf tut dann, was er soll.
 */
export interface LazyPart<T> { /** geladener Teil, sonst null */ readonly now: T | null; /** ist geladen, auch wenn der Teil selbst nichts zurückgibt */ readonly ready: boolean; /** lädt den Teil, beim zweiten Aufruf den schon geladenen */ get(): Promise<T> }

export function lazyPart<T>(load: () => Promise<T>): LazyPart<T> {
  let part: T | null = null, ready = false, loading: Promise<T> | null = null;
  return {
    get now() { return part; },
    get ready() { return ready; },
    get: () => (loading ??= load().then((p) => { ready = true; return (part = p); }, (e: unknown) => { loading = null; throw e; })),
  };
}

/** Der Teil hängt sich beim Laden selbst an den Knopf. Bis dahin merkt sich der Knopf den Tipp. */
export function lazyButton(button: HTMLElement, part: LazyPart<unknown>, fail: () => void): void {
  let waiting = false;
  button.addEventListener("click", () => {
    if (part.ready || waiting) return;
    waiting = true;
    void part.get().then(() => { waiting = false; button.click(); }, () => { waiting = false; fail(); });
  });
}
