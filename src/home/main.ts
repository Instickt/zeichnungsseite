import "../pruefen";
import "../dragPopups";
/** Startseite (Home): Begrüßung nach Tageszeit, sonst reine Übersicht mit Links in die Bereiche. */
import cadWasmUrl from "replicad-opencascadejs/wasm?url";
import "../style.css";
import "../bkb.css";
import "./home.css";
import "./side.css";
import "./lieferanten.css";
import "./programme.css";
import { applyIcons } from "../icons";
import { renderHotfix, renderNews } from "./news";
import { renderHomeRoadmap } from "./roadmap";
import { reachable } from "../account";
import { renderRecent } from "./recentFiles";
import { renderProgramAccount } from "./programAccount";
import { mountLastUpdate } from "./lastUpdate";
import { mountMeetPanel } from "./meetPanel";
import { renderRoadSide } from "./roadSide";
import { AUTOSAVE_KEY } from "../struktur/model";
import { enterCode } from "../live/code";
import { liveOn } from "../live/config";
import "../mobile/shell";
import { fetchAreas, thrifty } from "../nextArea";
import { whenIdle } from "../idle";
import { countVisit } from "../live/visits";
import heft from "./uebungen.json";
import { CLIPS, clipButton, openFromHash } from "../videos/videos";

applyIcons(document);

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 11) return "Guten Morgen – herzlich willkommen!";
  if (hour >= 11 && hour < 18) return "Guten Tag – herzlich willkommen!";
  return "Guten Abend – herzlich willkommen!";
}

const codeBtn = document.getElementById("cta-code");
if (codeBtn) { codeBtn.hidden = !liveOn(); codeBtn.addEventListener("click", () => enterCode()); }

const g = document.getElementById("hero-greet");
if (g) g.textContent = greeting(new Date().getHours());

const meetHost = document.getElementById("home-meet");
if (meetHost) mountMeetPanel(meetHost);

document.body.classList.toggle("im-programm", !!window.bkbDesktop); // Hinweise auf den Download nur im Browser (programme.css)
const accountHost = document.getElementById("home-konto");
if (accountHost) renderProgramAccount(accountHost);
const recentHost = document.getElementById("recent");
if (recentHost) renderRecent(recentHost);
const updateHost = document.getElementById("home-update");
if (updateHost) mountLastUpdate(updateHost);

document.getElementById("learn-clips")?.append(...CLIPS.map(clipButton));
openFromHash();

// Übungsheft: Angaben und Stand kommen aus dem letzten „npm run uebungen“ (Stand in der Adresse, damit keine alte Fassung aus dem Zwischenspeicher kommt)
for (const id of ["heft-laden", "heft-bild"]) { const a = document.getElementById(id) as HTMLAnchorElement | null; if (a) a.href = `./uebungen/bkbcadx-uebungsheft.pdf?stand=${heft.stand}`; }
const heftInfo = document.getElementById("heft-info");
if (heftInfo) heftInfo.textContent = `PDF, ${heft.aufgaben} Aufgaben, ${heft.seiten} Seiten, ${String(heft.mb).replace(".", ",")} MB. Stand ${heft.stand.split("-").reverse().join(".")}`;

const newsHost = document.getElementById("news-list");
if (newsHost) renderNews(newsHost);
const roadHost = document.getElementById("home-roadmap"), roadSide = document.getElementById("home-road-side");
const roads = () => { if (roadHost) renderHomeRoadmap(roadHost); if (roadSide) renderRoadSide(roadSide); };
roads();
window.addEventListener("storage", (e) => { if (e.key === AUTOSAVE_KEY || e.key === null) roads(); }); // Mindmap in einem anderen Tab geändert
// Wer macht was: nur mit „Mein Betrieb“, sonst bleibt der Bereich weg
const teamHost = document.getElementById("home-team");
if (teamHost && reachable()) void import("../team/fenster").then((m) => m.homeBoard(teamHost)).catch(() => { /* kein Konto oder gerade nicht erreichbar */ });
const hotfixHost = document.getElementById("hotfix");
if (hotfixHost) renderHotfix(hotfixHost);

/** Zahlen in „Auf einen Blick“ hochzählen lassen (Endwert steht schon im HTML) */
function countUp(root: HTMLElement): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of root.querySelectorAll<HTMLElement>("[data-count]")) {
    const end = Number(el.dataset.count), suf = el.dataset.suffix ?? "", t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 1200); el.textContent = `${Math.round(end * (1 - (1 - k) ** 3))}${suf}`; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}
// Abschnitte unter den Karten sanft einblenden, sobald sie ins Bild kommen
{
  const els = [...document.querySelectorAll<HTMLElement>(".reveal")];
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add("in"); countUp(e.target as HTMLElement); io.unobserve(e.target); } }, { rootMargin: "0px 0px -8% 0px" });
    els.forEach((el) => io.observe(el));
  } else els.forEach((el) => el.classList.add("in"));
}

// CAD-Kern (größte Datei der Anwendung) im Leerlauf schon in den Browser-Zwischenspeicher holen,
// damit „3D-CAD“ danach schneller startet. Nicht bei aktivem Datensparmodus und nicht bei langsamem Netz.
{
  // erst die Programmteile der Bereiche (klein), dann der Kern
  if (!thrifty()) whenIdle(() => void fetchAreas().then(() => {
    const l = document.createElement("link");
    l.rel = "prefetch"; l.href = cadWasmUrl; l.as = "fetch";
    document.head.append(l);
  }));
}

countVisit("start");
