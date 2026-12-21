/**
 * Server für Live-Räume (eigener Cloudflare Worker, Code: server/live/worker.js).
 * Leer = gemeinsames Arbeiten ist aus (der Knopf wird nicht gezeigt).
 * Zum Ausprobieren auf dem eigenen Rechner: VITE_LIVE_URL=http://localhost:8787 npm run build
 */
export const LIVE: { name: string; api: string } = {
  name: "deinem eigenen Cloudflare-Server",
  api: (import.meta.env.VITE_LIVE_URL as string | undefined) ?? "",
};
export const liveOn = (): boolean => !!LIVE.api;
/** Personen gleichzeitig: Grundeinstellung und höchstens möglich (wie auf dem Server) */
export const DEFAULT_PEOPLE = 3;
export const MAX_PEOPLE = 15;
