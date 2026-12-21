import { describe, expect, it } from "vitest";
import { parseHash, restZeit, roomLink, opLink, dauerText, grundText } from "../src/besprechung/api";
// @ts-expect-error – reines JavaScript für Cloudflare
import { cleanRules, cleanMax, startRechte, sperrEnde, sperreAktiv, DAUER, iceServers, resetIceCache } from "../server/besprechung/worker.js";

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
    resetIceCache();
    const list = await iceServers({}, () => { throw new Error("darf nicht gerufen werden"); });
    expect(JSON.stringify(list)).toContain("stun:stun.cloudflare.com:3478");
    expect(JSON.stringify(list)).not.toContain("turn:");
  });
  it("mit Schlüssel: kurzlebige TURN-Zugänge, Port 53 fällt weg, Fehler fällt auf STUN zurück", async () => {
    resetIceCache();
    let called = "";
    const fake = (async (url: string, init: RequestInit) => {
      called = `${url} ${(init.headers as Record<string, string>).Authorization}`;
      return new Response(JSON.stringify({ iceServers: [
        { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
        { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" },
      ] }), { status: 201 });
    }) as unknown as typeof fetch;
    const list = await iceServers({ TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok" }, fake);
    expect(called).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate-ice-servers Bearer tok");
    const urls = list.flatMap((x: { urls: string[] }) => x.urls);
    expect(urls).toContain("turns:turn.cloudflare.com:443?transport=tcp");
    expect(urls.some((u: string) => u.includes(":53"))).toBe(false);
    resetIceCache();
    const bad = await iceServers({ TURN_KEY_ID: "kid", TURN_KEY_TOKEN: "tok" }, (async () => new Response("x", { status: 401 })) as unknown as typeof fetch);
    expect(JSON.stringify(bad)).not.toContain("turn:");
  });
});
