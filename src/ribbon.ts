import { icon } from "./icons";
import { currentArea, mountAreaTodos } from "./areaTodos";
import type { AreaCommand } from "./commandIndex";
import { liveOn } from "./live/config";
import { describe, jumpTo, notPossible, point, pressButton, runPendingJump, unavailable } from "./commandJump";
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

interface Command { area: string; label: string; hint: string; svg: Node | null; run: () => void }

/** Treffergüte: 0 Name beginnt so, 1 Name enthält es, 2 Hinweis enthält es, 3 ganzer Bereich gesucht, -1 passt nicht */
export function commandRank(q: string, c: { label: string; hint: string }, areaName: string): number {
  if (!q) return 0;
  const label = c.label.toLowerCase(), own = `${label} ${c.hint.toLowerCase()}`, area = areaName.toLowerCase();
  if (label.startsWith(q)) return 0;
  if (label.includes(q)) return 1;
  if (own.includes(q)) return 2;
  if (area.startsWith(q)) return 3;
  // mehrere Wörter, z. B. „bohrung 3d“: jedes Wort in Name, Hinweis oder Bereich, mindestens eins im Befehl selbst
  const words = q.split(/\s+/);
  return words.length > 1 && words.some((w) => own.includes(w)) && words.every((w) => own.includes(w) || area.includes(w)) ? 2 : -1;
}

/**
 * Befehlssuche: zeigt beim Öffnen sofort die Befehle aller Bereiche (der offene zuerst) und filtert beim Tippen
 * nach Name oder Tooltip. Ein Befehl aus einem anderen Bereich öffnet diesen und startet dort.
 */
