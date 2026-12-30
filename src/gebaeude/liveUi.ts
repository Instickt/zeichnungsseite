import type { LiveSession } from "../live/session";
export const liveSession = (): LiveSession | null => null; export const liveChanged = (): void => {}; export function setupHouseLive(_o: { fit: () => void; people: (p: HTMLElement | null) => void }): void {}
