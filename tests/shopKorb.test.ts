/** Warenkorb ohne doppelte Mengen: verlorene Antworten, zwei Fenster, Doppelklick. Der Shop ist nachgebaut. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Unsure, type Cart, type CartApi, type Wanted } from "../src/shop/cart";
import { emptyPlanProject } from "../src/plan/model";
import { PlanEditor } from "../src/plan/editor";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { withoutLink } from "../src/plan/customerPage";
import { OPEN_KEY, filledBy, openNote, putPlan, settle, shareOf, unsettled, type Outcome } from "../src/shop/cartGuard";

/** `lose`: „danach“ = angekommen, Antwort verloren; „davor“ = nie angekommen */
class Shop implements CartApi {
  lines = new Map<string, number>(); id = "k1"; writes = 0; lose: "" | "danach" | "davor" = ""; offline = false; gone = ""; onLost = () => {};
  cart(): Cart { return { id: this.id, total: 0, lines: [...this.lines].map(([key, quantity]) => ({ id: `z-${key}`, key, quantity })) }; }
  get = async () => { await tick(); if (this.offline) throw new TypeError("offline"); return this.lines.size ? this.cart() : null; };
  private async write(fn: () => void) {
    await tick(); this.writes++; const how = this.lose; this.lose = "";
    if (how !== "davor") fn();
    if (how) { this.onLost(); throw new Unsure("Zeit abgelaufen"); }
    return this.cart();
  }
  add = (l: [string, number][]): Promise<Cart> => { if (l.some(([k]) => k === this.gone)) { this.writes++; return Promise.reject(Object.assign(new Error("weg"), { status: 400 })); } return this.write(() => l.forEach(([k, n]) => this.lines.set(k, (this.lines.get(k) ?? 0) + n))); };
  set = (l: { id: string; quantity: number }[]) => { return this.write(() => l.forEach((x) => this.lines.set(x.id.slice(2), x.quantity))); };
  drop = (ids: string[]) => { return this.write(() => ids.forEach((i) => this.lines.delete(i.slice(2)))); };
}
const tick = () => new Promise((r) => setTimeout(r, 1));
const doubtOf = (o: Outcome) => { if (o.kind !== "doubt") throw new Error("keine Rückfrage"); return o.doubt; };
let shop: Shop;
const put = (want: Wanted, plan = "p") => putPlan(shop, plan, want, { a: "Artikel A" });

beforeEach(() => {
  const m = new Map<string, string>(); shop = new Shop();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  // wie im Browser: einer nach dem anderen
  let last: Promise<unknown> = Promise.resolve();
  vi.stubGlobal("navigator", { locks: { request: (_: string, fn: () => Promise<unknown>) => { const r = last.then(fn); last = r.catch(() => {}); return r; } } });
});

