/**
 * Kleines Menü an der Maus: erst klein (Überschrift), beim Darüberfahren groß.
 * - beim Zeichnen eines Luftkanals: Formteile (Bogen, Reduzierung, Erweiterung, T-Stück, Abzweig)
 * - nach dem Zeichnen einer Kältemittelleitung: was läuft mit (zweite Leitung, Kabelkanal, Kondensat, Strom)
 * - nach dem Setzen eines Geräts (und per Doppelklick): Drehung, Größe und Konsole
 * Es wird nichts geschätzt: Formteile und Begleitleitungen haben „Maß offen“, bis der Nutzer es einträgt.
 */
import { floorStrand } from "./floors";
import { INDOOR } from "./network";
import { sized } from "../klima/presets";
import { footprint, partner } from "../partner/config";
import { priceTag } from "../partner/prices";
import { modelsOf, useModel } from "../partner/models";
import type { Point, Viewport } from "../viewport";
import { makeDuct, makePipe, PIPE_KIND, placeholderDevice } from "./elements";
import type { PlanEditor } from "./editor";
import { ductCheck, growOutdoor, indoorsAt, meetingOf, nameOfDevice, OUTDOOR, routeOf, runsAlone, setAlong } from "./trunk";
import { newId, type Device, type DeviceMount, type Duct, type FittingKind, type Pipe, type PipeKind, type PlanPage, type PlanProject } from "./model";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

export interface MouseMenuEnv {
  host: HTMLElement;
  editor: PlanEditor;
  viewport: () => Viewport;
  toast: (t: string) => void;
  /** Länge (Welt) als Text */
  len: (world: number) => string;
  /** Standard: Klimaleitung als Doppelleitung (true) oder als einzelne Rohre */
  twin: () => boolean;
  /** Kanal wird gerade gezeichnet: Mausposition (Bildschirm) und gesetzte Punkte; sonst null */
  ductDrawing: () => { cursor: Point; pts: Point[] } | null;
  /** Formteil am letzten gesetzten Punkt des Kanals einfügen (ohne das Zeichnen zu beenden) */
  addFitting: (kind: FittingKind, angle: string, side?: "links" | "rechts") => void;
  /** Smart Assistent: Stehen Außen- und Innengerät ohne Leitung da? Dann hier starten */
  smart?: { ready: () => boolean; open: () => void };
}

const WALL_HINT = "Bitte Wanddurchbrüche und Kernbohrungen beachten. Sie sind nicht in der Stückliste und werden separat angeboten.";

