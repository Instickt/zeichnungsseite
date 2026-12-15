/** Wandelt die Blatt-Primitive in ein SVG-Dokument (Einheit mm) um. */
import { SHEET_FONTS } from "./model";
import { LINE_WIDTH, dashOf, type Primitive, type SheetResult } from "./sheet";

export const ARROW_LEN = 3;
export const ARROW_HALF = 0.5;

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function primitiveToSvg(p: Primitive): string {
  const stroke = (kind: keyof typeof LINE_WIDTH) =>
    `stroke="#000" stroke-width="${LINE_WIDTH[kind]}" fill="none"${dashOf(kind).length ? ` stroke-dasharray="${dashOf(kind).join(" ")}"` : ""}`;
  switch (p.t) {
    case "line":
      return `<line x1="${f(p.a.x)}" y1="${f(p.a.y)}" x2="${f(p.b.x)}" y2="${f(p.b.y)}" ${stroke(p.kind)} stroke-linecap="round"/>`;
    case "polyline":
      return `<polyline points="${p.pts.map((q) => `${f(q.x)},${f(q.y)}`).join(" ")}" ${stroke(p.kind)} stroke-linecap="round"/>`;
    case "polygon":
      return `<polygon points="${p.pts.map((q) => `${f(q.x)},${f(q.y)}`).join(" ")}" ${stroke(p.kind).replace('fill="none"', `fill="${p.fill ?? "none"}"`)} stroke-linejoin="round"/>`;
    case "circle":
      return `<circle cx="${f(p.c.x)}" cy="${f(p.c.y)}" r="${f(p.r)}" ${stroke(p.kind)}/>`;
    case "rect":
      return `<rect x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}" ${stroke(p.kind).replace('fill="none"', `fill="${p.fill ?? "none"}"`)}/>`;
    case "arrow": {
      const { tip, dir } = p;
      const bx = tip.x - dir.x * ARROW_LEN, by = tip.y - dir.y * ARROW_LEN;
      const nx = -dir.y * ARROW_HALF, ny = dir.x * ARROW_HALF;
      return `<polygon points="${f(tip.x)},${f(tip.y)} ${f(bx + nx)},${f(by + ny)} ${f(bx - nx)},${f(by - ny)}" fill="#000"/>`;
    }
    case "text": {
      const rot = p.rotate ? ` transform="rotate(${f(p.rotate)} ${f(p.p.x)} ${f(p.p.y)})"` : "";
      const fam = SHEET_FONTS[p.font ?? "helvetica"].css.replace(/'/g, "&apos;");
      const deco = [p.underline ? "underline" : "", p.strike ? "line-through" : ""].filter(Boolean).join(" ");
      return `<text x="${f(p.p.x)}" y="${f(p.p.y)}" font-size="${p.size}" font-family="${fam}" text-anchor="${p.anchor}" fill="${p.color ?? "#000"}"${p.bold ? ' font-weight="bold"' : ""}${p.italic ? ' font-style="italic"' : ""}${deco ? ` text-decoration="${deco}"` : ""}${rot}>${escapeXml(p.text)}</text>`;
    }
  }
}

/**
 * Vollständiges SVG-Dokument. `overlay` (z. B. Wasserzeichen) wird zuletzt,
 * also über der Zeichnung, eingefügt.
 */
export function sheetToSvg(sheet: SheetResult, overlay = ""): string {
  const body = sheet.primitives.map(primitiveToSvg).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${sheet.width}mm" height="${sheet.height}mm" viewBox="0 0 ${sheet.width} ${sheet.height}">
<rect width="${sheet.width}" height="${sheet.height}" fill="#fff"/>
${body}
${overlay}
</svg>`;
}