describe("Antwort geht verloren", () => {
  it("angekommen: nichts wird wiederholt, 2 bleiben 2", async () => {
    shop.lose = "danach"; const d = doubtOf(await put({ a: 2, b: 1 }));
    expect(shop.writes).toBe(1); expect(d.have).toEqual({ a: 2, b: 1 }); expect(openNote()).not.toBeNull();
    // noch ein Klick: wieder die Frage, kein Schreiben
    doubtOf(await put({ a: 2, b: 1 })); expect(shop.writes).toBe(1);
    expect((await settle(shop, d, { a: 2, b: 1 })).kind).toBe("ok"); expect(shop.writes).toBe(1); expect(shop.lines.get("a")).toBe(2); expect(openNote()).toBeNull();
    expect((await put({ a: 2, b: 1 })).kind).toBe("ok"); expect(shop.writes).toBe(1);
  });
  it("5 im Korb, zwei Ursachen: der Kunde entscheidet, 5 oder 7", async () => {
    for (const [lose, total] of [["danach", 5], ["davor", 7]] as const) {
      shop = new Shop(); localStorage.removeItem(OPEN_KEY); shop.lines.set("a", 3); shop.lose = lose;
      if (lose === "davor") shop.onLost = () => shop.lines.set("a", 5); // anderes Fenster ergänzt 2
      const d = doubtOf(await put({ a: 2 }, lose)); expect(d.have).toEqual({ a: 5 }); expect(d.open.before).toEqual({ a: 3 }); expect(shop.writes).toBe(1);
      await settle(shop, d, { a: total }); expect(shop.lines.get("a")).toBe(total); expect(shareOf(lose)?.items).toEqual({ a: 2 });
      // Leitung gelöscht: nur der Anteil des Plans geht heraus
      await put({}, lose); expect(shop.lines.get("a")).toBe(total - 2);
    }
  });
  it("von 5 auf 7 geändert: kein 9", async () => {
    await put({ a: 5 }); shop.lose = "danach"; const d = doubtOf(await put({ a: 7 })); await settle(shop, d, d.have); await put({ a: 7 }); expect(shop.lines.get("a")).toBe(7);
  });
  it("Zettel überlebt das Neuladen, auch wenn der Shop gar nicht mehr antwortet", async () => {
    shop.lose = "danach"; shop.onLost = () => { shop.offline = true; }; await expect(put({ a: 2 })).rejects.toThrow(); expect(openNote()?.target).toEqual({ a: 2 });
    shop.offline = false; expect((await unsettled(shop))?.have).toEqual({ a: 2 }); expect(shop.writes).toBe(1);
  });
  it("Korb ändert sich während der Frage: neu fragen, nichts überschreiben", async () => {
    shop.lose = "danach"; const d = doubtOf(await put({ a: 2 })); shop.lines.set("a", 4);
    expect(doubtOf(await settle(shop, d, { a: 3 })).have).toEqual({ a: 4 }); expect(shop.lines.get("a")).toBe(4); expect(shop.writes).toBe(1);
  });
  it("Antwort auf die Klärung geht auch verloren: Frage bleibt", async () => {
    shop.lose = "davor"; const d = doubtOf(await put({ a: 2 })); shop.lose = "danach"; const e = doubtOf(await settle(shop, d, { a: 2 }));
    expect(e.have).toEqual({ a: 2 }); await settle(shop, e, e.have); expect(shop.lines.get("a")).toBe(2); expect(shop.writes).toBe(2);
  });
  it("inzwischen bestellt: der alte Zettel gilt nicht mehr", async () => {
    await put({ a: 1 }); shop.lose = "danach"; doubtOf(await put({ a: 2 })); shop.lines.clear(); shop.id = "k2";
    expect(await unsettled(shop)).toBeNull(); expect((await put({ a: 2 })).kind).toBe("ok"); expect(shop.lines.get("a")).toBe(2);
  });
});
describe("Mehrere Fenster und Klicks", () => {
  it("zwei gleichzeitig legen nur einmal hinein", async () => {
    const r = await Promise.all([put({ a: 4 }), put({ a: 4 }), put({ a: 4 })]); expect(r.every((x) => x.kind === "ok")).toBe(true); expect(shop.lines.get("a")).toBe(4); expect(shop.writes).toBe(1);
  });
  it("offene Frage sperrt auch andere Pläne", async () => { shop.lose = "danach"; doubtOf(await put({ a: 2 })); doubtOf(await put({ c: 1 }, "anderer")); expect(shop.writes).toBe(1); });
});
describe("Eindeutige Antworten", () => {
  it("Ausverkauftes fehlt, der Rest kommt an", async () => { shop.gone = "b"; const o = await put({ a: 2, b: 1 }); expect(o).toMatchObject({ kind: "ok", failed: ["b"] }); expect(shop.lines.get("a")).toBe(2); expect(shareOf("p")?.items).toEqual({ a: 2 }); expect(openNote()).toBeNull(); });
  it("mehr im Korb als erwartet wird gesagt", async () => { const add = shop.add; shop.add = async (l) => { await add(l); shop.lines.set("a", 4); return shop.cart(); }; expect(await put({ a: 2 })).toMatchObject({ kind: "ok", extra: ["a"] }); });
  it("Shop kürzt still: zählt nur einmal, der Rest lässt sich nachlegen und entfernen", async () => {
    const add = shop.add; shop.add = async (l) => { await add(l); shop.lines.set("a", 1); return shop.cart(); };
    expect(await put({ a: 2 })).toMatchObject({ kind: "ok", failed: ["a"] }); expect(shareOf("p")?.items).toEqual({ a: 1 });
    await put({ a: 2 }); expect(shop.lines.get("a")).toBe(2); await put({}); expect(shop.lines.get("a") ?? 0).toBe(0);
  });
  it("Klärung abgelehnt oder nicht gewünscht: eigene Stücke des Kunden bleiben seine", async () => {
    for (const total of [5, 4]) {
      shop = new Shop(); localStorage.removeItem(OPEN_KEY); const plan = `t${total}`; shop.lines.set("a", 3); await put({ a: 1 }, plan); expect(shop.lines.get("a")).toBe(4);
      shop.lose = "davor"; const d = doubtOf(await put({ a: 2 }, plan)); const set = shop.set; shop.set = () => Promise.reject(Object.assign(new Error("nein"), { status: 400 }));
      await settle(shop, d, { a: total }); shop.set = set; expect(shop.lines.get("a")).toBe(4); expect(shareOf(plan)?.items).toEqual({ a: 1 });
      await put({}, plan); expect(shop.lines.get("a")).toBe(3);
    }
  });
  it("Angabe aus der alten Fassung zählt weiter", async () => { shop.lines.set("a", 3); const o = await putPlan(shop, "alt", { a: 1 }, {}, { cart: "k1", items: { a: 2 } }); expect(o.kind).toBe("ok"); expect(shop.lines.get("a")).toBe(2); });
});

