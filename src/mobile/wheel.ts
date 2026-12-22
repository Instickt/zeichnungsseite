/**
 * Handy/Tablet: Drehrad-Auswahl (wie die Rolle beim iPhone) für Auswahllisten und Zahlenfelder.
 * Antippen öffnet unten ein Fenster mit Rädern; Drehen zeigt die Vorschau sofort am Teil,
 * „Fertig“ übernimmt, „Abbrechen“ stellt den alten Wert wieder her. Alles nur im Browser.
 */

const ITEM_H = 44;
const VISIBLE = 5;

/** Ein einzelnes Drehrad mit Einrasten und leichtem 3D-Effekt. */
class Wheel {
  readonly el: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private idx = 0;
  private styled = new Set<number>();
  private raf = 0;
  private settleT = 0;

  constructor(private items: string[], start: number, private onChange: (i: number) => void, label: string, private disabled: Set<number> = new Set()) {
    this.el = document.createElement("div");
    this.el.className = "m-wheel";
    this.list = document.createElement("div");
    this.list.className = "m-wheel-list";
    this.list.tabIndex = 0;
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-label", label);
    const pad = ((VISIBLE - 1) / 2) * ITEM_H;
    this.list.style.paddingBlock = `${pad}px`;
    const frag = document.createDocumentFragment();
    items.forEach((t, i) => {
      const it = document.createElement("div");
      it.className = "m-wheel-item" + (disabled.has(i) ? " is-off" : "");
      it.textContent = t;
      it.setAttribute("role", "option");
      it.addEventListener("click", () => { if (!disabled.has(i)) this.scrollTo(i, true); });
      frag.append(it);
    });
    this.list.append(frag);
    this.el.append(this.list);
    this.idx = Math.max(0, Math.min(items.length - 1, start));
    this.list.addEventListener("scroll", () => this.onScroll(), { passive: true });
    this.list.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); this.scrollTo(this.next(this.idx, 1), true); }
      if (e.key === "ArrowUp") { e.preventDefault(); this.scrollTo(this.next(this.idx, -1), true); }
    });
  }

  /** nach dem Einhängen: auf den Startwert stellen */
  mount(): void {
    const hgt = this.list.clientHeight || VISIBLE * ITEM_H;
    this.list.style.paddingBlock = `${(hgt - ITEM_H) / 2}px`;
    this.list.scrollTop = this.idx * ITEM_H;
    this.paint();
    this.mark();
  }

  get index(): number { return this.idx; }

  scrollTo(i: number, smooth: boolean): void {
    this.list.scrollTo({ top: i * ITEM_H, behavior: smooth ? "smooth" : "auto" });
    if (!smooth) { this.idx = i; this.paint(); this.mark(); }
  }

  private next(i: number, dir: number): number {
    let j = i + dir;
    while (j >= 0 && j < this.items.length && this.disabled.has(j)) j += dir;
    return j < 0 || j >= this.items.length ? i : j;
  }

  private onScroll(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
    const i = Math.max(0, Math.min(this.items.length - 1, Math.round(this.list.scrollTop / ITEM_H)));
    if (i !== this.idx) {
      this.idx = i;
      this.mark();
      try { navigator.vibrate?.(3); } catch { /* egal */ }
    }
    clearTimeout(this.settleT);
    this.settleT = window.setTimeout(() => this.settle(), 140);
  }

  private settle(): void {
    if (this.disabled.has(this.idx)) { this.scrollTo(this.next(this.idx, 1) === this.idx ? this.next(this.idx, -1) : this.next(this.idx, 1), true); return; }
    this.onChange(this.idx);
  }

  private mark(): void {
    const kids = this.list.children;
    for (const i of this.styled) kids[i]?.removeAttribute("aria-selected");
    kids[this.idx]?.setAttribute("aria-selected", "true");
  }

  /** Walzen-Optik: Einträge neben der Mitte kippen weg und werden blasser */
  private paint(): void {
    const kids = this.list.children as HTMLCollectionOf<HTMLElement>;
    const center = this.list.scrollTop / ITEM_H;
    const from = Math.max(0, Math.floor(center) - 4);
    const to = Math.min(kids.length - 1, Math.ceil(center) + 4);
    const now = new Set<number>();
    for (let i = from; i <= to; i++) {
      const d = i - center;
      const a = Math.max(-80, Math.min(80, d * 21));
      const el = kids[i];
      el.style.transform = `rotateX(${-a}deg) translateZ(${(Math.cos((a * Math.PI) / 180) - 1) * 26}px)`;
      el.style.opacity = String(Math.max(0.15, 1 - Math.abs(d) * 0.3));
      now.add(i);
    }
    for (const i of this.styled) if (!now.has(i) && kids[i]) { kids[i].style.transform = ""; kids[i].style.opacity = ""; }
    this.styled = now;
  }
}

