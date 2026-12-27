/** Verteilt die Arbeit auf echte A4-Seiten: rechts zum Mitwachsen und genauso beim Drucken als PDF. */
import type { Arbeit } from "./modell";
import { ERKLAERUNG, kopf, quelleBild, satz, type Block, type Lauf } from "./satz";

export interface Seite { el: HTMLElement; kap: string; art: string }
export interface Ergebnis { seiten: Seite[]; /** Seitenzahl je Kapitel */ zahl: Map<string, string>; textSeiten: number; bildSeite: Map<number, string> }
const h = (tag: string, cls = "", text = ""): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export const roemisch = (n: number): string => { let o = ""; for (const [w, z] of [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const) while (n >= w) { o += z; n -= w; } return o; };

interface Wort { t: string; l: Lauf }
const woerter = (laeufe: Lauf[]): Wort[] => laeufe.flatMap((l) => (l.fuss ? [{ t: "", l }] : (l.t.match(/\s*\S+\s*$|\s*\S+/g) ?? [l.t]).map((t) => ({ t, l }))));

/** `ki` = auffällige Absätze der KI-Prüfung („Kapitel\\nAbsatz“), nur zum Hervorheben am Bildschirm */
export function umbruch(a: Arbeit, mess: HTMLElement, ki = new Set<string>()): Ergebnis {
  const { text, literatur, bilder } = satz(a), i = a.info, seiten: Seite[] = [], zahl = new Map<string, string>(), bildSeite = new Map<number, string>();
  const offen = new Set(a.beitraege.filter((b) => b.stand === "offen").map((b) => `${b.kapitel}\n${b.alt.trim()}`));
  const stil = `padding:${i.oben}mm ${i.rechts}mm ${i.unten}mm ${i.links}mm;font:${i.punkt}pt/${i.zeile} "${i.schrift}",${i.schrift === "Arial" ? "Helvetica,sans-serif" : "Georgia,serif"}`;
  let el!: HTMLElement, body!: HTMLElement, foot!: HTMLElement, fn = 0, n = 0, zaehler: (n: number) => string = String;
  const neu = (art: string, kap = "") => {
    el = h("div", "blatt"); el.setAttribute("style", stil); el.lang = "de";
    body = h("div", "bl-text"); foot = h("div", "bl-fuss"); el.append(body, foot);
    if (art !== "titel") el.append(h("div", "bl-zahl", zaehler(++n)));
    mess.replaceChildren(el); seiten.push({ el, kap, art });
  };
  const voll = () => body.scrollHeight > body.clientHeight + 1;
  const nummer = () => zaehler(n);
  /** Absatz (oder Rest davon) setzen, bei Bedarf über mehrere Seiten */
  const absatz = (laeufe: Lauf[], cls: string, art: string, kap: string) => {
    let rest = woerter(laeufe), erster = true;
    while (rest.length) {
      const p = h("p", cls + (erster ? "" : " weiter")), fn0 = fn, fuss0 = foot.childElementCount;
      const setze = (k: number) => {
        fn = fn0; while (foot.childElementCount > fuss0) foot.lastElementChild!.remove();
        const kinder: Node[] = []; let von: Lauf | null = null, t = "";
        const raus = () => { if (von && t) { const s = von.k || von.fehlt ? h(von.k ? "i" : "span", von.fehlt ? "bl-fehlt" : "", t) : document.createTextNode(t); kinder.push(s); } t = ""; };
        for (const w of rest.slice(0, k)) {
          if (w.l.fuss) { raus(); von = null; kinder.push(h("sup", "", String(++fn))); const z = h("p"); z.append(h("sup", "", String(fn)), " "); for (const s of w.l.fuss) z.append(s.k ? h("i", "", s.t) : s.t); foot.append(z); continue; }
          if (w.l !== von) { raus(); von = w.l; } t += w.t;
        }
        raus(); p.replaceChildren(...kinder);
      };
      body.append(p); setze(rest.length);
      if (!voll()) return;
      let lo = 0, hi = rest.length;
      while (lo < hi - 1) { const m = (lo + hi) >> 1; setze(m); if (voll()) hi = m; else lo = m; }
      // höchstens die Seite leer: dann wenigstens ein Wort setzen, sonst endlos
      if (!lo && body.childElementCount === 1) lo = 1;
      if (lo) { setze(lo); p.classList.add("geteilt"); } else { setze(0); p.remove(); }
      rest = rest.slice(lo); if (lo) erster = false;
      if (!rest.length) return;
      const mit: Element[] = []; if (!lo) while (body.childElementCount > mit.length + 1 && /^H/.test(body.children[body.childElementCount - 1 - mit.length].tagName)) mit.unshift(body.children[body.childElementCount - 1 - mit.length]);
      neu(art, kap); body.append(...mit); for (const m of mit) if ((m as HTMLElement).dataset.kap) zahl.set((m as HTMLElement).dataset.kap!, nummer());
    }
  };
  const ganz = (e: HTMLElement, art: string, kap: string) => {
    body.append(e); if (!voll() || body.childElementCount === 1) return;
    e.remove(); const letzte = body.lastElementChild; neu(art, kap);
    if (letzte && /^H/.test(letzte.tagName)) { body.append(letzte); if ((letzte as HTMLElement).dataset.kap) zahl.set((letzte as HTMLElement).dataset.kap!, nummer()); }
    body.append(e);
  };
  const setzen = (b: Block, art: string) => {
    if (b.art === "h") { const e = h(`h${b.ebene + 1}`, "", `${b.nr} ${b.text}`.trim()); e.dataset.kap = b.kap; ganz(e, art, b.kap); zahl.set(b.kap, nummer()); if (!seiten[seiten.length - 1].kap) seiten[seiten.length - 1].kap = b.kap; }
    else if (b.art === "leer") { const e = h("p", "bl-leer", "Hier wächst dein Text."); ganz(e, art, b.kap); }
    else if (b.art === "bild") {
      const f = h("figure"), im = document.createElement("img"); im.src = b.bild.data; im.alt = "";
      const breit = 210 - i.links - i.rechts, hoch = Math.min(130, (breit * b.bild.h) / b.bild.w); im.style.cssText = `width:${(hoch * b.bild.w) / b.bild.h}mm;height:${hoch}mm`;
      f.append(im, h("figcaption", "", `Abbildung ${b.nr}: ${b.bild.titel}${quelleBild(b.bild)}`)); ganz(f, art, b.kap); bildSeite.set(b.nr, nummer());
    } else if (b.art === "lit") absatz(b.nr ? [{ t: `[${b.nr}] ` }, ...b.laeufe] : b.laeufe, "bl-lit", art, "");
    else absatz(b.punkt ? [{ t: "•  " }, ...b.laeufe] : b.laeufe, `${b.punkt ? "bl-punkt" : ""}${offen.has(`${b.kap}\n${b.roh}`) ? " bl-vorschlag" : ki.has(`${b.kap}\n${b.roh}`) ? " bl-ki" : ""}`.trim(), art, b.kap);
  };

  neu("text"); for (const b of text) setzen(b, "text");
  const textSeiten = n;
  if (literatur.length) { neu("literatur"); body.append(h("h2", "", "Literaturverzeichnis")); zahl.set("literatur", nummer()); for (const b of literatur) setzen(b, "literatur"); }
  neu("erklaerung"); body.append(h("h2", "", "Eigenständigkeitserklärung"), h("p", "", ERKLAERUNG), h("p", "bl-unterschrift", "Ort, Datum, Unterschrift")); zahl.set("erklaerung", nummer());

  // Titelblatt und Verzeichnisse zuletzt, weil sie die Seitenzahlen brauchen; römische Zahlen ab II (das Titelblatt zählt mit)
  const hinten = seiten.splice(0); zaehler = roemisch; n = 1;
  neu("titel"); const k = kopf(a); el.classList.add("bl-titel");
  body.append(h("p", "bl-hoch", k.hochschule), h("p", "", k.studiengang), h("p", "bl-art", k.art), h("h1", "", k.titel));
  const dl = h("div", "bl-angaben"); for (const [w, x] of k.zeilen) dl.append(h("span", "", w), h("span", "", x)); body.append(dl);
  const zeile = (t: string, s: string, tief = 0) => { const z = h("p", "bl-zeile"); z.style.paddingLeft = `${tief * 7}mm`; z.append(h("span", "", t), h("span", "bl-punkte"), h("span", "", s)); ganz(z, "inhalt", ""); };
  neu("inhalt"); body.append(h("h2", "", "Inhaltsverzeichnis"));
  for (const b of text) if (b.art === "h") zeile(`${b.nr} ${b.text}`, zahl.get(b.kap) ?? "", b.ebene - 1);
  if (literatur.length) zeile("Literaturverzeichnis", zahl.get("literatur")!); zeile("Eigenständigkeitserklärung", zahl.get("erklaerung")!);
  if (bilder.length) { neu("inhalt"); body.append(h("h2", "", "Abbildungsverzeichnis")); for (const b of bilder) zeile(`Abbildung ${b.nr}: ${b.titel}`, bildSeite.get(b.nr) ?? ""); }
  mess.replaceChildren();
  return { seiten: [...seiten, ...hinten], zahl, textSeiten, bildSeite };
}
