import { describe, expect, it } from "vitest";
import { codeFromHash, decodeShare, encodeShare, shareUrl } from "../src/share";

describe("Teilen per Link", () => {
  it("Datei geht unverändert durch den Link (auch Umlaute)", async () => {
    const text = JSON.stringify({ title: "Größe – Prüfung ✓", n: [1, 2, 3] });
    const code = await encodeShare("mäuse.mindmap.json", text);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decodeShare(code)).toEqual({ name: "mäuse.mindmap.json", text });
  });
  it("komprimiert: wiederholte Inhalte werden deutlich kürzer", async () => {
    const text = JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ id: `t${i}`, text: "Thema", children: [] })));
    const code = await encodeShare("a.json", text);
    expect(code.length).toBeLessThan(text.length / 4);
  });
  it("abgeschnittener oder kaputter Link: null statt Absturz", async () => {
    const code = await encodeShare("a.json", "x".repeat(500) + "Ende");
    expect(await decodeShare(code.slice(0, code.length - 6))).toBeNull();
    expect(await decodeShare("@@@")).toBeNull();
  });
  it("Adresse und Erkennung", () => {
    expect(shareUrl("abc", { origin: "https://x.example", pathname: "/s/struktur.html" })).toBe("https://x.example/s/struktur.html#teilen=abc");
    expect(codeFromHash("#teilen=ab_c-9")).toBe("ab_c-9");
    expect(codeFromHash("#3d")).toBeNull();
    expect(codeFromHash("")).toBeNull();
  });
});
