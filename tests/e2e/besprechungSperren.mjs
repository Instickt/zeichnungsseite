/**
 * Sperren als Betreiber – am Handy mit echten Fingertipps und am PC:
 * Übersicht → Raum → Person → Dauer → „Rauswerfen und sperren“, Person fliegt raus und kommt nicht wieder hinein.
 * Außerdem: im Raum beigetreten über die Kachel sperren.
 */
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787";
const CODE = process.env.BETREIBER_CODE ?? "testcode123";
const SHOTS = process.env.SHOTS ?? "";
const r = reporter();
const url = (hash = "") => new URL(`besprechung.html?server=${encodeURIComponent(API)}${hash}`, BASE).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const errors = [];
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); };

async function page(mobile, dev) {
  const ctx = await browser.newContext({ ...(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }), permissions: ["camera", "microphone"] });
  if (dev) await ctx.addInitScript((d) => { localStorage.setItem("bkb-besprechung-geraet", d); }, dev);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  const cdp = mobile ? await ctx.newCDPSession(p) : null;
  p.tap = async (sel) => {
    const loc = typeof sel === "string" ? p.locator(sel).first() : sel;
    await loc.scrollIntoViewIfNeeded();
    if (!cdp) { await loc.click(); return; }
    const b = await loc.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await p.waitForTimeout(60);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(300);
  };
  return p;
}
async function room(title) {
  const lead = await page(false);
  await lead.goto(url());
  await lead.waitForSelector("#mt-create");
  await lead.fill("#mt-title", title);
  await lead.fill("#mt-name", "Leitung");
  // ohne Warteraum, damit der Gast direkt drin ist
  const wr = lead.locator(".mt-sw", { hasText: "Warteraum" }).locator("input");
  if (await wr.isChecked()) await lead.locator(".mt-sw", { hasText: "Warteraum" }).click();
  await lead.click("#mt-create");
  await lead.waitForSelector("#mt-join");
  await lead.click("#mt-join");
  await lead.waitForSelector(".mt-tile");
  const id = await lead.evaluate(() => /r=([A-Za-z0-9]+)/.exec(location.hash)?.[1]);
  return { lead, id };
}
async function guest(id, name, dev) {
  const g = await page(false, dev);
  await g.goto(url(`#r=${id}`));
  await g.waitForSelector("#mt-join");
  await g.fill("#mt-lobby-name", name);
  await g.click("#mt-join");
  await g.waitForSelector(".mt-tile[data-id]");
  return g;
}

for (const mobile of [true, false]) {
  const L = mobile ? "Handy" : "PC";
  const { id } = await room(`Sperrtest ${L}`);
  const dev = `dev-troll-${mobile ? "h" : "p"}-0001`;
  const g = await guest(id, `Troll ${L}`, dev);
  const op = await page(mobile);
  await op.goto(url(`#betreiber=${CODE}`));
  await op.waitForSelector(`.mt-op-ri[data-room="${id}"]`, { timeout: 15000 });
  await op.tap(`.mt-op-ri[data-room="${id}"]`);
  const chip = op.locator(".mt-chip", { hasText: `Troll ${L}` });
  await chip.waitFor({ timeout: 8000 }).catch(() => {});
  r.check(`${L}: Raum antippen zeigt die Personen`, (await chip.count()) === 1);
  await shot(op, `sperren-${L}-1`);
  if (await chip.count()) {
    await op.tap(chip);
    const dlg = await op.waitForSelector(".mt-ban", { timeout: 4000 }).then(() => true).catch(() => false);
    r.check(`${L}: Person antippen öffnet „Sperren“`, dlg);
    await shot(op, `sperren-${L}-2`);
    if (dlg) {
      await op.tap('[data-dauer="1w"]');
      r.check(`${L}: Dauer „1 Woche“ wählbar`, (await op.getAttribute('[data-dauer="1w"]', "aria-checked")) === "true");
      await op.tap("#mt-ban-go");
      const out = await g.waitForSelector("text=Kein Zutritt", { timeout: 6000 }).then(() => true).catch(() => false);
      await shot(op, `sperren-${L}-3`);
      r.check(`${L}: Gesperrte Person fliegt raus`, out);
      const t = await op.textContent("#meet-toast").catch(() => "");
      if (!out) console.log(L, "Toast:", t);
      // kommt nicht wieder hinein
      const again = await page(false, dev);
      await again.goto(url(`#r=${id}`));
      await again.waitForSelector("#mt-join");
      await again.fill("#mt-lobby-name", "Troll neu");
      await again.click("#mt-join");
      r.check(`${L}: Gesperrte Person kommt nicht wieder hinein`, await again.waitForSelector("text=Kein Zutritt", { timeout: 6000 }).then(() => true).catch(() => false));
      await op.tap("#mt-op-tab-sperren");
      await op.waitForSelector("#mt-bans tr[data-ban]", { timeout: 4000 }).catch(() => {});
      r.check(`${L}: steht in der Sperrliste`, (await op.textContent("#mt-op-body")).includes(`Troll ${L}`));
      // aufräumen: entsperren
      const row = op.locator("#mt-bans tr[data-ban]", { hasText: `Troll ${L}` }).locator(".mt-green-o");
      if (await row.count()) await op.tap(row);
    }
  }
}

// im Raum (sichtbar beigetreten) über die Kachel sperren
{
  const { id } = await room("Sperrtest Kachel");
  const g = await guest(id, "Kachel-Troll", "dev-troll-k-0001");
  const op = await page(true);
  await op.goto(url(`#betreiber=${CODE}`));
  await op.waitForSelector(`.mt-op-ri[data-room="${id}"]`, { timeout: 15000 });
  await op.goto(url(`#r=${id}&op=1`));
  await op.waitForSelector("#mt-join");
  await op.tap("#mt-join");
  await op.waitForSelector(".mt-tile", { timeout: 8000 });
  const tid = await op.evaluate(() => window.__meet().peers.find((p) => p.name === "Kachel-Troll")?.id);
  await op.tap(`.mt-tile[data-id="${tid}"]`);
  const ban = op.locator(".mt-pop .mt-act", { hasText: "Sperren" });
  r.check("Im Raum: Kachel antippen zeigt „Sperren …“", (await ban.count()) === 1);
  if (await ban.count()) {
    await op.tap(ban);
    await op.waitForSelector(".mt-ban", { timeout: 4000 }).catch(() => {});
    await op.tap("#mt-ban-go");
    r.check("Im Raum: Person fliegt raus", await g.waitForSelector("text=Kein Zutritt", { timeout: 6000 }).then(() => true).catch(() => false));
  }
}

r.check("Keine Fehler auf den Seiten", errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
process.exit(r.finish());
