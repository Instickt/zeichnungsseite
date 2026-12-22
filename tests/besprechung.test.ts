import { describe, expect, it } from "vitest";
import { parseHash, restZeit, roomLink, opLink, dauerText, grundText } from "../src/besprechung/api";
// @ts-expect-error – reines JavaScript für Cloudflare
import { cleanRules, cleanMax, startRechte, sperrEnde, sperreAktiv, DAUER, iceServers, TURN_CONF, turnUsage, monthStart, limitGb, sec } from "../server/besprechung/worker.js";

describe("Besprechung – Adresse", () => {
  it("liest Raum, Leitungs-Code und Betreiber-Code", () => {
    expect(parseHash("#r=Abc123Defg45")).toEqual({ room: "Abc123Defg45" });
    expect(parseHash("#r=Abc123Defg45&l=abcdefghijklmnopqrstuvwx")).toEqual({ room: "Abc123Defg45", leit: "abcdefghijklmnopqrstuvwx" });
    expect(parseHash("#betreiber=240712")).toEqual({ betreiber: "240712" });
    expect(parseHash("#r=kurz")).toEqual({});
    expect(parseHash("#r=<script>")).toEqual({});
  });
  it("baut Links im selben Ordner", () => {
    expect(roomLink("Abc123Defg45", { origin: "https://x.example", pathname: "/zeichnungsseite/zeichnen.html" })).toBe("https://x.example/zeichnungsseite/besprechung.html#r=Abc123Defg45");
    expect(opLink("1234", { origin: "https://x.example", pathname: "/a/" })).toBe("https://x.example/a/besprechung.html#betreiber=1234");
  });
  it("zeigt Restzeit und Texte", () => {
    const now = 1_000_000_000_000;
    expect(restZeit(0, now)).toBe("für immer");
    expect(restZeit(now + 5 * 3600e3, now)).toBe("noch 5 Std.");
    expect(restZeit(now + 3 * 86400e3, now)).toBe("noch 3 Tage");
    expect(restZeit(now - 1, now)).toBe("abgelaufen");
    expect(dauerText("1w")).toBe("1 Woche");
    expect(grundText("missbrauch")).toMatch(/Kindesmissbrauch/);
  });
});

describe("Besprechung – Server-Regeln", () => {
  it("höchstens 6 Personen, mindestens 2", () => {
    expect(cleanMax(15)).toBe(6);
    expect(cleanMax(1)).toBe(2);
    expect(cleanMax("4")).toBe(4);
    expect(cleanMax("x")).toBe(6);
  });
  it("Spielregeln mit sicheren Standardwerten", () => {
    expect(cleanRules({})).toEqual({ warteraum: true, neuStumm: true, chat: true, kamera: true, bildschirm: false });
    expect(cleanRules({ chat: false, bildschirm: true }).chat).toBe(false);
  });
  it("Rechte einer neuen Person folgen den Spielregeln", () => {
    expect(startRechte(cleanRules({ chat: false }), "teil").chatten).toBe(false);
    expect(startRechte(cleanRules({ chat: false }), "leitung").chatten).toBe(true);
  });
  it("Sperrdauer: 24 Std., 1 Woche, 1 Monat, für immer", () => {
    const now = 1_000_000;
    expect(sperrEnde("24h", now)).toBe(now + DAUER["24h"]);
    expect(sperrEnde("1w", now)).toBe(now + 7 * 86400e3);
    expect(sperrEnde("1m", now)).toBe(now + 30 * 86400e3);
    expect(sperrEnde("immer", now)).toBe(0);
    expect(sperreAktiv({ until: 0 }, now)).toBe(true);
    expect(sperreAktiv({ until: now - 1 }, now)).toBe(false);
  });
});

