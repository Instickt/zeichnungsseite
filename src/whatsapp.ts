/**
 * Einladungslink direkt in WhatsApp öffnen (Empfänger und Absenden bestimmt der Nutzer dort selbst).
 *
 * Steckt im Link ein Schlüssel (Kurzlink, Mindmap-Raum), geht es nur über die installierte App: `whatsapp://`
 * bleibt auf dem Gerät. Die Webadresse wa.me würde den ganzen Text samt Schlüssel an den Server von WhatsApp schicken
 * und ist deshalb nur für Links ohne Schlüssel erlaubt (Besprechung).
 */
export function whatsappUrl(text: string, hasKey: boolean): string {
  return `${hasKey ? "whatsapp://send" : "https://wa.me/"}?text=${encodeURIComponent(text)}`;
}
export function openWhatsapp(text: string, hasKey: boolean): void {
  const url = whatsappUrl(text, hasKey);
  if (hasKey) location.href = url;
  else window.open(url, "_blank", "noopener");
}
export const WA_HINT = "Öffnet sich WhatsApp nicht? Dann ist die App hier nicht installiert – Link kopieren und dort einfügen.";
