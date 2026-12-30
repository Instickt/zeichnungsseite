/** Fenster zum Öffnen fremder Pläne: IFC wird direkt ein Gebäude, bei DXF wählt man Wände erkennen oder nur unterlegen */
import { icon } from "../icons";
import { button, closeWin, el, openWin, select, toast } from "./dom";
import { de } from "./checks";
import { S } from "./store";
import { newId } from "./model";
import type { ImportReport } from "./importIfc";
import { dxfSvg, fromDxf, readDxf, wallLayers, type DxfPlan } from "./importDxf";

const ID = "gb-import-win", decode = (b: ArrayBuffer): string => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } };
const press = (id: string) => document.getElementById(id)?.click();
const svgUrl = (s: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
async function raster(svg: string, w: number, h: number): Promise<string> { const i = new Image(); i.src = svgUrl(svg); await i.decode(); const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d")!.drawImage(i, 0, 0, w, h); return c.toDataURL("image/png"); }

export async function openForeign(file: File): Promise<void> {
  if (/\.(ifczip|ifcxml)$/i.test(file.name)) { toast("Bitte als einfache IFC-Datei (Endung .ifc) exportieren.", true); return; }
  if (/\.dwg$/i.test(file.name)) { toast("DWG ist ein geschlossenes Format. Speichere den Plan im anderen Programm als DXF, dann klappt es hier.", true); return; }
  openWin(ID, "Plan öffnen", [el("p", { class: "help gb-import-wait", text: `„${file.name}“ wird gelesen …` })]); await new Promise((r) => setTimeout(r, 40));
  try {
    const text = decode(await file.arrayBuffer());
    if (/\.ifc$/i.test(file.name) || /^\s*ISO-10303-21/.test(text)) { const { fromIfc } = await import("./importIfc"); take(fromIfc(text, file.name)); } else dxfWin(readDxf(text), file.name);
  } catch (e) { closeWin(ID); toast(e instanceof Error ? e.message : "Die Datei lässt sich nicht lesen.", true); }
}

function take(r: ImportReport, assets: Record<string, string> = {}): void {
  S.load(r.house, assets, S.h.walls.length > 0 || S.h.items.length > 0); document.dispatchEvent(new Event("gb-new-house"));
  const list = el("ul", { class: "gb-took" }, ...r.got.map((g) => el("li", {}, icon("check", 18), el("b", { text: de(g.n, 0) }), el("span", { text: g.n === 1 ? ONE[g.label] ?? g.label : g.label }))));
  const notes = [...r.notes, "Der Wandaufbau ist nach der Dicke gewählt. Prüfe ihn, bevor du Mengen oder Wärme rechnest."];
  openWin(ID, r.got.length ? "Dein Plan ist da" : "Plan liegt unter der Zeichnung", [
    ...(r.got.length ? [list] : [el("p", { class: "help", text: "Zeichne jetzt die Wände über die Linien." })]),
    ...(r.left.length ? [el("p", { class: "help", text: `Nicht übernommen: ${r.left.map((l) => `${de(l.n, 0)} ${l.label}`).join(", ")}.` })] : []),
    ...(r.got.length ? [el("ul", { class: "gb-notes" }, ...notes.map((n) => el("li", { text: n })))] : []),
    el("div", { class: "gb-row" }, r.got.length ? button("Fertig", () => closeWin(ID), { cls: "primary" }) : button("Wand zeichnen", () => { closeWin(ID); press("gb-wall"); }, { cls: "primary" }), ...(r.got.length ? [button("Gebäude prüfen", () => { closeWin(ID); press("gb-check"); })] : [])),
  ], { cls: "gb-win-import" });
}
const ONE: Record<string, string> = { Geschosse: "Geschoss", Wände: "Wand", Räume: "Raum", Treppen: "Treppe", Stützen: "Stütze" };

function dxfWin(p: DxfPlan, name: string): void {
  const layers = wallLayers(p); let k = p.guess; const img = el("img", { class: "gb-import-pic", alt: "Vorschau vom Plan" }) as HTMLImageElement, size = el("p", { class: "gb-import-size" });
  const show = () => { const s = dxfSvg(p, 1, { x: 0, y: 0 }, () => true, 900, layers); if (!s) return; img.src = svgUrl(s.svg); const w = (s.w * s.k * k) / 1040, h = (s.h * s.k * k) / 1040, f = (v: number) => de(v, v < 100 ? 1 : 0); size.textContent = `Der Plan ist damit ${f(w)} × ${f(h)} m groß.`; size.classList.toggle("bad", Math.max(w, h) < 2 || Math.max(w, h) > 2000); };
  const units = [["1", "Millimeter"], ["10", "Zentimeter"], ["1000", "Meter"], ["25.4", "Zoll"], ["304.8", "Fuß"], ["100", "Dezimeter"]] as [string, string][], unit = el("label", { class: "gb-num" }, el("span", { text: "Gezeichnet in" }), select(units, String(k), (v) => { k = Number(v); show(); }, "Einheit im Plan"));
  const boxes = el("div", { class: "gb-dxf-layers" }, ...p.layers.slice(0, 80).map((l) => { const i = el("input", { type: "checkbox" }) as HTMLInputElement; i.checked = layers.has(l.name); i.addEventListener("change", () => { if (i.checked) layers.add(l.name); else layers.delete(l.name); show(); }); return el("label", {}, i, el("span", { text: l.name }), el("small", { text: de(l.n, 0) })); }));
  const go = async (walls: boolean) => {
    if (walls && !layers.size) { toast("Wähle zuerst, welche Linien Wände sind.", true); return; }
    const r = fromDxf(p, { k, layers, walls }, name); if (walls && !r.house.walls.length) { toast("In diesen Linien sind keine Wände zu erkennen. Wähle andere Linien oder pause den Plan ab.", true); return; }
    const assets: Record<string, string> = {}; for (const f of r.floors) { const s = dxfSvg(p, k, r.shift, f.test); if (!s) continue; const a = newId("a"); assets[a] = await raster(s.svg, s.w, s.h); r.house.underlays.push({ id: newId("u"), storey: f.id, asset: a, x: s.x, y: s.y, k: s.k, w: s.w, h: s.h, op: walls ? 0.3 : 0.6 }); }
    if (walls) r.notes.unshift("Der Originalplan liegt blass darunter. So siehst du sofort, wo noch etwas fehlt."); take(r, assets);
  };
  show(); openWin(ID, "Plan öffnen", [img, size, unit, el("details", { class: "gb-more" }, el("summary", { text: "Welche Linien sind Wände?" }), boxes), el("div", { class: "gb-row" }, button("Wände erkennen", () => void go(true), { cls: "primary" }), button("Nur unterlegen", () => void go(false)))], { cls: "gb-win-import" });
}
