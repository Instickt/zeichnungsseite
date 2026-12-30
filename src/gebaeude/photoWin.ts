/** Fenster „Foto“: rechnet ein Bild wie ein Foto; es ist sofort da, wird von selbst klarer und lässt sich jederzeit speichern */
import { button, closeWin, download, el, isM, openWin, select, toast } from "./dom";
import { Photo, type PhotoLight } from "./photo";
import { level } from "./geo";
import { S } from "./store";
import type { View3 } from "./view3d";

export const PHOTO_WIN = "gb-photo-win";
const LIGHT: [PhotoLight, string][] = [["tag", "Tag"], ["abend", "Abendsonne"], ["nacht", "Blaue Stunde"]];
let light: PhotoLight = "tag", tall = false;

export function openPhoto(v3: View3, name: string, start: "jetzt" | "aussen", restore: () => void): void {
  closeWin(PHOTO_WIN); // ein offenes Foto zuerst anhalten, sonst rechnen zwei zugleich
  const h = S.h, all = h.storeys.length <= 4 ? h.storeys : h.storeys.filter((s) => s.id === S.active), where: [string, string][] = [["jetzt", "So wie gerade"], ["aussen", "Von außen"]];
  for (const s of all) for (const r of level(h, s.id).rooms) if (r.area > 3) where.push([`${s.id}|${r.key}`, all.length > 1 ? `${r.name} (${s.name})` : r.name]);
  let from: string = start; const ph = new Photo(v3, restore), bar = el("i"), state = el("span", { role: "status" }), pic = el("div", { class: "gb-photo-pic" }, ph.canvas, el("div", { class: "gb-photo-bar" }, bar));
  ph.canvas.setAttribute("role", "img"); ph.canvas.setAttribute("aria-label", "Foto vom Gebäude"); let said = "";
  ph.onProgress = (k) => { bar.style.width = `${Math.round(k * 100)}%`; pic.classList.toggle("is-done", k >= 1); const t = k >= 1 ? "Fertig." : "Wird von selbst noch klarer. Speichern geht jederzeit."; if (t !== said) state.textContent = said = t; };
  const run = () => {
    ph.stop(); pic.classList.remove("is-done"); bar.style.width = "0"; state.textContent = said = "Das Licht wird gerechnet …"; const m = isM(), [w, hh] = tall ? (m ? [864, 1080] : [1200, 1500]) : m ? [1280, 720] : [1920, 1080], [st, key] = from.includes("|") ? from.split("|") : [S.active, from];
    ph.canvas.width = w; ph.canvas.height = hh; pic.classList.toggle("is-tall", tall);
    try { ph.start(S.h, { active: st, mode: S.mode, sel: new Set(), bad: new Set(), lines: false, month: S.month, hour: S.hour }, { from: key, light, w, h: hh, fine: !m }); }
    catch (e) { console.error(e); ph.stop(); closeWin(PHOTO_WIN); toast("Dieses Gerät kann das Foto nicht rechnen. Die 3D-Ansicht läuft weiter.", true); }
  };
  const group = <T,>(label: string, list: [T, string][], now: () => T, set: (v: T) => void) => { const b = list.map(([v, t]) => button(t, () => { if (now() === v) return; set(v); b.forEach((x, i) => x.setAttribute("aria-pressed", String(list[i][0] === v))); run(); }, { on: now() === v })); return el("div", { class: "gb-photo-set", role: "group", "aria-label": label }, el("span", { text: label }), el("div", { class: "gb-seg" }, ...b)); };
  const save = button("Bild speichern", () => ph.canvas.toBlob((b) => { if (b) { download(name, b); toast("Foto gespeichert."); } }, "image/jpeg", 0.95), { icon: "save", cls: "primary", id: "gb-photo-save" });
  openWin(PHOTO_WIN, "Foto", [pic, el("div", { class: "gb-photo-tools" }, group("Licht", LIGHT, () => light, (v) => (light = v)), el("label", { class: "gb-photo-set" }, el("span", { text: "Blick" }), select(where, from, (v) => { from = v; run(); }, "Blick")), group<boolean>("Format", [[false, "Quer"], [true, "Hoch"]], () => tall, (v) => (tall = v)), save), el("p", { class: "gb-photo-note" }, state, el("span", { text: " Das Foto zeigt, wie es wirken kann. Farben und Umgebung können in echt abweichen." }))], { cls: "gb-win-photo", close: () => ph.stop() });
  run();
}
