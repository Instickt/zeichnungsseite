/** Auswahl beim Zeichnen: Welche Leitung, welche Größe? Öffnet sich mit „Klimaleitung“ bzw. „Kabelkanal“ und verschwindet beim ersten Punkt. */
import { PIPE_KIND } from "../plan/elements";
import type { PipeKind } from "../plan/model";
import { BOXES, INCH, PAIRS, offered, saveSizes, sizes, sizesFor, type Box, type Pair } from "./presets";

type Attrs = Record<string, string>;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, a: Attrs = {}, ...c: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const art = (body: string) => { const s = h("span", { class: "kt-art", "aria-hidden": "true" }); s.innerHTML = `<svg viewBox="0 0 120 58">${body}</svg>`; return s; };
/** Rohr mit Dämmung, vorn schaut das Kupfer heraus */
const pipe = (y: number, r: number, col: string) => `<rect x="-4" y="${y - r}" width="86" height="${r * 2}" fill="#eef1f3"/><rect x="-4" y="${y - r}" width="86" height="${r * 0.55}" fill="#fff"/><rect x="-4" y="${y + r * 0.5}" width="86" height="${r * 0.5}" fill="#cdd4da"/><path d="M12 ${y - r}v${r * 2}" stroke="${col}" stroke-width="7"/><ellipse cx="82" cy="${y}" rx="${r * 0.42}" ry="${r}" fill="#b9c2c9"/><rect x="82" y="${y - r * 0.42}" width="24" height="${r * 0.84}" fill="#d08a4e"/><rect x="82" y="${y - r * 0.42}" width="24" height="${r * 0.26}" fill="#f0b683"/><ellipse cx="106" cy="${y}" rx="${r * 0.18}" ry="${r * 0.42}" fill="#7a4a24"/>`;
const tube = (col: string, light: string) => `<path d="M-4 40C22 40 30 18 58 20S92 38 124 30" fill="none" stroke="${col}" stroke-width="13"/><path d="M-4 37C22 37 30 15 58 17S92 35 124 27" fill="none" stroke="${light}" stroke-width="3"/>`;
const ART = {
  paar: pipe(18, 12, "#1565c0") + pipe(43, 9, "#6a1b9a"), /* in der Mitte zusammenhängend */ doppel: `<rect x="-4" y="22" width="86" height="18" fill="#dfe4e8"/>${pipe(19, 12, "#1565c0")}${pipe(40, 9, "#6a1b9a")}`, saug: pipe(29, 14, "#1565c0"), fluessig: pipe(29, 10, "#6a1b9a"),
  kondensat: `${tube("#c3d6da", "#eef7f8")}<path d="M100 40c-5 7 -5 11 0 11s5 -4 0 -11z" fill="#35b6c6"/>`,
  elektro: `<path d="M-4 30H70" stroke="#4b5158" stroke-width="17"/><path d="M-4 25H70" stroke="#7a828a" stroke-width="3"/><path d="M70 24C88 24 92 12 114 12" stroke="#8a5a34" stroke-width="5" fill="none"/><path d="M70 30H116" stroke="#2f7fe0" stroke-width="5"/><path d="M70 36C88 36 92 48 114 48" stroke="#54b43c" stroke-width="5" fill="none"/>`,
  vorlauf: pipe(29, 13, "#c62828"), ruecklauf: pipe(29, 13, "#2f6fd0"), wasser: pipe(29, 13, "#2e9e8f"),
  andere: `<path d="M8 44H48V14H112" fill="none" stroke="#7d8894" stroke-width="9" stroke-linejoin="round"/>`,
};
const kanal = (b: Box) => { const k = 0.42, w = b.w * k, hh = b.h * k, x = 18, y = 50 - hh; return `<path d="M${x} ${y}l44 -${Math.min(14, y - 2)}h${w}l-44 ${Math.min(14, y - 2)}z" fill="#fff"/><path d="M${x + w} ${y}l44 -${Math.min(14, y - 2)}v${hh}l-44 ${Math.min(14, y - 2)}z" fill="#c9d0d6"/><rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="2" fill="#39424b" stroke="#eef1f3" stroke-width="2.5"/><circle cx="${x + w * 0.3}" cy="${y + hh * 0.62}" r="${hh * 0.22}" fill="#eef1f3"/><circle cx="${x + w * 0.3}" cy="${y + hh * 0.62}" r="${hh * 0.11}" fill="#d08a4e"/><circle cx="${x + w * 0.66}" cy="${y + hh * 0.66}" r="${hh * 0.17}" fill="#eef1f3"/><circle cx="${x + w * 0.66}" cy="${y + hh * 0.66}" r="${hh * 0.08}" fill="#d08a4e"/>`; };

