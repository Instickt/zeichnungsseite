/** Konfiguratoren für die Kunden eines Lieferanten (konfigurator.html?f=Code): messen, in 3D ansehen, bei ihm anfragen. */
import "../dragPopups";
import "./konfig.css";
import type { Article } from "../partner/config";
import { wordmark } from "../partner/config";
import { btn, h } from "../partner/dom";
import { isLight, logosOf } from "../partner/logo";
import { ASK, euro, missing, sumLabel } from "../partner/prices";
import { accountKey, setAccountKey } from "../partner/remote";
import { amount, askPdf, mailOf, nameOf, sum, type Ask, type Who } from "./anfrage";
import { KONFS, artsOf, findView, type View } from "./ansicht";
import type { Scene3 } from "./buehne";
import { solve, valuesFor, type Eigen, type Result, type Val } from "./eigen";
import { ARTEN, CURTAIN, DOOR0, LEAF, ROOM, canAdd, curtain, curtainLines, curtainText, de, dims, doorLoad, foldSizes, hingeLines, place, rackLines, rackSizes, stripFor, stripSizes, tracks, type Art, type Curtain, type Door, type KonfId, type Leaf, type Line, type Plan, type Room, type Wall } from "./kern";

const q = new URLSearchParams(location.search), root = document.getElementById("kf")!, MEM = "bkbcadx.konf.mass", WHO = "bkbcadx.konf.wer", read = <T,>(k: string, d: T): T => { try { return { ...d, ...(JSON.parse(localStorage.getItem(k) ?? "{}") as Partial<T>) }; } catch { return d; } }, keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* egal */ } };
const found = await findView(q);
if ("view" in found) await run(found.view, found.test); else {
  const p = "pause" in found ? found.pause : null, t = p ? ["Der Konfigurator macht gerade Pause", `Bitte melde dich bei ${p.name}. Dort erfährst du, wie es weitergeht.`] : "fail" in found && found.fail === "zu" ? ["Dieser Link gilt nicht", "Bitte frag deinen Lieferanten nach dem richtigen Link."] : "fail" in found && found.fail === "spaeter" ? ["Bitte kurz warten", "Es gab gerade zu viele Versuche. Bitte probier es in 15 Minuten noch einmal."] : ["Keine Verbindung", "Bitte prüf dein Internet und versuch es noch einmal."];
  root.append(h("section", { class: "kf-zu" }, ...(p?.logo ? [h("img", { src: p.logo, alt: p.name })] : []), h("h1", { text: t[0] }), h("p", { text: t[1] }), ...(p?.phone ? [h("a", { href: `tel:${p.phone.replace(/[^\d+]/g, "")}`, text: p.phone })] : []), ...(p?.email ? [h("a", { href: `mailto:${p.email}`, text: p.email })] : []), btn("Noch einmal versuchen", () => location.reload(), "kf-k")));
}

