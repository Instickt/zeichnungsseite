import { describe, expect, it } from "vitest";
import { fromOutside, mayCount } from "../src/live/visits";
import { Registry, hitEvery } from "../server/live/worker.js";

function reg() {
  const m = new Map<string, unknown>();
  const storage = {
    get: async (k: string) => structuredClone(m.get(k)),
    put: async (o: Record<string, unknown>) => { for (const k in o) m.set(k, structuredClone(o[k])); },
    delete: async (k: string[]) => { k.forEach((x) => m.delete(x)); },
    list: async ({ prefix }: { prefix: string }) => new Map([...m].filter(([k]) => k.startsWith(prefix)).sort()),
  };
  return { r: new Registry({ storage }), m };
}
const T = Date.parse("2026-12-23T10:00:00Z"), id = (n: number) => n.toString(16).padStart(16, "0");

describe("Besuche zählen", () => {
  it("Besuch, Seiten und gerade online; Abmelden und Ablauf", async () => {
    const { r } = reg();
    expect(await r.hit({ id: id(1), a: "start", first: true, n: true }, T)).toEqual({ s: 60 });
    await r.hit({ id: id(1), a: "start", first: true, n: true }, T + 10);      // doppelt geschickt
    await r.hit({ id: id(2), a: "mindmap", first: true, n: false }, T + 1000); // andere Seite, kein neuer Besuch
    let s = await r.stats(T + 2000);
    expect(s.live).toBe(2); expect(s.areas).toEqual({ start: 1, mindmap: 1 });
    expect(s.days[0]).toMatchObject({ day: "2026-12-23", visits: 1, pages: 2, max: 2 });
    await r.hit({ id: id(1), a: "start", off: true }, T + 3000);
    expect((await r.stats(T + 4000)).live).toBe(1);
    s = await r.stats(T + 200000);
    expect(s.live).toBe(0); expect(s.days[0].visits).toBe(1);
  });
  it("Tageswechsel nach deutscher Zeit, alte Tage fallen weg", async () => {
    const { r } = reg();
    await r.hit({ id: id(1), a: "start", first: true, n: true }, Date.parse("2026-12-23T22:59:00Z"));
    await r.hit({ id: id(2), a: "start", first: true, n: true }, Date.parse("2026-12-23T23:01:00Z"));
    expect((await r.stats(T)).days.map((d: { day: string }) => d.day)).toEqual(["2026-12-24", "2026-12-23"]);
    for (let i = 2; i < 80; i++) await r.hit({ id: id(i), a: "start", first: true, n: true }, T + i * 864e5);
    expect((await r.stats(T)).days.length).toBe(60);
  });
  it("speichert keine Adresse und nichts außer Zufallsnummer, Bereich, Ablauf und Zahlen", async () => {
    const { r, m } = reg();
    await r.hit({ id: id(1), a: "start", first: true, n: true }, T);
    expect([...m.keys()].sort()).toEqual(["d:2026-12-23", "live"]);
    expect(Object.keys((m.get("live") as Record<string, object>)[id(1)]).sort()).toEqual(["a", "u"]);
  });
  it("bei viel Betrieb seltener, ab dem Tageslimit Pause", async () => {
    expect([1, 20, 60].map(hitEvery)).toEqual([60, 180, 600]);
    const { r, m } = reg();
    m.set("d:2026-12-23", { v: 5, p: 5, max: 1, hits: 20000, a: {} });
    expect(await r.hit({ id: id(1), a: "start", first: true, n: true }, T)).toEqual({ s: 0 });
  });
  it("Besuch nur von außen", () => {
    const here = "https://instickt.github.io/zeichnungsseite/planung.html";
    expect(fromOutside("", here)).toBe(true);
    expect(fromOutside("https://www.shop-bkb.de/", here)).toBe(true);
    expect(fromOutside("https://instickt.github.io/zeichnungsseite/index.html", here)).toBe(false);
  });
  it("nicht gezählt: Betreiber, Roboter, Nicht verfolgen, eigener Rechner gegen den echten Server", () => {
    const o = { api: "https://x.workers.dev", host: "instickt.github.io", dnt: false, robot: false, operator: false };
    expect(mayCount(o)).toBe(true);
    for (const k of ["dnt", "robot", "operator", "desktop"]) expect(mayCount({ ...o, [k]: true })).toBe(false);
    expect(mayCount({ ...o, host: "localhost:5173" })).toBe(false);
    expect(mayCount({ ...o, api: "" })).toBe(false);
  });
});
