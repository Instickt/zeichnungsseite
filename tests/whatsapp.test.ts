import { describe, expect, it } from "vitest";
import { whatsappUrl } from "../src/whatsapp";

describe("WhatsApp-Knopf", () => {
  const link = "https://instickt.github.io/zeichnungsseite/struktur.html#live=abc.key.tok&x=1";
  it("Links mit Schlüssel gehen nur an die App, nie über wa.me", () => {
    expect(whatsappUrl(link, true).startsWith("whatsapp://send?text=")).toBe(true);
  });
  it("der Teil hinter # und & bleibt erhalten", () => {
    for (const k of [true, false]) expect(new URL(whatsappUrl(link, k)).searchParams.get("text")).toBe(link);
  });
});