/** Kacheln: Saugleitung ist die Hauptleitung des Paars, die Flüssigkeitsleitung kommt nach dem Zeichnen dazu */
interface Tile { id: keyof typeof ART; kind: PipeKind | null; name: string; sub: string }
const KLIMA: Tile[] = [
  { id: "paar", kind: "kaelte-saug", name: "Klimaleitung", sub: "Kältemittel zum Gerät" },
  { id: "kondensat", kind: "kondensat", name: "Kondensat", sub: "Wasser vom Innengerät" },
  { id: "elektro", kind: "elektro", name: "Strom, Steuerung", sub: "Kabel zwischen den Geräten" },
  { id: "andere", kind: null, name: "Andere", sub: "Kaltwasser und mehr" },
];
const HEIZUNG: Tile[] = [
  { id: "vorlauf", kind: "heizung-vl", name: "Vorlauf", sub: "warm, zu den Heizflächen" },
  { id: "ruecklauf", kind: "heizung-rl", name: "Rücklauf", sub: "kühler, zurück" },
  { id: "wasser", kind: "trinkwasser", name: "Trinkwasser", sub: "kalt oder warm" },
  { id: "andere", kind: null, name: "Andere", sub: "Kondensat, Abwasser …" },
];
export interface ToolBoxEnv { /** Bereich Heizung statt Klima */ heating(): boolean; host: HTMLElement; kind(): PipeKind; setKind(k: PipeKind): void; /** Arten, die unter „Andere“ stehen */ others(): PipeKind[]; toast(m: string): void; /** Smart Assistent starten */ smart(): void; /** Freihand: mit dem Finger ziehen */ free(): void }

