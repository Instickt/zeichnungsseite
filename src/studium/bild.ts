/** Bild verkleinern und als eingebettetes PNG oder JPEG ablegen (nur auf dem Gerät) */
export async function ladeBild(datei: Blob): Promise<{ data: string; w: number; h: number }> {
  const m = await createImageBitmap(datei), f = Math.min(1, 2000 / Math.max(m.width, m.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(m.width * f)); c.height = Math.max(1, Math.round(m.height * f));
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(m, 0, 0, c.width, c.height);
  const png = /png|svg|gif/.test(datei.type) ? c.toDataURL("image/png") : "";
  return { data: png && png.length < 3_000_000 ? png : c.toDataURL("image/jpeg", 0.88), w: c.width, h: c.height };
}
