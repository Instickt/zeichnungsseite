/** Logo in der Kundenansicht. Das Aufbereiten dauert einen Moment; die Bilder erscheinen, sobald es fertig ist. */
import { partner } from "./config";
import { h } from "./dom";
import { logosOf, type Logos } from "./logo";

const P = partner();
export const logos: Promise<Logos> | null = P && logosOf(P.logo);
/** Logo des Lieferanten für die dunkle Oberfläche */
export function brandImg(cls = ""): HTMLImageElement {
  const i = h("img", { alt: P?.supplier.name ?? "", ...(cls ? { class: cls } : {}) }); void logos?.then((l) => (i.src = l.dark)); return i;
}
