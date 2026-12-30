/** Bauzeichnungen als PDF (Grundrisse und Ansichten im Maßstab, 3D-Bild, Räume, Mengen) und Dateien für andere Programme */
import { loadBrand } from "../branding";
import { drawBrandInBox } from "../brandPdf";
import { jsPDF, loadPdf } from "../pdf";
import { toDxf, toIfc } from "./cadfiles";
import { button, closeWin, download, el, openWin, select, toast } from "./dom";
import { level } from "./geo";
import { ROOM_USE, elevation, fileName, storeyOf } from "./model";
import type { Plan2 } from "./plan2d";
import { areas, facing, orderQty, quantities, roomLoad } from "./quant";
import { cuts, drawReport, drawSection, drawSite, secSize, siteBox, siteFacts } from "./sheets";
import { S } from "./store";
import type { View3 } from "./view3d";
import { Viewport } from "../viewport";

type Opt = "bild" | "plan" | "ansicht" | "raum" | "menge" | "last" | "schnitt" | "lage" | "bericht";
const OPTS: [Opt, string, string][] = [["bild", "Deckblatt mit 3D-Bild", "Haus, Garten und die wichtigsten Zahlen"], ["plan", "Grundrisse", "je Geschoss eine Seite im Maßstab"], ["ansicht", "Ansichten", "alle vier Seiten im Maßstab"], ["schnitt", "Schnitte", "zweimal durchs Haus, mit Höhen"], ["lage", "Lageplan", "Grundstück mit Maßen und Abstandsflächen"], ["raum", "Raumliste", "Flächen, Wohnfläche, Volumen"], ["last", "Kühllast und Heizlast", "überschlägig je Raum"], ["menge", "Mengen", "Steine, Ziegel, Putz, Böden mit Verschnitt"], ["bericht", "Prüfbericht", "Bauordnung, Abstand, Statik, Energie, Kollisionen"]];
const pick = { on: new Set<Opt>(["bild", "plan", "ansicht", "raum", "menge"]), format: "a3" as "a4" | "a3" | "a2", scale: 0 };
const SCALES = [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];
const num = (v: number, d = 2) => v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });

export function openPdf(plan: Plan2, v3: View3, only?: Opt): void {
  if (only) pick.on = new Set([only]);
  if (!S.h.walls.length && !S.h.zones.length) { toast("Es gibt noch nichts zu drucken. Zieh zuerst einen Raum auf.", true); return; }
  const go = button("PDF erstellen", () => { void make(plan, v3, go); }, { cls: "primary", icon: "report" });
  openWin("gb-pdf-win", "PDF-Pläne", [
    el("div", {}, ...OPTS.map(([k, t, s]) => { const i = el("input", { type: "checkbox" }); i.checked = pick.on.has(k); i.addEventListener("change", () => { if (i.checked) pick.on.add(k); else pick.on.delete(k); go.disabled = !pick.on.size; }); return el("label", { class: "gb-check" }, i, el("span", {}, el("b", { text: t }), el("small", { text: s }))); })),
    el("div", { class: "gb-fields" },
      el("label", { class: "gb-num" }, el("span", { text: "Blatt (quer)" }), select([["a4", "A4"], ["a3", "A3"], ["a2", "A2"]], pick.format, (v) => { pick.format = v as typeof pick.format; }, "Blattgröße")),
      el("label", { class: "gb-num" }, el("span", { text: "Maßstab" }), select([["0", "passend zum Blatt"], ...SCALES.filter((s) => s >= 50 && s <= 500).map((s): [string, string] => [String(s), `1:${s}`])], String(pick.scale), (v) => { pick.scale = +v; }, "Maßstab"))),
    el("p", { class: "help", text: "Beim Drucken „Tatsächliche Größe“ wählen, dann stimmt der Maßstab. Für einen Bauantrag muss eine bauvorlageberechtigte Person die Pläne prüfen und unterschreiben." }), go,
  ], { cls: "gb-win-small" });
}

