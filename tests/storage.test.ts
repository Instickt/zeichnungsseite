import { describe, expect, it } from "vitest";
import { emptyProject, makeContour, makeHole } from "../src/model";
import { ProjectFileError, autosave, loadAutosave, parseProject, projectFilename, serializeProject } from "../src/storage";

function sample() {
  const p = emptyProject();
  p.meta = { title: "Halteplatte Größe 2", material: "S235JR", thickness: 5, author: "MB", generalTolerance: "" };
  const c = makeContour([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 50.8 }, { x: 0, y: 50.8 }], true);
  c.edgeStatus = ["confirmed", "estimated", "confirmed", "estimated"];
  const h = makeHole({ x: 20, y: 25.4 }, 8.5);
  h.diameterStatus = "confirmed";
  const s = makeHole({ x: 50, y: 25 }, 6, "suggestion");
  s.note = "Unsicher";
  p.shapes.push(c, h, s);
  p.sketch.push({ id: "s-1", kind: "stroke", points: [{ x: 1, y: 2 }, { x: 3.5, y: 4 }], recognized: true });
  p.sheet = { format: "A3", scale: 0.5 };
  return p;
}

class MemStorage implements Storage {
  data = new Map<string, string>();
  failWith: DOMException | null = null;
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(k: string) { return this.data.get(k) ?? null; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) { if (this.failWith) throw this.failWith; this.data.set(k, v); }
}

describe("Projektdatei", () => {
  it("Speichern und Öffnen ergibt exakt denselben Stand (inkl. Status, Vorschläge, Skizze)", () => {
    const p = sample();
    const back = parseProject(serializeProject(p));
    expect(back).toEqual(p);
  });

  it("Dateiname aus Benennung", () => {
    expect(projectFilename(sample())).toBe("Halteplatte_Grosse_2.zeichnung.json");
  });

  it("verständliche Fehler bei falschen Dateien", () => {
    expect(() => parseProject("%PDF-1.3 ...")).toThrow(/kein lesbares JSON/);
    expect(() => parseProject('{"a":1}')).toThrow(/keine Projektdatei/);
    expect(() => parseProject('{"format":"zeichnungsseite-projekt","version":99}')).toThrow(/neueren Version/);
    const broken = JSON.parse(serializeProject(sample()));
    broken.shapes[1].diameter = -1;
    expect(() => parseProject(JSON.stringify(broken))).toThrow(ProjectFileError);
    const dup = JSON.parse(serializeProject(sample()));
    dup.shapes[1].id = dup.shapes[0].id;
    expect(() => parseProject(JSON.stringify(dup))).toThrow(/doppelte Kennung/);
  });

  it("ergänzt fehlende Felder älterer Dateien, ohne Werte zu erfinden", () => {
    const old = JSON.parse(serializeProject(sample()));
    delete old.sheet;
    delete old.review;
    delete old.meta.generalTolerance;
    delete old.meta.thickness;
    const p = parseProject(JSON.stringify(old));
    expect(p.sheet).toEqual({ format: "A4", scale: null });
    expect(p.meta.generalTolerance).toBe("");
    expect(p.meta.thickness).toBeNull();
  });
});

describe("Automatische Sicherung im Browser", () => {
  it("sichert und stellt wieder her", () => {
    const st = new MemStorage();
    const p = sample();
    expect(autosave(p, st).ok).toBe(true);
    expect(loadAutosave(st)?.project).toEqual(p);
  });
  it("meldet vollen Speicher verständlich", () => {
    const st = new MemStorage();
    st.failWith = new DOMException("voll", "QuotaExceededError");
    const r = autosave(sample(), st);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("Speicher ist voll");
  });
  it("ignoriert beschädigte Sicherungen", () => {
    const st = new MemStorage();
    st.data.set("zeichnungsseite:autosave", "{kaputt");
    expect(loadAutosave(st)).toBeNull();
  });
});