describe("Wege zwischen den Geräten (TURN)", () => {
  it("ohne TURN-Schlüssel nur STUN", async () => {
    const list = await iceServers({}, () => { throw new Error("darf nicht gerufen werden"); });
    expect(JSON.stringify(list)).toContain("stun:stun.cloudflare.com:3478");
    expect(JSON.stringify(list)).not.toContain("turn:");
  });
  it("mit Schlüssel: kurzlebige Zugänge je Raum, Port 53 fällt weg, Fehler fällt auf STUN zurück", async () => {
    let called = ""; let body = "";
    const fake = (async (url: string, init: RequestInit) => {
      called = `${url} ${(init.headers as Record<string, string>).Authorization}`; body = String(init.body);
      return new Response(JSON.stringify({ iceServers: [
        { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
        { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" },
      ] }), { status: 201 });
    }) as unknown as typeof fetch;
    const list = await iceServers({ TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok" }, fake, "AbCdEf123456");
    expect(called).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate-ice-servers Bearer tok");
    expect(JSON.parse(body)).toEqual({ ttl: TURN_CONF["ttl"], customIdentifier: "raum-AbCdEf123456" });
    expect(TURN_CONF.ttl).toBeLessThanOrEqual(4 * 3600);
    const urls = list.flatMap((x: { urls: string[] }) => x.urls);
    expect(urls).toContain("turns:turn.cloudflare.com:443?transport=tcp");
    expect(urls.some((u: string) => u.includes(":53"))).toBe(false);
    const bad = await iceServers({ TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok" }, (async () => new Response("x", { status: 401 })) as unknown as typeof fetch);
    expect(JSON.stringify(bad)).not.toContain("turn:");
  });
});

describe("Kostensicherung TURN", () => {
  const env = { TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok", CF_ACCOUNT_ID: "acc", CF_ANALYTICS_TOKEN: "ana" };
  const answer = (groups: unknown, status = 200) => (async () => new Response(JSON.stringify({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: groups }] } } }), { status })) as unknown as typeof fetch;
  const now = Date.UTC(2026, 11, 21, 12);
  it("Monatsanfang in UTC", () => { expect(monthStart(now)).toBe("2026-12-01"); expect(monthStart(Date.UTC(2027, 0, 1, 0, 5))).toBe("2027-01-01"); });
  it("ohne Analytics-Zugang: im Zweifel aus", async () => {
    expect((await turnUsage({ TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok" }, answer([]), now)).ok).toBe(false);
    expect((await turnUsage({}, answer([]), now)).ok).toBe(false);
  });
  it("eingefügte Geheimnisse mit Zeilenumbruch am Ende funktionieren trotzdem", async () => {
    expect(sec({ X: " abc\n" }, "X")).toBe("abc");
    let auth = "", sent = "";
    const f = (async (_u: string, init: RequestInit) => { auth = String((init.headers as Record<string, string>).Authorization); sent = String(init.body); return answer([])("", {}); }) as unknown as typeof fetch;
    expect((await turnUsage({ ...env, CF_ANALYTICS_TOKEN: "ana\n", CF_ACCOUNT_ID: " acc " }, f, now)).ok).toBe(true);
    expect(auth).toBe("Bearer ana");
    expect(JSON.parse(sent).variables.a).toBe("acc");
  });
  it("unter der Grenze an, darüber aus (hinein + hinaus gezählt)", async () => {
    let sent = "";
    const f = (async (_u: string, init: RequestInit) => { sent = String(init.body); return answer([{ sum: { egressBytes: 300e9, ingressBytes: 100e9 } }, { sum: { egressBytes: 50e9, ingressBytes: 0 } }])("", {}); }) as unknown as typeof fetch;
    const u = await turnUsage(env, f, now);
    expect(u).toMatchObject({ ok: true, usedGb: 450, limitGb: TURN_CONF.limitGb });
    expect(JSON.parse(sent).variables).toEqual({ a: "acc", from: "2026-12-01", to: "2026-12-21" });
    const over = await turnUsage(env, answer([{ sum: { egressBytes: 500e9, ingressBytes: 250e9 } }]), now);
    expect(over.ok).toBe(false);
    expect((await turnUsage({ ...env, TURN_LIMIT_GB: "100" }, answer([{ sum: { egressBytes: 150e9, ingressBytes: 0 } }]), now)).ok).toBe(false);
    expect(limitGb({ TURN_LIMIT_GB: "5000" })).toBe(TURN_CONF.limitGb); // nie über den Freibetrag hinaus einstellbar
  });
  it("Fehler der Schnittstelle: aus", async () => {
    expect((await turnUsage(env, answer(null), now)).ok).toBe(false);
    expect((await turnUsage(env, answer([], 403), now)).ok).toBe(false);
    expect((await turnUsage(env, (async () => new Response(JSON.stringify({ errors: [{ message: "not authorized" }], data: null }))) as unknown as typeof fetch, now)).reason).toContain("not authorized");
    expect((await turnUsage(env, (async () => { throw new Error("netz"); }) as unknown as typeof fetch, now)).ok).toBe(false);
  });
});
