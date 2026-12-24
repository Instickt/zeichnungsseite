/** Angebotsseite für Lieferanten (lieferanten-angebot.html). Diesen Link schickt man einem Lieferanten. */
import "./portal.css";
import "./angebot.css";
import { openExample } from "./beispiel";

for (const b of document.querySelectorAll("[data-try]")) b.addEventListener("click", () => openExample("angebot"));