/* ---------------- Fenster ---------------- */

interface Sheet { root: HTMLDivElement; body: HTMLDivElement; value: HTMLDivElement; foot: HTMLDivElement; close: (ok: boolean) => void }

let openSheet: Sheet | null = null;

function makeSheet(title: string, onDone: (ok: boolean) => void): Sheet {
  openSheet?.close(false);
  const root = document.createElement("div");
  root.className = "m-picker-wrap";
  root.innerHTML = `<div class="m-picker-back"></div><div class="m-picker" role="dialog" aria-modal="true"><div class="m-picker-head"><button type="button" class="m-pk-cancel">Abbrechen</button><strong></strong><button type="button" class="m-pk-ok">Fertig</button></div><div class="m-picker-value" aria-live="polite"></div><div class="m-picker-body"><div class="m-picker-band" aria-hidden="true"></div></div><div class="m-picker-foot"></div></div>`;
  root.querySelector("strong")!.textContent = title;
  const body = root.querySelector<HTMLDivElement>(".m-picker-body")!;
  const value = root.querySelector<HTMLDivElement>(".m-picker-value")!;
  const foot = root.querySelector<HTMLDivElement>(".m-picker-foot")!;
  let done = false;
  const close = (ok: boolean) => {
    if (done) return;
    done = true;
    if (openSheet?.root === root) openSheet = null;
    try { onDone(ok); } finally {
      // das Fenster verschwindet in jedem Fall – es darf nie unsichtbar über der Seite liegen bleiben
      root.classList.remove("is-open");
      root.style.pointerEvents = "none";
      setTimeout(() => root.remove(), 260);
    }
  };
  root.querySelector(".m-picker-back")!.addEventListener("click", () => close(true));
  root.querySelector(".m-pk-cancel")!.addEventListener("click", () => close(false));
  root.querySelector(".m-pk-ok")!.addEventListener("click", () => close(true));
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") close(false); if (e.key === "Enter") close(true); });
  // Kamera-Aufmaß: In der AR-Ansicht ist nur dessen Oberfläche zu sehen. Auf den Seiten davor (Handyhöhe)
  // ist sie aus, die Kamera-Seite deckt aber alles ab: Das Drehrad gehört dann direkt hinein.
  const au = document.querySelector(".au-ui:not(.au-off)") ?? document.querySelector(".au-root"), modal = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].pop();
  if (!au && modal) {
    // Über einem offenen Fenster läge das Drehrad sonst dahinter und ließe sich nicht bedienen
    root.popover = "manual"; modal.append(root); root.showPopover();
    root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } });
  } else (au ?? document.body).append(root);
  const s = { root, body, value, foot, close };
  openSheet = s;
  return s;
}

function show(s: Sheet, wheels: Wheel[]): void {
  // Sicherheitsnetz: ging beim Aufbau etwas schief, bleibt kein unsichtbares Fenster zurück
  setTimeout(() => { if (s.root.isConnected && !s.root.classList.contains("is-open")) s.close(false); }, 1200);
  for (const w of wheels) s.body.append(w.el);
  for (const w of wheels) w.mount();
  requestAnimationFrame(() => { s.root.classList.add("is-open"); (wheels[wheels.length > 1 ? wheels.length - 2 : 0]?.el.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true }); });
}

