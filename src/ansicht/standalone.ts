// Eigenständige Datei „…-3D-Ansicht.html“: alles in einer Datei, öffnet sich ohne Internet.
import styleCss from "../style.css?inline";
import bkbCss from "../bkb.css?inline";
import planCss from "../plan/plan.css?inline";
import ansichtCss from "./ansicht.css?inline";
import mobileCss from "../mobile/mobile.css?inline";
import { startViewer, viewerMessage } from "./start";
import "../mobile/shell";

// Handy/Tablet: Touch-Ansicht wie auf der Seite (html.m) – muss vor dem Laden der Bedienung feststehen
try { if (matchMedia("(max-width: 900px), (pointer: coarse) and (max-width: 1400px)").matches) document.documentElement.classList.add("m"); } catch { /* egal */ }
if (document.documentElement.classList.contains("m")) {
  let vp = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!vp) { vp = document.createElement("meta"); vp.name = "viewport"; document.head.append(vp); }
  vp.content = "width=device-width, initial-scale=1, viewport-fit=cover";
}

const st = document.createElement("style");
st.textContent = styleCss + bkbCss + planCss + ansichtCss + mobileCss;
document.head.append(st);
document.body.classList.add("bkb", "ansicht-app");
const data = document.getElementById("ansicht-data")?.textContent;
if (data) void startViewer(data);
else viewerMessage("3D-Ansicht", "In dieser Datei ist kein Plan enthalten.");