export function setupMouseMenu(env: MouseMenuEnv) {
  const box = h("div", { class: "pl-mm", id: "pl-mm", role: "dialog", "aria-label": "Optionen an der Maus" });
  box.hidden = true;
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  // Aufklappen erst nach kurzem Verweilen (wer nur darüberfährt, wird nicht gestört), Klick öffnet sofort
  let openTimer = 0, closeTimer = 0;
  /** bewusst geöffnet (Klick oder Knopf rechts): klappt beim Wegfahren der Maus nicht wieder zu */
  let pinned = false;
  box.addEventListener("pointerenter", () => { clearTimeout(closeTimer); openTimer = window.setTimeout(() => box.classList.add("pl-mm-open"), 280); });
  box.addEventListener("pointerleave", () => { clearTimeout(openTimer); closeTimer = window.setTimeout(() => { if (!pinned && !box.contains(document.activeElement)) box.classList.remove("pl-mm-open"); }, 250); });
  box.addEventListener("click", () => { if (dragMoved) { dragMoved = false; return; } clearTimeout(openTimer); pinned = true; box.classList.add("pl-mm-open"); });
  /** vom Nutzer an eine Stelle gezogen (Bildschirm, relativ zur Zeichenfläche) – gilt, bis das Menü schließt */
  let manual: Point | null = null;
  let dragMoved = false;
  /** ganz im Bild halten (auch aufgeklappt) */
  function clampBox(): void {
    if (box.hidden) return;
    const W = env.host.clientWidth, H = env.host.clientHeight;
    const r = box.getBoundingClientRect(), hr = env.host.getBoundingClientRect();
    const x = r.left - hr.left, y = r.top - hr.top;
    const nx = Math.max(4, Math.min(W - r.width - 4, x)), ny = Math.max(4, Math.min(H - r.height - 4, y));
    if (Math.abs(nx - x) < 0.5 && Math.abs(ny - y) < 0.5) return;
    box.style.right = "auto"; box.style.bottom = "auto";
    box.style.left = `${nx}px`; box.style.top = `${ny}px`;
    if (manual) manual = { x: nx, y: ny };
  }
  new ResizeObserver(() => clampBox()).observe(box, { box: "border-box" });
  // an der Kopfzeile mit gedrückter Maus verschieben
  box.addEventListener("pointerdown", (ev) => {
    const t = ev.target as Element;
    // Finger: nur am Griff-Symbol (dragPopups), Maus auch an der Kopfzeile
    if (!t.closest(".pop-griff") && (ev.pointerType !== "mouse" || !t.closest(".pl-mm-head") || t.closest(".pl-mm-x"))) return;
    ev.preventDefault();
    const r = box.getBoundingClientRect(), hr = env.host.getBoundingClientRect();
    const sx = ev.clientX, sy = ev.clientY, bx = r.left - hr.left, by = r.top - hr.top;
    dragMoved = false;
    box.classList.add("pl-mm-drag");
    const move = (e: PointerEvent) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragMoved && Math.hypot(dx, dy) < 4) return;
      dragMoved = true;
      manual = { x: bx + dx, y: by + dy };
      box.style.right = "auto"; box.style.bottom = "auto";
      box.style.left = `${manual.x}px`; box.style.top = `${manual.y}px`;
      clampBox();
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); box.classList.remove("pl-mm-drag"); clampBox(); requestAnimationFrame(clampBox); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  env.host.append(box);
  /** feste Menüs (nach dem Zeichnen/Setzen) hängen an einem Weltpunkt */
  type FixedKind = "companions" | "mount" | "meet" | "fit";
  let fixed: { kind: FixedKind; id: string; at: Point } | null = null;
  let mode: "duct" | FixedKind | null = null;
  type Anchor = Point & { flipX: boolean; flipY: boolean };
  let pos: Anchor | null = null;
  /** Ecke des Menüs festlegen (links/rechts, oben/unten), Abstand vom Rand in px */
  function anchor(a: Anchor): void {
    // aufgeklappt nie über die Zeichenfläche hinaus: sonst innen scrollen
    box.style.maxHeight = `${Math.max(120, env.host.clientHeight - Math.max(4, a.y) - 6)}px`;
    box.style.left = a.flipX ? "auto" : `${Math.max(4, a.x)}px`;
    box.style.right = a.flipX ? `${Math.max(4, a.x)}px` : "auto";
    box.style.top = a.flipY ? "auto" : `${Math.max(4, a.y)}px`;
    box.style.bottom = a.flipY ? `${Math.max(4, a.y)}px` : "auto";
  }

  /** Kanal-Menü für die aktuelle Leitung weggeklickt (kommt bei der nächsten Leitung wieder) */
  let dismissed = false;
  function head(icon: string, title: string): HTMLElement {
    const x = h("button", { type: "button", class: "pl-mm-x", id: "pl-mm-close", title: "Menü ausblenden (kommt bei der nächsten Leitung wieder)", "aria-label": "Menü ausblenden", text: "×" });
    x.addEventListener("click", (e) => { e.stopPropagation(); if (mode === "duct") dismissed = true; hide(); });
    return h("div", { class: "pl-mm-head", title: "Zum Verschieben hier gedrückt halten und ziehen" }, h("span", { class: "pl-mm-icon", text: icon, "aria-hidden": "true" }), h("span", { class: "pl-mm-title", text: title }), x);
  }
  function place(p: Point): void {
    box.style.right = "auto"; box.style.bottom = "auto";
    const W = env.host.clientWidth, H = env.host.clientHeight;
    box.style.maxHeight = `${Math.max(120, H - 8)}px`; // höher als die Zeichenfläche: innen scrollen
    const w = box.offsetWidth || 200, hh = box.offsetHeight || 40;
    box.style.left = `${Math.max(4, Math.min(W - w - 4, p.x))}px`;
    box.style.top = `${Math.max(4, Math.min(H - hh - 4, p.y))}px`;
  }
  function hide(): void {
    box.hidden = true;
    box.replaceChildren();
    mode = null;
    fixed = null;
    pos = null;
    manual = null;
    pinned = false;
    box.classList.remove("pl-mm-open");
  }

  /* ---------- Luftkanal: Formteile ---------- */
  function buildDuct(): void {
    const fit = (id: string, text: string, kind: FittingKind, angle = "", side?: "links" | "rechts") => {
      const b = h("button", { type: "button", id, text });
      b.addEventListener("click", () => {
        env.addFitting(kind, angle, side);
        const name = text.replace(" (Ende)", "");
        env.toast(kind === "t-stueck" || kind === "hosenstueck" ? `${name} eingefügt, der Kanal endet hier. An den zwei Abgängen (+) antippen und weiterzeichnen.`
          : kind === "abzweig" || kind === "kreuz" ? `${name} am letzten Punkt eingefügt. Am Abgang (+) kannst du später weiterzeichnen.`
          : `${name} am letzten Punkt eingefügt. Maße trägst du danach ein.`);
      });
      return b;
    };
    const angleSel = h("select", { id: "pl-mm-angle", "aria-label": "Winkel des Bogens" }) as HTMLSelectElement;
    for (let a = 10; a <= 170; a += 10) angleSel.append(h("option", { value: String(a), text: `${a}°` }));
    angleSel.value = "30";
    const own = h("input", { id: "pl-mm-angle-own", type: "text", inputmode: "decimal", placeholder: "eigener Winkel", autocomplete: "off" }) as HTMLInputElement;
    const angBtn = h("button", { type: "button", id: "pl-mm-bend-x", text: "Bogen einfügen" });
    angBtn.addEventListener("click", () => {
      const t = own.value.trim().replace(",", ".");
      if (t) {
        const v = parseFloat(t);
        if (!(v > 0 && v < 180)) { own.setCustomValidity("Winkel zwischen 0 und 180 Grad"); own.reportValidity(); return; }
        own.setCustomValidity("");
        env.addFitting("bogen", `${String(v).replace(".", ",")}°`);
      } else env.addFitting("bogen", `${angleSel.value}°`);
      env.toast("Bogen am letzten Punkt eingefügt.");
    });
    box.replaceChildren(
      head("⊕", "Formteil"),
      h("div", { class: "pl-mm-body" },
        h("div", { class: "pl-mm-row" }, fit("pl-mm-bend90", "Bogen 90°", "bogen", "90°"), fit("pl-mm-bend45", "Bogen 45°", "bogen", "45°")),
        h("div", { class: "pl-mm-row pl-mm-angle" }, angleSel, own, angBtn),
        h("div", { class: "pl-mm-row" }, fit("pl-mm-red", "Reduzierung", "reduzierung"), fit("pl-mm-ext", "Erweiterung", "erweiterung")),
        h("div", { class: "pl-mm-row" }, fit("pl-mm-left", "Abzweig links", "abzweig", "", "links"), fit("pl-mm-right", "Abzweig rechts", "abzweig", "", "rechts"), fit("pl-mm-cross", "Kreuzstück", "kreuz")),
        h("div", { class: "pl-mm-row" }, fit("pl-mm-tee", "T-Stück (Ende)", "t-stueck"), fit("pl-mm-y", "Hosenstück (Ende)", "hosenstueck")),
        h("p", { class: "pl-mm-note", text: "An den Abgängen entstehen Punkte: antippen und von dort weiterzeichnen. T-Stück und Hosenstück schließen den Kanal hier ab." }),
        h("p", { class: "pl-mm-note", text: "Wird am zuletzt gesetzten Punkt eingefügt. " + WALL_HINT })));
  }

  /* ---------- Jede Leitung: was läuft mit? ---------- */
  function buildCompanions(id: string): void {
    const el = env.editor.findElement(id) as Pipe | Duct | undefined;
    if (!el) return hide();
    // Kabelkanal ohne Leitungen: fragen, welche Leitungen darin liegen
    if (el.type === "duct") return buildDuctContents(el);
    const e = el;
    const other = pairOf(e.kind);
    const have = existingCompanions(env.editor.project, id);
    // eben gezeichnete Doppelleitung: Das zweite Rohr liegt schon da, gefragt wird nur nach dem Rest
    const twin = !!e.twin && have.size === 1 && have.has("second");
    const later = !!e.bundle && !twin;
    // Vorhandene Begleitleitungen sind angehakt und bleiben bedienbar: Haken weg = auf dem ganzen Strang entfernen
    const cb = (cid: string, text: string, on: boolean, k: CompKind) => {
      const c = h("input", { type: "checkbox", id: cid }) as HTMLInputElement;
      c.checked = have.has(k) || on;
      return { c, el: h("label", { class: "toggle" + (have.has(k) ? " pl-mm-have" : ""), title: have.has(k) ? "Ist schon da. Haken wegnehmen entfernt sie auf allen Ebenen dieses Strangs." : "" }, c, ` ${text}${have.has(k) ? " (vorhanden)" : ""}`) };
    };
    const offer = companionKinds(e.kind).filter((k) => !(twin && k === "second"));
    const rows: Partial<Record<CompKind, { c: HTMLInputElement; el: HTMLElement }>> = {};
    for (const k of offer) {
      if (k === "second") rows.second = cb("pl-mm-second", `${PIPE_KIND[other!].label} gleich mitzeichnen`, !later && (!isRefr(e.kind) || env.twin()), "second");
      else if (k === "refr") rows.refr = cb("pl-mm-refr", "Kältemittelleitungen laufen mit (Saug- und Flüssigkeitsleitung)", false, "refr");
      else if (k === "duct") rows.duct = cb("pl-mm-duct", "Läuft im Kabelkanal", false, "duct");
      else if (k === "cond") rows.cond = cb("pl-mm-cond", "Kondensatleitung läuft mit", false, "cond");
      else rows.elec = cb("pl-mm-elec", "Strom- und Kommunikationsleitung läuft mit", false, "elec");
    }
    const ok = h("button", { type: "button", id: "pl-mm-apply", class: "primary", text: "Übernehmen" });
    const no = h("button", { type: "button", id: "pl-mm-none", text: later ? "Abbrechen" : twin ? "Nur die Doppelleitung" : "Nur diese Leitung" });
    ok.addEventListener("click", () => {
      const pick: Pick = { second: false, refr: false, duct: false, cond: false, elec: false };
      const drop: CompKind[] = [];
      for (const k of offer) {
        const r = rows[k]!;
        if (r.c.checked && !have.has(k)) pick[k] = true;
        if (!r.c.checked && have.has(k)) drop.push(k);
      }
      const adds = offer.some((k) => pick[k]);
      if (!adds && !drop.length) { fit(id); return; }
      const before = env.editor.page.elements.length;
      let removed = 0;
      env.editor.commit(drop.length && !adds ? "Begleitleitungen entfernen" : "Begleitleitungen ändern", (p) => {
        if (drop.length) removed = removeCompanions(p, id, other, drop);
        if (adds) addCompanions(p, id, other, pick, sized);
        if (pick.second || pick.refr) markTwins(p, id, env.twin());
      });
      const n = env.editor.page.elements.length - before + removed;
      const parts = [n ? `${n} ${n === 1 ? "Begleitleitung" : "Begleitleitungen"} angelegt` : "", removed ? `${removed} entfernt` : ""].filter(Boolean);
      env.toast(`${parts.join(", ")} – auf allen Ebenen dieses Strangs. Die Stückliste ist angepasst.`);
      fit(id);
    });
    no.addEventListener("click", () => fit(id));
    box.replaceChildren(
      head("≡", later ? "Begleitleitungen ergänzen" : "Was läuft mit?"),
      h("div", { class: "pl-mm-body" },
        h("p", { class: "pl-mm-note pl-mm-for", text: `zur ${twin ? "Doppelleitung" : PIPE_KIND[e.kind].label}` }),
        ...offer.map((k) => rows[k]!.el),
        h("div", { class: "pl-mm-row" }, ok, no),
        h("p", { class: "pl-mm-note pl-mm-warn", id: "pl-mm-wall", text: WALL_HINT })));
  }

  /* ---------- Leitung trifft auf eine andere: eigene Leitung oder Abzweig? ---------- */
  const choice = (bid: string, name: string, info: string, pic: string, main: boolean, fn: () => void) => {
    const b = h("button", { type: "button", id: bid, class: "pl-mm-way" + (main ? " pl-mm-best" : "") });
    b.innerHTML = pic;
    b.append(h("span", {}, h("strong", { text: name }), h("small", { text: info })));
    b.addEventListener("click", fn);
    return b;
  };
  const PIC = (a: string) => `<svg viewBox="0 0 64 40" aria-hidden="true" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${a}</svg>`;
  const OWN_PIC = PIC('<path stroke="#1565c0" d="M4 12H60"/><path stroke="#e65100" d="M34 36V20H60"/>'), TEE_PIC = PIC('<path stroke="#1565c0" d="M4 14H60M34 36V14"/><circle cx="34" cy="14" r="4" fill="#1565c0" stroke="#fff" stroke-width="1.5"/>');
  function buildMeet(id: string, atStart: boolean): void {
    const m = meetingOf(env.editor.page, id, atStart);
    if (!m) return hide();
    const to = m.device ? nameOfDevice(m.device) : "zum Außengerät", bis = m.device ? `bis ${to}` : "bis zum Außengerät";
    const next = () => (askNext ? showFixed("companions", id, fixed!.at) : fit(id));
    const own = choice("pl-mm-own", `Eigene Leitung ${bis}`, "Läuft ab hier daneben weiter. So ist es bei Multi-Split üblich: Jedes Innengerät hat seine eigene Leitung.", OWN_PIC, true, () => {
      env.editor.commit("Eigene Leitung bis zum Außengerät", (p) => { const pg = p.pages.find((x) => x.id === p.activePageId)!; setAlong(pg, id, atStart, m); growOutdoor(pg); });
      const l = env.editor.findElement(id) as Pipe, r = routeOf(env.editor.page, l);
      if (r) env.toast(`Eigene Leitung: Die ${env.len(r.length)} neben der anderen ${bis} zählen für dieses Innengerät mit.`);
      next();
    });
    const tee = choice("pl-mm-tee-way", "Abzweig", "Ab hier teilen sich die Geräte eine Leitung. Das geht nur mit Abzweigen vom Hersteller (VRF).", TEE_PIC, false, () => {
      if ((env.editor.findElement(id) as Pipe | undefined)?.along) env.editor.commit("Abzweig statt eigener Leitung", (p) => setAlong(p.pages.find((x) => x.id === p.activePageId)!, id, atStart, null));
      next();
    });
    box.replaceChildren(head("⑂", "Leitungen laufen zusammen"), h("div", { class: "pl-mm-body" }, h("p", { class: "pl-mm-q", text: "Hier trifft deine Leitung auf eine andere. Wie geht es weiter?" }), own, tee));
  }
  let meetStart = false, askNext = true;

  /** Passt alles in den gemeinsamen Kabelkanal? Sonst fragen, sonst schließen. */
  function fit(id: string): void {
    const c = ductCheck(env.editor.page, id);
    if (!c || c.ok) return hide();
    showFixed("fit", id, fixed?.at ?? (env.editor.findElement(id) as Pipe).points[0]);
  }
  function buildFit(id: string): void {
    const c = ductCheck(env.editor.page, id);
    if (!c || c.ok) return hide();
    const now = c.duct.width && c.duct.height ? `${c.duct.width} × ${c.duct.height} mm` : "", big = c.box ? `${c.box.w} × ${c.box.h} mm` : "";
    const keep = h("button", { type: "button", id: "pl-mm-keep", text: c.box ? "So lassen" : "Verstanden" });
    keep.addEventListener("click", hide);
    const set = h("button", { type: "button", id: "pl-mm-fit", class: "primary", text: `Kanal ${big}` });
    set.addEventListener("click", () => {
      env.editor.commit(`Kabelkanal ${big}`, (p) => { const d = p.pages.find((x) => x.id === p.activePageId)!.elements.find((x) => x.id === c.duct.id); if (d?.type === "duct") { d.width = c.box!.w; d.height = c.box!.h; } });
      env.toast(`Der gemeinsame Kabelkanal ist jetzt ${big}.`);
      fit(id);
    });
    box.replaceChildren(head("▭", "Passt alles in den Kanal?"), h("div", { class: "pl-mm-body" },
      h("p", { class: "pl-mm-q", text: `Im gemeinsamen Kabelkanal liegen jetzt ${c.count} Klimaleitungen nebeneinander.` }),
      h("p", { class: "pl-mm-note", text: c.box ? `${now ? `${now} ist dafür zu klein.` : "Seine Größe ist noch offen."} Mit Dämmung und Kabeln reicht ${big}.` : "Dafür ist auch der größte übliche Kanal zu klein. Plane einen zweiten Kanal daneben ein." }),
      h("div", { class: "pl-mm-row" }, ...(c.box ? [set] : []), keep)));
  }

  /** Kabelkanal: Welche Leitungen liegen darin? */
  function buildDuctContents(d: Duct): void {
    const cb = (cid: string, text: string) => {
      const c = h("input", { type: "checkbox", id: cid }) as HTMLInputElement;
      return { c, el: h("label", { class: "toggle" }, c, ` ${text}`) };
    };
    const refr = cb("pl-mm-in-refr", "Kältemittelleitungen (Saug- und Flüssigkeitsleitung)");
    const cond = cb("pl-mm-in-cond", "Kondensatleitung");
    const elec = cb("pl-mm-in-elec", "Strom- und Kommunikationsleitung");
    const ok = h("button", { type: "button", id: "pl-mm-apply", class: "primary", text: "Übernehmen" });
    const no = h("button", { type: "button", id: "pl-mm-none", text: "Leerer Kanal" });
    ok.addEventListener("click", () => {
      const want = { refr: refr.c.checked, cond: cond.c.checked, elec: elec.c.checked };
      if (!want.refr && !want.cond && !want.elec) { hide(); return; }
      const before = env.editor.page.elements.length;
      env.editor.commit("Leitungen in den Kabelkanal legen", (p) => { fillDuct(p, d.id, want, sized); if (want.refr) markTwins(p, d.id, env.twin()); });
      const n = env.editor.page.elements.length - before;
      env.toast(`${n} ${n === 1 ? "Leitung" : "Leitungen"} in den Kabelkanal gelegt. Die Stückliste ist angepasst.`);
      hide();
    });
    no.addEventListener("click", hide);
    box.replaceChildren(
      head("≡", "Was liegt im Kanal?"),
      h("div", { class: "pl-mm-body" },
        h("p", { class: "pl-mm-note pl-mm-for", text: "im Kabelkanal" }),
        refr.el, cond.el, elec.el,
        h("div", { class: "pl-mm-row" }, ok, no),
        h("p", { class: "pl-mm-note pl-mm-warn", id: "pl-mm-wall", text: WALL_HINT })));
  }

  /* ---------- Gerät: Ausrichtung, Größe, Konsole ---------- */
  function buildDevice(id: string): void {
    const d = env.editor.findElement(id) as Device | undefined;
    if (!d) return hide();
    const name = d.label || "das Gerät";
    const set = (label: string, fn: (el: Device) => void) => {
      env.editor.commit(label, (p) => {
        const pg = p.pages.find((x) => x.id === p.activePageId)!;
        const el = pg.elements.find((x) => x.id === id);
        if (el && el.type === "device") fn(el);
      });
      // Inhalt mit den neuen Werten neu aufbauen, Eingabefeld behält den Fokus
      const a = document.activeElement as HTMLInputElement | null;
      const fid = a && box.contains(a) ? a.id : "";
      buildDevice(id);
      if (fid) { const n = box.querySelector<HTMLInputElement>(`#${fid}`); if (n) { n.focus(); n.select?.(); } }
    };
    const num = (bid: string, label: string, value: number | null, unit: string, apply: (v: number | null, raw: string) => void, allowEmpty: boolean) => {
      const inp = h("input", { id: bid, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "offen", value: value === null ? "" : String(Math.round(value * 100) / 100).replace(".", ","), "aria-label": `${label} in ${unit}` });
      let last = inp.value;
      const commit = () => {
        const raw = inp.value.trim();
        if (raw === last) return;
        if (raw === "" && allowEmpty) { last = raw; apply(null, raw); return; }
        const v = Number(raw.replace(",", "."));
        if (!Number.isFinite(v)) { env.toast("Bitte eine Zahl eingeben."); inp.value = last; return; }
        last = raw;
        apply(v, raw);
      };
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); commit(); } else if (e.key === "Escape") { inp.value = last; inp.blur(); } });
      inp.addEventListener("change", commit);
      return h("label", { class: "pl-mm-num" }, h("span", { text: label }), inp, h("span", { class: "pl-mm-unit", text: unit }));
    };
    const rotBy = (deg: number) => set(`${name} drehen`, (el) => (el.rotation = (((el.rotation + deg) % 360) + 360) % 360));
    const left = h("button", { type: "button", id: "pl-mm-rotl", text: "↺ 90°", title: "90° gegen den Uhrzeigersinn" });
    left.addEventListener("click", () => rotBy(90));
    const right = h("button", { type: "button", id: "pl-mm-rotr", text: "↻ 90°", title: "90° im Uhrzeigersinn" });
    right.addEventListener("click", () => rotBy(-90));
    const rot = num("pl-mm-rot", "Winkel", d.rotation, "°", (v) => set(`${name} drehen`, (el) => (el.rotation = ((((v ?? 0) % 360) + 360) % 360))), false);
    const mm = (v: number | null) => (v === null ? null : v > 0 ? v : NaN);
    const size = (field: "width" | "depth", label: string) => num(`pl-mm-${field === "width" ? "w" : "d"}`, label, d[field], "mm", (v, raw) => {
      const x = mm(v);
      if (Number.isNaN(x)) { env.toast("Das Maß muss größer als 0 sein."); buildDevice(id); return; }
      set(x === null ? `${label} offen` : `${label} = ${raw} mm`, (el) => (el[field] = x));
    }, true);
    const rows: HTMLElement[] = [
      h("p", { class: "pl-mm-q", text: `${name}: Wie soll es stehen?` }),
      h("div", { class: "pl-mm-row pl-mm-rotrow" }, left, right, rot),
    ];
    // Außengerät: zuerst fragen, wie viele Innengeräte dran sollen; danach richtet sich die Größe
    const out = OUTDOOR.includes(d.kind);
    if (out) {
      const units = (v: number) => set(`${v} ${v === 1 ? "Innengerät" : "Innengeräte"} an ${name}`, (el) => (el.units = v)), now = indoorsAt(env.editor.page, d).length, ph = placeholderDevice(d);
      rows.unshift(h("p", { class: "pl-mm-q", text: `Wie viele Innengeräte schließt du an ${name} an?` }),
        h("div", { class: "pl-mm-row pl-mm-units", role: "group", "aria-label": "Anzahl der Innengeräte" }, ...[1, 2, 3, 4, 5].map((v) => {
          const b = h("button", { type: "button", id: `pl-mm-units-${v}`, text: String(v), class: d.units === v ? "primary" : "", "aria-pressed": String(d.units === v) });
          b.addEventListener("click", () => units(v));
          return b;
        }), num("pl-mm-units", "mehr", d.units && d.units > 5 ? d.units : null, "", (v) => { if (v === null || v < 1 || v > 64 || v % 1) { env.toast("Bitte eine ganze Zahl von 1 bis 64 eingeben."); buildDevice(id); return; } units(v); }, true)));
      const info = [now ? `${now} von ${Math.max(now, d.units ?? 0)} ${now === 1 && (d.units ?? 1) === 1 ? "ist" : "sind"} angeschlossen.` : "", d.units && (d.width === null || d.depth === null) ? `Im Plan jetzt etwa ${ph.w} × ${ph.h} mm, wie bei Geräten dieser Art üblich.` : ""].filter(Boolean).join(" ");
      if (info) rows.splice(2, 0, h("p", { class: "pl-mm-note", id: "pl-mm-units-info", text: info }));
    }
    const lead = out ? rows.findIndex((x) => x.textContent!.includes("Wie soll es stehen")) + 1 : 1;
    // Modell des Lieferanten mit bekannten Maßen: nichts mehr einzutragen
    const known = !!d.item && d.width !== null && d.depth !== null;
    if (known) rows.splice(lead, 0, h("p", { class: "pl-mm-note", text: `${d.item!.name}, ${d.width} × ${d.depth} mm. Steht schon in der Bestellliste.` }));
    else rows.push(h("p", { class: "pl-mm-sub", text: "Größe in der Draufsicht" }), h("div", { class: "pl-mm-row" }, size("width", "Breite"), size("depth", "Tiefe")));
    // Vorbelegung: Größe eines gleichartigen Geräts in diesem Plan (vom Nutzer eingetragen) übernehmen
    const same = env.editor.page.elements.find((x): x is Device => x.type === "device" && x.id !== id && x.kind === d.kind && x.width !== null && x.depth !== null);
    if (same && !modelsOf(d.kind).length && (d.width === null || d.depth === null)) {
      const b = h("button", { type: "button", id: "pl-mm-same", class: "primary", text: `Wie ${same.label || "anderes Gerät"}: ${String(same.width).replace(".", ",")} × ${String(same.depth).replace(".", ",")} mm` });
      b.addEventListener("click", () => set(`Größe wie ${same.label}`, (el) => { el.width = same.width; el.depth = same.depth; }));
      rows.push(h("div", { class: "pl-mm-row" }, b));
    }
    if (!known) rows.push(h("p", { class: "pl-mm-note", text: d.width === null || d.depth === null ? "Ohne Maße zeigt der Plan ein gestricheltes Platzhalter-Symbol. Maße aus dem Datenblatt eintragen." : "Die Größe ist im Plan maßstäblich gezeichnet." }));
    // Kundenansicht: Modell des Lieferanten; mit ihm kommen Maße und Bestellung von allein
    const models = d.item ? [] : modelsOf(d.kind);
    if (models.length) rows.splice(lead, 0, h("p", { class: "pl-mm-sub", text: "Welches Modell?" }), h("div", { class: "pl-mm-kinds", role: "group", "aria-label": "Modell" }, ...models.map((a) => {
      const b = h("button", { type: "button", "data-no": a.no }, h("span", { text: a.name }), h("small", { text: [a.no, footprint(a.size) ? a.size : ""].filter(Boolean).join(" · ") }));
      b.addEventListener("click", () => set("Modell wählen", (el) => useModel(el, a)));
      return b;
    })));
    if (d.kind === "aussengeraet" || d.kind === "aussengeraet-gross" || d.kind === "standgeraet" || d.kind === "verteiler" || d.kind === "wandgeraet" || d.kind === "truhengeraet" || d.kind === "lueftungsgeraet") {
      const pick = (bid: string, text: string, m: DeviceMount | null) => {
        const b = h("button", { type: "button", id: bid, text, class: (d.mount ?? null) === m && d.mount !== undefined ? "primary" : "" });
        b.addEventListener("click", () => {
          set(m ? `${text} wählen` : "Ohne Konsole", (el) => { if (el.mount !== m) delete el.mountItem; el.mount = m; });
          if (m) env.toast(`${text} für ${name} eingetragen – steht in der Stückliste.`);
        });
        return b;
      };
      rows.push(h("p", { class: "pl-mm-sub", text: "Konsole?" }),
        h("div", { class: "pl-mm-row" }, pick("pl-mm-floor", "Bodenkonsole", "boden"), pick("pl-mm-wall", "Wandkonsole", "wand"), pick("pl-mm-nomount", "Ohne Konsole", null)));
      // Kundenansicht: die Ausführungen des Lieferanten, für jedes Gerät einzeln
      const list = d.mount ? (partner()?.supplier.articles ?? []).filter((a) => a.show && a.use === d.mount) : [];
      if (list.length > 1) rows.push(h("p", { class: "pl-mm-sub", text: "Welche Ausführung?" }), h("div", { class: "pl-mm-kinds", role: "group", "aria-label": "Ausführung" }, ...list.map((a) => {
        const on = d.mountItem?.no === a.no, b = h("button", { type: "button", class: on ? "primary" : "", "data-no": a.no, "aria-pressed": String(on) }, h("span", { text: a.name }), h("small", { text: [a.no, priceTag(a)].filter(Boolean).join(" · ") }));
        b.addEventListener("click", () => set("Ausführung wählen", (el) => (el.mountItem = { no: a.no, name: a.name })));
        return b;
      })), h("p", { class: "pl-mm-note", text: "Tiefe und Gewicht stehen im Datenblatt vom Gerät. Die Konsole muss beides tragen." }));
    }
    const done = h("button", { type: "button", id: "pl-mm-done", class: "primary", text: "Fertig" });
    done.addEventListener("click", hide);
    if ((OUTDOOR.includes(d.kind) || INDOOR.includes(d.kind)) && env.smart?.ready()) {
      const smart = h("button", { type: "button", id: "pl-mm-smart", text: "Leitung legen mit Smart Assistent" });
      smart.addEventListener("click", () => { hide(); env.smart!.open(); });
      rows.push(h("div", { class: "pl-mm-row" }, smart));
    }
    rows.push(h("div", { class: "pl-mm-row pl-mm-end" }, done), h("p", { class: "pl-mm-note", text: "Später wieder: Doppelklick auf das Gerät." }));
    box.replaceChildren(head("▣", "Gerät einstellen"), h("div", { class: "pl-mm-body" }, ...rows));
  }

  function showFixed(kind: FixedKind, id: string, at: Point): void {
    fixed = { kind, id, at };
    if (mode !== kind) {
      pinned = false; manual = null; box.classList.remove("pl-mm-open");
      // am Handy geht das Gerätemenü beim Loslassen unter dem Finger auf: Der gleiche Tipp darf nicht schon ein Feld darin treffen
      if (kind === "mount" && document.documentElement.classList.contains("m")) { box.style.pointerEvents = "none"; window.setTimeout(() => (box.style.pointerEvents = ""), 350); }
    }
    mode = kind;
    box.classList.toggle("pl-mm-comp", kind !== "mount");
    if (kind === "companions") buildCompanions(id); else if (kind === "meet") buildMeet(id, meetStart); else if (kind === "fit") buildFit(id); else buildDevice(id);
    if (mode !== kind) return;
    if (kind === "fit" || kind === "meet") { pinned = true; box.classList.add("pl-mm-open"); }
    box.hidden = false;
    // erscheint ruhig an seinem Platz (kein Wackeln/Aufspringen, Wunsch 16.12.2026)
    update();
  }

  /** bei jedem Neuzeichnen: Position und Inhalt nachführen */
  function update(): void {
    const dd = env.ductDrawing();
    if (!dd || !dd.pts.length) dismissed = false;
    if (dd && dd.pts.length >= 1 && !dismissed) {
      if (fixed) { fixed = null; }
      if (mode !== "duct") { mode = "duct"; box.classList.remove("pl-mm-comp"); pinned = false; manual = null; box.classList.remove("pl-mm-open"); buildDuct(); box.hidden = false; pos = null; }
      // fährt an der Maus mit, bleibt aber stehen, wenn man darauf zufährt
      // rechts unterhalb der Maus; am Rand auf die andere Seite klappen. Das Menü wächst beim Aufklappen
      // immer von der Maus weg (Anker an der der Maus zugewandten Ecke), damit es nie die Maus überdeckt.
      const W = env.host.clientWidth, H = env.host.clientHeight;
      // unter dem „Setzen“-Knopf (der rechts unter der Maus mitfährt), damit beide frei bleiben
      const below = 66;
      const flipX = dd.cursor.x + 26 + 330 > W;
      // nach oben aufklappen nur, wenn unten zu wenig und oben mehr Platz ist
      const spaceBelow = H - (dd.cursor.y + below) - 6, spaceAbove = dd.cursor.y - 30 - 6;
      const flipY = spaceBelow < 330 && spaceAbove > spaceBelow;
      const want = { x: flipX ? W - (dd.cursor.x - 26) : dd.cursor.x + 26, y: flipY ? H - (dd.cursor.y - 30) : dd.cursor.y + below, flipX, flipY };
      const r = box.getBoundingClientRect(), hr = env.host.getBoundingClientRect();
      const bx = r.left - hr.left, by = r.top - hr.top;
      const near = pos && dd.cursor.x > bx - 60 && dd.cursor.x < bx + r.width + 30 && dd.cursor.y > by - 60 && dd.cursor.y < by + r.height + 30;
      if (manual) { box.style.right = "auto"; box.style.bottom = "auto"; box.style.left = `${manual.x}px`; box.style.top = `${manual.y}px`; return; }
      if (!pos || !near) pos = want;
      anchor(pos as Anchor);
      return;
    }
    if (mode === "duct") hide();
    if (fixed) {
      const el = env.editor.findElement(fixed.id);
      if (!el) return hide();
      if (manual) { place(manual); return; }
      const P = env.viewport().toScreen(fixed.at);
      place({ x: P.x + 26, y: P.y + 18 });
    }
  }

  // Klick neben das feste Menü schließt es
  env.host.addEventListener("pointerdown", (e) => { if (fixed && !box.contains(e.target as Node)) hide(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && fixed) hide(); });

  return {
    update,
    hide,
    /** Werkzeug gewechselt: offene Fragen nach dem Zeichnen/Setzen schließen (später rechts ergänzbar) */
    dismissFixed: () => { if (mode && mode !== "duct") hide(); },
    isOpen: () => !box.hidden,
    companions: (id: string, open = false) => {
      // Begleitleitung (z. B. Strom oder Kabelkanal) angetippt: das Menü gilt für die Hauptleitung ihres Pakets
      const mid = mainOfBundle(env.editor.project, id) ?? id;
      const e = env.editor.findElement(mid);
      if (!e || (e.type !== "pipe" && !(e.type === "duct" && e.medium === "kabel"))) return;
      showFixed("companions", mid, e.points[e.points.length - 1]);
      if (open) { pinned = true; box.classList.add("pl-mm-open"); }
    },
    /** Trifft die Kältemittelleitung auf eine andere? Dann fragen, ob sie einzeln weiterläuft; `then`: danach „Was läuft mit?“ */
    meet: (id: string, then: boolean): boolean => {
      const pg = env.editor.page, l = env.editor.findElement(id), side = [false, true].find((s) => { const m = meetingOf(pg, id, s); return !!m; });
      if (side === undefined || l?.type !== "pipe") return false;
      meetStart = side; askNext = then;
      showFixed("meet", id, l.points[side ? 0 : l.points.length - 1]);
      return true;
    },
    /** Gerät einstellen (nach dem Setzen und per Doppelklick): gleich aufgeklappt */
    device: (id: string) => {
      const e = env.editor.findElement(id);
      if (!e || e.type !== "device") return;
      showFixed("mount", id, e.at);
      pinned = true; box.classList.add("pl-mm-open");
    },
    deviceOpenFor: () => (mode === "mount" && fixed ? fixed.id : null),
  };
}

