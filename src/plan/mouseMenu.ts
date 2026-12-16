/**
 * Kleines Menü an der Maus: erst klein (Überschrift), beim Darüberfahren groß.
 * - beim Zeichnen eines Luftkanals: Formteile (Bogen, Reduzierung, Erweiterung, T-Stück, Abzweig)
 * - nach dem Zeichnen einer Kältemittelleitung: was läuft mit (zweite Leitung, Kabelkanal, Kondensat, Strom)
 * - nach dem Setzen eines Geräts: Boden- oder Wandkonsole
 * Es wird nichts geschätzt: Formteile und Begleitleitungen haben „Maß offen“, bis der Nutzer es einträgt.
 */
import type { Point, Viewport } from "../viewport";
import { makeDuct, makePipe } from "./elements";
import type { PlanEditor } from "./editor";
import { newId, type Device, type DeviceMount, type FittingKind, type Pipe, type PipeKind, type PlanProject } from "./model";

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
  /** Kanal wird gerade gezeichnet: Mausposition (Bildschirm) und gesetzte Punkte; sonst null */
  ductDrawing: () => { cursor: Point; pts: Point[] } | null;
  /** Formteil am letzten gesetzten Punkt des Kanals einfügen (ohne das Zeichnen zu beenden) */
  addFitting: (kind: FittingKind, angle: string, side?: "links" | "rechts") => void;
}

const WALL_HINT = "Bitte Wanddurchbrüche und Kernbohrungen beachten. Sie sind nicht in der Stückliste und werden separat angeboten.";

