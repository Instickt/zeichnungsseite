/** Baut im Browser ein vollständig bemaßtes Beispielteil auf (über die normale Oberfläche). */
import { dragMm } from "./helpers.mjs";
export async function buildPlate(page) {
  await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 3.5; c.viewport.center = { x: 60, y: 30 }; c.render(); });
  await page.click('[data-tool="rect"]');
  await dragMm(page, [0, 0], [100, 60]);
  await page.fill("#edge-0", "120"); await page.press("#edge-0", "Enter");
  await page.fill("#edge-1", "50,8"); await page.press("#edge-1", "Enter");
  await page.click('.edge-item:has(#edge-2) button:has-text("übernehmen")');
  await page.click('.edge-item:has(#edge-3) button:has-text("übernehmen")');
  await page.click('[data-tool="hole"]');
  await dragMm(page, [30, 25], [35, 25]);
  await page.fill("#hole-d", "8,5"); await page.press("#hole-d", "Enter");
  await page.fill("#hole-x", "20"); await page.fill("#hole-y", "25,4");
  await page.click('button:has-text("Lage setzen")');
  await page.click('[data-tool="hole"]'); // nach dem Anlegen steht das Werkzeug wieder auf „Auswählen“
  await dragMm(page, [95, 25], [99, 25]);
  await page.fill("#hole-d", "8,5"); await page.press("#hole-d", "Enter");
  await page.fill("#hole-x", "100"); await page.fill("#hole-y", "25,4");
  await page.click('button:has-text("Lage setzen")');
  await page.click('[data-tool="select"]');
  await page.keyboard.press("Escape");
  await page.fill("#meta-title", "Halteplatte");
  await page.fill("#meta-material", "S235JR");
  await page.fill("#meta-thickness", "5");
  await page.press("#meta-thickness", "Tab");
}