/** Begleitleitungen auf derselben Bahn anlegen (eine Spur je Leitung, nur für die Darstellung nebeneinander). */
type Pick = Partial<Record<CompKind, boolean>>;
type Line = Pipe | ReturnType<typeof makeDuct>;
type CompKind = "second" | "refr" | "duct" | "cond" | "elec";

const isRefr = (k: PipeKind) => k === "kaelte-saug" || k === "kaelte-fluessig";

/**
 * Welche Begleitleitungen werden zu einer Leitungsart abgefragt? Für die Klimamontage immer alle, die mitlaufen
 * können: Kältemittel, Kondensat, Strom/Kommunikation und Kabelkanal – jeweils ohne die Leitung selbst.
 */
export function companionKinds(k: PipeKind): CompKind[] {
  const out: CompKind[] = [];
  if (pairOf(k)) out.push("second");
  if (k === "kondensat" || k === "elektro") out.push("refr");
  out.push("duct");
  if (k !== "kondensat") out.push("cond");
  if (k !== "elektro") out.push("elec");
  return out;
}

/** Leitungen, die paarweise verlegt werden (Saug/Flüssigkeit, Vorlauf/Rücklauf); sonst null. */
export function pairOf(k: PipeKind): PipeKind | null {
  const pairs: Partial<Record<PipeKind, PipeKind>> = { "kaelte-saug": "kaelte-fluessig", "kaelte-fluessig": "kaelte-saug", "heizung-vl": "heizung-rl", "heizung-rl": "heizung-vl", "kaltwasser-vl": "kaltwasser-rl", "kaltwasser-rl": "kaltwasser-vl" };
  return pairs[k] ?? null;
}

