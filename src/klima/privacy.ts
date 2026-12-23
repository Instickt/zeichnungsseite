/** Datenschutz-Hinweis zum Montageprotokoll: dort zu lesen, wo Kundendaten eingetragen werden. */
import { h } from "./dom";

export const PRIVACY: [string, string][] = [
  ["Was eingetragen werden kann", "Name und Adresse des Kunden, Name und Nachweisnummern des Monteurs, Messwerte, Fotos und Unterschriften."],
  ["Wo es liegt", "Im Browser auf deinem Gerät. Es wird nicht automatisch an uns übertragen. Name und Nachweisnummern des Monteurs merkt sich der Browser für das nächste Protokoll."],
  ["Wann es dein Gerät verlässt", "Nur wenn du die Projektdatei oder das PDF weitergibst, einen Link teilst oder einen gemeinsamen Raum nutzt. Im gemeinsamen Raum sehen alle Teilnehmer auch das Protokoll mit Fotos und Unterschriften."],
  ["Fotos", "Standortangaben, die manche Handys in Fotos speichern, werden beim Einfügen entfernt."],
  ["Wer verantwortlich ist", "Wer das Protokoll für Kunden ausfüllt, ist für diese Daten selbst verantwortlich."],
];

/** Verweis, der den Hinweis öffnet */
export function privacyLink(): HTMLElement {
  const b = h("button", { type: "button", class: "kp-privacy", text: "Datenschutz: Was passiert mit den Angaben?" });
  b.addEventListener("click", () => {
    const close = h("button", { type: "button", id: "kp-privacy-close", class: "primary", text: "Verstanden" });
    const dlg = h("dialog", { class: "small-dialog kp-privacy-dlg", id: "kp-privacy", "aria-label": "Datenschutz im Montageprotokoll" },
      h("h3", { tabindex: "-1", autofocus: "", text: "Datenschutz im Montageprotokoll" }),
      ...PRIVACY.flatMap(([t, x]) => [h("h4", { text: t }), h("p", { text: x })]),
      h("p", {}, "Alles Weitere steht in der ", h("a", { href: "https://www.shop-bkb.de/datenschutz", target: "_blank", rel: "noopener", text: "Datenschutzerklärung von Shop-BKB.de" }), "."), close);
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  });
  return b;
}
