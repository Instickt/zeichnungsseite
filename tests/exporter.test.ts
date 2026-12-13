import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { jsPDF } from "jspdf";
import { emptyProject, makeContour } from "../src/model";
import { buildSheet } from "../src/sheet";
import { exportDrawing, sheetToPdf, verifyPdfWatermark } from "../src/exporter";
import { WatermarkError, detectImageFormat, validateConfig, type Watermark } from "../src/watermark";

/** Erzeugt ein kleines, gültiges PNG (RGB, 4x2 Pixel) ohne Zusatzpakete. */
function tinyPng(): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(2 * (1 + 4 * 3), 0x80); raw[0] = 0; raw[13] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

function project() {
  const p = emptyProject();
  p.meta.title = "Halteplatte Ä/Ø";
  p.shapes.push(makeContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], true));
  return p;
}
const textWm: Watermark = { config: { version: 1, type: "text", text: "Muster (Betreiber)", position: "center", widthMm: 100, opacity: 0.2 }, aspect: 0.1 };
function imageWm(): Watermark {
  const png = tinyPng();
  return { config: { version: 1, type: "image", image: "logo.png", position: "bottom-right", widthMm: 60, opacity: 0.3 }, imageDataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}`, imageFormat: "PNG", aspect: 0.5 };
}

describe("PDF-Export mit Wasserzeichen", () => {
  it("Text-Wasserzeichen ist im PDF enthalten und wird erkannt", () => {
    const r = exportDrawing(project(), textWm, "pdf", "2026-12-13");
    expect(r.filename).toBe("Halteplatte_A_O_2026-12-13.pdf");
    expect(verifyPdfWatermark(r.bytes, textWm)).toEqual([]);
  });

  it("Bild-Wasserzeichen ist im PDF eingebettet und gezeichnet", () => {
    const wm = imageWm();
    const bytes = sheetToPdf(buildSheet(project(), "x"), wm, "t");
    expect(verifyPdfWatermark(bytes, wm)).toEqual([]);
  });

  it("Prüfung schlägt bei einem PDF ohne Wasserzeichen an", () => {
    const doc = new jsPDF({ unit: "mm", format: [297, 210], orientation: "landscape", compress: false });
    doc.text("Zeichnung", 20, 20);
    const bytes = new Uint8Array(doc.output("arraybuffer"));
    expect(verifyPdfWatermark(bytes, textWm).length).toBeGreaterThan(0);
    expect(verifyPdfWatermark(bytes, imageWm()).length).toBeGreaterThan(0);
  });

  it("Prüfung schlägt an, wenn ein anderer Text oder eine andere Deckkraft im PDF steht", () => {
    const bytes = sheetToPdf(buildSheet(project(), "x"), textWm, "t");
    expect(verifyPdfWatermark(bytes, { ...textWm, config: { ...textWm.config, text: "Anderer Text" } }).length).toBeGreaterThan(0);
    expect(verifyPdfWatermark(bytes, { ...textWm, config: { ...textWm.config, opacity: 0.5 } }).length).toBeGreaterThan(0);
  });

  it("ohne Wasserzeichen kein Export", () => {
    expect(() => exportDrawing(project(), null, "pdf", "x")).toThrow(WatermarkError);
    expect(() => exportDrawing(project(), null, "svg", "x")).toThrow(WatermarkError);
  });
});

describe("Wasserzeichen-Konfiguration", () => {
  it("akzeptiert gültige und lehnt ungültige Einstellungen verständlich ab", () => {
    expect(validateConfig({ version: 1, type: "image", image: "logo.png", position: "center", widthMm: 80, opacity: 0.2 }).image).toBe("logo.png");
    expect(() => validateConfig({ version: 1, type: "image", image: "../geheim.png", position: "center", widthMm: 80, opacity: 0.2 })).toThrow(/Dateiname/);
    expect(() => validateConfig({ version: 1, type: "text", text: "", position: "center", widthMm: 80, opacity: 0.2 })).toThrow(/text/);
    expect(() => validateConfig({ version: 1, type: "text", text: "x", position: "mitte", widthMm: 80, opacity: 0.2 })).toThrow(/position/);
    expect(() => validateConfig({ version: 1, type: "text", text: "x", position: "center", widthMm: 80, opacity: 0 })).toThrow(/opacity/);
  });
  it("erkennt PNG und JPEG an den Dateibytes", () => {
    expect(detectImageFormat(tinyPng())).toBe("PNG");
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("JPEG");
    expect(detectImageFormat(new TextEncoder().encode("<svg>"))).toBeNull();
  });
});