/** Welche Begleitleitung ist das (bezogen auf die gewählte Leitung)? */
export function companionKind(x: Line, main: Pipe, other: PipeKind | null): CompKind | null {
  if (x.type === "duct") return x.medium === "kabel" ? "duct" : null;
  if (x.id === main.id) return null;
  if (other && x.kind === other) return "second";
  if (isRefr(x.kind) && !isRefr(main.kind)) return "refr";
  if (x.kind === "kondensat") return "cond";
  if (x.kind === "elektro") return "elec";
  return null;
}

/** Begleitleitungen, die an dieser Leitung schon vorhanden sind. */
export function existingCompanions(p: PlanProject, id: string): Set<CompKind> {
  const pg = p.pages.find((x) => x.id === p.activePageId)!;
  const e = pg.elements.find((x) => x.id === id);
  const out = new Set<CompKind>();
  if (!e || e.type !== "pipe" || !e.bundle) return out;
  const other = pairOf(e.kind);
  for (const x of pg.elements) if ((x.type === "pipe" || x.type === "duct") && x.bundle === e.bundle) { const k = companionKind(x as Line, e, other); if (k) out.add(k); }
  return out;
}

/** Hauptleitung (Spur 0) des Pakets, in dem die Leitung liegt; ohne Paket die Leitung selbst bzw. null. */
export function mainOfBundle(p: PlanProject, id: string): string | null {
  const pg = p.pages.find((x) => x.id === p.activePageId)!;
  const e = pg.elements.find((x) => x.id === id);
  if (!e || (e.type !== "pipe" && e.type !== "duct")) return null;
  if (!e.bundle) return e.type === "pipe" ? e.id : null;
  const main = pg.elements.find((x): x is Pipe => x.type === "pipe" && x.bundle === e.bundle && (x.lane ?? 0) === 0);
  return main?.id ?? (e.type === "pipe" ? e.id : null);
}

