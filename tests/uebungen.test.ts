import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import info from "../src/home/uebungen.json";

describe("Übungsheft", () => {
  it("PDF und Titelbild sind da und passen zu den Angaben auf der Startseite", () => {
    const pdf = readFileSync("public/uebungen/bkbcadx-uebungsheft.pdf");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(Math.round(pdf.length / 1e5) / 10).toBe(info.mb);
    expect(existsSync("public/uebungen/titel.webp")).toBe(true);
    expect(info.stand).toMatch(/^\d{4}-\d\d-\d\d$/);
  });
});