interface Tab { id: string; name: string; title: string; sub: string }
async function run(v: View, test: "" | "angebot" | "konto"): Promise<void> {
  const mine = new Map((v.eigen ?? []).map((x): [string, Eigen] => [`e-${x.id}`, x])), list = [...KONFS.filter((k) => v.konf.an.includes(k.id)).map((k): Tab => k), ...[...mine].map(([id, x]): Tab => ({ id, name: x.name, title: x.titel, sub: x.sub }))], only = list.find((k) => k.id === q.get("w")), frame = q.has("rahmen"), short = v.short || v.name, logo = v.logo || wordmark(short, v.color);
  if (!list.length) { root.append(h("section", { class: "kf-zu" }, h("h1", { text: "Noch nichts eingeschaltet" }), h("p", { text: "Im Lieferanten-Konto lässt sich auswählen, welche Konfiguratoren hier erscheinen." }))); return; }
  let on: string = (only ?? list.find((k) => `#${k.id}` === location.hash) ?? (artsOf(v.konf).includes(q.get("art") as Art) ? list.find((k) => k.id === "streifen") : undefined) ?? list[0]).id;
  const mass = read<{ regale: Room; scharniere: Door; streifen: Curtain; choice: Record<string, string>; breite: boolean; eigen: Record<string, Record<string, Val>> }>(MEM, { eigen: {}, regale: ROOM, scharniere: DOOR0, streifen: CURTAIN, choice: {}, breite: false }), R = { ...ROOM, ...mass.regale, wand: { ...ROOM.wand, ...mass.regale.wand } }, D = { ...DOOR0, ...mass.scharniere }, C = { ...CURTAIN, ...mass.streifen }, choice = mass.choice;
  const E: Record<string, Record<string, Val>> = Object.fromEntries([...mine].map(([id, x]) => [id, valuesFor(x, mass.eigen[id])])); let made: Result | null = null;
  /** Welche Vorhänge der Lieferant anbietet; ?art=falt im Link wählt einen davon vor */
  const arts = artsOf(v.konf), want = q.get("art") as Art | null; if (want && arts.includes(want)) C.art = want; if (!arts.includes(C.art)) C.art = arts[0];
  /** Vorhang, Tor oder Tür offen? */
  let open = false;
  /** Streifenbreite selbst gewählt? Sonst richtet sie sich nach der Höhe */
  let own = mass.breite;
  const style = document.documentElement.style; style.setProperty("--c", v.color); style.setProperty("--auf", isLight(v.color) ? "#12202a" : "#fff"); document.title = `Konfigurator | ${v.name}`;

  // ---- Seite ----
  const mark = h("img", { class: "kf-logo", alt: v.name }), nav = h("nav", { "aria-label": "Konfiguratoren" }), title = h("h1"), sub = h("p", { class: "kf-sub" }), form = h("form", { class: "kf-form", novalidate: "" }), view = h("div", { class: "kf-3d", role: "img" }), hints = h("div", { class: "kf-hinweis", role: "status" }), rows = h("div", { class: "kf-zeilen" }), total = h("div", { class: "kf-summe" });
  const ask = btn("Anfragen", () => openAsk(), "kf-k", "kf-ask"), bar = h("div", { class: "kf-bar" }, h("span", { role: "status" }), btn("Anfragen", () => openAsk(), "kf-k", "kf-ask-m")), say = h("div", { class: "kf-say", role: "status", hidden: "" });
  let timer = 0; const tell = (t: string) => { say.textContent = t; say.hidden = false; clearTimeout(timer); timer = window.setTimeout(() => (say.hidden = true), 4500); };
  const swing = btn("Öffnen", () => { clearTimeout(demo); move(); }, "kf-auf", "kf-auf"); swing.hidden = true;
  const fixed = () => on === "streifen" && C.art === "fest", name = () => (swing.textContent = fixed() ? "Durchgehen" : open ? "Schließen" : "Öffnen"), move = () => { if (!fixed()) open = !open; name(); show3d(fixed()); };
  /** Beim ersten Blick auf eine Bauart geht sie von selbst einmal auf und wieder zu */
  let demo = 0; const play = () => { clearTimeout(demo); if (swing.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return; demo = window.setTimeout(() => { if (open) return; move(); if (!fixed()) demo = window.setTimeout(() => open && move(), 3200); }, 900); };
  /** Antippen vom Bild macht dasselbe wie der Knopf, Ziehen dreht es nur */
  let tap: [number, number, number] | null = null; view.addEventListener("pointerdown", (e) => (tap = e.isPrimary ? [e.clientX, e.clientY, e.timeStamp] : null)); view.addEventListener("pointerup", (e) => { if (tap && !swing.hidden && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 8 && e.timeStamp - tap[2] < 400) swing.click(); tap = null; });
  form.addEventListener("submit", (e) => e.preventDefault());
  const legal = [v.imprint && h("a", { href: v.imprint, target: "_blank", rel: "noopener", text: "Impressum" }), v.privacy && h("a", { href: v.privacy, target: "_blank", rel: "noopener", text: "Datenschutz" })].filter((x): x is HTMLAnchorElement => !!x);
  root.append(...(frame ? [] : [h("header", { class: "kf-top" }, h("div", {}, mark, ...(v.phone ? [h("a", { href: `tel:${v.phone.replace(/[^\d+]/g, "")}`, text: v.phone })] : [])))]),
    h("main", {}, ...(only || list.length < 2 ? [] : [nav]), h("div", { class: "kf-titel" }, title, sub), h("div", { class: "kf-plan" }, form, h("div", { class: "kf-rechts" }, h("div", { class: "kf-buehne" }, h("div", { class: "kf-bild" }, view, swing), hints))), h("section", { class: "kf-liste", "aria-label": "Deine Liste" }, h("h2", { text: "Das brauchst du" }), rows, total, h("div", { class: "kf-do" }, ask, h("small", { text: `Unverbindlich. Deine Anfrage geht direkt an ${v.name}.` })))),
    h("footer", { class: "kf-fuss" }, h("span", { text: v.name }), ...legal), bar, say);
  if (test) root.prepend(h("div", { class: "kf-probe" }, h("span", { text: test === "angebot" ? "Beispiel mit erfundenen Artikeln und Preisen" : "Vorschau. So sehen es deine Kunden." }), btn(test === "angebot" ? "Zurück zum Angebot" : q.has("betreiber") ? "Zurück zur Verwaltung" : "Zurück zum Konto", () => { const key = accountKey(); sessionStorage.removeItem("bkbcadx.konf.vorschau"); setAccountKey(key); location.href = test === "angebot" ? "./lieferanten-angebot.html#konfiguratoren" : q.has("betreiber") ? "./lieferant.html?betreiber" : "./lieferant.html#konfiguratoren"; }, "kf-back")));

  // ---- Felder ----
  let syncs: (() => void)[] = [];
  const num = (label: string, unit: string, get: () => number, set: (n: number) => void, o: { min: number; max: number; step: number; k?: number; empty?: string }): HTMLElement => {
    const k = o.k ?? 10, show = () => (get() ? de(get() / k) : ""), i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", "aria-label": `${label} in ${unit}`, value: show(), ...(o.empty ? { placeholder: o.empty } : {}) }), wrap = h("div", { class: "kf-feld" }), bad = h("small", { class: "kf-falsch", role: "alert" });
    const put = (n: number, typed = false) => { if (!typed) n = Math.min(o.max, Math.max(o.min, n)); const ok = n >= o.min && n <= o.max; bad.textContent = ok ? "" : `Bitte ${de(o.min / k)} bis ${de(o.max / k)} ${unit}.`; if (!ok) return; set(n); if (!typed) i.value = show(); refresh(); };
    i.addEventListener("input", () => { const t = i.value.trim().replace(/\.(?=\d{3}$)/, "").replace(",", "."); if (!t && o.empty) { bad.textContent = ""; set(0); refresh(); return; } const n = Number(t); if (t && Number.isFinite(n)) put(Math.round(n * k), true); else bad.textContent = "Bitte eine Zahl eintragen."; });
    i.addEventListener("blur", () => { if (!bad.textContent) i.value = show(); }); i.addEventListener("focus", () => i.select()); i.addEventListener("keydown", (e) => { if (e.key === "Enter") i.blur(); });
    const b = (t: string, by: number, name: string) => { const x = btn(t, () => put((get() || o.min) + by), "kf-pm"); x.setAttribute("aria-label", `${label} ${name}`); return x; };
    wrap.append(h("span", { class: "kf-name", text: label }), h("div", { class: "kf-zahl" }, b("−", -o.step, "kleiner"), h("label", {}, i, h("i", { text: unit })), b("+", o.step, "größer")), bad); syncs.push(() => { if (document.activeElement !== i && !bad.textContent) i.value = show(); }); return wrap;
  };
  const chips = <T extends string | number>(label: string, opts: () => [T, string, string?][], is: (x: T) => boolean, tap: (x: T) => void): HTMLElement => {
    const g = h("div", { class: "kf-chips", role: "group", "aria-label": label }), el = h("div", { class: "kf-feld kf-breit" }, h("span", { class: "kf-name", text: label }), g); let was = "";
    const sync = () => { const l = opts(), key = JSON.stringify(l); if (key !== was) { was = key; g.replaceChildren(...l.map(([x, t, s]) => { const b = btn(t, () => { tap(x); refresh(); }); if (s) b.append(h("small", { text: s })); return b; })); g.dataset.n = String(l.length); g.classList.toggle("mit", l.some((x) => x[2])); } l.forEach(([x], i) => g.children[i].setAttribute("aria-pressed", String(is(x)))); el.hidden = l.length < 2; };
    syncs.push(sync); return el;
  };
  const group = (name: string, ...kids: HTMLElement[]) => h("fieldset", {}, h("legend", { text: name }), ...kids), one = <T extends string | number>(label: string, opts: () => [T, string, string?][], get: () => T, set: (x: T) => void) => chips(label, opts, (x) => x === get(), set);
  const cm = (l: number[]): [number, string][] => l.map((x) => [x, `${de(x / 10)} cm`]);
  const FROST: [string, string, string][] = [["nein", "Normal", "drinnen, Kühlraum"], ["ja", "Minusgrade", "Tiefkühlraum"]];
  /** Gruppe nur bei diesen Bauarten zeigen */
  const only4 = (l: Art[], el: HTMLElement): HTMLElement => { syncs.push(() => (el.hidden = !l.includes(C.art))); return el; };
  /** Zum Falten braucht es breite Streifen, sonst wird der Stapel zu dick */
  const strips = () => { const l = stripSizes(v.articles).list; return C.art === "falt" ? foldSizes(l) : l; };
  const FORM: Record<KonfId, () => HTMLElement[]> = {
    regale: () => [
      group("1. Dein Raum", num("Breite", "cm", () => R.b, (n) => (R.b = n), { min: 1000, max: 12000, step: 100 }), num("Tiefe", "cm", () => R.t, (n) => (R.t = n), { min: 1000, max: 12000, step: 100 }), one("Wo ist die Tür?", () => [["links", "Links"], ["mitte", "Mitte"], ["rechts", "Rechts"]], () => R.tuer, (x) => (R.tuer = x))),
      group("2. Wo sollen Regale stehen?", chips<Wall>("Von der Tür aus gesehen", () => [["h", "Hinten"], ["l", "Links"], ["r", "Rechts"], ["m", "Mitte"]], (x) => R.wand[x], (x) => (R.wand[x] = !R.wand[x]))),
      group("3. Welche Größe?", one("Tiefe der Regale", () => cm(rackSizes(v.articles, R.tief, R.hoch).tief), () => R.tief, (x) => (R.tief = x)), one("Höhe der Regale", () => cm(rackSizes(v.articles, R.tief, R.hoch).hoch), () => R.hoch, (x) => (R.hoch = x)),
        ...(rackSizes(v.articles).own ? [one("Zusätzliche Böden je Regal", () => (canAdd(R, v.articles) ? [[0, "Keine"], [1, "1"], [2, "2"], [3, "3"]] : []), () => R.mehr, (x) => (R.mehr = x))] : [one("Böden je Regal", () => [3, 4, 5, 6].map((x) => [x, String(x)]), () => R.boeden, (x) => (R.boeden = x))])),
    ],
    scharniere: () => [
      group("1. Welche Tür ist es?", one<Leaf>("Bauart", () => (Object.keys(LEAF) as Leaf[]).map((k) => [k, LEAF[k].name, LEAF[k].text]), () => D.art, (x) => { D.art = x; D.d = LEAF[x].d; }), one("Wo sitzen die Scharniere?", () => [["links", "Links"], ["rechts", "Rechts"]], () => D.seite, (x) => (D.seite = x))),
      group("2. Wie groß ist sie?", num("Breite", "cm", () => D.b, (n) => (D.b = n), { min: 200, max: 2500, step: 50 }), num("Höhe", "cm", () => D.h, (n) => (D.h = n), { min: 300, max: 4000, step: 50 }), num("Dicke", "mm", () => D.d, (n) => (D.d = n), { min: 5, max: 200, step: 5, k: 1 }), num("Gewicht", "kg", () => D.kg, (n) => (D.kg = n), { min: 1, max: 500, step: 5, k: 1, empty: "geschätzt" })),
    ],
    streifen: () => [
      ...(arts.length > 1 ? [group("Welcher Vorhang?", one<Art>("Bauart", () => ARTEN.filter((x) => arts.includes(x.id)).map((x) => [x.id, x.name, x.text]), () => C.art, (x) => { C.art = x; own = open = false; play(); }))] : []),
      group("Deine Öffnung", num("Breite", "cm", () => C.b, (n) => (C.b = n), { min: 400, max: 8000, step: 50 }), num("Höhe", "cm", () => C.h, (n) => (C.h = n), { min: 500, max: 6000, step: 50 }), one("Wo kommt der Vorhang hin?", () => (C.art === "tor" ? [] : [["vor", "Vor die Öffnung", "an die Wand"], ["in", "In die Öffnung", "unter den Sturz"]]), () => C.lage, (x) => (C.lage = x))),
      only4(["schiebe", "falt"], group("Wie geht er auf?", one("Richtung", () => [["links", "Nach links"], ["rechts", "Nach rechts"], ["beide", "Zu beiden Seiten"]], () => C.auf, (x) => (C.auf = x)), one("Gleise", () => (C.art !== "schiebe" ? [] : [...(C.lage === "vor" ? [[1, "1", "ein Stück"] as [number, string, string]] : []), [2, "2", "braucht weniger Platz"], [3, "3", "am schmalsten"]]), () => tracks(C), (x) => (C.gleise = x)), one("Antrieb", () => [["hand", "Von Hand"], ["motor", "Elektrisch"]], () => C.antrieb, (x) => (C.antrieb = x)))),
      only4(["tor"], group("Welches Tor?", one<1 | 2>("Flügel", () => [[1, "Ein Flügel"], [2, "Zwei Flügel"]], () => C.fluegel, (x) => (C.fluegel = x)), one("Dicke vom PVC", () => [[5, "5 mm"], [7, "7 mm"], [10, "10 mm"]], () => C.blatt, (x) => (C.blatt = x)), one("Wo hängt es?", () => FROST, () => (C.kalt ? "ja" : "nein"), (x) => (C.kalt = x === "ja")))),
      only4(["fest", "schiebe", "falt"], group("Welche Streifen?", one("Breite und Dicke", () => { const l = strips(), r = stripFor(C.h, l); return l.map((x) => [`${x[0]}x${x[1]}`, `${x[0]} × ${de(x[1])} mm`, x === r ? "empfohlen" : ""]); }, () => `${C.w}x${C.s}`, (x) => { const [w, s] = dims(x); C.w = w; C.s = s; own = true; }), one("Überlappung", () => [["wenig", "Wenig", "selten Betrieb"], ["normal", "Normal", "die meisten Türen"], ["viel", "Viel", "Zugluft, Außentor"]], () => C.dicht, (x) => (C.dicht = x)), one("Wo hängt er?", () => FROST, () => (C.kalt ? "ja" : "nein"), (x) => (C.kalt = x === "ja")))),
    ],
  };

  /** Felder eines eigenen Konfigurators, in den Gruppen seiner Beschreibung */
  function ownForm(d: Eigen, val: Record<string, Val>): HTMLElement[] {
    const names = [...new Set(d.felder.map((f) => f.gruppe ?? "Deine Maße"))];
    return names.map((g, i) => group(names.length > 1 ? `${i + 1}. ${g}` : g, ...d.felder.filter((f) => (f.gruppe ?? "Deine Maße") === g).map((f) => {
      const el = f.typ === "zahl" ? num(f.name, f.einheit, () => val[f.id] as number, (n) => (val[f.id] = n), { min: f.min, max: f.max, step: f.schritt, k: 1 }) : one(f.name, () => (made && !made.felder.has(f.id) ? [] : f.werte.map((w): [Val, string, string?] => [w.w, w.name, w.text])), () => val[f.id], (x) => (val[f.id] = x));
      if (f.typ === "zahl") syncs.push(() => (el.hidden = !!made && !made.felder.has(f.id))); return el;
    })));
  }

  // ---- Rechnen und zeigen ----
  let scene: Scene3 | null | undefined, models: typeof import("./modelle") | null = null, lines: Line[] = [], facts: [string, string][] = [], plan: Plan | null = null;
  function calc(): string[] {
    const d = mine.get(on); if (d) {
      try { made = solve(d, E[on], v.articles); lines = made.lines; facts = made.facts; return made.hints.length ? made.hints : [lines.length ? "Das passt so zusammen." : "Noch nichts ausgewählt."]; }
      catch { made = null; lines = []; facts = []; return ["Mit diesen Angaben geht es nicht. Bitte ändere eine davon."]; }
    }
    if (on === "regale") {
      const z = rackSizes(v.articles, R.tief, R.hoch); if (!z.tief.includes(R.tief)) R.tief = z.tief[0]; const hs = rackSizes(v.articles, R.tief, R.hoch); if (!hs.hoch.includes(R.hoch)) R.hoch = hs.hoch[0]; if (!canAdd(R, v.articles)) R.mehr = 0;
      plan = place(R, rackSizes(v.articles, R.tief, R.hoch).lang); lines = rackLines(R, plan, v.articles, choice); const N: Record<Wall, string> = { h: "hinten", l: "links", r: "rechts", m: "Mitte" };
      facts = [["Raum", `${de(R.b / 10)} × ${de(R.t / 10)} cm`], ["Tür", R.tuer], ["Regale", (["h", "l", "r", "m"] as const).flatMap((w) => { const l = plan!.units.filter((u) => u.w === w).map((u) => u.l / 10); return l.length ? [`${N[w]} ${l.join(" + ")} cm`] : []; }).join(", ")], ["Größe", `${R.tief / 10} cm tief, ${R.hoch / 10} cm hoch`]];
      return [...(plan.units.length ? [`${plan.units.length} ${plan.units.length === 1 ? "Regal" : "Regale"}, zusammen ${de(plan.meter)} m lang.${plan.gang ? ` Gang: ${de(plan.gang / 10, 0)}\u00a0cm.` : ""}`] : ["Wähl eine Wand aus, dann stehen hier deine Regale."]), ...plan.hints];
    }
    if (on === "scharniere") {
      const l = doorLoad(D); lines = hingeLines(D, v.articles, choice.scharnier ?? ""); facts = [["Tür", `${LEAF[D.art].name}, ${de(D.b / 10)} × ${de(D.h / 10)} cm, ${D.d} mm dick`], ["Gewicht", `${D.kg ? "" : "geschätzt "}${l.kg} kg`], ["Scharniere", D.seite], ["Tragkraft", `mindestens ${l.need} kg je Paar`]];
      return [`${D.kg ? `Deine Tür wiegt ${l.kg} kg.` : `Deine Tür wiegt geschätzt ${l.kg} kg.`} Mit Reserve sollte ein Paar mindestens ${l.need} kg tragen.`, ...(D.kg ? [] : ["Mit Glas oder dicken Beschlägen ist sie schwerer. Kennst du das Gewicht, trag es ein."])];
    }
    const s = strips(); if (!own || !s.some((x) => x[0] === C.w && x[1] === C.s)) { [C.w, C.s] = stripFor(C.h, s); own = false; }
    const t = curtainText(C); lines = curtainLines(C, v.articles, choice); facts = t.facts; return t.hints;
  }
  const picOf = (a: Article | null) => { const p = a?.pic && v.pics?.[a.pic]; return p ? [h("img", { src: p, alt: "", loading: "lazy" })] : []; }, cost = (l: Line) => (!v.konf.preise ? [] : [h("b", { class: "kf-preis", text: l.article?.cent && l.packs ? euro(l.article.cent * l.packs) : ASK })]);
  let more = 4;
  function row(l: Line): HTMLElement {
    if (on === "scharniere" && l.options.length) return h("div", { class: "kf-wahl", role: "radiogroup", "aria-label": "Passende Scharniere" }, ...l.options.slice(0, more).map((a) => {
      const r = h("input", { type: "radio", name: "scharnier", value: a.no }); r.checked = a.no === l.article?.no; r.addEventListener("change", () => { choice.scharnier = a.no; refresh(); });
      const x = { ...l, article: a, packs: l.article?.no === a.no ? l.packs : hingeLines(D, v.articles, a.no)[0].packs }; return h("label", {}, r, ...picOf(a), h("span", {}, h("b", { text: a.name }), h("small", { text: `${a.no} · trägt ${dims(a.size)[0]} kg je Paar` })), h("span", { class: "kf-menge" }, h("b", { text: amount(x) }), ...cost(x)));
    }), ...(l.options.length > more ? [btn(`Weitere zeigen (${l.options.length - more})`, () => { more += 8; draw(); }, "kf-leise")] : []));
    const sel = l.options.length > 1 ? h("select", { "aria-label": `Ausführung für ${l.text}` }, ...(l.article ? [] : [h("option", { value: "", text: "Bitte Ausführung wählen" })]), ...l.options.map((a) => h("option", { value: a.no, text: `${a.name}, ${a.pack}${v.konf.preise ? ` · ${a.cent ? euro(a.cent) : ASK}` : ""}` }))) : null;
    if (sel) { sel.value = l.article?.no ?? ""; sel.addEventListener("change", () => { choice[l.key] = sel.value; refresh(); }); }
    return h("div", { class: "kf-zeile", "data-key": l.key }, ...picOf(l.article), h("span", {}, h("b", { text: l.text }), sel ?? h("small", { text: l.article ? `${l.article.no} · ${l.article.name}` : `${short} bietet dir das Passende an.` }), ...(sel && l.article ? [h("small", { text: l.article.no })] : [])), h("span", { class: "kf-menge" }, h("b", { text: amount(l) }), ...cost(l)));
  }
  const none = () => (mine.has(on) ? !lines.length : on === "regale" && !plan?.units.length);
  function draw(): void {
    rows.replaceChildren(...lines.map(row)); if (!lines.length) rows.append(h("p", { class: "kf-leer", text: "Noch nichts ausgewählt." }));
    const t = sum(lines), gap = missing(t); total.hidden = !v.konf.preise || !t.net; total.replaceChildren(h("span", {}, sumLabel(t), h("small", { text: [gap, `zuzüglich ${t.vat ? "19 % MwSt." : "MwSt."} und Lieferung`].filter(Boolean).join(", ") })), h("b", { text: euro(t.net) }));
    ask.disabled = none(); const m = bar.querySelector("button")!; m.disabled = none(); bar.querySelector("span")!.replaceChildren(...(none() ? ["Noch nichts ausgewählt"] : [mine.has(on) ? mine.get(on)!.name : on === "scharniere" ? `${doorLoad(D).n} Scharniere` : on === "streifen" ? (C.art === "tor" ? "1 Pendeltor" : `${curtain(C).n} Streifen`) : `${plan!.units.length} ${plan!.units.length === 1 ? "Regal" : "Regale"}`, ...(!total.hidden ? [h("small", { text: `${euro(t.net)} netto` })] : [])]));
  }
  function show3d(walk = false): void {
    if (!scene || !models) return; const d = mine.get(on); if (d) { if (made) models.showOwn(scene, d.id, made); } else if (on === "regale") models.showRoom(scene, R, plan!); else if (on === "scharniere") models.showDoor(scene, D, open); else models.showCurtain(scene, C, open, walk);
  }
  let frameId = 0;
  function refresh(): void {
    const t = calc(); for (const s of syncs) s(); swing.hidden = !["streifen", "scharniere"].includes(on) || !scene; name(); hints.replaceChildren(h("b", { text: t[0] }), ...t.slice(1).map((x) => h("span", { text: x }))); view.setAttribute("aria-label", `3D-Ansicht. ${t[0]}`); draw();
    cancelAnimationFrame(frameId); frameId = requestAnimationFrame(() => show3d()); keep(MEM, { regale: R, scharniere: D, streifen: C, choice, breite: own, eigen: E });
  }
  function go(id: string): void {
    on = id; made = null; const k = list.find((x) => x.id === id)!; title.textContent = k.title; sub.textContent = k.sub; nav.replaceChildren(...list.map((x) => { const b = btn(x.name, () => { history.replaceState(null, "", `#${x.id}`); go(x.id); }); b.setAttribute("aria-current", String(x.id === id)); b.dataset.k = x.id; return b; })); const now = nav.querySelector<HTMLElement>('[aria-current="true"]'); if (now) nav.scrollLeft = now.offsetLeft - nav.offsetLeft - 60;
    syncs = []; more = 4; const d = mine.get(id); if (d) calc(); form.replaceChildren(...(d ? ownForm(d, E[id]) : FORM[id as KonfId]())); open = false; refresh(); play();
  }
  go(on);

  // ---- Anfrage ----
  function openAsk(): void {
    const w = read<Who>(WHO, { name: "", no: "", mail: "", phone: "", text: "" }); w.text = ""; const k = list.find((x) => x.id === on)!, d = h("dialog", { class: "kf-dlg", "aria-label": "Anfrage" }), shut = () => { d.close(); d.remove(); };
    const f = (label: string, key: keyof Who, type = "text", ac = "") => { const i = type === "area" ? h("textarea", { rows: "3", maxlength: "600" }) : h("input", { type, value: w[key], maxlength: "120", autocomplete: ac }); i.dataset.w = key; i.addEventListener("input", () => { w[key] = i.value; if (key !== "text") keep(WHO, { ...w, text: "" }); }); return h("label", {}, label, i); };
    const data = (): Ask => ({ title: k.name, facts, lines, who: w, at: new Date() });
    const pdf = btn("PDF laden", async () => { pdf.disabled = true; try { const x = await askPdf(v, data(), logo, scene?.shot() ?? ""), u = URL.createObjectURL(x); (window as unknown as { __pdf?: File }).__pdf = x; h("a", { href: u, download: x.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 120_000); tell("Die PDF ist gespeichert."); } catch { tell("Die PDF ließ sich nicht erstellen. Bitte versuch es noch einmal."); } pdf.disabled = false; }, "kf-k kf-leer2", "kf-pdf");
    const send = btn(`An ${short} senden`, () => {
      const name = d.querySelector<HTMLInputElement>('[data-w="name"]')!; if (!w.name.trim()) { name.setCustomValidity("Bitte trag deinen Namen oder deine Firma ein."); name.reportValidity(); name.addEventListener("input", () => name.setCustomValidity(""), { once: true }); return; }
      const m = mailOf(data()); if (test) { mail.replaceChildren(h("b", { text: "Vorschau: Es wird nichts verschickt." }), h("p", {}, h("b", { text: "An: " }), v.email || "(noch keine E-Mail hinterlegt)"), h("p", {}, h("b", { text: "Betreff: " }), m.subject), h("pre", { text: m.text })); mail.hidden = false; mail.scrollIntoView({ block: "nearest" }); return; }
      location.href = `mailto:${v.email}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.text.replace(/\n/g, "\r\n"))}`; shut(); tell("Deine E-Mail ist vorbereitet. Schick sie jetzt noch ab.");
    }, "kf-k", "kf-send"), mail = h("div", { class: "kf-mail", hidden: "" }), can = !!v.email || !!test;
    d.append(h("header", {}, h("h2", { text: `Anfrage an ${v.name}` }), (() => { const x = btn("×", shut, "kf-x"); x.setAttribute("aria-label", "Schließen"); return x; })()), h("div", { class: "kf-kurz" }, ...lines.map((l) => h("p", {}, h("b", { text: amount(l) }), ` ${nameOf(l)}`))),
      h("div", { class: "kf-wer" }, f("Name oder Firma", "name", "text", "organization"), f("Kundennummer (freiwillig)", "no"), f("Telefon", "phone", "tel", "tel"), f("E-Mail", "mail", "email", "email"), f("Noch etwas Wichtiges?", "text", "area")),
      ...(can ? [h("p", { class: "kf-klein", text: "Dein E-Mail-Programm öffnet sich mit dem fertigen Text. Du schickst die Nachricht selbst ab." })] : [h("p", { class: "kf-klein", text: `Lade die PDF und schick sie an ${v.name}${v.phone ? `, oder ruf an: ${v.phone}` : ""}.` })]), h("div", { class: "kf-do" }, ...(can ? [send] : []), pdf), mail);
    d.addEventListener("close", () => d.remove()); document.body.append(d); d.showModal();
  }

  // ---- 3D zuletzt, damit alles andere sofort da ist ----
  const L = await logosOf(logo); mark.src = L.clear; const img = new Image(); img.src = L.clear; await img.decode().catch(() => undefined);
  try { const [b, m] = await Promise.all([import("./buehne"), import("./modelle")]); scene = b.stage(view); models = m; if (!scene) throw new Error("3D"); m.brand(img, v.color); scene.onView(m.hideWalls); refresh(); play(); } catch { scene = null; view.classList.add("aus"); view.textContent = "Die 3D-Ansicht geht auf diesem Gerät nicht. Rechnen kannst du trotzdem."; }
  document.documentElement.dataset.fertig = "1";
}
