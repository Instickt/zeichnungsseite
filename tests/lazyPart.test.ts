import { describe, expect, it, vi } from "vitest";
import { lazyButton, lazyPart } from "../src/plan/lazyPart";

/** Knopf ohne Browser: nur das, was lazyButton braucht */
const fakeButton = () => { const l: (() => void)[] = []; return { addEventListener: (_: string, f: () => void) => void l.push(f), click: () => [...l].forEach((f) => f()) } as unknown as HTMLElement; };
const settle = () => new Promise((r) => setTimeout(r, 5));

describe("Programmteile nachladen", () => {
  it("Tipp vor dem Laden wirkt genau einmal, auch wenn der Teil nichts zurückgibt", async () => {
    const b = fakeButton(), act = vi.fn(), load = vi.fn(async () => { await null; b.addEventListener("click", act); });
    const part = lazyPart(load); lazyButton(b, part, () => undefined);
    b.click(); b.click(); await settle();
    expect(act).toHaveBeenCalledTimes(1); expect(load).toHaveBeenCalledTimes(1); expect(part.ready).toBe(true);
    b.click(); await settle(); expect(act).toHaveBeenCalledTimes(2);
  });
  it("Laden misslingt: Hinweis, und der nächste Tipp versucht es noch einmal", async () => {
    const b = fakeButton(), fail = vi.fn(), act = vi.fn(); let ok = false;
    lazyButton(b, lazyPart(async () => { if (!ok) throw new Error("weg"); b.addEventListener("click", act); }), fail);
    b.click(); await settle(); expect(fail).toHaveBeenCalledTimes(1);
    ok = true; b.click(); await settle(); expect(act).toHaveBeenCalledTimes(1);
  });
});
