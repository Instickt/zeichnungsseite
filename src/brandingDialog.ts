/**
 * Knopf „Mein Logo“ in der Kopfleiste jeder Seite und der zugehörige Dialog.
 * Logo und Firmenname bleiben im Browser auf diesem Gerät.
 */
import { applyBrandBar, loadBrand, prepareLogo, saveBrand, type Brand } from "./branding";

export function setupBranding(onChange?: (b: Brand) => void): { open: () => void } {
  applyBrandBar();
  const bar = document.querySelector(".bkb-titlebar");
  const dlg = document.createElement("dialog");
  dlg.id = "brand-dlg";
  dlg.className = "brand-dlg";
  dlg.setAttribute("aria-labelledby", "brand-dlg-title");
  document.body.append(dlg);

  const open = () => { render(); if (!dlg.open) dlg.showModal(); };
  if (bar && !document.getElementById("btn-brand")) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "btn-brand"; btn.className = "btn-brand";
    btn.title = "Eigenes Firmenlogo und Firmennamen für Zeichnungen, Pläne und Berichte festlegen";
    btn.textContent = "Mein Logo";
    btn.addEventListener("click", open);
    const search = bar.querySelector(".bkb-search");
    if (search) bar.insertBefore(btn, search); else bar.append(btn);
  }

  let msg = "";
  function render() {
    const b = loadBrand();
    dlg.replaceChildren();
    const form = document.createElement("form");
    form.method = "dialog";
    form.innerHTML = `
      <h2 id="brand-dlg-title">Mein Logo</h2>
      <p class="help">Dein Logo und dein Firmenname erscheinen auf allem, was du hier erzeugst: im Schriftfeld der Zeichnung (PDF/SVG), auf Plänen und Stücklisten, oben rechts im Kühllast-Bericht und in Angebot und Rechnung. So sieht es für deine Kunden aus wie dein eigenes Programm.</p>
      <p class="help brand-privacy">Logo und Name werden nur in diesem Browser auf diesem Gerät gespeichert und nirgends hochgeladen.</p>
      <div class="brand-grid">
        <label class="field"><span>Logo (PNG, JPG oder SVG)</span><input type="file" id="brand-logo" accept="image/png,image/jpeg,image/svg+xml,image/webp"></label>
        <div class="brand-prev" id="brand-prev"></div>
        <label class="field"><span>Firmenname</span><input type="text" id="brand-name" autocomplete="organization" placeholder="z. B. Muster Kältetechnik GmbH"></label>
        <label class="check"><input type="checkbox" id="brand-bar"> Firmenname und Logo oben in der Leiste statt „bkbCAD X“ zeigen</label>
      </div>
      <p class="brand-msg" id="brand-msg" role="status"></p>
      <div class="brand-actions">
        <button type="button" id="brand-logo-del">Logo entfernen</button>
        <button type="submit" class="primary" id="brand-close">Fertig</button>
      </div>`;
    dlg.append(form);
    const $ = <T extends HTMLElement>(id: string) => form.querySelector<T>(`#${id}`)!;
    const prev = $("brand-prev");
    if (b.logo) { const im = document.createElement("img"); im.src = b.logo; im.alt = "Dein Logo"; prev.append(im); }
    else prev.textContent = b.name ? "Noch kein Logo – dein Firmenname wird als Text gezeigt." : "Noch kein Logo hochgeladen.";
    const name = $<HTMLInputElement>("brand-name"); name.value = b.name;
    const barChk = $<HTMLInputElement>("brand-bar"); barChk.checked = b.showInBar;
    const del = $<HTMLButtonElement>("brand-logo-del"); del.hidden = !b.logo;
    const m = $("brand-msg"); m.textContent = msg; msg = "";
    const commit = (nb: Brand, note?: string) => {
      const err = saveBrand(nb);
      msg = err ?? note ?? "Gespeichert.";
      applyBrandBar(document, loadBrand());
      onChange?.(loadBrand());
      render();
    };
    $<HTMLInputElement>("brand-logo").addEventListener("change", async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        const r = await prepareLogo(f);
        commit({ ...loadBrand(), logo: r.dataUrl, logoFormat: r.format, logoAspect: r.aspect }, "Logo gespeichert.");
      } catch (err) { msg = err instanceof Error ? err.message : "Das Logo konnte nicht gelesen werden."; render(); }
    });
    name.addEventListener("change", () => commit({ ...loadBrand(), name: name.value }));
    barChk.addEventListener("change", () => commit({ ...loadBrand(), showInBar: barChk.checked }));
    del.addEventListener("click", () => commit({ ...loadBrand(), logo: "", logoFormat: "" }, "Logo entfernt."));
  }
  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener("storage", (e) => { if (e.key && e.key.startsWith("bkbcadx-")) { applyBrandBar(); onChange?.(loadBrand()); } });
  return { open };
}
