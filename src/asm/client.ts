/** Verbindung zum Hintergrund-Thread der Baugruppe (CAD-Kern lädt beim ersten Aufruf). */
import { checkFresh } from "../fresh";
import type { AsmRequest } from "./worker";

type Req = AsmRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

export class AsmClient {
  private worker: Worker | null = null;
  private next = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private ensure(): Worker {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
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
  get busy(): boolean { return this.pending.size > 0; }
  request<T = any>(msg: Req): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ensure().postMessage({ ...msg, id });
    });
  }
}
