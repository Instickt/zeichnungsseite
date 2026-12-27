export const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export const e = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fuss = (): string => `<footer>Testfassung von Mein Studium. <a href="https://www.shop-bkb.de/impressum" target="_blank" rel="noopener">Impressum</a> · <a href="https://www.shop-bkb.de/datenschutz" target="_blank" rel="noopener">Datenschutz</a> · <a href="./THIRD-PARTY-NOTICES.txt">Lizenzhinweise</a></footer>`;
/** nur echte Webadressen verlinken */
export const adresse = (u: string): string => (/^https?:\/\/[^\s"<>]+$/i.test(u) ? u : "");