const openCode = async (code = ""): Promise<void> => (await import("./live/code")).enterCode(code);
export function setupCommandSearch(input: HTMLInputElement, list: HTMLUListElement, ready: () => Promise<unknown> = async () => {}): void {
  // Aufgaben/Termine aus der Mindmap klein unter „Befehl suchen“ (nur in den Arbeitsbereichen)
  const sb = input.closest<HTMLElement>(".bkb-search");
  if (sb && currentArea()) mountAreaTodos(sb);
  void runPendingJump(ready);

  const areaLinks = () => [...document.querySelectorAll<HTMLAnchorElement>(".areas a.area")];
  const areaName = (a: Element) => (a.textContent ?? "").replace(/❄/g, "").trim();
  const samePage = (a: HTMLAnchorElement) => new URL(a.href).pathname === location.pathname;

  // Verzeichnis der anderen Bereiche: nachladen, sobald die Seite in Ruhe ist oder die Suche geöffnet wird
  let others: AreaCommand[] = [];
  let loading: Promise<void> | null = null;
  const loadOthers = () => (loading ??= import("./commandIndex").then((m) => {
    others = m.allCommands();
    if (!list.hidden) render();
  }).catch(() => { loading = null; }));
  const preload = () => setTimeout(() => void loadOthers(), 1500);
  if (document.readyState === "complete") preload(); else window.addEventListener("load", preload, { once: true });

  /** alle Befehle, nach Bereich geordnet: der offene Bereich zuerst, dann wie oben in der Leiste */
  const commands = (): Command[] => {
    const links = areaLinks();
    const here = links.find((a) => a.getAttribute("aria-current") === "page");
    const out: Command[] = [];
    for (const b of document.querySelectorAll<HTMLButtonElement>(".bkb-bar button.rb, .bkb-qa button")) {
      const d = describe(b);
      if (!d.label || b.closest(".m-undogroup")) continue; // die Touch-Leiste wiederholt Rückgängig/Wiederholen
      const panel = b.closest<HTMLElement>("[data-ribbon-panel]")?.dataset.ribbonPanel;
      const area = document.getElementById("area-3d") && document.getElementById("ws3d") && panel ? (panel === "model3d" || panel === "fem" ? "area-3d" : "area-2d") : here?.id ?? "";
      // im offenen Bereich nur anbieten, was gerade geht; der andere (2D bzw. 3D) zeigt alles
      if (b.hidden || (area === here?.id && unavailable(b))) continue;
      out.push({ area, ...d, svg: b.querySelector("svg.icon")?.cloneNode(true) ?? null, run: () => {
        if (!unavailable(b)) { pressButton(b); return; }
        document.getElementById(area)?.click();
        point(null, notPossible(d.label));
      } });
    }
    for (const a of links) {
      if (a !== here) out.unshift({ area: a.id, label: `${areaName(a)} öffnen`, hint: a.id === "area-home" ? "Startseite mit allen Bereichen" : "Zu diesem Bereich wechseln", svg: icon("open", 22), run: () => a.click() });
      if (samePage(a)) continue;
      for (const c of others) if (c.area === a.id) out.push({ ...c, svg: icon(c.icon, 22), run: () => jumpTo(a, c.sel, c.label) });
    }
    if (liveOn()) out.push({ area: here?.id ?? "", label: "Raum mit Code betreten", hint: "Code eingeben, beitreten: sechs Ziffern vom anderen Gerät", svg: icon("people", 22), run: () => void openCode() });
    const order = [here?.id, ...links.filter((a) => a !== here && a.id !== "area-home").map((a) => a.id), "area-home"];
    return out.sort((x, y) => order.indexOf(x.area) - order.indexOf(y.area));
  };
  let matches: Command[] = [];
  let active = 0;
  const close = () => { list.hidden = true; list.replaceChildren(); input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const find = (q: string): Command[] => {
    const names = new Map(areaLinks().map((a) => [a.id, areaName(a)]));
    const hits = commands().map((c) => ({ c, r: commandRank(q, c, names.get(c.area) ?? "") })).filter((x) => x.r >= 0);
    // Bereich mit dem besten Treffer zuerst, bei Gleichstand der offene Bereich
    const best = new Map<string, number>();
    for (const { c, r } of hits) best.set(c.area, Math.min(r, best.get(c.area) ?? 9));
    const pos = [...best.keys()];
    return hits.sort((a, b) => best.get(a.c.area)! - best.get(b.c.area)! || pos.indexOf(a.c.area) - pos.indexOf(b.c.area) || a.r - b.r).map((x) => x.c);
  };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    // Betreiber-Zugang: Code (nur Ziffern, mind. 6) eintippen → Übersicht der Besprechungen
    const digits = q.replace(/\s/g, "");
    if (/^\d{6,12}$/.test(digits)) {
      const room: Command[] = digits.length === 6 && liveOn() ? [{ area: "", label: `Raum ${digits.slice(0, 3)} ${digits.slice(3)} betreten`, hint: "Raum-Code vom anderen Gerät", svg: icon("people", 22), run: () => void openCode(digits) }] : [];
      matches = [...room, { area: "", label: "Betreiber-Zugang öffnen", hint: "Besprechungen: Übersicht, Meldungen, Sperren – mit diesem Code", svg: icon("shield", 18), run: () => { location.href = `./besprechung.html#betreiber=${digits}`; } }];
    } else matches = find(q);
    active = q ? 0 : -1; // ohne Suchwort nichts vorwählen: Enter soll nicht versehentlich „Neu“ auslösen
    list.replaceChildren();
    if (matches.length === 0) {
      const li = document.createElement("li");
      li.className = "bkb-noresult";
      li.textContent = "Kein Befehl gefunden";
      list.append(li);
    }
    // ohne Suchwort: am PC alle Bereiche nebeneinander, in der Touch-Ansicht untereinander mit Sprungmarken
    list.classList.toggle("is-all", !q);
    const items = document.createElement("ul");
    items.setAttribute("role", "group");
    const chips = document.createElement("li");
    chips.className = "bkb-result-chips";
    chips.setAttribute("role", "presentation");
    let area = "";
    matches.forEach((c, i) => {
      if (c.area !== area) {
        area = c.area;
        const head = document.createElement("li");
        head.className = "bkb-result-area";
        head.setAttribute("role", "presentation");
        const a = document.getElementById(area);
        head.textContent = a ? areaName(a) : "";
        items.append(head);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.tabIndex = -1;
        chip.textContent = head.textContent;
        chip.addEventListener("click", () => { list.scrollTop += head.getBoundingClientRect().top - chips.getBoundingClientRect().bottom; });
        chips.append(chip);
      }
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.id = `cmd-opt-${i}`;
      li.setAttribute("aria-selected", String(i === active));
      if (c.svg) li.append(c.svg);
      const t = document.createElement("span");
      const strong = document.createElement("strong");
      strong.textContent = c.label;
      const small = document.createElement("small");
      small.textContent = c.hint;
      li.title = c.hint;
      t.append(strong, small);
      li.append(t);
      li.addEventListener("click", () => pick(i));
      items.append(li);
    });
    if (matches.length) {
      const wrap = document.createElement("li");
      wrap.className = "bkb-result-wrap";
      wrap.setAttribute("role", "presentation");
      wrap.append(items);
      if (!q) list.append(chips);
      list.append(wrap);
    }
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
  };
  const pick = (i: number) => {
    const c = matches[i];
    if (!c) return;
    input.value = "";
    close();
    input.blur();
    document.documentElement.classList.remove("m-drawer-open"); // Touch-Ansicht: Menü schließen
    c.run();
  };
  const open = () => { void loadOthers(); if (list.hidden) render(); };
  input.addEventListener("input", render);
  input.addEventListener("focus", open);
  input.addEventListener("click", open);
  // Klick oder Ziehen am Rollbalken der Liste darf das Feld nicht verlassen (sonst schließt sie sich)
  list.addEventListener("mousedown", (e) => e.preventDefault());
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) close(); }, 100));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!matches.length) return;
      active = active < 0 ? (e.key === "ArrowDown" ? 0 : matches.length - 1) : (active + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
      list.querySelectorAll("li[role=option]").forEach((li, i) => {
        li.setAttribute("aria-selected", String(i === active));
        if (i === active) li.scrollIntoView({ block: "nearest" });
      });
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
