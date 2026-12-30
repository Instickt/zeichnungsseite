import { describe, expect, it } from "vitest";
import { mergeDevs, type LinkDev, type Seen } from "../src/houseBridge";

const dev = (id: string, x = 0): LinkDev => ({ id, kind: "dev:kassette", storey: "eg", x, y: 0, rot: 0, z: 0, w: 1, d: 1, h: 1, label: "" });
/** zwei Seiten, die abwechselnd nachsehen */
class Side { devs: LinkDev[] = []; seen: Seen = {}; constructor(private wins: boolean) {}
  look(o: Side): number { const m = mergeDevs(this.devs, o.devs, this.seen, o.seen, this.wins); this.devs = [...this.devs.filter((d) => !m.remove.includes(d.id)).map((d) => m.change.find((c) => c.id === d.id) ?? d), ...m.add].map((d) => ({ ...d })); this.seen = m.seen; return m.add.length + m.change.length + m.remove.length; }
  at(id: string): number | undefined { return this.devs.find((d) => d.id === id)?.x; } }
const pair = (): [Side, Side] => { const h = new Side(true), p = new Side(false); h.devs = [dev("a")]; p.look(h); h.look(p); return [h, p]; };

describe("Geräte zwischen Gebäude und Leitungsplan", () => {
  it("neue Geräte kommen auf die andere Seite, danach ist Ruhe", () => {
    const [h, p] = pair(); expect(p.at("a")).toBe(0); p.devs.push(dev("b", 5)); expect(h.look(p)).toBe(1); expect(h.at("b")).toBe(5); expect(p.look(h)).toBe(0); expect(h.look(p)).toBe(0);
  });
  it("Verschieben geht in beide Richtungen und springt nicht zurück", () => {
    const [h, p] = pair(); h.devs[0].x = 10; p.look(h); expect(p.at("a")).toBe(10);
    // Gebäude schiebt weiter, bevor es den Leitungsplan wieder liest
    h.devs[0].x = 20; expect(h.look(p)).toBe(0); expect(h.at("a")).toBe(20); p.look(h); expect(p.at("a")).toBe(20);
    p.devs[0].x = 7; h.look(p); expect(h.at("a")).toBe(7); expect(p.look(h)).toBe(0);
  });
  it("Löschen wirkt auf beiden Seiten und kommt nicht wieder", () => {
    const [h, p] = pair(); h.devs = []; expect(h.look(p)).toBe(0); p.look(h); expect(p.devs).toHaveLength(0); h.look(p); p.look(h); expect(h.devs).toHaveLength(0);
  });
  it("Löschen, bevor die eigene Seite die andere je gelesen hat", () => {
    const h = new Side(true), p = new Side(false); h.devs = [dev("a")]; p.look(h); h.devs = []; expect(h.look(p)).toBe(0); p.look(h); expect(p.devs).toHaveLength(0);
  });
  it("Zurückholen nach dem Löschen kommt auch drüben zurück", () => {
    const [h, p] = pair(); h.devs = []; p.look(h); expect(p.devs).toHaveLength(0); p.devs = [dev("a", 3)]; expect(p.look(h)).toBe(0); expect(p.devs).toHaveLength(1); h.look(p); expect(h.at("a")).toBe(3); p.look(h); expect(p.at("a")).toBe(3); expect(h.look(p)).toBe(0);
    const [g, q] = pair(); g.devs = []; q.look(g); g.devs = [dev("a", 4)]; q.look(g); expect(q.at("a")).toBe(4); g.look(q); expect(g.at("a")).toBe(4);
  });
  it("kennen sich beide noch nicht, gilt das Gebäude und nichts geht verloren", () => {
    const h = new Side(true), p = new Side(false); h.devs = [dev("a", 1), dev("h")]; p.devs = [dev("a", 2), dev("p")]; p.look(h); h.look(p); expect([h.at("a"), p.at("a")]).toEqual([1, 1]); expect(h.devs).toHaveLength(3); expect(p.devs).toHaveLength(3);
  });
});
