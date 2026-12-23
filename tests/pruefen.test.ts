import { describe, expect, it } from "vitest";
import { fromAddress, lockedAt, pageName, reviewing } from "../src/pruefen/zugang";
describe("Prüf-Zugang", () => {
  it("nur der Link schaltet ihn ein und aus", () => {
    expect(fromAddress("")).toBeNull(); expect(fromAddress("?mobil")).toBeNull();
    expect(fromAddress("?pruefen")).toEqual({ on: true }); expect(fromAddress("?pruefen=heizung")).toEqual({ on: true, area: "heizung" });
    expect(fromAddress("?pruefen=lueftung")).toEqual({ on: true }); expect(fromAddress("?pruefen=aus")).toEqual({ on: false });
    expect(reviewing()).toBe(false);
  });
  it("nur Elektro und Heizung sind bedienbar, die Startseite führt weiter", () => {
    expect(["elektro", "heizung"].map((a) => lockedAt("planung", a))).toEqual([false, false]);
    expect(["klima", "lueftung", undefined].map((a) => lockedAt("planung", a))).toEqual([true, true, true]);
    expect(["zeichnen", "baugruppe", "struktur", "kuehllast", "besprechung"].every((p) => lockedAt(p))).toBe(true);
    expect([lockedAt(pageName("/zeichnungsseite/")), lockedAt(pageName("/index.html"))]).toEqual([false, false]);
  });
});
