// Eigenständige Datei „…-3D-Ansicht.html“: alles in einer Datei, öffnet sich ohne Internet.
import styleCss from "../style.css?inline";
import bkbCss from "../bkb.css?inline";
import planCss from "../plan/plan.css?inline";
import ansichtCss from "./ansicht.css?inline";
import { startViewer, viewerMessage } from "./start";

const st = document.createElement("style");
st.textContent = styleCss + bkbCss + planCss + ansichtCss;
document.head.append(st);
document.body.classList.add("bkb", "ansicht-app");
const data = document.getElementById("ansicht-data")?.textContent;
if (data) void startViewer(data);
else viewerMessage("3D-Ansicht", "In dieser Datei ist kein Plan enthalten.");
