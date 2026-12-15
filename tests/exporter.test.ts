import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { emptyProject, makeContour } from "../src/model";
import { buildSheet } from "../src/sheet";
import { exportDrawing, sheetBrandSvg, sheetToPdf } from "../src/exporter";
import { loadBrand, saveBrand, type Brand } from "../src/branding";
import { sheetToSvg } from "../src/sheetSvg";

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
function latin1(b: Uint8Array): string { let s = ""; for (const x of b) s += String.fromCharCode(x); return s; }
const noBrand: Brand = { name: "", logo: "", logoFormat: "", logoAspect: 0.4, showInBar: false };
function logoBrand(): Brand {
  return { name: "Muster Kälte GmbH", logo: `data:image/png;base64,${Buffer.from(tinyPng()).toString("base64")}`, logoFormat: "PNG", logoAspect: 0.5, showInBar: true };
}
class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } key() { return null; } get length() { return this.m.size; } }

describe("Export ohne Wasserzeichen, mit eigenem Firmenlogo", () => {
  it("ohne Logo: PDF und SVG ohne jedes Kennzeichen, kein Bild im PDF", () => {
    const r = exportDrawing(project(), noBrand, "pdf", "2026-12-13");
    expect(r.filename).toBe("Halteplatte_A_O_2026-12-13.pdf");
    const s = latin1(r.bytes);
    expect(s).not.toMatch(/\/Subtype\s*\/Image/);
    expect(s).not.toContain("Zeichnungsseite");
    expect(s).not.toContain("Betreiber");
    const svg = new TextDecoder().decode(exportDrawing(project(), null, "svg", "x").bytes);
    expect(svg).not.toContain("firmenlogo");
    expect(svg).not.toContain("wasserzeichen");
  });

  it("mit Logo: Bild im Schriftfeld eingebettet und gezeichnet", () => {
    const bytes = sheetToPdf(buildSheet(project(), "x"), logoBrand(), "t");
    const s = latin1(bytes);
    expect(s).toMatch(/\/Subtype\s*\/Image/);
    expect((s.match(/\/I\d+\s+Do/g) ?? []).length).toBe(1);
    const sheet = buildSheet(project(), "x");
    const svg = sheetToSvg(sheet, sheetBrandSvg(sheet, logoBrand()));
    expect(svg).toContain('<g id="firmenlogo">');
    expect(svg).toContain("data:image/png;base64,");
  });

  it("nur Firmenname: Name steht als Text im Schriftfeld", () => {
    const b = { ...noBrand, name: "Muster GmbH" };
    const s = latin1(sheetToPdf(buildSheet(project(), "x"), b, "t"));
    expect(s).toContain("(Muster GmbH) Tj");
    const sheet = buildSheet(project(), "x");
    expect(sheetBrandSvg(sheet, b)).toContain(">Muster GmbH</text>");
  });

  it("Logo und Name werden gespeichert, übrige Firmendaten bleiben erhalten", () => {
    const st = new MemStorage() as unknown as Storage;
    st.setItem("bkbcadx-company-v1", JSON.stringify({ name: "Alt", iban: "DE00 1234" }));
    expect(saveBrand(logoBrand(), st)).toBeNull();
    const b = loadBrand(st);
    expect(b.name).toBe("Muster Kälte GmbH");
    expect(b.logoFormat).toBe("PNG");
    expect(b.showInBar).toBe(true);
    expect(JSON.parse(st.getItem("bkbcadx-company-v1")!).iban).toBe("DE00 1234");
  });
});
