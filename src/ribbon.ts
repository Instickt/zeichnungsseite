import { icon } from "./icons";
import { currentArea, mountAreaTodos } from "./areaTodos";
/**
 * bkbCAD X: Menüband (Register „Start“/„Ansicht“), Befehlssuche (Strg+Q)
 * und Sprungregister in der Eigenschaften-Leiste. Alles läuft nur im Browser.
 */

/** Register im Menüband umschalten; Weiterleitungs- und Umschaltknöpfe verbinden. */
export function setupRibbon(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>("[data-ribbon]")];
  const show = (name: string) => {
    for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.ribbon === name));
    for (const g of document.querySelectorAll<HTMLElement>("[data-ribbon-panel]")) g.hidden = g.dataset.ribbonPanel !== name;
  };
  for (const t of tabs) t.addEventListener("click", () => show(t.dataset.ribbon!));

  // Knopf löst einen anderen (vorhandenen) Knopf aus, z. B. Zoom in der Ansicht-Leiste
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-forward]")) {
    b.addEventListener("click", () => document.getElementById(b.dataset.forward!)?.click());
  }
  // Knopf schaltet ein Kästchen (Raster, Fang, Skizze) und zeigt dessen Zustand
  const toggles = [...document.querySelectorAll<HTMLButtonElement>("[data-toggle-for]")];
  const sync = () => {
    for (const b of toggles) {
      const c = document.getElementById(b.dataset.toggleFor!) as HTMLInputElement | null;
      if (c) b.setAttribute("aria-pressed", String(c.checked));
    }
  };
  for (const b of toggles) {
    const c = document.getElementById(b.dataset.toggleFor!) as HTMLInputElement | null;
    if (!c) continue;
    b.addEventListener("click", () => {
      c.checked = !c.checked;
      c.dispatchEvent(new Event("change", { bubbles: true }));
    });
    c.addEventListener("change", sync);
  }
  sync();
  // Weiterleitungsknopf spiegelt den Ein/Aus-Zustand seines Ziels (z. B. Seitenleiste)
  for (const fwd of document.querySelectorAll<HTMLButtonElement>("[data-forward]")) {
    const target = document.getElementById(fwd.dataset.forward!);
    if (!target?.hasAttribute("aria-pressed")) continue;
    const mirror = () => fwd.setAttribute("aria-pressed", target.getAttribute("aria-pressed") ?? "true");
    new MutationObserver(mirror).observe(target, { attributes: true, attributeFilter: ["aria-pressed"] });
    mirror();
  }
}

interface Command { label: string; hint: string; run: () => void; el: HTMLElement }

/** Befehlssuche: findet Knöpfe im Menüband nach Name oder Tooltip. */
export function setupCommandSearch(input: HTMLInputElement, list: HTMLUListElement): void {
  // Aufgaben/Termine aus der Mindmap klein unter „Befehl suchen“ (nur in den Arbeitsbereichen)
  const sb = input.closest<HTMLElement>(".bkb-search");
  if (sb && currentArea()) mountAreaTodos(sb);
  const commands = (): Command[] => {
    const out: Command[] = [];
    for (const b of document.querySelectorAll<HTMLButtonElement>(".bkb-bar button.rb, .bkb-qa button")) {
      const label = (b.textContent ?? "").trim() || b.getAttribute("aria-label") || "";
      if (!label) continue;
      // nicht verfügbare Befehle (z. B. Platten-Werkzeuge bei einer Welle) nicht anbieten
      if (b.disabled || b.closest(".plate-only") && document.body.classList.contains("part-shaft")) continue;
      const panel = b.closest<HTMLElement>("[data-ribbon-panel]");
      const group = b.closest(".bkb-group")?.querySelector(".bkb-label")?.textContent ?? "";
      out.push({
        label, hint: [group, b.title].filter(Boolean).join(" · "), el: b,
        run: () => {
          if (panel?.hidden) document.querySelector<HTMLButtonElement>(`[data-ribbon="${panel.dataset.ribbonPanel}"]`)?.click();
          b.click();
        },
      });
    }
    return out;
  };
  let matches: Command[] = [];
  let active = 0;
  const close = () => { list.hidden = true; list.replaceChildren(); input.setAttribute("aria-expanded", "false"); };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) return close();
    // Betreiber-Zugang: Code (nur Ziffern, mind. 6) eintippen → Übersicht der Besprechungen
    if (/^\d{6,12}$/.test(q)) {
      const b = document.createElement("button");
      b.append(icon("shield", 18));
      matches = [{ label: "Betreiber-Zugang öffnen", hint: "Besprechungen: Übersicht, Meldungen, Sperren – mit diesem Code", el: b, run: () => { location.href = `./besprechung.html#betreiber=${q}`; } }];
    } else matches = commands().filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(q))
      .sort((a, b) => Number(!a.label.toLowerCase().startsWith(q)) - Number(!b.label.toLowerCase().startsWith(q)))
      .slice(0, 8);
    active = 0;
    list.replaceChildren();
    if (matches.length === 0) {
      const li = document.createElement("li");
      li.className = "bkb-noresult";
      li.textContent = "Kein Befehl gefunden";
      list.append(li);
    }
    matches.forEach((c, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.id = `cmd-opt-${i}`;
      li.setAttribute("aria-selected", String(i === active));
      const svg = c.el.querySelector("svg.icon")?.cloneNode(true);
      if (svg) li.append(svg);
      const t = document.createElement("span");
      const strong = document.createElement("strong");
      strong.textContent = c.label;
      const small = document.createElement("small");
      small.textContent = c.hint;
      t.append(strong, small);
      li.append(t);
      li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(i); });
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const pick = (i: number) => {
    const c = matches[i];
    if (!c) return;
    input.value = "";
    close();
    input.blur();
    c.run();
  };
  input.addEventListener("input", render);
  input.addEventListener("blur", () => setTimeout(close, 100));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!matches.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
      list.querySelectorAll("li[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
      input.setAttribute("aria-activedescendant", `cmd-opt-${active}`);
    } else if (e.key === "Enter") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { input.value = ""; close(); input.blur(); }
  });
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "q") {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
}

/** Kopf der Eigenschaften-Leiste mit Sprungregistern (blendet nichts aus, springt nur hin). */
export function propertiesHeader(scrollHost: HTMLElement, targets: { label: string; find: () => Element | null }[]): HTMLElement {
  const head = document.createElement("div");
  head.className = "bkb-props-head";
  const title = document.createElement("div");
  title.className = "bkb-props-title";
  title.textContent = "Eigenschaften";
  const tabs = document.createElement("div");
  tabs.className = "bkb-props-tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Springen zu");
  for (const t of targets) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t.label;
    b.addEventListener("click", () => {
      const el = t.find();
      if (!el) return;
      const top = (el as HTMLElement).getBoundingClientRect().top - scrollHost.getBoundingClientRect().top + scrollHost.scrollTop - head.offsetHeight;
      scrollHost.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
    tabs.append(b);
  }
  head.append(title, tabs);
  return head;
}
