/** Hintergrund-Thread für die Grundriss-Erkennung (die Seite bleibt dabei bedienbar). Läuft nur auf diesem Gerät. */
import { detectPlan, type DetectInput } from "./planDetect";

self.onmessage = (ev: MessageEvent<DetectInput>) => {
  try { (self as unknown as Worker).postMessage({ ok: true, result: detectPlan(ev.data) }); }
  catch (e) { (self as unknown as Worker).postMessage({ ok: false, error: String((e as Error).message ?? e) }); }
};
