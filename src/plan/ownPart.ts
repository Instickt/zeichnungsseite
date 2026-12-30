/** Eigene Teile im Leitungsplan: Netz packen und auspacken, und welche Bilder und Teile ein Blatt braucht */
import { hull, unpackTriangles, type OwnMesh } from "../ownPartMesh";
import type { Device, DevicePart, PlanPage } from "./model";

export const GZIP = "data:application/gzip;base64,";
/** Kennungen in `assets`, die ein Blatt benutzt: Grundrisse, Fotos und eigene Teile */
export function pageAssets(pg: PlanPage): string[] {
  const out: string[] = [];
  for (const b of [pg.background, ...(pg.levels ?? []).map((l) => l.background)]) if (b) out.push(b.assetId, ...(b.originalAssetId ? [b.originalAssetId] : []));
  for (const e of pg.elements) if (e.type === "device" && e.part) out.push(e.part.asset);
  return out;
}
const b64 = (z: Uint8Array): string => { let s = ""; for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000)); return btoa(s); };
const hash = (t: string): string => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; } return a.toString(36) + b.toString(36); };
/** Netz als Datei für `assets`; gleiche Teile bekommen die gleiche Kennung */
export async function packPart(m: OwnMesh, id?: string): Promise<{ part: DevicePart; url: string }> {
  const { name, w, d, h, tri, cols } = m, text = JSON.stringify({ name, w, d, h, tri, ...(cols ? { cols } : {}) }), key = hash(text);
  const z = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let H = hull(unpackTriangles(tri)).map(([x, y]): [number, number] => [x / w, y / d]); const n = Math.ceil(H.length / 60); H = H.filter((_, i) => i % n === 0).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
  return { url: GZIP + b64(z), part: { id: id ?? `t${key}`, asset: `teil-${key}`, name, h, hull: H } };
}
const opened = new Map<string, Promise<OwnMesh | null>>();
export function openPart(asset: string, url: string | undefined): Promise<OwnMesh | null> {
  if (!url?.startsWith(GZIP)) return Promise.resolve(null); const had = opened.get(asset); if (had) return had; if (opened.size > 40) opened.clear();
  const p = (async (): Promise<OwnMesh | null> => { try {
    const s = atob(url.slice(GZIP.length)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    // höchstens 60 MB ausgepackt, schützt vor absichtlich aufgeblähten Dateien
    const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), dec = new TextDecoder(); let t = "", n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; if ((n += value.length) > 60_000_000) { void rd.cancel(); return null; } t += dec.decode(value, { stream: true }); }
    const m = JSON.parse(t + dec.decode()) as OwnMesh; return typeof m.tri === "string" && [m.w, m.d, m.h].every((v) => typeof v === "number" && v > 0 && v < 1e6) ? m : null;
  } catch { return null; } })(); opened.set(asset, p); return p;
}
export const partOf = (v: unknown, has: (asset: string) => boolean): DevicePart | null => {
  const o = v as Partial<DevicePart> | null; if (!o || typeof o !== "object" || typeof o.id !== "string" || typeof o.asset !== "string" || !has(o.asset) || typeof o.h !== "number" || !(o.h > 0)) return null;
  const H = (Array.isArray(o.hull) ? o.hull : []).filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number" && Math.abs(x) <= 1)).slice(0, 80).map((q): [number, number] => [q[0], q[1]]);
  return { id: o.id.slice(0, 80), asset: o.asset, name: typeof o.name === "string" ? o.name.slice(0, 80) : "Eigenes Teil", h: Math.min(o.h, 1e5), hull: H.length > 2 ? H : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] };
};
export const deviceTitle = (e: Device, kind: string): string => e.part?.name ?? kind;
