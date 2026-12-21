import { describe, expect, it } from "vitest";
import { parseHash, restZeit, roomLink, opLink, dauerText, grundText } from "../src/besprechung/api";
// @ts-expect-error – reines JavaScript für Cloudflare
import { cleanRules, cleanMax, startRechte, sperrEnde, sperreAktiv, DAUER } from "../server/besprechung/worker.js";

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