/** Alle gleichartigen Leitungen, die sich über Ebenen hinweg fortsetzen (Strang). */
function strandPipes(lines: Line[], start: Pipe): Set<Pipe> {
  const strand = new Set<Pipe>([start]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const x of lines) {
      if (x.type !== "pipe" || x.kind !== start.kind || strand.has(x)) continue;
      if ([...strand].some((y) => x.join?.id === y.id || y.join?.id === x.id)) { strand.add(x); grew = true; }
    }
  }
  return strand;
}

/** Saug- und Flüssigkeitsleitung des ganzen Strangs als Doppelleitung (ein Produkt) oder als zwei Einzelleitungen führen. */
function markTwinsOn(pg: PlanPage, id: string, on: boolean): void {
  const start = pg.elements.find((x) => x.id === id);
  if (!start || (start.type !== "pipe" && start.type !== "duct")) return;
  const lines = pg.elements.filter((x): x is Line => x.type === "pipe" || x.type === "duct");
  const bundles = new Set((start.type === "pipe" ? [...strandPipes(lines, start)] : [start]).map((x) => x.bundle));
  for (const x of lines) if (x.type === "pipe" && x.bundle && bundles.has(x.bundle) && isRefr(x.kind)) { if (on) x.twin = true; else delete x.twin; }
}

