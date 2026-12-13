/** Betreiber-Seite: Wasserzeichen einrichten, Vorschau, Speichern ins Projekt. */
import "./style.css";
import { exportDrawing } from "./exporter";
import { emptyProject, makeContour, makeHole } from "./model";
import { buildSheet } from "./sheet";
import { sheetToSvg } from "./sheetSvg";
import { todayIso } from "./sheetDialog";
import { POSITIONS, WatermarkError, detectImageFormat, prepareWatermark, validateConfig, watermarkSvg, type Watermark, type WatermarkConfig } from "./watermark";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const msg = $("admin-msg");
const say = (text: string, ok = true) => {
  msg.textContent = text;
  msg.className = ok ? "export-ok" : "field-error";
};

// Beispielteil für die Vorschau
const demo = emptyProject();
demo.meta = { title: "Beispielteil", material: "Beispielwerkstoff", thickness: 5, author: "", generalTolerance: "" };
const c = makeContour([{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 70 }, { x: 0, y: 70 }], true);
c.edgeStatus = c.edgeStatus.map(() => "confirmed");
const h = makeHole({ x: 30, y: 35 }, 12);
h.diameterStatus = h.positionStatus = "confirmed";
demo.shapes.push(c, h);

let imageBytes: Uint8Array | null = null;
let current: Watermark | null = null;

for (const p of POSITIONS) $<HTMLSelectElement>("wm-pos").append(new Option(p.label, p.id));

function readForm(): WatermarkConfig {
  const type = (document.querySelector('input[name="type"]:checked') as HTMLInputElement | null)?.value ?? "text";
  const fmt = imageBytes ? detectImageFormat(imageBytes) : null;
  return validateConfig({
    version: 1,
    type,
    image: type === "image" ? (fmt === "JPEG" ? "logo.jpg" : "logo.png") : undefined,
    text: type === "text" ? $<HTMLInputElement>("wm-text").value : undefined,
    position: $<HTMLSelectElement>("wm-pos").value,
    widthMm: Number($<HTMLInputElement>("wm-width").value),
    opacity: Number($<HTMLInputElement>("wm-opacity").value) / 100,
  });
}

async function update() {
  const type = (document.querySelector('input[name="type"]:checked') as HTMLInputElement | null)?.value;
  $("f-image").hidden = type !== "image";
  $("f-text").hidden = type !== "text";
  $("wm-width-out").textContent = $<HTMLInputElement>("wm-width").value;
  $("wm-opacity-out").textContent = $<HTMLInputElement>("wm-opacity").value;
  try {
    const cfg = readForm();
    if (cfg.type === "image" && !imageBytes) throw new WatermarkError("Bitte ein Logo auswählen.");
    current = await prepareWatermark(cfg, imageBytes ?? undefined);
    const sheet = buildSheet(demo, todayIso());
    $("wm-preview").innerHTML = sheetToSvg(sheet, watermarkSvg(sheet.width, sheet.height, current)).replace(/^<\?xml[^>]*>\s*/, "");
    say("");
  } catch (e) {
    current = null;
    say(e instanceof Error ? e.message : String(e), false);
  }
}

// Aktuelle Einstellungen laden
async function init() {
  try {
    const res = await fetch("/wasserzeichen/config.json", { cache: "no-cache" });
    const cfg = validateConfig(await res.json());
    (document.querySelector(`input[name="type"][value="${cfg.type}"]`) as HTMLInputElement).checked = true;
    $<HTMLInputElement>("wm-text").value = cfg.text ?? "";
    $<HTMLSelectElement>("wm-pos").value = cfg.position;
    $<HTMLInputElement>("wm-width").value = String(cfg.widthMm);
    $<HTMLInputElement>("wm-opacity").value = String(Math.round(cfg.opacity * 100));
    if (cfg.type === "image") {
      const r = await fetch(`/wasserzeichen/${cfg.image}`, { cache: "no-cache" });
      if (r.ok) imageBytes = new Uint8Array(await r.arrayBuffer());
      $("wm-file-info").textContent = `Aktuell: ${cfg.image}`;
    }
  } catch {
    (document.querySelector('input[name="type"][value="text"]') as HTMLInputElement).checked = true;
    $<HTMLInputElement>("wm-width").value = "90";
    $<HTMLInputElement>("wm-opacity").value = "25";
    say("Bisher ist kein gültiges Wasserzeichen eingerichtet.", false);
  }
  await update();
}

$("wm-form").addEventListener("input", (e) => {
  if ((e.target as HTMLElement).id !== "wm-file") update();
});
$<HTMLInputElement>("wm-file").addEventListener("change", async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) return say("Das Bild ist größer als 2 MB. Bitte verkleinern.", false);
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (!detectImageFormat(bytes)) return say("Bitte ein PNG- oder JPEG-Bild wählen (SVG wird für das PDF nicht unterstützt).", false);
  imageBytes = bytes;
  $("wm-file-info").textContent = `${f.name} (${Math.round(f.size / 1024)} KB)`;
  update();
});

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

$("btn-save").addEventListener("click", async () => {
  if (!current) return say("Bitte zuerst die Fehler oben beheben.", false);
  try {
    const res = await fetch("/__betreiber/speichern", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: current.config, imageBase64: current.config.type === "image" && imageBytes ? b64(imageBytes) : undefined }),
    });
    const j = await res.json().catch(() => ({ message: "Unbekannte Antwort." }));
    say(j.message, res.ok);
  } catch {
    say("Speichern nicht möglich. Läuft „npm run dev“? Alternativ config.json herunterladen und selbst ablegen.", false);
  }
});

$("btn-download").addEventListener("click", () => {
  if (!current) return say("Bitte zuerst die Fehler oben beheben.", false);
  const blob = new Blob([JSON.stringify(current.config, null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "config.json";
  a.click();
  say(`config.json heruntergeladen. Lege sie${current.config.type === "image" ? ` zusammen mit dem Logo als „${current.config.image}“` : ""} in public/wasserzeichen/ ab.`);
});

$("btn-testpdf").addEventListener("click", () => {
  try {
    const r = exportDrawing(demo, current, "pdf", todayIso());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(r.blob);
    a.download = "wasserzeichen-test.pdf";
    a.click();
    say("Test-PDF erstellt, Wasserzeichen in der Datei geprüft.");
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), false);
  }
});

init();
