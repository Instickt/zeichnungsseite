import { describe, expect, it } from "vitest";
import worker, { Registry } from "../server/live/worker.js";
import { cleanCode, isCode, targetOk } from "../src/live/code";

function setup() {
  const reg = new Registry({ storage: { get: () => { throw new Error("darf nichts speichern"); }, put: () => { throw new Error("darf nichts speichern"); } } });
  const env = { REG: { idFromName: (n: string) => n, get: (n: string) => { expect(n).toBe("codes"); return { fetch: (u: string, i: RequestInit) => reg.fetch(new Request(u, i)) }; } } };
  return async (what: string, body: unknown, ip = "1.2.3.4", origin = "https://instickt.github.io") => {
    const r = await worker.fetch(new Request(`https://x/code/${what}`, { method: "POST", body: JSON.stringify(body), headers: { Origin: origin, "CF-Connecting-IP": ip } }), env);
    return { status: r.status, ...((await r.json()) as Record<string, any>) } as { status: number } & Record<string, any>;
  };
}
const S = "a".repeat(22), P = "B".repeat(87), M = { iv: "abc", ct: "def" };

describe("Raum-Code: Server", () => {
  it("vermittelt eine Anfrage und die Antwort, ohne etwas zu speichern", async () => {
    const f = setup(), n = await f("new", { secret: S });
    expect(n.code).toMatch(/^[1-9]\d{5}$/); expect(n.ms).toBe(600000);
    const a = await f("ask", { code: n.code, pub: P }); expect(a.status).toBe(200);
    expect((await f("get", { code: n.code, id: a.id })).wait).toBe(true);
    expect((await f("poll", { code: n.code, secret: S })).asks).toEqual([{ id: a.id, pub: P }]);
    expect((await f("answer", { code: n.code, secret: S, id: a.id, pub: P, m: M })).status).toBe(200);
    expect(await f("get", { code: n.code, id: a.id })).toEqual({ status: 200, pub: P, m: M });
    expect((await f("poll", { code: n.code, secret: S })).asks).toEqual([]);
    await f("stop", { code: n.code, secret: S }); expect((await f("ask", { code: n.code, pub: P })).status).toBe(404);
  });
  it("nur wer den Code angelegt hat, sieht Anfragen, antwortet oder beendet", async () => {
    const f = setup(), n = await f("new", { secret: S }), x = "x".repeat(22), a = await f("ask", { code: n.code, pub: P });
    for (const w of ["poll", "stop", "answer"]) expect((await f(w, { code: n.code, secret: x, id: a.id, pub: P, m: M })).status).toBe(404);
    expect((await f("new", { secret: x, code: n.code, ms: 5000 })).status).toBe(409);
    expect((await f("get", { code: n.code, id: "falsch" })).status).toBe(404);
  });
  it("Durchprobieren wird gesperrt, auch mit richtigem Code danach; andere Anschlüsse nicht", async () => {
    const f = setup(), n = await f("new", { secret: S }), bad = n.code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 10; i++) expect((await f("ask", { code: bad, pub: P }, "2001:db8:1:2::" + i)).status).toBe(404);
    expect((await f("ask", { code: n.code, pub: P }, "2001:db8:1:2:9::9")).status).toBe(429);
    expect((await f("ask", { code: n.code, pub: P }, "5.6.7.8")).status).toBe(200);
  });
  it("fremde Seiten und Unsinn werden abgelehnt", async () => {
    const f = setup();
    expect((await f("new", { secret: S }, "1.1.1.1", "https://boese.example")).status).toBe(403);
    expect((await f("new", { secret: "kurz" })).status).toBe(400);
    expect((await f("new", null)).status).toBe(400);
  });
});
describe("Raum-Code: Seite", () => {
  it("Schreibweisen", () => { expect(cleanCode("482 913")).toBe("482913"); expect(isCode("482-913")).toBe(true); expect(isCode("48291")).toBe(false); expect(isCode("4829134")).toBe(false); });
  it("öffnet nur eigene Räume", () => {
    const live = `#live=${"a".repeat(14)}.${"b".repeat(22)}.${"c".repeat(22)}`;
    expect(targetOk({ page: "planung.html", hash: live })).toBe(true);
    expect(targetOk({ page: "besprechung.html", hash: "#r=abcdefghjk2345" })).toBe(true);
    for (const t of [null, {}, { page: "https://boese.example/planung.html", hash: live }, { page: "planung.html", hash: "#betreiber=1" }, { page: "planung.html", hash: live + "&owner=1" }, { page: "besprechung.html", hash: "#r=abcdefghjk2345&l=x" }]) expect(targetOk(t)).toBe(false);
  });
});

describe("Raumnummern sind frei von reservierten Codes", () => {
  it("enthalten nie die Folge 24 und bleiben sechsstellig", async () => {
    const { newRoomCode } = await import("../server/live/worker.js");
    const { OPERATOR_CODE } = await import("../src/live/operator");
    for (let i = 0; i < 20000; i++) { const n = newRoomCode(); expect(/^[1-9]\d{5}$/.test(n) && !n.includes("24") && n !== OPERATOR_CODE).toBe(true); }
    // Fällt der Zufall genau auf eine gesperrte Nummer, wird neu gezogen.
    const folge = [Number(OPERATOR_CODE) - 100000, 24000, 587613]; expect(newRoomCode(() => folge.shift()!)).toBe("687613");
  });
});
