import { describe, expect, it } from "vitest";
import { clearWhite, forDark, lift, onDark, type Pixels } from "../src/partner/logo";

const W = [255, 255, 255, 255], K = [10, 10, 10, 255], R = [200, 24, 30, 255], G = [10, 122, 60, 255], O = [0, 0, 0, 0];
/** Bild aus Zeichen, jedes Zeichen wird zu einem Block aus 6 × 6 Punkten */
function pic(rows: string[], of: Record<string, number[]>): Pixels & { at(x: number, y: number): number[] } {
  const n = 6, width = rows[0].length * n, height = rows.length * n, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(of[rows[(y / n) | 0][(x / n) | 0]], (y * width + x) * 4);
  return { data, width, height, at: (x, y) => [...data.slice(((y * n + 3) * width + x * n + 3) * 4, ((y * n + 3) * width + x * n + 3) * 4 + 4)] };
}
describe("Logo ohne weißen Kasten", () => {
  it("nimmt den weißen Hintergrund weg, auch in Buchstaben wie dem O", () => {
    const p = pic([".......", ".#####.", ".#...#.", ".#####.", "......."], { ".": W, "#": R }); expect(clearWhite(p)).toBe("frei");
    expect(p.at(0, 0)[3]).toBe(0); expect(p.at(3, 2)[3]).toBe(0); expect(p.at(1, 1)).toEqual(R);
  });
  it("lässt weiße Schrift auf einem farbigen Schild stehen", () => {
    const p = pic([".............", ".###########.", ".#o##o##o###.", ".###########.", "............."], { ".": W, "#": G, o: W }); clearWhite(p);
    expect(p.at(0, 0)[3]).toBe(0); expect(p.at(2, 2)).toEqual(W); expect(p.at(1, 1)).toEqual(G);
  });
  it("ändert farbige Flächen bis zum Rand und schon freigestellte Logos nicht", () => {
    expect(clearWhite(pic(["###", "#o#", "###"], { "#": G, o: W }))).toBe("fest");
    const p = pic(["...", ".o.", "..."], { ".": O, o: W }); expect(clearWhite(p)).toBe("frei"); expect(p.at(1, 1)).toEqual(W);
  });
  it("macht dunkle Schrift hell, auf einem farbigen Schild bleibt sie dunkel", () => {
    const a = pic([".....", ".#.#.", "....."], { ".": O, "#": K }); forDark(a); expect(a.at(1, 1)[0]).toBeGreaterThan(200);
    const b = pic(["yyyyy", "yy#yy", "yyyyy"], { y: [255, 212, 0, 255], "#": K }); forDark(b); expect(b.at(2, 1)).toEqual(K);
  });
  it("hält jede Farbe auf der dunklen Oberfläche lesbar", () => {
    for (const c of [[0, 0, 0], [18, 40, 90], [200, 24, 30], [0, 0, 160], [60, 20, 20], [255, 255, 255]] as [number, number, number][]) expect(onDark(...lift(...c))).toBeGreaterThanOrEqual(3);
    expect(lift(255, 226, 0)).toEqual([255, 226, 0]);
  });
});