const MM = 25.4 / 96; // Bildpunkte der Zeichnung auf dem Papier
async function make(plan: Plan2, v3: View3, go: HTMLButtonElement): Promise<void> {
  go.disabled = true; const text = go.querySelector("span")!, old = text.textContent; text.textContent = "Wird erstellt …"; const before = { view: S.view, mode: S.mode, hour: S.hour, month: S.month };
  try {
    await loadPdf(); await new Promise((r) => setTimeout(r, 30));
    const h = S.h, doc = new jsPDF({ orientation: "landscape", unit: "mm", format: pick.format, compress: true }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10, foot = 16, brand = loadBrand(), title = h.meta.name || "Gebäude", stamp = (h.meta.date || "").split("-").reverse().join("."); let page = 0;
    /** neue Seite mit Rahmen und Schriftfeld; gibt die Zeichenfläche zurück */
    const sheet = (name: string, scale = "") => {
      if (page++) doc.addPage(pick.format, "landscape"); doc.setDrawColor(40); doc.setLineWidth(0.35); doc.rect(M, M, W - 2 * M, H - 2 * M); doc.line(M, H - M - foot, W - M, H - M - foot);
      const y = H - M - foot; doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(doc.splitTextToSize(title, W * 0.32)[0] as string, M + 4, y + 6.5); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90); doc.text(doc.splitTextToSize([h.meta.address, h.meta.client && `Bauherr: ${h.meta.client}`].filter(Boolean).join(" · ") || " ", W * 0.32)[0] as string, M + 4, y + 11.5);
      const x = M + W * 0.35; doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(name, x, y + 6.5); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90); doc.text([scale && `Maßstab ${scale}`, scale && "Maße in m, unter 1 m in cm", stamp, h.meta.author && `gezeichnet: ${h.meta.author}`].filter(Boolean).join(" · "), x, y + 11.5);
      drawBrandInBox(doc, { x: W - M - 58, y: y + 2, w: 42, h: foot - 4 }, brand); doc.setFontSize(8); doc.setTextColor(90); doc.text(`Blatt ${page}`, W - M - 3, y + 11.5, { align: "right" });
      return { x: M + 3, y: M + 3, w: W - 2 * M - 6, h: H - 2 * M - foot - 6 };
    };
    const area = { w: W - 2 * M - 6, h: H - 2 * M - foot - 6 }, fitScale = (w: number, hh: number) => (pick.scale && w / pick.scale <= area.w && hh / pick.scale <= area.h ? pick.scale : SCALES.find((s) => w / s <= area.w && hh / s <= area.h) ?? 2000);
    const jpg = (c: HTMLCanvasElement) => c.toDataURL("image/jpeg", 0.9), dpi = pick.format === "a2" ? 170 : 210; let smaller = false;
    S.mode = "haus"; S.hour = 11; S.month = 6; const state = () => ({ active: S.active, mode: "haus" as const, sel: new Set<string>(), bad: new Set<string>(), lines: false, month: 6, hour: 11 });
    const three = pick.on.has("bild") || pick.on.has("ansicht") || pick.on.has("schnitt"); if (three) v3.update(h, state());

    /** kurz Luft holen, damit die Seite bedienbar bleibt und der Stand zu sehen ist */
    const step = async (t: string) => { const l = go.querySelector("span"); if (l) l.textContent = t; await new Promise((r) => setTimeout(r, 20)); };
    if (pick.on.has("bild")) {
      await step("3D-Bild …");
      const a = sheet("Übersicht"), A = areas(h), ph = a.h * 0.8, c = v3.picture(Math.round(a.w * 6), Math.round(ph * 6)); doc.addImage(jpg(c), "JPEG", a.x, a.y, a.w, ph);
      const f: [string, string][] = [["Wohnfläche", `${num(A.living)} m²`], ["Grundfläche innen", `${num(A.net)} m²`], ["Bruttogrundfläche", `${num(A.gross)} m²`], ["Umbauter Raum", `${num(A.volume, 0)} m³`], ["Überbaute Fläche", `${num(A.plot)} m²`], ["Geschosse", String(h.storeys.length)]], w = a.w / f.length;
      f.forEach(([t, v], i) => { const x = a.x + w * i + 2, y = a.y + ph + a.h * 0.09; doc.setFontSize(8.5); doc.setTextColor(100); doc.setFont("helvetica", "normal"); doc.text(t, x, y); doc.setFontSize(13); doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.text(v, x, y + 6.5); }); doc.setFont("helvetica", "normal");
    }
    if (pick.on.has("plan")) for (const s of h.storeys) {
      const b = plan.box(h, s.id); if (!b) continue; await step(`Grundriss ${s.name} …`); const garden = s.id === h.ground ? h.zones.filter((z) => z.storey === s.id).flatMap((z) => z.pts) : [], wide = garden.reduce((q, p) => ({ x0: Math.min(q.x0, p.x), x1: Math.max(q.x1, p.x), y0: Math.min(q.y0, p.y), y1: Math.max(q.y1, p.y) }), { ...b });
      // Maßketten brauchen rundum Platz; der Garten kommt nur mit aufs Blatt, wenn er den Maßstab nicht verkleinert
      const room = 2600, need = (q: typeof b) => fitScale(q.x1 - q.x0 + room * 2, q.y1 - q.y0 + room * 2), sc = need(b), all = need(wide) === sc ? wide : b; if (pick.scale && sc !== pick.scale) smaller = true;
      const a = sheet(`Grundriss ${s.name}`, `1:${sc}`), vp = new Viewport(); vp.minScale = 1e-4; vp.maxScale = 10; vp.setSize(a.w / MM, a.h / MM); vp.scale = 1 / sc / MM; vp.center = { x: (all.x0 + all.x1) / 2, y: (all.y0 + all.y1) / 2 };
      const k = dpi / 96, c = document.createElement("canvas"); c.width = Math.round(vp.width * k); c.height = Math.round(vp.height * k);
      plan.draw(c.getContext("2d")!, h, { storey: s.id, sel: new Set(), room: null, hover: null, bad: new Set(), opts: { ...S.opts, grid: false, below: false, dims: true, stamps: true, items: true, floor: true }, images: new Map(), ghost: null, paper: true }, vp, k);
      doc.addImage(jpg(c), "JPEG", a.x, a.y, a.w, a.h); north(doc, a.x + a.w - 12, a.y + 13, h.north); bar(doc, a.x + 4, a.y + a.h - 5, sc);
    }
    if (pick.on.has("ansicht") && (h.walls.length || h.roofs.length)) {
      const B = v3.size(), sc = fitScale(Math.max(B.w, B.d) * 2 + 3000, B.h * 2 + 4500), a = sheet("Ansichten", `1:${sc}`), cw = a.w / 2, ch = a.h / 2;
      for (const [i, d] of (["s", "o", "n", "w"] as const).entries()) {
        await step(`Ansicht ${i + 1} von 4 …`);
        const x = a.x + (i % 2) * cw, y = a.y + Math.floor(i / 2) * ch, nrm = { s: [0, -1], n: [0, 1], o: [1, 0], w: [-1, 0] }[d]; doc.addImage(jpg(v3.facade(d, Math.round((cw - 2) * (dpi / 25.4)), Math.round((ch - 9) * (dpi / 25.4)), (sc * 25.4) / dpi)), "JPEG", x + 1, y + 1, cw - 2, ch - 9);
        doc.setFontSize(10); doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.text(`Ansicht ${{ N: "Nord", NO: "Nordost", O: "Ost", SO: "Südost", S: "Süd", SW: "Südwest", W: "West", NW: "Nordwest", H: "" }[facing(h, nrm[0], nrm[1])]}`, x + cw / 2, y + ch - 3, { align: "center" }); doc.setFont("helvetica", "normal");
      } bar(doc, a.x + 4, a.y + a.h - 5, sc);
    }
    if (pick.on.has("schnitt")) for (const [i, c] of cuts(h).entries()) {
      const name = `Schnitt ${"AB"[i]}-${"AB"[i]}`; await step(`${name} …`); const q = secSize(c), sc = fitScale(q.w, q.h), a = sheet(name, `1:${sc}`); if (pick.scale && sc !== pick.scale) smaller = true;
      drawSection(doc, c, a, sc, (w, hh, u, z) => jpg(v3.facade(c.dir, Math.round((w * dpi) / 25.4), Math.round((hh * dpi) / 25.4), (sc * 25.4) / dpi, { at: c.at, u, z }))); bar(doc, a.x + 4, a.y + a.h - 5, sc);
    }
    const sb = pick.on.has("lage") ? siteBox(h) : null; if (sb) {
      await step("Lageplan …"); const sc = [100, 200, 250, 500, 1000, 2000].find((s) => (sb.x1 - sb.x0 + 60 * s * 0.4) / s <= area.w && (sb.y1 - sb.y0 + 60 * s * 0.4) / s <= area.h - 10) ?? 5000, a = sheet("Lageplan", `1:${sc}`), vp = new Viewport(); vp.minScale = 1e-5; vp.maxScale = 10; vp.setSize(a.w / MM, (a.h - 8) / MM); vp.scale = 1 / sc / MM; vp.center = { x: (sb.x0 + sb.x1) / 2, y: (sb.y0 + sb.y1) / 2 };
      const k = dpi / 96, c = document.createElement("canvas"); c.width = Math.round(vp.width * k); c.height = Math.round(vp.height * k); const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.scale(k, k); drawSite(g, h, (p) => vp.toScreen(p)); doc.addImage(jpg(c), "JPEG", a.x, a.y, a.w, a.h - 8); north(doc, a.x + a.w - 12, a.y + 13, h.north); bar(doc, a.x + 4, a.y + a.h - 12, sc);
      doc.setFontSize(8); doc.setTextColor(40); doc.text(siteFacts(h).join("  ·  "), a.x + 2, a.y + a.h - 4); doc.setTextColor(110); doc.setFontSize(7); doc.text("Kein amtlicher Lageplan. Für den Bauantrag erstellt ihn meist ein Vermessungsbüro.", a.x + 2, a.y + a.h - 0.5);
    }
    /** Tabelle, läuft über mehrere Blätter */
    const table = (name: string, head: string[], widths: number[], rows: (string[] | string)[], note = "") => {
      let a = sheet(name), y = a.y + 6; const total = widths.reduce((p, q) => p + q, 0), xs = widths.map((_, i) => a.x + 3 + ((a.w - 6) * widths.slice(0, i).reduce((p, q) => p + q, 0)) / total), right = (i: number) => a.x + 3 + ((a.w - 6) * widths.slice(0, i + 1).reduce((p, q) => p + q, 0)) / total - 3, isNum = (i: number) => rows.some((q) => Array.isArray(q) && /^[\d.,]+$/.test(q[i] ?? ""));
      const N = head.map((_, i) => isNum(i)), put = (c: string, i: number, bold = false) => { doc.setFont("helvetica", bold ? "bold" : "normal"); const max = ((a.w - 6) * widths[i]) / total - 4, t = doc.splitTextToSize(c || " ", max)[0] as string; if (N[i]) doc.text(t, right(i), y, { align: "right" }); else doc.text(t, xs[i], y); };
      const top = () => { doc.setFontSize(9); doc.setTextColor(90); head.forEach((t, i) => put(t, i, true)); doc.setDrawColor(150); doc.setLineWidth(0.2); doc.line(a.x + 3, y + 1.8, a.x + a.w - 3, y + 1.8); y += 6.5; }; top();
      for (const q of rows) { if (y > a.y + a.h - (typeof q === "string" ? 18 : 8)) { a = sheet(name); y = a.y + 6; top(); } doc.setTextColor(25); if (typeof q === "string") { y += 2; doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(q, a.x + 3, y); y += 5.5; doc.setFontSize(9); continue; } q.forEach((c, i) => put(c, i)); y += 5.2; }
      if (note) { doc.setFontSize(8); doc.setTextColor(100); doc.setFont("helvetica", "normal"); const T = doc.splitTextToSize(note, a.w - 8) as string[]; if (y + T.length * 4 > a.y + a.h - 2) { a = sheet(name); y = a.y + 4; } doc.text(T, a.x + 3, y + 3); }
    };
    await step("Listen …");
    if (pick.on.has("raum")) { const A = areas(h); table("Raumliste", ["Raum", "Nutzung", "Fläche m²", "Wohnfläche m²", "Höhe m", "Volumen m³"], [4, 3, 2, 2, 2, 2], [...h.storeys.flatMap((s) => { const R = A.rooms.filter((q) => q.storey === s.id); return R.length ? [`${s.name} (${elevation(h, s.id) >= 0 ? "+" : ""}${num(elevation(h, s.id) / 1000)} m)`, ...R.map((q) => [q.name, q.use ? ROOM_USE[q.use] : "", num(q.area), num(q.living), num(q.height / 1000), num(q.volume)])] : []; }), "Zusammen", ["", "", num(A.net), num(A.living), "", num(A.rooms.reduce((p, q) => p + q.volume, 0))]], "Wohnfläche überschlägig nach Wohnflächenverordnung: unter Schrägen zählt ab 2 m Höhe ganz, zwischen 1 und 2 m zur Hälfte, Terrassen zu einem Viertel."); }
    if (pick.on.has("last")) table("Kühllast und Heizlast", ["Raum", "Geschoss", "Fläche m²", "Kühllast W", "Heizlast W", "Personen", "Geräte W"], [4, 3, 2, 2, 2, 2, 2], h.storeys.flatMap((s) => level(h, s.id).rooms.filter((q) => q.info?.use !== "terrasse").map((q) => { const l = roomLoad(h, s.id, q); return [q.name, storeyOf(h, s.id).name, num(q.area), num(l.result.total, 0), num(l.heat, 0), num(l.persons, 0), num(l.devicesW, 0)]; })), "Überschlag zur Orientierung aus Raumgröße, Wandaufbau, Fenstern und Himmelsrichtung. Kein Nachweis nach VDI 2078 oder DIN EN 12831.");
    if (pick.on.has("menge")) { const Q = quantities(h), G = [...new Set(Q.map((q) => q.group))]; table("Mengen", ["Position", "Menge", "Verschnitt %", "Bestellmenge", "Einheit", "Hinweis"], [5, 2, 1.6, 2, 1.4, 4], G.flatMap((g) => [g, ...Q.filter((q) => q.group === g).map((q) => [q.name, num(q.qty, q.unit === "Stück" ? 0 : 2), num((q.waste ?? 0) * 100, 0), num(orderQty(q), q.unit === "Stück" ? 0 : 2), q.unit, q.note ?? ""])]), "Aus dem gezeichneten Gebäude gerechnet. Vor der Bestellung die Maße auf der Baustelle prüfen."); }
    if (pick.on.has("bericht")) { await step("Prüfbericht …"); const { reportParts } = await import("./checkWin"); drawReport(doc, reportParts(), (n) => sheet(n)); }
    doc.setProperties({ title }); download(fileName(h, "pdf"), doc.output("blob")); closeWin("gb-pdf-win"); toast(smaller ? `PDF mit ${page} Seiten gespeichert. Ein Plan passte im gewählten Maßstab nicht aufs Blatt und ist kleiner.` : `PDF mit ${page} ${page === 1 ? "Seite" : "Seiten"} gespeichert.`);
  } catch (e) { toast(e instanceof Error && /PDF-Teil/.test(e.message) ? e.message : "Die PDF konnte nicht erstellt werden. Bitte versuche es noch einmal.", true); console.warn(e); go.disabled = false; text.textContent = old; }
  finally { Object.assign(S, before); S.tell("ansicht"); }
}
function north(doc: jsPDF, x: number, y: number, deg: number): void {
  const a = (deg * Math.PI) / 180, p = (u: number, v: number): [number, number] => [x + u * Math.cos(a) + v * Math.sin(a), y + u * Math.sin(a) - v * Math.cos(a)]; doc.setFillColor(255, 255, 255); doc.setDrawColor(40); doc.setLineWidth(0.25); doc.circle(x, y, 7, "FD"); doc.setFillColor(30, 30, 30);
  const [t, l, m, r] = [p(0, 5.6), p(-2.2, -4), p(0, -2.4), p(2.2, -4)]; doc.triangle(...t, ...l, ...m, "F"); doc.setFillColor(255, 255, 255); doc.triangle(...t, ...m, ...r, "FD"); const n = p(0, 9.2); doc.setFontSize(8); doc.setTextColor(20); doc.text("N", n[0], n[1] + 1, { align: "center" });
}
/** Maßbalken: zeigt auch bei verkleinertem Druck die richtige Länge */
function bar(doc: jsPDF, x: number, y: number, sc: number): void {
  const m = [1, 2, 5, 10, 20, 50].find((v) => (v * 1000) / sc >= 20) ?? 50, w = (m * 1000) / sc; doc.setDrawColor(40); doc.setLineWidth(0.2); for (let i = 0; i < 4; i++) { if (i % 2) doc.setFillColor(255, 255, 255); else doc.setFillColor(40, 40, 40); doc.rect(x + (w * i) / 4, y, w / 4, 1.4, "FD"); }
  doc.setFontSize(7); doc.setTextColor(60); doc.text("0", x, y - 0.8); doc.text(`${m} m`, x + w, y - 0.8, { align: "center" });
}

