/** Fenster „Leitungscheck“: Passen Länge und Höhe aus dem Plan zum Datenblatt, und wie viel Kältemittel kommt dazu? Angaben liegen am Außengerät. */
import { wholeHouse } from "../plan/floors";
import type { PlanEditor } from "../plan/editor";
import type { Device, LinePlan, PlanPage } from "../plan/model";
import { helpOn } from "../guide";
import { de, h, keepFocus, numField, svg } from "./dom";
import { KLIMA_HELP } from "./help";
import { checkLines, emptyLinePlan, runsOf, type Check, type Level } from "./lineCheck";
import { plants } from "./protocol";
import { showMissing } from "../missing";

const COL: Record<Level, string> = { gut: "#43b871", zulang: "#f0685e", offen: "#93a0ad" };
const m = (n: number): string => `${de(n, 1)} m`;
export const grams = (g: number): string => (g >= 1000 ? `${de(g / 1000, 2)} kg` : `${de(g, 0)} g`);

/** Ergebnis in ganzen Sätzen, das Wichtigste zuerst */
export function verdictText(c: Check, p: LinePlan): { text: string; cls: "" | "warn" | "bad" | "none" } {
  if (!c.each.length) return { text: "An diesem Außengerät hängt im Plan noch kein Innengerät. Zeichne zuerst die Klimaleitung zwischen beiden Geräten.", cls: "none" };
  if (c.total === null) return { text: "Der Plan kennt die Länge noch nicht. Leg den Maßstab fest und zeichne die Leitung bis zum Außengerät durch.", cls: "none" };
  const bad: string[] = [];
  for (const r of c.each) if (r.level === "zulang") bad.push(`${r.name} ist ${m(r.length! - p.maxEach!)} zu weit weg.`);
  if (c.totalLevel === "zulang") bad.push(`Alle Leitungen zusammen sind ${m(c.total - p.maxTotal!)} zu lang.`);
  if (c.riseLevel === "zulang") bad.push(`Der Höhenunterschied ist ${m(c.rise! - p.maxRise!)} zu groß.`);
  if (bad.length) return { text: `Das passt nicht zum Datenblatt. ${bad.join(" ")}`, cls: "bad" };
  const open = [p.maxEach === null && "größte Leitungslänge", c.each.length > 1 && p.maxTotal === null && "größte Länge zusammen", p.maxRise === null && "größter Höhenunterschied", c.rise === null && "Höhenunterschied", p.preLength === null && "vorgefüllte Länge", c.refill === null && c.over !== null && "Nachfüllmenge je Meter"].filter(Boolean);
  if (open.length) return { text: `Es fehlt noch: ${open.join(", ")}.`, cls: "none" };
  const fill = c.refill === 0 ? `Nachfüllen musst du nichts, das Gerät ist bis ${m(p.preLength!)} vorgefüllt.` : `Für ${m(c.over!)} füllst du ${grams(c.refill!)} Kältemittel nach.`;
  if (c.flat && p.extra === null) return { text: `Länge und Höhe passen zum Datenblatt. ${fill} Senkrechte Stücke fehlen darin noch.`, cls: "warn" };
  return { text: `Länge und Höhe passen zum Datenblatt. ${fill}`, cls: "" };
}

