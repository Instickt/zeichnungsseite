import { describe, expect, it } from "vitest";
import { emptyPlanProject, makePage } from "../src/plan/model";
import { makeDevice, makeDuct, makeFitting, makePipe } from "../src/plan/elements";
import { bomCsv, computeBom } from "../src/plan/bom";
import { parseQty } from "../src/plan/bomView";

function project() {
  const p = emptyPlanProject(); // Blatt 1: leeres Blatt in mm (Maßstab bekannt)
  const el = p.pages[0].elements;
  const a = makePipe([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }], "kaelte-saug");
  a.dimension = "Cu 12×1";
  const b = makePipe([{ x: 0, y: 0 }, { x: 1000, y: 0 }], "kaelte-saug");
  b.dimension = "Cu 12×1";
  b.heights.start = 2800; b.heights.end = 300; b.heights.vertical = 200;
  const k = makePipe([{ x: 0, y: 0 }, { x: 500, y: 0 }], "kondensat");
  const d = makeDuct([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 1000 }], "zuluft", "rect");
  d.width = 400; d.height = 300;
  const f = makeFitting({ x: 0, y: 0 }, "abzweig", "zuluft");
  const g = makeDevice({ x: 0, y: 0 }, "wandgeraet", "WG 1");
  el.push(a, b, k, d, f, g);
  return p;
}

describe("Stückliste", () => {
  it("summiert gleiche Leitungen, rechnet nur eingetragene senkrechte Strecken dazu", () => {
    const rows = computeBom(project());
    const km = rows.find((r) => r.text === "Kältemittel Saugleitung")!;
    // 5 m + 1 m Plan + |300−2800| = 2,5 m + 0,2 m
    expect(km.qty).toBeCloseTo(8.7, 6);
    expect(km.status).toBe("auto");
    expect(km.source).toContain("senkrechter");
  });
  it("markiert fehlende Maße als offen, ohne etwas zu ergänzen", () => {
    const rows = computeBom(project());
    const kon = rows.find((r) => r.text === "Kondensatleitung")!;
    expect(kon.spec).toBe("Maß offen");
    expect(kon.status).toBe("offen");
    expect(kon.qty).toBeCloseTo(0.5, 6); // Länge ist bekannt, Maß nicht
    const fit = rows.find((r) => r.text.startsWith("Abzweig"))!;
    expect(fit.status).toBe("offen");
    const dev = rows.find((r) => r.group === "Geräte")!;
    expect(dev.spec).toBe("Hersteller/Typ offen");
  });
  it("zählt Richtungswechsel im Kanal als Bögen", () => {
    const rows = computeBom(project());
    const bend = rows.find((r) => r.text.startsWith("Bogen"))!;
    expect(bend.qty).toBe(1);
    expect(bend.spec).toContain("90°");
    const duct = rows.find((r) => r.group === "Luftkanäle")!;
    expect(duct.qty).toBeCloseTo(5, 6);
  });
  it("ohne Maßstab bleibt die Länge offen", () => {
    const p = emptyPlanProject();
    const pg = makePage("photo", "Foto"); // ohne Maßstab
    pg.elements.push(makePipe([{ x: 0, y: 0 }, { x: 100, y: 0 }], "trinkwasser"));
    p.pages.push(pg);
    const r = computeBom(p).find((x) => x.text === "Trinkwasser")!;
    expect(r.qty).toBe(null);
    expect(r.source).toContain("ohne Maßstab");
  });
  it("übernimmt Änderungen von Hand, Ausschlüsse und ergänzte Positionen", () => {
    const p = project();
    const key = computeBom(p).find((r) => r.text === "Kondensatleitung")!.key;
    p.bom.overrides[key] = { qty: 2, note: "mit Gefälle" };
    p.bom.manual.push({ id: "m1", text: "Rohrschelle", spec: "", qty: null, unit: "Stk", note: "" });
    const rows = computeBom(p);
    const kon = rows.find((r) => r.key === key)!;
    expect(kon.qty).toBe(2);
    expect(kon.autoQty).toBeCloseTo(0.5, 6);
    expect(kon.status).toBe("geändert");
    const man = rows.find((r) => r.manualId === "m1")!;
    expect(man.status).toBe("offen");
    p.bom.overrides[key] = { excluded: true };
    const csv = bomCsv(p, computeBom(p));
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).not.toContain("Kondensatleitung");
    expect(csv).toContain("Rohrschelle");
    expect(csv).toContain("8,7");
    expect(csv).not.toMatch(/€|;"Preis/);
    expect(csv).toContain("2 Leitungszüge");
  });
  it("liest Mengen mit Komma oder Punkt", () => {
    expect(parseQty("12,5")).toBe(12.5);
    expect(parseQty("1.234,5")).toBe(1234.5);
    expect(parseQty("3.5")).toBe(3.5);
    expect(parseQty("")).toBe(null);
    expect(parseQty("abc")).toBe(undefined);
    expect(parseQty("-1")).toBe(undefined);
  });
});
