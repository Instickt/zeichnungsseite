/** Startseite (Home): Begrüßung nach Tageszeit, sonst reine Übersicht mit Links in die Bereiche. */
import cadWasmUrl from "replicad-opencascadejs/wasm?url";
import "../style.css";
import "../bkb.css";
import "./home.css";
import { applyIcons } from "../icons";
import { renderNews } from "./news";

applyIcons(document);

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 11) return "Guten Morgen – herzlich willkommen!";
  if (hour >= 11 && hour < 18) return "Guten Tag – herzlich willkommen!";
  return "Guten Abend – herzlich willkommen!";
}

const g = document.getElementById("hero-greet");
if (g) g.textContent = greeting(new Date().getHours());

const newsHost = document.getElementById("news-list");
if (newsHost) renderNews(newsHost);

// CAD-Kern (größte Datei der Anwendung) im Leerlauf schon in den Browser-Zwischenspeicher holen,
// damit „3D-CAD“ danach schneller startet. Nicht bei aktivem Datensparmodus.
{
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!saveData) window.addEventListener("load", () => setTimeout(() => {
    const l = document.createElement("link");
    l.rel = "prefetch"; l.href = cadWasmUrl; l.as = "fetch";
    document.head.append(l);
  }, 1500));
}
