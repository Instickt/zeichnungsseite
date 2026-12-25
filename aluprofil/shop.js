/** Sägeliste und Verbinder als Link zur Shop-Seite „Aluprofile auf Maß“. Form: I40S-735-4_I40D-1200-2~winkel-I40-24. Gelesen wird sie dort in alukern.js. */
import { capCount } from "./engine.js";
/** Aus dem Shop geöffnet (?shop): keine fremden Preise zeigen, dafür der Weg in den Warenkorb. */
export const FROM_SHOP = typeof location !== "undefined" && new URLSearchParams(location.search).has("shop");
const SHOP = "https://www.shop-bkb.de/aluprofile-zuschnitt";
export function shopLink(M, L) {
  const s = M.st.sys, parts = new Map(), put = (art, key, n) => { if (n > 0) parts.set(`${art}-${key}`, (parts.get(`${art}-${key}`) ?? 0) + n); };
  const nb = M.brackets.length, n45 = M.hinges.filter((h) => h.kind === "45").length, ng = M.hinges.length - n45, big = n45 + ng, own = ["I40", "B45", "D40", "O45", "A20", "C30"].includes(s) ? big : 0, slot = 2 * nb + own, caps = capCount(M), feet = M.feet.length;
  put("winkel", s, nb); if (s !== "B20") put("fix45", s, n45); put("gelenk", s, ng); put("stein", s, slot); if (s === "B30") put("stein", "B30G", big); // Gelenk und 45°-Verbinder brauchen am 30er Profil M8
  put("schraube", { B45: "I40", D40: "I40", O45: "I40", A20: "B20", C30: "B30" }[s] ?? s, slot);
  if (feet && M.feet[0].wheel) put("rolle", ["B20", "A20"].includes(s) ? "B20" : "I40", feet); else if (!["B20", "A20", "C30"].includes(s)) put("fuss", { B30: "I40", O45: "I40", D40: "B45" }[s] ?? s, feet);
  put("kappe", s, caps.S); put("kappe", `${s}D`, caps.D);
  const cuts = L.cuts.map((c) => `${s}${c.dbl ? "D" : "S"}-${Math.round(c.len)}-${c.n}`);
  return `${SHOP}?liste=${cuts.join("_")}~${[...parts].map(([k, n]) => `${k}-${n}`).join("_")}`;
}