export function setupLineCheck(env: { editor: PlanEditor }): { open: () => void } {
  const { editor } = env;
  let cur = "", drawn = "";
  const dlg = h("dialog", { id: "kl-dlg", class: "sheet-dialog kp ks", "aria-label": "Leitungscheck" });
  const pick = h("select", { id: "kl-pick", "aria-label": "Außengerät wählen" }), close = h("button", { type: "button", id: "kl-close", text: "Schließen" }), body = h("div", { class: "kp-body" });
  dlg.append(h("div", { class: "sheet-head kp-head" }, h("h2", { text: "Leitungscheck" }), pick, close), body); document.body.append(dlg);
  close.addEventListener("click", () => dlg.close()); pick.addEventListener("change", () => { cur = pick.value; render(true); });
  const dev = (): { page: PlanPage; d: Device } | null => { for (const page of editor.project.pages) for (const e of page.elements) if (e.type === "device" && e.id === cur) return { page, d: e }; return null; };
  const set = (part: Partial<LinePlan>) => {
    const next = { ...(dev()?.d.lines ?? emptyLinePlan()), ...part };
    editor.commit("Leitungscheck", (p) => { for (const g of p.pages) for (const e of g.elements) if (e.type === "device" && e.id === cur) e.lines = next; });
  };
  function render(force = false): void {
    if (!dlg.open) return;
    const list = plants(editor.project); if (!list.some((x) => x.id === cur)) cur = list[0]?.id ?? "";
    const at = dev(), all = at ? wholeHouse(editor.project, at.page) : null, od = all?.elements.find((e): e is Device => e.type === "device" && e.id === cur), runs = all && od ? runsOf(all, od) : [], p = at?.d.lines ?? emptyLinePlan();
    const key = JSON.stringify([cur, p, runs, helpOn(), list.map((x) => [x.id, x.label])]); if (!force && key === drawn) return; drawn = key;
    pick.replaceChildren(...list.map((x) => new Option(x.label, x.id))); pick.value = cur; pick.hidden = list.length < 2;
    keepFocus(body, () => { if (at) draw(p, checkLines(runs, p), list.find((x) => x.id === cur)!.label); else body.replaceChildren(h("div", { class: "kp-work" }, h("p", { class: "kp-result none", id: "kl-say", role: "status", text: "Im Plan steht noch kein Außengerät. Setz es zuerst über „Geräte“." })), help()); });
  }
  const help = () => h("aside", { class: "kp-help", "aria-label": "Hilfe" }, ...(helpOn() ? [svg(KLIMA_HELP.leitungscheck.svg(), "kp-pic"), h("p", { text: KLIMA_HELP.leitungscheck.text }), h("p", { class: "kp-tip", text: "Die Werte stehen in der Montageanleitung vom Außengerät, meist unter „Kältemittelleitungen“." })] : []));
  function draw(p: LinePlan, c: Check, label: string): void {
    const say = verdictText(c, p), many = c.each.length > 1;
    const bar = (name: string, v: number | null, max: number | null, level: Level) => {
      const full = Math.max(v ?? 0, max ?? 0, 0.1), w = v === null ? 0 : (v / full) * 100, line = max === null ? null : (max / full) * 100;
      const track = h("span", { class: "kl-track", "aria-hidden": "true" }); track.innerHTML = `<i style="width:${w}%;background:${COL[level]}"></i>${line === null ? "" : `<b style="left:${line}%"></b>`}`;
      return h("li", { class: `kl-row ${level}` }, h("span", { class: "kl-name", text: name }), track, h("span", { class: "kl-val", text: `${v === null ? "offen" : m(v)}${max === null ? "" : ` von ${m(max)}`}` }));
    };
    const rows = [...c.each.map((r) => bar(r.name, r.length, p.maxEach, r.level)), ...(many ? [bar("Alle zusammen", c.total, p.maxTotal, c.totalLevel)] : []), bar("Höhenunterschied", c.rise, p.maxRise, c.riseLevel)];
    body.replaceChildren(h("div", { class: "kp-work" },
      h("h3", { text: label }), h("p", { class: `kp-result ${say.cls}`, id: "kl-say", role: "status", text: say.text }), ...(c.each.length ? [h("ul", { class: "kl-rows" }, ...rows)] : []),
      h("h3", { text: "Aus dem Datenblatt" }),
      h("div", { class: "kp-grid" }, numField("kl-each", many ? "Größte Länge je Innengerät" : "Größte Leitungslänge", "m", p.maxEach, (x) => set({ maxEach: x }), [0, 1000]),
        ...(many ? [numField("kl-total", "Größte Länge zusammen", "m", p.maxTotal, (x) => set({ maxTotal: x }), [0, 5000])] : []),
        numField("kl-maxrise", "Größter Höhenunterschied", "m", p.maxRise, (x) => set({ maxRise: x }), [0, 500]),
        numField("kl-pre", many ? "Vorgefüllt bis, zusammen" : "Vorgefüllt bis", "m", p.preLength, (x) => set({ preLength: x }), [0, 1000]), numField("kl-gram", "Nachfüllen je Meter darüber", "g", p.perMeter, (x) => set({ perMeter: x }), [0, 1000])),
      ...(c.each.length && (!c.risePlan || c.flat) ? [h("h3", { text: "Was der Plan nicht weiß" }), h("div", { class: "kp-grid" }, numField("kl-rise", "Höhenunterschied der Geräte", "m", p.rise, (x) => set({ rise: x }), [0, 500]), ...(c.flat ? [numField("kl-extra", many ? "Senkrechte Stücke je Leitung" : "Senkrechte Stücke der Leitung", "m", p.extra, (x) => set({ extra: x }), [0, 500])] : []))] : []),
      h("p", { class: "kp-tip", text: "Es gilt das Datenblatt vom Gerät. Manche Hersteller rechnen je Rohrgröße oder ziehen Bögen ab, dann nimm deren Rechnung. An den Kältekreis darf nur, wer dafür zertifiziert ist." })), help());
  }
  showMissing(dlg, () => { const p = dev()?.d.lines ?? emptyLinePlan(), f = (id: string, v: number | null) => (v === null ? document.getElementById(id) : null); return dev() ? [f("kl-each", p.maxEach), f("kl-total", p.maxTotal), f("kl-maxrise", p.maxRise), f("kl-pre", p.preLength), f("kl-gram", p.perMeter)] : []; });
  editor.onChange(() => render());
  return { open: () => { if (!dlg.open) dlg.showModal(); render(true); } };
}
