/** Verbindung zum Hintergrund-Thread mit dem CAD-Kern (lädt ihn erst beim ersten 3D-Aufruf). */
import { checkFresh } from "../fresh";
import type { WorkerRequest } from "./worker";

type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Vorab gestarteter Hintergrund-Thread (lädt den CAD-Kern schon, während noch 2D gezeichnet wird). */
let warm: Worker | null = null;
let started = false;
function makeWorker(): Worker {
  return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
}
/** CAD-Kern im Hintergrund schon laden, damit 3D beim ersten Öffnen sofort bereit ist. Ändert sonst nichts. */
export function prewarmCad(): void {
  if (warm || started) return;
  warm = makeWorker();
  warm.postMessage({ id: 0, type: "ping" });
}

export class CadClient {
  private worker: Worker | null = null;
  private next = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

  private ensure(): Worker {
    if (this.worker) return this.worker;
    this.worker = warm ?? makeWorker();
    warm = null; started = true;
    this.worker.onmessage = (ev) => {
      const p = this.pending.get(ev.data.id);
      if (!p) return;
      this.pending.delete(ev.data.id);
      if (ev.data.ok) p.resolve(ev.data); else p.reject(new Error(ev.data.error));
    };
    this.worker.onerror = (ev) => {
      for (const p of this.pending.values()) p.reject(new Error(ev.message || "Der CAD-Kern konnte nicht geladen werden."));
      this.pending.clear();
      this.worker = null;
      if (!ev.message) checkFresh();
    };
    return this.worker;
  }

  request<T = any>(msg: Req): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ensure().postMessage({ ...msg, id });
    });
  }
}