/** Begleitleitungen einer Art auf dem ganzen Strang entfernen. Gibt die Anzahl entfernter Leitungen zurück. */
function removeCompanionsOn(pg: PlanPage, id: string, other: PipeKind | null, kinds: CompKind[]): number {
  const start = pg.elements.find((x) => x.id === id);
  if (!start || start.type !== "pipe") return 0;
  const lines = pg.elements.filter((x): x is Line => x.type === "pipe" || x.type === "duct");
  const bundles = new Set([...strandPipes(lines, start)].map((x) => x.bundle).filter((b): b is string => !!b));
  const gone = new Set(lines.filter((x) => x.bundle && bundles.has(x.bundle) && kinds.includes(companionKind(x, start, other) as CompKind) && x.id !== start.id).map((x) => x.id));
  pg.elements = pg.elements.filter((x) => !gone.has(x.id));
  return gone.size;
}

/**
 * Begleitleitungen anlegen – auch nachträglich und für den ganzen Strang über alle Ebenen: Jede Teilstrecke
 * bekommt die fehlenden Begleitleitungen; auf Fortsetzungen hängen sie an der passenden Begleitleitung darunter
 * bzw. darüber, damit die senkrechten Stücke mitzählen. Vorhandene Begleitleitungen bleiben, wie sie sind.
 */
