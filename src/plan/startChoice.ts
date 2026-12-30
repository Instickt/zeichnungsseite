/**
 * Leitungsplanung auf Handy und Tablet: Auswahl beim Start (leeres Projekt).
 * Grundriss hochladen, Papierplan abfotografieren, Maß nehmen mit Kamera oder ohne Grundriss zeichnen. Nichts davon ist endgültig:
 * Jeder Weg bekommt sein eigenes Blatt, die anderen bleiben über die Leiste erreichbar.
 */
import { icon } from "../icons";
import { CLIPS, clipButton } from "../videos/videos";
import { partner } from "../partner/config";

export interface StartChoiceHost { camera(): void; plan(): void; photo(): void; sketch(): void; blank(): void; open(): void }

export function setupStartChoice(host: StartChoiceHost): { show(): void; hide(): void } {
  const d = document.createElement("dialog");
  d.id = "pl-start-choice"; d.className = "pl-start-choice"; d.setAttribute("aria-labelledby", "pl-start-title");
  const title = document.createElement("h2"); title.id = "pl-start-title"; title.textContent = "Wie möchtest du anfangen?";
  d.append(title);
  const add = (id: string, ic: string, name: string, text: string, fn: () => void, cls = "") => {
    const b = document.createElement("button"), words = document.createElement("span"), strong = document.createElement("strong"), small = document.createElement("small");
    b.type = "button"; b.id = id; b.className = `pl-start-card ${cls}`; strong.textContent = name; small.textContent = text; words.append(strong, small);
    b.append(icon(ic, 30), words); b.addEventListener("click", () => { d.close(); fn(); }); d.append(b);
  };
  add("pl-start-plan", "image", "Grundriss hochladen", "PDF oder Bild vom Gerät", () => host.plan(), "pl-start-blue");
  add("pl-start-photo", "scan", "Plan abfotografieren", "Papierplan, wird von selbst gerade", () => host.photo());
  add("pl-start-camera", "camera", "Maß nehmen mit Kamera", "Leitung direkt im Raum abmessen", () => host.camera());
  add("pl-start-sketch", "building", "Haus aufzeichnen", "Wände grob mit dem Finger ziehen", () => host.sketch());
  add("pl-start-blank", "pipe", "Ohne Grundriss", "Leeres Blatt, frei zeichnen", () => host.blank());
  const note = document.createElement("p"); note.textContent = "Du kannst später jederzeit wechseln. Jeder Weg bekommt sein eigenes Blatt.";
  const open = document.createElement("button"); open.type = "button"; open.id = "pl-start-open"; open.textContent = "Gespeicherte Datei öffnen"; open.addEventListener("click", () => { d.close(); host.open(); });
  // Wer noch nie hier war, sieht in wenigen Sekunden, wie es geht
  if (!partner()) {
    const intro = document.createElement("div"); intro.className = "clip-list pl-start-clip"; intro.append(...CLIPS.filter((c) => c.id === "handy").map(clipButton));
    d.append(intro);
  }
  d.append(note, open); document.body.append(d);
  return { show: () => { if (!d.open) d.showModal(); }, hide: () => { if (d.open) d.close(); } };
}