export function setupMouseMenu(env: MouseMenuEnv) {
  const box = h("div", { class: "pl-mm", id: "pl-mm", role: "dialog", "aria-label": "Optionen an der Maus" });
  box.hidden = true;
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  // Aufklappen erst nach kurzem Verweilen (wer nur darüberfährt, wird nicht gestört), Klick öffnet sofort
  let openTimer = 0, closeTimer = 0;
  box.addEventListener("pointerenter", () => { clearTimeout(closeTimer); openTimer = window.setTimeout(() => box.classList.add("pl-mm-open"), 280); });
  box.addEventListener("pointerleave", () => { clearTimeout(openTimer); closeTimer = window.setTimeout(() => { if (!box.contains(document.activeElement)) box.classList.remove("pl-mm-open"); }, 250); });
  box.addEventListener("click", () => { clearTimeout(openTimer); box.classList.add("pl-mm-open"); });
  env.host.append(box);
  /** feste Menüs (nach dem Zeichnen/Setzen) hängen an einem Weltpunkt */
  let fixed: { kind: "companions" | "mount"; id: string; at: Point } | null = null;
  let mode: "duct" | "companions" | "mount" | null = null;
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
    return h("div", { class: "pl-mm-head" }, h("span", { class: "pl-mm-icon", text: icon, "aria-hidden": "true" }), h("span", { class: "pl-mm-title", text: title }), x);
  }
  function place(p: Point): void {
    box.style.right = "auto"; box.style.bottom = "auto";
    const W = env.host.clientWidth, H = env.host.clientHeight;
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

  /* ---------- Kältemittelleitung: was läuft mit? ---------- */
  function buildCompanions(id: string): void {
    const e = env.editor.findElement(id) as Pipe | undefined;
    if (!e) return hide();
    const other: PipeKind = e.kind === "kaelte-saug" ? "kaelte-fluessig" : "kaelte-saug";
    const cb = (cid: string, text: string, on: boolean) => {
      const c = h("input", { type: "checkbox", id: cid }) as HTMLInputElement;
      c.checked = on;
      return { c, el: h("label", { class: "toggle" }, c, ` ${text}`) };
    };
    const second = cb("pl-mm-second", other === "kaelte-fluessig" ? "Flüssigkeitsleitung gleich mitzeichnen" : "Saugleitung gleich mitzeichnen", true);
    const duct = cb("pl-mm-duct", "Läuft im Kabelkanal", false);
    const cond = cb("pl-mm-cond", "Kondensatleitung läuft mit", false);
    const elec = cb("pl-mm-elec", "Strom- und Kommunikationsleitung läuft mit", false);
    const ok = h("button", { type: "button", id: "pl-mm-apply", class: "primary", text: "Übernehmen" });
    const no = h("button", { type: "button", id: "pl-mm-none", text: "Nur diese Leitung" });
    ok.addEventListener("click", () => {
      const pick = { second: second.c.checked, duct: duct.c.checked, cond: cond.c.checked, elec: elec.c.checked };
      if (!pick.second && !pick.duct && !pick.cond && !pick.elec) { hide(); return; }
      env.editor.commit("Begleitleitungen anlegen", (p) => addCompanions(p, id, other, pick));
      const n = Number(pick.second) + Number(pick.duct) + Number(pick.cond) + Number(pick.elec);
      env.toast(`${n} ${n === 1 ? "Begleitleitung" : "Begleitleitungen"} auf derselben Bahn angelegt. Alles steht in der Stückliste.`);
      hide();
    });
    no.addEventListener("click", hide);
    box.replaceChildren(
      head("≡", "Was läuft mit?"),
      h("div", { class: "pl-mm-body" }, second.el, duct.el, cond.el, elec.el,
        h("div", { class: "pl-mm-row" }, ok, no),
        h("p", { class: "pl-mm-note pl-mm-warn", id: "pl-mm-wall", text: WALL_HINT })));
  }

  /* ---------- Gerät: Konsole ---------- */
  function buildMount(id: string): void {
    const d = env.editor.findElement(id) as Device | undefined;
    if (!d) return hide();
    const pick = (bid: string, text: string, m: DeviceMount | null) => {
      const b = h("button", { type: "button", id: bid, text, class: d.mount === m ? "primary" : "" });
      b.addEventListener("click", () => {
        env.editor.commit(m ? `${text} wählen` : "Ohne Konsole", (p) => {
          const pg = p.pages.find((x) => x.id === p.activePageId)!;
          const el = pg.elements.find((x) => x.id === id);
          if (el && el.type === "device") el.mount = m;
        });
        if (m) env.toast(`${text} für ${d.label || "das Gerät"} eingetragen – steht in der Stückliste.`);
        hide();
      });
      return b;
    };
    box.replaceChildren(
      head("▤", "Konsole?"),
      h("div", { class: "pl-mm-body" },
        h("p", { class: "pl-mm-q", text: `Wie wird ${d.label || "das Gerät"} montiert?` }),
        h("div", { class: "pl-mm-row" }, pick("pl-mm-floor", "Bodenkonsole", "boden"), pick("pl-mm-wall", "Wandkonsole", "wand"), pick("pl-mm-nomount", "Ohne Konsole", null))));
  }

  function showFixed(kind: "companions" | "mount", id: string, at: Point): void {
    fixed = { kind, id, at };
    mode = kind;
    if (kind === "companions") buildCompanions(id); else buildMount(id);
    box.hidden = false;
    box.classList.add("pl-mm-new");
    setTimeout(() => box.classList.remove("pl-mm-new"), 1600);
    update();
  }

  /** bei jedem Neuzeichnen: Position und Inhalt nachführen */
  function update(): void {
    const dd = env.ductDrawing();
    if (!dd || !dd.pts.length) dismissed = false;
    if (dd && dd.pts.length >= 1 && !dismissed) {
      if (fixed) { fixed = null; }
      if (mode !== "duct") { mode = "duct"; buildDuct(); box.hidden = false; pos = null; }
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
      if (!pos || !near) pos = want;
      anchor(pos as Anchor);
      return;
    }
    if (mode === "duct") hide();
    if (fixed) {
      const el = env.editor.findElement(fixed.id);
      if (!el) return hide();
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
    isOpen: () => !box.hidden,
    companions: (id: string) => {
      const e = env.editor.findElement(id);
      if (!e || e.type !== "pipe") return;
      showFixed("companions", id, e.points[e.points.length - 1]);
    },
    mount: (id: string) => {
      const e = env.editor.findElement(id);
      if (!e || e.type !== "device") return;
      showFixed("mount", id, e.at);
    },
  };
}

/** Begleitleitungen auf derselben Bahn anlegen (eine Spur je Leitung, nur für die Darstellung nebeneinander). */
export function addCompanions(p: PlanProject, id: string, other: PipeKind, pick: { second: boolean; duct: boolean; cond: boolean; elec: boolean }): void {
  const pg = p.pages.find((x) => x.id === p.activePageId)!;
  const e = pg.elements.find((x) => x.id === id);
  if (!e || e.type !== "pipe") return;
  const bundle = e.bundle ?? newId("b");
  e.bundle = bundle;
  e.lane = 0;
  const base = { level: e.level, bundle };
  const pts = () => e.points.map((q) => ({ ...q }));
  const add: (Pipe | ReturnType<typeof makeDuct>)[] = [];
  if (pick.duct) { const d = makeDuct(pts(), "kabel", "rect"); d.basis = "outer"; Object.assign(d, base, { lane: 0 }); add.push(d); }
  if (pick.second) { const q = makePipe(pts(), other); q.deviceId = e.deviceId ?? null; q.endDeviceId = e.endDeviceId ?? null; Object.assign(q, base, { lane: 1 }); add.push(q); }
  if (pick.cond) { const q = makePipe(pts(), "kondensat"); Object.assign(q, base, { lane: pick.second ? 2 : 1 }); add.push(q); }
  if (pick.elec) { const q = makePipe(pts(), "elektro"); Object.assign(q, base, { lane: -1 }); add.push(q); }
  for (const x of add) if (!x.level) delete x.level;
  // Kabelkanal liegt unter den Rohren
  const i = pg.elements.indexOf(e);
  pg.elements.splice(i, 0, ...add.filter((x) => x.type === "duct"));
  pg.elements.push(...add.filter((x) => x.type === "pipe"));
}