function addCompanionsOn(pg: PlanPage, id: string, other: PipeKind | null, pick: Pick, sized: <T extends Pipe | Duct>(e: T) => T = (e) => e): void {
  const start = pg.elements.find((x) => x.id === id);
  if (!start || start.type !== "pipe") return;
  const lines = pg.elements.filter((x): x is Line => x.type === "pipe" || x.type === "duct");
  // Strang: alle gleichartigen Leitungen, die sich über join gegenseitig fortsetzen
  const strand = strandPipes(lines, start);
  const want = (Object.keys(pick) as CompKind[]).filter((k) => pick[k]);
  /** Begleitleitung je Teilstrecke und Art (vorhanden oder neu) */
  const comp = new Map<string, Map<CompKind, Line>>();
  const compAll = new Map<string, Map<CompKind, Line[]>>();
  const done = new Set<string>();
  const order: Pipe[] = [];
  // erst die Teilstrecken, auf die sich andere beziehen
  while (order.length < strand.size) {
    const next = [...strand].find((x) => !done.has(x.id) && (!x.join || !strand.has(pg.elements.find((y) => y.id === x.join!.id) as Pipe) || done.has(x.join.id)));
    if (!next) break;
    done.add(next.id); order.push(next);
  }
  for (const e of order) {
    const bundle = e.bundle ?? newId("b");
    e.bundle = bundle;
    e.lane = 0;
    const have = new Map<CompKind, Line>();
    for (const x of lines) if (x.bundle === bundle) { const k = companionKind(x, e, other); if (k && !have.has(k)) have.set(k, x); }
    const base = { level: e.level, bundle };
    const pts = () => e.points.map((q) => ({ ...q }));
    // Spuren nebeneinander: Strom links (-1), alles andere rechts der Hauptleitung der Reihe nach
    let lane = Math.max(0, ...lines.filter((x) => x.bundle === bundle && x.type === "pipe").map((x) => x.lane ?? 0));
    const nextLane = () => ++lane;
    const add: Line[] = [];
    const extra = new Map<CompKind, Line[]>();
    // schräges oder senkrechtes Stück: gleiche Höhen wie die Hauptleitung
    const same = (x: Line): void => { if (e.slope) { x.slope = true; x.heights.start = e.heights.start; x.heights.end = e.heights.end; } };
    for (const k of (["second", "refr", "cond", "elec", "duct"] as CompKind[]).filter((k) => want.includes(k))) {
      if (have.has(k)) continue;
      let xs: Line[];
      if (k === "duct") { const d = makeDuct(pts(), "kabel", "rect"); d.basis = "outer"; Object.assign(d, base, { lane: 0 }); xs = [d]; }
      else if (k === "second") { if (!other) continue; const q = makePipe(pts(), other); q.deviceId = e.deviceId ?? null; q.endDeviceId = e.endDeviceId ?? null; Object.assign(q, base, { lane: nextLane() }); xs = [q]; }
      else if (k === "refr") {
        xs = (["kaelte-saug", "kaelte-fluessig"] as PipeKind[]).map((kk) => { const q = makePipe(pts(), kk); q.deviceId = e.deviceId ?? null; q.endDeviceId = e.endDeviceId ?? null; Object.assign(q, base, { lane: nextLane() }); return q; });
      }
      else if (k === "cond") { const q = makePipe(pts(), "kondensat"); Object.assign(q, base, { lane: nextLane() }); xs = [q]; }
      else { const q = makePipe(pts(), "elektro"); Object.assign(q, base, { lane: -1 }); xs = [q]; }
      // Fortsetzung: an die gleiche Begleitleitung der vorigen Teilstrecke anhängen
      xs.forEach(sized);
      const prevs = e.join ? comp.get(e.join.id)?.get(k) : undefined;
      const prevList = e.join ? compAll.get(e.join.id)?.get(k) ?? (prevs ? [prevs] : []) : [];
      xs.forEach((x, i) => {
        if (!x.level) delete x.level;
        same(x);
        const prev = prevList.find((y) => y.type === x.type && (y.type !== "pipe" || x.type !== "pipe" || y.kind === x.kind)) ?? (i === 0 ? prevs : undefined);
        if (prev && e.join) x.join = { id: prev.id, atStart: e.join.atStart };
        // eigene Leitung neben einer anderen: Kältemittel und Strom laufen einzeln mit
        if (e.along && x.type === "pipe" && runsAlone(x.kind)) x.along = { ...e.along };
      });
      have.set(k, xs[0]);
      extra.set(k, xs);
      add.push(...xs);
    }
    compAll.set(e.id, extra);
    comp.set(e.id, have);
    // Kabelkanal liegt unter den Rohren
    const i = pg.elements.indexOf(e);
    pg.elements.splice(i, 0, ...add.filter((x) => x.type === "duct"));
    pg.elements.push(...add.filter((x) => x.type === "pipe"));
  }
}

