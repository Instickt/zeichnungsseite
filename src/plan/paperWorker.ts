/** Hintergrund-Thread für den fotografierten Plan: Blatt suchen und gerade ziehen (die Seite bleibt dabei bedienbar). Läuft nur auf diesem Gerät. */
import type { Point } from "../viewport";
import { evenPaper, findSheet, sheetRatio } from "./paperSheet";
import { homography, warpImage } from "./photo";

export type PaperJob = { t: "photo"; image: ImageData } | { t: "flat"; corners: Point[] };
let photo: ImageData | null = null;
/** längste Seite vom geraden Blatt: scharf genug für dünne Wände, klein genug für alte Handys */
const LONG = 2400;

self.onmessage = (ev: MessageEvent<PaperJob>) => {
  const post = (m: unknown, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
  try {
    if (ev.data.t === "photo") { photo = ev.data.image; post({ ok: true, result: findSheet(photo.data, photo.width, photo.height) }); return; }
    const c = ev.data.corners, r = sheetRatio(c, photo!.width, photo!.height), d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    const long = Math.min(LONG, Math.max(1600, d(c[0], c[1]), d(c[1], c[2]), d(c[2], c[3]), d(c[3], c[0])));
    const w = Math.round(r > 1 ? long : long * r), h = Math.round(w / r);
    const out = warpImage(photo!, homography(c, [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]), w, h);
    evenPaper(out.data, w, h);
    post({ ok: true, result: out }, [out.data.buffer]);
  } catch (e) { post({ ok: false, error: String((e as Error).message ?? e) }); }
};