describe("Älterer Stand des Plans", () => {
  /** Ein Fenster mit seinem Plan */
  const win = (at?: string) => { let n = 0; const w = { at, async put(want: Wanted, over?: string) { const next = `korb-${++n}-${Math.random()}`; const o = await putPlan(shop, "p", want, {}, null, { at: w.at, next, over }); if (filledBy("p", next)) w.at = next; return o; } }; return w; };
  it("altes Fenster ändert nichts von selbst; erst nach dem Ja", async () => {
    const a = win(); await a.put({ a: 4 }); const b = win(a.at); await a.put({ a: 5 }); expect(shop.writes).toBe(2);
    const o = await b.put({ a: 4 }); if (o.kind !== "older") throw new Error(o.kind); expect(o.older).toMatchObject({ items: { a: 5 }, want: { a: 4 } }); expect(shop.lines.get("a")).toBe(5); expect(shop.writes).toBe(2);
    expect((await b.put({ a: 4 })).kind).toBe("older");
    expect((await b.put({ a: 4 }, o.older.stand)).kind).toBe("ok"); expect(shop.lines.get("a")).toBe(4); expect((await a.put({ a: 5 })).kind).toBe("older");
  });
  it("bestätigt, inzwischen aber wieder anders gefüllt: neu fragen", async () => {
    const a = win(); await a.put({ a: 4 }); const b = win(a.at); await a.put({ a: 5 }); const o = await b.put({ a: 4 }); if (o.kind !== "older") throw new Error(); await a.put({ a: 6 });
    expect((await b.put({ a: 4 }, o.older.stand)).kind).toBe("older"); expect(shop.lines.get("a")).toBe(6);
  });
  it("neuerer Plan ohne Artikel: altes Fenster legt nichts wieder hinein", async () => { shop.lines.set("x", 1); const a = win(); await a.put({ a: 4 }); const b = win(a.at); await a.put({}); expect((await b.put({ a: 4 })).kind).toBe("older"); expect(shop.lines.has("a")).toBe(false); });
  it("gleiche Mengen, eigenes Weiterzeichnen und ein neuer Korb brauchen keine Frage", async () => {
    const a = win(); await a.put({ a: 4 }); const b = win(); expect((await b.put({ a: 4 })).kind).toBe("ok"); expect((await a.put({ a: 7 })).kind).toBe("ok"); shop.lines.clear(); shop.id = "k2"; expect((await b.put({ a: 2 })).kind).toBe("ok"); expect(shop.lines.get("a")).toBe(2);
  });
  it("Antwort verloren und in einem alten Fenster geklärt: dieses Fenster bleibt alt", async () => {
    const a = win(); await a.put({ a: 4 }); const b = win(a.at); shop.lose = "danach"; const d = doubtOf(await a.put({ a: 5 })); await settle(shop, d, { a: 5 });
    expect((await b.put({ a: 4 })).kind).toBe("older"); expect((await a.put({ a: 6 })).kind).toBe("ok"); expect(shop.lines.get("a")).toBe(6);
  });
  it("Kennung steht in der Datei, übersteht Rückgängig und geht nicht an andere", () => {
    const e = new PlanEditor(emptyPlanProject()); e.commit("x", (p) => { p.meta.name = "neu"; }); e.setCartFill("korb-1-a"); e.undo(); expect(e.project.meta.name).not.toBe("neu"); expect(e.project.cartFill).toBe("korb-1-a");
    e.replace(emptyPlanProject(), true); expect(e.project.cartFill).toBe("korb-1-a");
    const read = (p: typeof e.project) => parsePlan(serializePlan({ project: p, assets: {} })).project.cartFill; expect(read(e.project)).toBe("korb-1-a"); expect(read({ ...e.project, cartFill: "<b>" })).toBeUndefined(); expect(withoutLink(e.project).cartFill).toBeUndefined();
  });
});