/* Geht die Leitung in anderen Geschossen weiter, gilt es dort genauso */
export const markTwins = (p: PlanProject, id: string, on: boolean): void => { for (const s of floorStrand(p, p.activePageId, id)) markTwinsOn(s.page, s.id, on); };
export const removeCompanions = (p: PlanProject, id: string, other: PipeKind | null, kinds: CompKind[]): number => floorStrand(p, p.activePageId, id).reduce((n, s) => n + removeCompanionsOn(s.page, s.id, other, kinds), 0);
export const addCompanions = (p: PlanProject, id: string, other: PipeKind | null, pick: Pick, sized?: <T extends Pipe | Duct>(e: T) => T): void => { for (const s of floorStrand(p, p.activePageId, id)) addCompanionsOn(s.page, s.id, other, pick, sized); };

/**
 * Leitungen in einen leeren Kabelkanal legen: die erste gewählte Leitung wird Hauptleitung des Pakets, der Kanal
 * gehört dazu, die übrigen laufen als Begleitleitungen mit.
 */
export function fillDuct(p: PlanProject, ductId: string, want: { refr: boolean; cond: boolean; elec: boolean }, sized: <T extends Pipe | Duct>(e: T) => T = (e) => e): void {
  const pg = p.pages.find((x) => x.id === p.activePageId)!;
  const d = pg.elements.find((x) => x.id === ductId);
  if (!d || d.type !== "duct" || d.medium !== "kabel" || d.bundle) return;
  const mainKind: PipeKind | null = want.refr ? "kaelte-saug" : want.cond ? "kondensat" : want.elec ? "elektro" : null;
  if (!mainKind) return;
  const bundle = newId("b");
  const main = sized(makePipe(d.points.map((q) => ({ ...q })), mainKind));
  Object.assign(main, { bundle, lane: 0 });
  if (d.level) main.level = d.level;
  d.bundle = bundle;
  d.lane = 0;
  pg.elements.push(main);
  const pick: Pick = { second: mainKind === "kaelte-saug", refr: false, duct: false, cond: want.cond && mainKind !== "kondensat", elec: want.elec && mainKind !== "elektro" };
  addCompanions(p, main.id, pairOf(mainKind), pick, sized);
}
