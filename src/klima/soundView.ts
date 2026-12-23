/** Fenster „Schall“: passt der Standort des Außengeräts nachts zum Nachbarn? Angaben liegen am Gerät im Plan. */
import type { PlanEditor } from "../plan/editor";
import type { SoundPlan } from "../plan/model";
import { helpOn } from "../guide";
import { chips, de, h, keepFocus, numField, sources, svg } from "./dom";
import { KLIMA_HELP } from "./help";
import { plants } from "./protocol";
import { showMissing } from "../missing";
import { MARGIN, NIGHT, REFLECT, SOUND_SOURCES, TONES, verdict, type Place, type SoundInput, type Tone, type Zone } from "./sound";

const COL = { gut: "#43b871", knapp: "#f0a83e", zulaut: "#f0685e", offen: "#93a0ad" };
export const emptySound = (): SoundPlan => ({ lw: null, distance: null, place: null, tone: null, zone: null });
const ready = (s: SoundPlan): SoundInput | null => (s.lw !== null && s.distance !== null && s.place && s.tone && s.zone ? { lw: s.lw, distance: s.distance, place: s.place, tone: s.tone, zone: s.zone } : null);

export function setupSound(env: { editor: PlanEditor }): { open: () => void } {
  const { editor } = env;
  let cur = "", loose = emptySound(), drawn = "";
  const dlg = h("dialog", { id: "ks-dlg", class: "sheet-dialog kp ks", "aria-label": "Schall am Außengerät" });
  const pick = h("select", { id: "ks-pick", "aria-label": "Außengerät wählen" }), close = h("button", { type: "button", id: "ks-close", text: "Schließen" }), body = h("div", { class: "kp-body" });
  dlg.append(h("div", { class: "sheet-head kp-head" }, h("h2", { text: "Schall am Außengerät" }), pick, close), body); document.body.append(dlg);
  close.addEventListener("click", () => dlg.close()); pick.addEventListener("change", () => { cur = pick.value; render(true); });
  const dev = () => { for (const g of editor.project.pages) for (const e of g.elements) if (e.type === "device" && e.id === cur) return e; return null; };
  const get = (): SoundPlan => dev()?.sound ?? (cur ? emptySound() : loose);
  const set = (part: Partial<SoundPlan>) => {
    const next = { ...get(), ...part };
    if (!cur) { loose = next; render(true); return; }
    editor.commit("Schall am Außengerät", (p) => { for (const g of p.pages) for (const e of g.elements) if (e.type === "device" && e.id === cur) e.sound = next; });
  };
  function render(force = false): void {
    if (!dlg.open) return;
    const list = plants(editor.project); if (!list.some((x) => x.id === cur)) cur = list[0]?.id ?? "";
    const s = get(), key = JSON.stringify([cur, s, helpOn(), list.map((x) => [x.id, x.label])]); if (!force && key === drawn) return; drawn = key;
    pick.replaceChildren(...list.map((x) => new Option(x.label, x.id))); pick.value = cur; pick.hidden = list.length < 2;
    keepFocus(body, () => draw(s, list.find((x) => x.id === cur)?.label));
  }
  function draw(s: SoundPlan, label?: string): void {
    const full = ready(s), v = full && verdict(full), miss = [s.lw === null && "Schallleistung", s.distance === null && "Abstand", !s.place && "Aufstellung", !s.tone && "Brummton", !s.zone && "Gebiet"].filter(Boolean);
    const say = !v ? `Es fehlt noch: ${miss.join(", ")}.` : v.level === "gut" ? `Beim Nachbarn kommen etwa ${v.db} dB(A) an. Erlaubt sind nachts ${v.limit}. Das passt mit genug Abstand.`
      : `Beim Nachbarn kommen etwa ${v.db} dB(A) an, erlaubt sind nachts ${v.limit}. ${v.level === "knapp" ? `Empfohlen sind ${MARGIN} dB weniger, falls noch andere Geräte in der Nähe laufen.` : "Das ist zu laut."} Ab ${de(v.need, 1)} m Abstand passt es sicher, oder du nimmst ein leiseres Gerät.`;
    const c = <T extends string>(id: string, name: string, cur: T | null, map: Record<T, { name: string }>, fn: (v: T) => void) => chips(id, name, cur ?? "", (Object.keys(map) as T[]).map((k): [T, string] => [k, map[k].name]), fn);
    body.replaceChildren(h("div", { class: "kp-work" },
      ...(label ? [h("h3", { text: label })] : []), svg(picture(s, v ? v.level : "offen", v ? v.db : null), "ks-pic"), h("p", { class: `kp-result ${v ? { gut: "", knapp: "warn", zulaut: "bad" }[v.level] : "none"}`, id: "ks-say", role: "status", text: say }),
      h("div", { class: "kp-grid" }, numField("ks-lw", "Schallleistung nachts, aus dem Datenblatt", "dB(A)", s.lw, (x) => set({ lw: x }), [20, 110]), numField("ks-dist", "Abstand zum Fenster des Nachbarn", "m", s.distance, (x) => set({ distance: x }), [1, 500])),
      c<Place>("ks-p", "Wo steht das Außengerät?", s.place, REFLECT, (x) => set({ place: x })), c<Tone>("ks-t", "Brummt oder pfeift es?", s.tone, TONES, (x) => set({ tone: x })), c<Zone>("ks-z", "Was für ein Gebiet ist es?", s.zone, NIGHT, (x) => set({ zone: x })),
      h("p", { class: "kp-tip", text: "Abschätzung, kein Schallgutachten. Welches Gebiet gilt, weiß das Bauamt der Gemeinde. Mauern dazwischen, tiefe Töne und andere Geräte sind nicht mitgerechnet." }), sources(SOUND_SOURCES)),
      h("aside", { class: "kp-help", "aria-label": "Hilfe" }, ...(helpOn() ? [svg(KLIMA_HELP.schall.svg(), "kp-pic"), h("p", { text: KLIMA_HELP.schall.text }), h("p", { class: "kp-tip", text: "Im Datenblatt stehen oft zwei Werte. Du brauchst den Schallleistungspegel (LWA), nicht den kleineren Schalldruckpegel." })] : [])));
  }
  const group = (id: string) => dlg.querySelector(`[id^="${id}-"]`)?.closest(".kp-chips");
  showMissing(dlg, () => {
    const s = get();
    return [s.lw === null ? document.getElementById("ks-lw") : null, s.distance === null ? document.getElementById("ks-dist") : null, s.place ? null : group("ks-p"), s.tone ? null : group("ks-t"), s.zone ? null : group("ks-z")];
  });
  editor.onChange(() => render());
  return { open: () => { if (!dlg.open) dlg.showModal(); render(true); } };
}

