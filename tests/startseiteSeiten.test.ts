import { describe, expect, it } from "vitest";
import type { TodoItem } from "../src/areaTodos";
import { holeStart, merkeStart } from "../src/besprechung/fern";
import { dauer } from "../src/home/meetPanel";
import { pick } from "../src/home/roadSide";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as Storage; };
const item = (text: string, start?: string, end?: string): TodoItem => ({ id: text, text, start, end, status: "", branch: "", color: "#fff" });

describe("Startseite: Streifen links und rechts", () => {
  it("Start-Wunsch gilt einmal und nur kurz", () => {
    const s = store(), w = { title: "Büro", name: "Alex", mic: true, cam: false, at: 1000 };
    merkeStart(w, s);
    expect(holeStart(2000, s)).toEqual(w);
    expect(holeStart(2000, s)).toBeNull();
    merkeStart(w, s);
    expect(holeStart(100_000, s)).toBeNull();
  });
  it("Dauer", () => { expect(dauer(65_000)).toBe("01:05"); expect(dauer(3_725_000)).toBe("1:02:05"); });
  it("Roadmap: höchstens zwei überfällige, Laufendes bleibt, der Rest wird gezählt", () => {
    const late = [1, 2, 3].map((n) => item(`alt${n}`, undefined, `2026-01-0${n}`)), next = Array.from({ length: 10 }, (_, i) => item(`neu${i}`, `2026-06-${10 + i}`));
    const { list, more } = pick([...late, item("offen", "2026-02-01"), ...next], "2026-03-01");
    expect(list.slice(0, 4).map((x) => x.text)).toEqual(["alt2", "alt3", "offen", "neu0"]);
    expect(list.length).toBe(9); expect(more).toBe(5);
  });
});