export function openIfc(): void {
  if (!S.h.walls.length && !S.h.items.length) { toast("Es gibt noch nichts zu speichern.", true); return; }
  const save = (ext: "ifc" | "dxf") => { try { download(fileName(S.h, ext), new Blob([ext === "ifc" ? toIfc(S.h) : toDxf(S.h)], { type: ext === "ifc" ? "application/x-step" : "application/dxf" })); closeWin("gb-ifc-win"); toast(`${ext.toUpperCase()}-Datei gespeichert.`); } catch (e) { console.warn(e); toast("Die Datei konnte nicht erstellt werden.", true); } };
  const row = (t: string, s: string, ext: "ifc" | "dxf") => { const b = button("", () => save(ext), { icon: ext === "ifc" ? "gb-house" : "gb-wall" }); b.append(el("span", {}, el("b", { text: t }), el("small", { text: s }))); return b; };
  openWin("gb-ifc-win", "Für andere Programme", [el("div", { class: "gb-list" }, row("IFC4 (3D-Gebäudemodell)", "Für Architektur, Statik und Haustechnik: Geschosse, Wände mit Aufbau, Öffnungen, Räume, Dach", "ifc"), row("DXF (Grundriss)", "Linien für 2D-CAD: ein Satz Ebenen je Geschoss, Einheit Millimeter", "dxf")), el("p", { class: "help", text: "Möbel und Geräte gehen in IFC als einfache Quader mit, eigene Bauteile mit ihrer echten Form. Leitungen gibst du im Leitungsplan aus." })], { cls: "gb-win-small" });
}
