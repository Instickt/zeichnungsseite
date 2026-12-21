/** Spaltenüberschrift an jede Zelle hängen (data-label) – auf dem Handy werden die Zeilen dann als Karten gezeigt. */
export function labelCells(table: HTMLTableElement): HTMLTableElement {
  const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent?.trim() ?? "");
  for (const tr of table.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => { if (heads[i]) (td as HTMLElement).dataset.label = heads[i]; });
  return table;
}

/** Handy: Knöpfe der Kopfzeile eines großen Fensters in eine wischbare Zeile (Titel und Auswahl bleiben oben). */
export function headRow(head: HTMLElement): void {
  if (!document.documentElement.classList.contains("m") || head.querySelector(".m-headrow")) return;
  const row = document.createElement("div");
  row.className = "m-headrow";
  for (const b of [...head.children]) if (b.tagName === "BUTTON" || (b.tagName === "LABEL" && !b.querySelector("select"))) row.append(b);
  head.append(row);
}
