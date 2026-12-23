import { describe, expect, it } from "vitest";
// @ts-expect-error reines JS für Cloudflare
import worker from "../server/kurzlink-worker.js";
import { STORE, loadShort, storeShort } from "../src/shortLink";

function kv() { const m = new Map<string, string>(); return { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, m }; }

describe("Kurzlink-Worker", () => {
  it("speichert verschlüsselt und liefert zurück (über die Funktionen der Seite)", async () => {
    const env = { LINKS: kv() };
    const f = ((input: RequestInfo | URL, init?: RequestInit) => worker.fetch(new Request(String(input).replace(STORE.api || "https://x.workers.dev/s", "https://x.workers.dev/s"), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: "https://instickt.github.io" } }), env)) as typeof fetch;
    const old = { ...STORE };
    STORE.api = "https://x.workers.dev/s"; STORE.name = "test";
    try {
      const code = "rVbBbtswDP0VQ7vag2Mnbutbiw3YsA3oaZdpB";
      const s = await storeShort(code, f);
      const [id, key] = s.split(".");
      expect(id).toMatch(/^[A-Za-z0-9]{10}$/);
      const stored = [...env.LINKS.m.values()][0];
      expect(stored).not.toContain(code);
      expect(stored).not.toContain(key);
      expect(await loadShort({ id, key }, f)).toBe(code);
      await expect(loadShort({ id: "AAAAAAAAAA", key }, f)).rejects.toThrow("gone");
    } finally { Object.assign(STORE, old); }
  });
  it("CORS nur für die eigene Seite, Unsinn wird abgelehnt", async () => {
    const env = { LINKS: kv() };
    const pre = await worker.fetch(new Request("https://x.workers.dev/s", { method: "OPTIONS", headers: { Origin: "https://instickt.github.io" } }), env);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe("https://instickt.github.io");
    const shop = await worker.fetch(new Request("https://x.workers.dev/s", { method: "OPTIONS", headers: { Origin: "https://www.shop-bkb.de" } }), env);
    expect(shop.headers.get("Access-Control-Allow-Origin")).toBe("https://www.shop-bkb.de");
    const evil = await worker.fetch(new Request("https://x.workers.dev/s", { method: "OPTIONS", headers: { Origin: "https://boese.example" } }), env);
    expect(evil.headers.get("Access-Control-Allow-Origin")).not.toBe("https://boese.example");
    const bad = await worker.fetch(new Request("https://x.workers.dev/s", { method: "POST", body: '{"hallo":1}' }), env);
    expect(bad.status).toBe(400);
    const big = await worker.fetch(new Request("https://x.workers.dev/s", { method: "POST", body: "x".repeat(300_001) }), env);
    expect(big.status).toBe(413);
  });
});