export function setupToolBox(env: ToolBoxEnv): { open(what: "pipe" | "cable"): void; close(): void; readonly shown: boolean } {
  const box = h("div", { id: "kt-box", class: "pl-devlist kt-box", role: "dialog", "aria-label": "Leitung und Größe wählen" }); box.hidden = true; env.host.append(box);
  const tiles = () => (env.heating() ? HEIZUNG : KLIMA);
  let what: "pipe" | "cable" = "pipe", other = false, custom = false;
  const close = () => { box.hidden = true; };
  // Antippen des Plans fängt an zu zeichnen: dann ist die Auswahl im Weg
  env.host.addEventListener("pointerdown", (e) => { if (!box.contains(e.target as Node)) close(); }, true);
  const btn = (cls: string, a: Attrs, fn: () => void, ...c: (Node | string)[]) => { const b = h("button", { type: "button", class: cls, ...a }, ...c); b.addEventListener("click", fn); return b; };
  const done = () => { saveSizes(); custom = false; render(); };
  /** Größe zum Antippen; eigene lassen sich wieder wegnehmen */
  const chip = (text: string, on: boolean, pick: () => void, drop?: () => void) => { const b = btn("kt-chip" + (on ? " on" : ""), { "data-size": text, "aria-pressed": String(on) }, () => { pick(); done(); }, text); return drop ? h("span", { class: "kt-own" }, b, btn("kt-drop", { "aria-label": `${text} entfernen`, title: "Eigene Größe entfernen" }, () => { drop(); done(); }, "×")) : b; };
  const input = (id: string, label: string, unit: string, mode = "decimal") => { const i = h("input", { id, type: "text", autocomplete: "off", ...(mode ? { inputmode: mode } : {}), "aria-label": label, placeholder: label }); return { i, el: h("label", { class: "kt-in" }, i, unit) }; };
  const num = (i: HTMLInputElement) => { const v = Number(i.value.trim().replace(",", ".")); return v > 0 && v <= 1000 ? v : null; };
  /** eigene Größen gibt es nicht, wenn nur das Sortiment eines Lieferanten gezeigt wird */
  const more = () => offered() ? "" : btn("kt-chip kt-plus", { id: "kt-own", "aria-expanded": String(custom) }, () => { custom = !custom; render(); if (custom) box.querySelector<HTMLElement>(".kt-form :is(input, select)")?.focus(); }, "+ Eigene Größe");

  function pipeSizes(k: PipeKind): HTMLElement[] {
    const s = sizes(), pair = k.startsWith("kaelte") && s.twin;
    if (pair) {
      const same = (p: Pair) => s.pick["kaelte-saug"] === p.saug && s.pick["kaelte-fluessig"] === p.fluessig, set = (p: Pair | null) => { if (p) { s.pick["kaelte-saug"] = p.saug; s.pick["kaelte-fluessig"] = p.fluessig; } else { delete s.pick["kaelte-saug"]; delete s.pick["kaelte-fluessig"]; } };
      const c = (p: Pair, own = false) => chip(`${p.fluessig} + ${p.saug}`, same(p), () => set(p), own ? () => { if (same(p)) set(null); s.own.pairs = s.own.pairs.filter((x) => x !== p); } : undefined);
      const any = s.pick["kaelte-saug"] || s.pick["kaelte-fluessig"], loose = any && ![...PAIRS, ...s.own.pairs].some(same);
      const sel = (id: string, label: string) => { const e = h("select", { id, "aria-label": label }); e.append(...Object.keys(INCH).map((t) => h("option", { value: t, text: t }))); return e; }, a = sel("kt-fl", "Flüssigkeitsleitung"), b = sel("kt-sg", "Saugleitung"); b.value = '3/8"';
      return [h("div", { class: "kt-chips", role: "group", "aria-label": "Größe" }, chip("offen lassen", !any, () => set(null)), ...PAIRS.map((p) => c(p)), ...s.own.pairs.map((p) => c(p, true)), ...(loose ? [chip(`${s.pick["kaelte-fluessig"] ?? "?"} + ${s.pick["kaelte-saug"] ?? "?"}`, true, () => {})] : []), more()),
        ...(custom ? [h("div", { class: "kt-form" }, h("label", {}, "Flüssig ", a), h("label", {}, "Saug ", b), btn("primary", { id: "kt-add" }, () => { const p = { saug: b.value, fluessig: a.value }; if (![...PAIRS, ...s.own.pairs].some((x) => x.saug === p.saug && x.fluessig === p.fluessig)) s.own.pairs.push(p); set(p); done(); }, "Merken"))] : [])];
    }
    const own = s.own.sizes[k] ?? [], list = sizesFor(k), cur = s.pick[k], t = input("kt-text", k === "elektro" ? "z. B. 7×1,5 mm²" : "z. B. 40 mm", "", "");
    return [h("div", { class: "kt-chips", role: "group", "aria-label": "Größe" }, chip("offen lassen", !cur, () => { s.pick[k] = ""; }), ...list.map((x) => chip(x.text, cur === x.text, () => { s.pick[k] = x.text; })), ...own.map((x) => chip(x, cur === x, () => { s.pick[k] = x; }, () => { s.own.sizes[k] = own.filter((y) => y !== x); if (cur === x) delete s.pick[k]; })), more()),
      ...(custom ? [h("div", { class: "kt-form" }, t.el, btn("primary", { id: "kt-add" }, () => { const v = t.i.value.trim().slice(0, 40); if (!v) { env.toast("Bitte eine Größe eintragen."); return; } if (!own.includes(v) && !list.some((x) => x.text === v)) s.own.sizes[k] = [...own, v]; s.pick[k] = v; done(); }, "Merken"))] : [])];
  }
  /** Doppelleitung oder einzelne Rohre: macht jeder anders, deshalb bleibt die Wahl als Standard gespeichert */
  function layout(k: PipeKind): HTMLElement[] {
    const s = sizes(), way = (twin: boolean, name: string, sub: string, pic: string) => btn("kt-tile kt-way" + (s.twin === twin ? " on" : ""), { "data-way": twin ? "doppel" : "einzel", "aria-pressed": String(s.twin === twin) }, () => { s.twin = twin; if (twin) env.setKind("kaelte-saug"); done(); }, art(pic), h("span", {}, h("b", { text: name }), h("small", { text: sub })));
    const one = (kind: PipeKind, text: string) => btn("kt-chip" + (k === kind ? " on" : ""), { "data-pipe": kind, "aria-pressed": String(k === kind) }, () => { custom = false; env.setKind(kind); render(); }, text);
    return [h("p", { class: "kt-label", text: "Wie verlegst du? Bleibt als dein Standard gespeichert." }),
      h("div", { class: "kt-ways", role: "group", "aria-label": "Wie verlegst du?" }, way(true, "Doppelleitung", "beide Rohre in einem Zug", ART.doppel), way(false, "Einzelleitung", "jedes Rohr für sich", ART.saug)),
      ...(s.twin ? [] : [h("p", { class: "kt-label", text: "Welches Rohr?" }), h("div", { class: "kt-chips", role: "group", "aria-label": "Welches Rohr?" }, one("kaelte-saug", "Saugleitung"), one("kaelte-fluessig", "Flüssigkeitsleitung"))])];
  }
  function render(): void {
    const s = sizes(), k = env.kind(), title = what === "pipe" ? "Was möchtest du zeichnen?" : "Wie groß ist der Kabelkanal?";
    const x = btn("pl-connect-x", { id: "kt-close", "aria-label": "Schließen", title: "Schließen" }, close, "×");
    const head = h("div", { class: "pl-devlist-head" }, h("strong", { text: title }), x), foot = h("div", { class: "kt-foot" }, h("span", { text: "Danach im Plan Punkt für Punkt antippen." }), btn("primary", { id: "kt-go" }, close, "Loszeichnen"));
    const free = () => btn("", { id: "kt-free" }, () => { close(); env.free(); }, h("b", { text: "Freihand" }), h("small", { text: "mit dem Finger ziehen" }));
    // Klimaleitung: Das Programm sucht den Weg, oder man setzt jeden Punkt selbst
    const smart = h("div", { class: "kt-how" }, h("p", { class: "kt-label", text: "Wie möchtest du zeichnen?" }), h("div", { class: "kt-hows" },
      btn("primary kt-how-smart", { id: "kt-smart" }, () => { close(); env.smart(); }, h("b", { text: "Smart Assistent" }), h("small", { text: "sucht den Weg für dich" })),
      free(), btn("", { id: "kt-go" }, close, h("b", { text: "Punkt für Punkt" }), h("small", { text: "du setzt jeden Punkt" }))));
    if (what === "cable") {
      const eq = (b: Box) => s.box?.w === b.w && s.box.h === b.h, w = input("kt-w", "Breite", "mm"), hh = input("kt-h", "Höhe", "mm");
      const tile = (b: Box, own = false) => { const t = btn("kt-tile" + (eq(b) ? " on" : ""), { "data-size": `${b.w}×${b.h}`, "aria-pressed": String(eq(b)) }, () => { s.box = b; done(); }, art(kanal(b)), h("b", { text: `${b.w} × ${b.h}` }), h("small", { text: "mm" })); return own ? h("span", { class: "kt-own" }, t, btn("kt-drop", { "aria-label": `${b.w} × ${b.h} entfernen` }, () => { if (eq(b)) s.box = null; s.own.boxes = s.own.boxes.filter((y) => y !== b); done(); }, "×")) : t; };
      box.replaceChildren(head, h("div", { class: "kt-tiles kt-three" }, ...BOXES.map((b) => tile(b)), ...s.own.boxes.map((b) => tile(b, true))),
        h("div", { class: "kt-chips" }, chip("offen lassen", !s.box, () => { s.box = null; }), more()), ...(custom ? [h("div", { class: "kt-form" }, w.el, "×", hh.el, btn("primary", { id: "kt-add" }, () => { const a = num(w.i), b = num(hh.i); if (!a || !b) { env.toast("Bitte Breite und Höhe in Millimetern eintragen."); return; } const n = { w: a, h: b }; if (![...BOXES, ...s.own.boxes].some((y) => y.w === a && y.h === b)) s.own.boxes.push(n); s.box = n; done(); }, "Merken"))] : []), foot);
      return;
    }
    const refr = k.startsWith("kaelte"), isOther = other || (!refr && !tiles().some((t) => t.kind === k)), list = env.others();
    const sel = h("select", { id: "kt-kind", "aria-label": "Andere Leitung" }); sel.append(...list.map((v) => h("option", { value: v, text: PIPE_KIND[v].label }))); sel.value = k; sel.addEventListener("change", () => { env.setKind(sel.value as PipeKind); render(); });
    other = isOther;
    box.replaceChildren(head, h("div", { class: "kt-tiles" }, ...tiles().map((t) => { const on = t.kind ? !isOther && (t.kind === k || (refr && t.id === "paar")) : isOther; return btn("kt-tile" + (on ? " on" : ""), { "data-line": t.id, "aria-pressed": String(on) }, () => { other = !t.kind; custom = false; env.setKind(t.kind ?? list[0]); render(); }, art(ART[t.id]), h("b", { text: t.name }), h("small", { text: t.sub })); })),
      ...(isOther ? [h("div", { class: "kt-form" }, sel)] : refr ? layout(k) : []), h("p", { class: "kt-label", text: "Größe" }), ...pipeSizes(k), env.heating() ? (k.startsWith("heizung") ? h("div", { class: "kt-how" }, h("p", { class: "kt-label", text: "Wie möchtest du zeichnen?" }), h("div", { class: "kt-hows two" }, btn("primary kt-how-smart", { id: "kt-smart" }, () => { close(); env.smart(); }, h("b", { text: "Smart Assistent" }), h("small", { text: "mit Finger oder Stift, legt sich selbst" })), btn("", { id: "kt-go" }, close, h("b", { text: "Punkt für Punkt" }), h("small", { text: "du setzt jeden Punkt" })))) : foot) : refr ? smart : h("div", { class: "kt-how" }, h("div", { class: "kt-hows two" }, free(), btn("primary", { id: "kt-go" }, close, h("b", { text: "Punkt für Punkt" }), h("small", { text: "du setzt jeden Punkt" })))));
  }
  return { open: (w) => { what = w; custom = false; if (w === "pipe" && sizes().twin && env.kind() === "kaelte-fluessig") env.setKind("kaelte-saug"); other = w === "pipe" && !env.kind().startsWith("kaelte") && !tiles().some((t) => t.kind === env.kind()); box.style.cssText = ""; box.hidden = false; render(); }, close, get shown() { return !box.hidden; } };
}
