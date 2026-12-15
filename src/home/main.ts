/** Startseite (Home): Begrüßung nach Tageszeit, sonst reine Übersicht mit Links in die Bereiche. */
import "../style.css";
import "../bkb.css";
import "./home.css";
import { applyIcons } from "../icons";
import { setupBranding } from "../brandingDialog";

applyIcons(document);
const branding = setupBranding();
document.getElementById("home-brand-btn")?.addEventListener("click", () => branding.open());

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 11) return "Guten Morgen – herzlich willkommen!";
  if (hour >= 11 && hour < 18) return "Guten Tag – herzlich willkommen!";
  return "Guten Abend – herzlich willkommen!";
}

const g = document.getElementById("hero-greet");
if (g) g.textContent = greeting(new Date().getHours());