function picture(s: SoundPlan, level: keyof typeof COL, db: number | null): string {
  const col = COL[level], wave = [0, 1, 2, 3].map((i) => `<path d="M${136 + i * 34} ${84 - i * 7}q${10 + i * 4} ${10 + i * 6} 0 ${20 + i * 12}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" opacity="${1 - i * 0.2}"/>`).join("");
  return `<svg viewBox="0 0 600 140" role="img" aria-label="Außengerät links, Haus des Nachbarn rechts" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif"><rect width="600" height="140" rx="12" fill="#141a20"/><path d="M0 112h600v16a12 12 0 0 1-12 12H12a12 12 0 0 1-12-12z" fill="#1c2620"/>`
    + (s.place === "wand" || s.place === "ecke" ? '<path d="M26 22h22v90H26z" fill="#b9a78c"/>' : "") + (s.place === "ecke" ? '<path d="M48 22h70v90H48z" fill="#cbbb9f" opacity=".55"/>' : "")
    + `<rect x="58" y="72" width="58" height="38" rx="4" fill="#dfe4e8"/><circle cx="81" cy="91" r="14" fill="#2c343c"/>${wave}<path d="M456 60 508 22l52 38v52H456z" fill="#e9e3d7"/><path d="M448 64 508 20l60 44" fill="none" stroke="#a65f4d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><rect x="474" y="66" width="26" height="26" fill="#9fcaf2" stroke="#fff" stroke-width="3"/><path d="M118 126H474M118 120v12M474 120v12" stroke="#eef2f6" stroke-width="2"/><rect x="250" y="113" width="100" height="25" rx="12" fill="#14181d"/><text x="300" y="131" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${s.distance === null ? "? m" : `${de(s.distance, 1)} m`}</text>`
    + (db === null ? "" : `<rect x="326" y="28" width="116" height="34" rx="17" fill="${col}"/><text x="384" y="51" text-anchor="middle" font-size="18" font-weight="800" fill="#10151b">${db} dB(A)</text>`) + "</svg>";
}
