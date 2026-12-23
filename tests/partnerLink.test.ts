import { expect, it } from "vitest";
import { linkBase } from "../src/partner/remote";

it("Kundenlinks aus dem Shop heraus nennen den Shop nicht", () => {
  for (const h of ["www.shop-bkb.de", "shop-bkb.de"]) expect(linkBase(h)).toBe("https://instickt.github.io/zeichnungsseite/planung.html?k=");
  for (const h of ["instickt.github.io", "localhost", "nicht-shop-bkb.de"]) expect(linkBase(h)).toBe("");
});