function fire(el: HTMLElement, type: "input" | "change"): void {
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

/** Beschriftung eines Felds für die Überschrift des Fensters */
export function fieldLabel(el: HTMLInputElement | HTMLSelectElement): string {
  const own = (l: Element | null | undefined) => {
    if (!l) return "";
    const c = l.cloneNode(true) as Element;
    c.querySelectorAll("select, input, option, textarea, button").forEach((x) => x.remove());
    const parts: string[] = [];
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) parts.push(tw.currentNode.textContent ?? "");
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  // eigene kurze Bezeichnung zuerst: das <label> enthält manchmal noch einen Hinweis
  const lab = (el.closest(".hz-field") && el.getAttribute("aria-label")) || own(el.labels?.[0]);
  const t = lab || el.getAttribute("aria-label") || el.title || own(el.closest("label")) || el.closest(".field, .row, .kl-field")?.querySelector("label, .label, span")?.textContent?.trim() || "";
  return (t.replace(/\*/g, "").trim() || "Wert wählen").slice(0, 42);
}

/* ---------------- Auswahlliste ---------------- */

export function openSelectWheel(sel: HTMLSelectElement): void {
  try { buildSelectWheel(sel); } catch (e) { openSheet?.close(false); throw e; }
}

function buildSelectWheel(sel: HTMLSelectElement): void {
  const opts = [...sel.options];
  const old = sel.selectedIndex;
  const off = new Set<number>();
  opts.forEach((o, i) => { if (o.disabled || o.hidden) off.add(i); });
  let cur = old;
  const s = makeSheet(fieldLabel(sel), (ok) => {
    if (ok && cur !== old && cur >= 0) {
      sel.selectedIndex = cur;
      fire(sel, "input"); fire(sel, "change");
    }
    sel.blur();
  });
  s.value.hidden = true;
  s.foot.hidden = true;
  const w = new Wheel(opts.map((o) => o.textContent?.trim() || o.value), Math.max(0, old), (i) => { cur = i; }, fieldLabel(sel), off);
  s.root.classList.add("is-select");
  show(s, [w]);
}

/* ---------------- Zahlenfeld ---------------- */

const NUM_RE = /^\s*(-?)(\d*)(?:[.,](\d*))?\s*([a-zA-Zµ°²³%/]*)\s*$/;

/** Kann das Feld mit dem Rad bedient werden? (Formeln, Gewinde „M8“ usw. bleiben bei der Tastatur) */
export function numericValue(inp: HTMLInputElement): { neg: boolean; int: number; frac: string; unit: string } | null {
  const v = inp.value.trim();
  if (!v) return { neg: false, int: NaN, frac: "", unit: "" };
  const m = NUM_RE.exec(v);
  if (!m || (!m[2] && !m[3])) return null;
  return { neg: m[1] === "-", int: Number(m[2] || "0"), frac: m[3] ?? "", unit: m[4] ?? "" };
}

function decimalsFor(inp: HTMLInputElement, frac: string): number {
  const st = inp.getAttribute("step");
  let d = 0;
  if (st === "any") d = 1;
  else if (st && Number(st) > 0 && Number(st) < 1) d = Math.min(2, (st.split(".")[1] ?? "").length || 1);
  else if (!st && inp.type !== "number") d = 1;
  return Math.max(d, Math.min(2, frac.length));
}

export function openNumberWheel(inp: HTMLInputElement, typeInstead: () => void): void {
  try { buildNumberWheel(inp, typeInstead); } catch (e) { openSheet?.close(false); throw e; }
}

function buildNumberWheel(inp: HTMLInputElement, typeInstead: () => void): void {
  const parsed = numericValue(inp)!;
  const oldValue = inp.value;
  const minA = inp.getAttribute("min"), maxA = inp.getAttribute("max");
  const min = minA !== null && minA !== "" ? Number(minA) : null;
  const max = maxA !== null && maxA !== "" ? Number(maxA) : null;
  const ph = numericValue(Object.assign(document.createElement("input"), { value: (inp.placeholder.match(/-?\d+(?:[.,]\d+)?/) ?? [""])[0] }));
  const startInt = Number.isNaN(parsed.int) ? (ph && !Number.isNaN(ph.int) ? ph.int : min !== null && min > 0 ? Math.ceil(min) : 10) : parsed.int;
  const startFrac = Number.isNaN(parsed.int) ? (ph?.frac ?? "") : parsed.frac;
  const dec = decimalsFor(inp, startFrac);
  const comma = inp.type !== "number";
  // Bereich des Rads für die ganzen Zahlen
  const absMax = max !== null ? Math.floor(Math.abs(max)) : Math.max(1000, Math.ceil((startInt * 5) / 100) * 100);
  let lo = 0, hi = absMax;
  if (min !== null && min > 0) lo = Math.floor(min);
  const LIMIT = 6000;
  if (hi - lo > LIMIT) { lo = Math.max(lo, startInt - LIMIT / 2); hi = lo + LIMIT; }
  const ints: string[] = [];
  for (let i = lo; i <= hi; i++) ints.push(String(i));
  const fracs: string[] = [];
  for (let i = 0; i < 10 ** dec; i++) fracs.push((comma ? "," : ".") + String(i).padStart(dec, "0"));
  let neg = parsed.neg;
  let iv = Math.max(lo, Math.min(hi, startInt));
  let fv = dec ? Math.min(fracs.length - 1, Number((startFrac + "00").slice(0, dec)) || 0) : 0;
  const unit = parsed.unit;
  const text = () => {
    let s = String(iv);
    if (dec && fv > 0) s += fracs[fv].replace(/0+$/, "");
    if (neg && (iv > 0 || fv > 0)) s = "-" + s;
    if (!comma) s = s.replace(",", ".");
    return s + (unit ? (unit === "°" ? unit : " " + unit) : "");
  };
  let typed = false;
  const s = makeSheet(fieldLabel(inp), (ok) => {
    if (typed) return;
    if (!ok) {
      if (inp.value !== oldValue) { inp.value = oldValue; fire(inp, "input"); }
    } else {
      inp.value = text();
      fire(inp, "input"); fire(inp, "change");
    }
  });
  const sync = () => {
    s.value.textContent = text();
    inp.value = text();
    fire(inp, "input"); // Vorschau sofort am Teil
  };
  const wheels: Wheel[] = [];
  const allowNeg = min !== null && min < 0;
  let signW: Wheel | null = null;
  if (allowNeg && (neg || (min !== null && min < 0))) {
    signW = new Wheel(["+", "−"], neg ? 1 : 0, (i) => { neg = i === 1; sync(); }, "Vorzeichen");
    wheels.push(signW);
  }
  wheels.push(new Wheel(ints, iv - lo, (i) => { iv = lo + i; sync(); }, "Ganze Zahl"));
  if (dec) wheels.push(new Wheel(fracs, fv, (i) => { fv = i; sync(); }, "Nachkommastellen"));
  s.value.textContent = Number.isNaN(parsed.int) ? "–" : text();
  if (unit || /mm|°/.test(inp.placeholder)) s.value.dataset.unit = "";
  // Fuß: eintippen (für Formeln/Ausdrücke) und Vorzeichen
  const kb = document.createElement("button");
  kb.type = "button";
  kb.className = "m-pk-kb";
  kb.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h1M9.5 10h1M13 10h1M16.5 10h1M7 14h10"/></svg> Eintippen`;
  kb.addEventListener("click", () => { typed = true; if (inp.value !== oldValue) { inp.value = oldValue; fire(inp, "input"); } s.close(false); typeInstead(); });
  s.foot.append(kb);
  for (const step of [-10, -1, 1, 10]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "m-pk-step";
    b.textContent = (step > 0 ? "+" : "−") + Math.abs(step);
    b.addEventListener("click", () => { const w = wheels[signW ? 1 : 0]; const n = Math.max(0, Math.min(ints.length - 1, iv - lo + step)); w.scrollTo(n, true); });
    s.foot.append(b);
  }
  show(s, wheels);
}
