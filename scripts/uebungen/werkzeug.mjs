// Handgriffe für die Übungen: echte Mausklicks im laufenden Programm und Bilder mit nummerierten Marken.
import { chromium } from "playwright-core";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Dateien, die eine Übung speichert und eine spätere wieder öffnet */
const ABLAGE = join(tmpdir(), "bkb-uebungen");

const CHROME = process.env.CHROME_PATH ?? ["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
export const startBrowser = () => chromium.launch({ executablePath: CHROME, env: { ...process.env, LANG: "de_DE.UTF-8", LANGUAGE: "de" }, args: ["--lang=de-DE", "--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });

/** Öffnet einen Bereich in einem frischen Browser, so wie ihn jemand beim ersten Besuch sieht. */
export async function oeffnen(browser, base, seite, { vorher } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin", acceptDownloads: true, reducedMotion: "reduce" });
  if (vorher) await ctx.addInitScript(vorher);
  // Nur das Programm auf dem eigenen Rechner: keine gezählten Besuche, keine echten Räume
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^http/.test(u.protocol), (r) => r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(/gebaeude/.test(seite) ? 40000 : 20000); // das Haus in 3D rechnet hier ohne Grafikkarte und bremst auch die Übungen nebenan
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(new URL(seite, base).href);
  await page.waitForLoadState("networkidle").catch(() => {});
  return werkzeug(ctx, page, fehler);
}

/** Kundenansicht eines Lieferanten: dasselbe Bild mit schwarzer und weißer Farbe und mit dunkler Schrift (für helle Farben) aufnehmen, dazu merken, wo Logo und Name stehen */
async function inFarbe(page, clip) {
  const o = clip ?? { x: 0, y: 0 };
  const orte = await page.evaluate(({ x, y }) => {
    const s = document.createElement("style"); s.id = "ueb-ruhe"; s.textContent = "*, *::before, *::after { transition: none !important; animation-play-state: paused !important; caret-color: transparent !important; }"; document.head.append(s);
    const r = (b) => ({ x: Math.round(b.x - x), y: Math.round(b.y - y), b: Math.round(b.width), h: Math.round(b.height) }), oben = (e, b) => { const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!t && (e.contains(t) || t.contains(e)); };
    const logos = [...document.querySelectorAll('img[alt="Musterklima Großhandel"]')].filter((e) => e.checkVisibility() && oben(e, e.getBoundingClientRect())).map((e) => ({ ...r(e.getBoundingClientRect()), mitte: !!e.closest(".px-hello") })), namen = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const root = document.documentElement, hell = (e) => { root.classList.add("px-light"); const f = getComputedStyle(e).color; root.classList.remove("px-light"); return f; };
    while (w.nextNode()) { const n = w.currentNode, e = n.parentElement; if (!/Musterklima/.test(n.nodeValue) || !e.checkVisibility() || e.closest("script, style, option")) continue; const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); if (!b.width || !oben(e, b)) continue; const c = getComputedStyle(e), p = e.getBoundingClientRect(); namen.push({ ...r(b), x0: Math.round(p.x - x), b0: Math.round(p.width), t: n.nodeValue.trim().replace(/Musterklima( Großhandel)?/g, "{kurz}"), g: parseFloat(c.fontSize), fett: Number(c.fontWeight) >= 600, farbe: c.color, hell: hell(e), mitte: c.textAlign === "center", zeile: parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.3 }); e.dataset.uebName = e.style.color || "-"; e.style.setProperty("color", "transparent", "important"); }
    document.querySelectorAll("svg").forEach((q) => q.pauseAnimations?.());
    return { logos, namen };
  }, o);
  const nimm = async (f, hell = false) => { await page.evaluate(([f, hell]) => { document.documentElement.style.setProperty("--px", f); document.documentElement.classList.toggle("px-light", hell); }, [f, hell]); await page.waitForTimeout(80); return page.screenshot({ type: "png", clip, animations: "allow" }); };
  const jpg = await nimm("#000000"), weiss = await nimm("#ffffff"), dunkel = await nimm("#000000", true);
  await page.evaluate(() => { document.documentElement.style.setProperty("--px", "#0e7c86"); document.documentElement.classList.remove("px-light"); document.getElementById("ueb-ruhe").remove(); document.querySelectorAll("svg").forEach((q) => q.unpauseAnimations?.()); for (const e of document.querySelectorAll("[data-ueb-name]")) { e.style.removeProperty("color"); if (e.dataset.uebName !== "-") e.style.color = e.dataset.uebName; delete e.dataset.uebName; } });
  return { jpg, weiss, dunkel, ...(orte.logos.length ? { logos: orte.logos } : {}), ...(orte.namen.length ? { namen: orte.namen } : {}) };
}

function werkzeug(ctx, page, fehler) {
  const warte = (ms = 250) => page.waitForTimeout(ms);
  const k = {
    ctx, page, fehler, warte, bilder: [],
    klick: async (sel) => { await page.locator(sel).first().click(); await warte(); },
    /** Klick auf den sichtbaren Knopf mit genau dieser Beschriftung: schlägt fehl, sobald er im Programm anders heißt. */
    knopf: async (text, in_ = "body") => { await k.finde(text, in_).click(); await warte(); },
    finde: (text, in_ = "body") => page.locator(in_).locator("button:visible, a:visible, [role=tab]:visible, summary:visible, label:visible").filter({ hasText: new RegExp(`^[^\\p{L}\\d]*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s\\u00ad-]*")}[^\\p{L}\\d]*$`, "u") }).first(),
    feld: async (sel, wert, enter = true) => { const f = page.locator(sel).first(); await f.fill(wert); if (enter) await f.press("Enter"); await warte(); },
    taste: async (t) => { await page.keyboard.press(t); await warte(); },
    zieh: async (a, b, schritte = 12) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: schritte }); await page.mouse.up(); await warte(); },
    tipp: async (p) => { await page.mouse.move(p.x, p.y); await warte(60); await page.mouse.click(p.x, p.y); await warte(); },
    laden: async (tun) => { const [d] = await Promise.all([page.waitForEvent("download"), tun()]); return { name: d.suggestedFilename(), pfad: await d.path() }; },
    ablegen: (name, pfad) => { mkdirSync(ABLAGE, { recursive: true }); copyFileSync(pfad, join(ABLAGE, name)); },
    abgelegt: (name) => join(ABLAGE, name),
    pruefe: (was, ok, ist = "") => { if (!ok) throw new Error(`Prüfung „${was}“ stimmt nicht${ist === "" ? "" : `: ${ist}`}`); },
    /** 2D und Leitungsplan: Punkt in mm auf dem Bildschirm */
    mm: (x, y, app = "__app") => page.evaluate(([x, y, app]) => { const { canvas } = window[app], r = canvas.svg.getBoundingClientRect(), s = canvas.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y, app]),
    /**
     * Bild aufnehmen. marken: [Selektor | Locator | {x,y}] (bekommen die Nummer des Schritts, bei mehreren a, b, c), um: Selektoren, die ganz ins Bild sollen,
     * rand: Luft drumherum, oder ausschnitt: [x, y, b, h] in Bildpunkten. Alle Bilder bekommen dasselbe Seitenverhältnis (form).
     */
    bild: async ({ marken = [], um, rand = 18, ausschnitt, form = 1.6, warte: w = 350 } = {}) => {
      await warte(w);
      await page.evaluate(() => document.querySelectorAll("#toast, .toast").forEach((t) => (t.style.visibility = "hidden")));
      const kasten = async (z) => { if (z && typeof z === "object" && "x" in z) return { x: z.x, y: z.y, width: z.width ?? 0, height: z.height ?? 0 }; const l = typeof z === "string" ? page.locator(z).first() : z; const b = await l.boundingBox(); if (!b) throw new Error(`Nicht zu sehen: ${z}`); return b; };
      const ziele = []; for (const [i, z] of marken.entries()) ziele.push({ n: `${k.nr ?? ""}${marken.length > 1 ? "abcdef"[i] : ""}`, ...(await kasten(z)) });
      const sicht = page.viewportSize();
      for (const z of ziele) if (z.x < 0 || z.y < 0 || z.x + z.width > sicht.width || z.y + z.height > sicht.height) throw new Error(`Marke ${z.n} liegt außerhalb vom Bildschirm`);
      let clip;
      if (ausschnitt) clip = { x: ausschnitt[0], y: ausschnitt[1], width: ausschnitt[2], height: ausschnitt[3] };
      if (ausschnitt) for (const z of ziele) { const l = Math.min(clip.x, z.x - 24), o = Math.min(clip.y, z.y - 24); clip = { x: l, y: o, width: Math.max(clip.x + clip.width, z.x + z.width + 24) - l, height: Math.max(clip.y + clip.height, z.y + z.height + 24) - o }; }
      if (!ausschnitt && um) { const b = [...ziele]; for (const u of um) b.push(await kasten(u)); const x = Math.min(...b.map((q) => q.x)) - rand, y = Math.min(...b.map((q) => q.y)) - rand; clip = { x, y, width: Math.max(...b.map((q) => q.x + q.width)) + rand - x, height: Math.max(...b.map((q) => q.y + q.height)) + rand - y }; }
      if (clip) { // auf das gemeinsame Seitenverhältnis erweitern, dann ins Fenster schieben
        const v = page.viewportSize(), W = Math.min(v.width, Math.max(clip.width, clip.height * form)), H = Math.min(v.height, Math.max(clip.height, W / form));
        const x = Math.min(v.width - W, Math.max(0, clip.x - (W - clip.width) / 2)), y = Math.min(v.height - H, Math.max(0, clip.y - (H - clip.height) / 2));
        clip = { x, y, width: W, height: H };
      }
      await page.evaluate(([ziele, clip]) => {
        const l = document.createElement("div"); l.id = "ueb-marken"; l.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647"; if (l.popover !== undefined) l.popover = "manual";
        l.style.cssText += ";margin:0;border:0;padding:0;background:none;width:100vw;height:100vh;max-width:none;max-height:none;overflow:visible";
        const f = Math.min(1.8, Math.max(1, (clip?.width ?? innerWidth) / 720)), G = 26 * f; // im Heft sind alle Marken gleich gut lesbar
        for (const z of ziele) {
          const eng = ziele.some((q) => q !== z && q.x < z.x + z.width + 28 * f && q.x + q.width > z.x + z.width - 12 && q.y < z.y + 12 && q.y + q.height > z.y - 16); // rechts daneben sitzt schon die nächste Marke
          const punkt = z.width < 3; const klein = z.width < 34; let bx = klein ? z.x - 10 - G : eng ? z.x - 16 * f : z.x + z.width - 12 * f, by = klein ? z.y + z.height / 2 - G / 2 : z.y - 16 * f;
          if (punkt) { l.insertAdjacentHTML("beforeend", `<i style="position:absolute;left:${z.x - 7}px;top:${z.y - 7}px;width:14px;height:14px;border:3px solid var(--px, #ff8a1f);border-radius:50%;box-sizing:border-box;box-shadow:0 0 0 2px #0008"></i>`); bx = z.x + 8; by = z.y - 8 - G; }
          else l.insertAdjacentHTML("beforeend", `<i style="position:absolute;left:${z.x - 4}px;top:${z.y - 4}px;width:${z.width + 8}px;height:${z.height + 8}px;border:3px solid var(--px, #ff8a1f);border-radius:9px;box-sizing:border-box;box-shadow:0 0 0 2px #0006"></i>`);
          const min = { x: clip?.x ?? 0, y: clip?.y ?? 0 }; bx = Math.min(min.x + (clip?.width ?? innerWidth) - 36 * f, Math.max(min.x + 2, bx)); by = Math.max(min.y + 2, by);
          l.insertAdjacentHTML("beforeend", `<b style="position:absolute;left:${bx}px;top:${by}px;min-width:${G}px;height:${G}px;padding:0 ${z.n.length > 1 ? 6 * f : 0}px;box-sizing:border-box;border-radius:${G / 2}px;background:var(--px, #ff8a1f);color:var(--px-on, #1a1206);font:700 ${16 * f}px/${G}px Inter,Arial,sans-serif;text-align:center;box-shadow:0 1px 5px #000a">${z.n}</b>`);
        }
        document.documentElement.append(l); l.showPopover?.();
      }, [ziele, clip]);
      const jpg = await page.screenshot({ type: "jpeg", quality: 84, clip, animations: "allow" });
      const extra = (await page.evaluate(() => document.documentElement.classList.contains("px"))) ? await inFarbe(page, clip) : {};
      await page.evaluate(() => document.getElementById("ueb-marken")?.remove());
      const v = clip ?? page.viewportSize();
      return { jpg, b: v.width, h: v.height, ...extra };
    },
  };
  return Object.assign(k, {
    /** Bild aus einem anderen Tab (gleiche Nummerierung) */
    bildVon: (tab, o) => { const z = werkzeug(ctx, tab, fehler); z.nr = k.nr; return z.bild(o); },
    /** Zweite Person: eigener Browser, damit nichts Gespeichertes geteilt wird */
    gast: async (url) => { const c = await ctx.browser().newContext({ viewport: { width: 1000, height: 700 }, locale: "de-DE" }); ctx.on("close", () => c.close().catch(() => {})); await c.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^http/.test(u.protocol), (r) => r.abort()); const p = await c.newPage(); p.setDefaultTimeout(8000); await p.goto(url); return p; },
  });
}
