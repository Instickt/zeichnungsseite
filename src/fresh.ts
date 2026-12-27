/**
 * Neue Fassung veröffentlicht, während die Seite offen ist: scripts/frisch.js (im <head> jeder gebauten Seite) lädt dann einmal neu.
 * Vorher muss der Bereich gesichert haben. Wirft `save` einen Fehler, wird nicht neu geladen.
 */
declare global { interface Window { bkbFrisch?: () => Promise<boolean> } }
export function onSave(save: () => void | Promise<void>): void {
  window.addEventListener("bkb:sichern", (e) => { (e as CustomEvent<{ jobs: Promise<void>[] }>).detail.jobs.push((async () => save())()); });
}
/** Ein Rechenteil ließ sich nicht starten: Vielleicht gibt es ihn nach einer Veröffentlichung nicht mehr. */
export const checkFresh = (): void => { void window.bkbFrisch?.(); };
