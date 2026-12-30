/**
 * Server für Live-Räume (eigener Cloudflare Worker, Code: server/live/worker.js).
 * VITE_LIVE_URL="" (leer) = gemeinsames Arbeiten ist aus (der Knopf wird nicht gezeigt).
 * Zum Ausprobieren auf dem eigenen Rechner: VITE_LIVE_URL=http://localhost:8787 npm run build
 */
export const LIVE: { name: string; api: string } = {
  name: "dem bkbCAD-X-Server (bei Cloudflare)",
  api: (import.meta.env.VITE_LIVE_URL as string | undefined) ?? "https://bkb-live.marcel-baumann1.workers.dev",
};
export const liveOn = (): boolean => !!LIVE.api;
/** Personen gleichzeitig: Grundeinstellung und höchstens möglich (wie auf dem Server) */
export const DEFAULT_PEOPLE = 3;
export const MAX_PEOPLE = 15;
/** Bereiche mit gemeinsamen Räumen: Seite und Name */
export type RoomKind = "mindmap" | "plan" | "asm" | "house";
export const ROOM_KIND: Record<RoomKind, { page: string; label: string }> = {
  mindmap: { page: "struktur.html", label: "Mindmap" },
  plan: { page: "planung.html", label: "Leitungsplan" },
  asm: { page: "baugruppe.html", label: "Baugruppe" },
  house: { page: "gebaeude.html", label: "Gebäude" },
};
