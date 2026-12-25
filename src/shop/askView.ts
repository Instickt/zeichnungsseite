/** Fragen vor dem Warenkorb: große Kacheln mit Bild, darunter die Vorschläge von günstig bis zur besten Lösung. */
import { h } from "../klima/dom";
import { TIERS, advice, partOf, type Answers, type Choice, type Place, type Situation, type Tier } from "./ask";
import type { Match, Offer } from "./match";

const unit = '<g fill="#eef2f6" stroke="#5b6773" stroke-width="2"><rect x="0" y="0" width="52" height="36" rx="4"/><circle cx="19" cy="18" r="12" fill="#cfd8e0"/><path d="M19 6v24M7 18h24M40 9v18M45 9v18" fill="none"/></g>';
const drop = (x: number, y: number) => `<path d="M${x} ${y}c5 7 7 9 7 13a7 7 0 0 1-14 0c0-4 2-6 7-13z" fill="#4bb3e6"/>`;
const wall = '<path d="M14 6h12v78H14z" fill="#8b6f5a"/><path d="M14 22h12M14 40h12M14 58h12M20 6v16M20 40v18" stroke="#6d5443" stroke-width="1.500"/>';
const indoor = '<rect x="26" y="12" width="58" height="20" rx="5" fill="#eef2f6" stroke="#5b6773" stroke-width="2"/><path d="M32 26h46" stroke="#5b6773" stroke-width="2"/>';
const PICTURES = {
  wand: `${wall}<g transform="translate(42 18)">${unit}</g><path d="M26 58h70M26 80l34-22" fill="none" stroke="#ffc933" stroke-width="5" stroke-linecap="round"/>`,
  boden: `<path d="M8 76h104v8H8z" fill="#6f7a63"/><g transform="translate(34 24)">${unit}</g><path d="M36 62h16v12H32zM68 62h16l4 12H68z" fill="#ffc933"/>`,
  keine: `<g transform="translate(34 24)">${unit}</g><circle cx="88" cy="62" r="15" fill="#1f9254"/><path d="M81 62l5 6 9-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  plan: `<rect x="18" y="10" width="84" height="70" rx="5" fill="#eef2f6"/><path d="M28 66V28h44v20h20" fill="none" stroke="#2467b8" stroke-width="4"/><rect x="62" y="54" width="30" height="16" rx="3" fill="#ffc933"/>`,
  ab: `${wall}${indoor}<path d="M78 32L6 66" stroke="#4bb3e6" stroke-width="5" stroke-linecap="round"/>${drop(8, 66)}`,
  hoch: `${wall}<g transform="translate(0 34)">${indoor}</g><rect x="88" y="44" width="18" height="24" rx="4" fill="#ffc933"/><path d="M97 44V10H6v18" fill="none" stroke="#4bb3e6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M91 26l6-7 6 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
};
function picture(k: keyof typeof PICTURES): HTMLElement { const s = h("span", { class: "sc-q-pic" }); s.innerHTML = `<svg viewBox="0 0 120 90" aria-hidden="true">${PICTURES[k]}</svg>`; return s; }

/** Ausführung ohne Artikelnummer */
export const plainChoice = (o: Offer): string => o.choice.replace(/,?\s*BKB-\d+(-\d+)?/g, "").trim();

export interface AskRow { m: Match; choices: Choice[]; picked: Offer[] }
export function askView(o: {
  s: Situation; draft: Answers; rows: AskRow[]; euro: (n: number) => string; picture: (x: Offer) => HTMLElement; link: (x: Offer) => HTMLElement;
  change: (fn: (a: Answers) => void) => void;
}): HTMLElement[] {
  const { s, draft } = o, hint = advice(s), n = s.outdoor.length;
  const tile = (id: string, pic: keyof typeof PICTURES, title: string, text: string, on: boolean, badge: string, fn: (a: Answers) => void) => {
    const b = h("button", { type: "button", id, class: "sc-q-tile", "aria-pressed": String(on) }, picture(pic), h("span", {}, h("b", { text: title }), h("small", { text }), badge ? h("em", { text: badge }) : null));
    b.addEventListener("click", () => o.change(fn)); return b;
  };
  const place = (p: Place) => (a: Answers) => { a.place = p; }, inPlan = (p: Place) => (s.drawn === p ? "steht so im Plan" : "");
  const suggestions = (part: "bracket" | "pump"): HTMLElement[] => o.rows.filter((r) => partOf(r.m.need) === part).map((r) => {
    const qty = r.m.need.qty ?? 1, title = `${r.m.need.text}${qty > 1 ? `, ${qty} Stück` : ""}`, own = !draft.tier[part] && r.picked.length;
    if (!r.choices.length) return h("p", { class: "sc-hint", text: `${title}: Dafür gibt es im Shop gerade keinen passenden Vorschlag.` });
    return h("div", { class: "sc-q-part", role: "group", "aria-label": title }, h("h4", { text: title }), own ? h("p", { class: "sc-hint", text: "Du hast in der Liste schon selbst etwas ausgesucht. Das bleibt, bis du hier etwas antippst." }) : null,
      h("div", { class: "sc-q-offers" }, ...r.choices.map((c) => {
        const on = r.picked.some((x) => x.article.id === c.offer.article.id && x.choice === c.offer.choice), b = h("button", { type: "button", class: `sc-q-offer ${c.tier}`, id: `sc-q-${r.m.need.what!.type === "bracket" ? (r.m.need.what as { mount: string }).mount : "pumpe"}-${c.tier}`, "aria-pressed": String(on) },
          h("em", { text: TIERS.find(([t]) => t === c.tier)![1] }), o.picture(c.offer), h("strong", { text: o.euro(c.offer.price) }), h("b", { text: c.offer.article.name }), plainChoice(c.offer) ? h("small", { text: plainChoice(c.offer) }) : null, h("small", { class: "sc-q-why", text: c.why }));
        b.addEventListener("click", () => o.change((a) => { a.tier[part] = c.tier; })); return b;
      })));
  });
  const wanted = draft.tier.bracket === draft.tier.pump ? draft.tier.pump : draft.pump === false ? draft.tier.bracket : draft.place === "keine" ? draft.tier.pump : undefined;
  const all = (t: Tier) => { const b = h("button", { type: "button", id: `sc-q-all-${t}`, "aria-pressed": String(wanted === t), text: t === "guenstig" ? "Möglichst günstig" : t === "empfohlen" ? "Unsere Empfehlung" : "Das Beste" }); b.addEventListener("click", () => o.change((a) => { a.tier = { bracket: t, pump: t }; })); return b; };
  return [
    h("p", { class: "sc-q-intro", text: "Zwei kurze Fragen, dann liegt auch das Richtige für dein Außengerät und das Kondenswasser im Warenkorb." }),
    h("div", { class: "sc-q-level", role: "group", "aria-label": "Was ist dir wichtig?" }, h("span", { text: "Was ist dir wichtig?" }), h("div", {}, ...TIERS.map(([t]) => all(t)))),
    h("section", { class: "sc-q", id: "sc-q-place" }, h("h3", { text: n > 1 ? `Wo kommen die ${n} Außengeräte hin?` : "Wo kommt das Außengerät hin?" }), h("div", { class: "sc-q-tiles" },
      ...(s.drawn === "plan" ? [tile("sc-q-plan", "plan", "Wie im Plan", "Jedes so, wie du es eingetragen hast.", draft.place === "plan", "steht so im Plan", place("plan"))] : []),
      tile("sc-q-wand", "wand", "An die Wand", "Es hängt auf einer Wandkonsole.", draft.place === "wand", inPlan("wand"), place("wand")),
      tile("sc-q-boden", "boden", "Auf den Boden", "Es steht auf Sockeln, auch auf dem Flachdach.", draft.place === "boden", inPlan("boden"), place("boden")),
      tile("sc-q-keine", "keine", "Keine Konsole", "Hast du schon oder brauchst du nicht.", draft.place === "keine", "", place("keine"))),
    ...suggestions("bracket"), ...(draft.place && draft.place !== "keine" ? [h("p", { class: "sc-hint", text: "Vergleiche vor der Bestellung Tiefe, Abstand der Gerätefüße und Gewicht mit deinem Gerät. Dübel sind nicht dabei." })] : [])),
    h("section", { class: "sc-q", id: "sc-q-water" }, h("h3", { text: "Läuft das Kondenswasser von selbst ab?" }), h("p", { class: "sc-q-advice", text: hint.why }), h("div", { class: "sc-q-tiles two" },
      tile("sc-q-ab", "ab", "Ja, mit Gefälle", "Die Leitung geht vom Innengerät nur nach unten.", draft.pump === false, hint.pump ? "" : "Empfehlung", (a) => { a.pump = false; }),
      tile("sc-q-hoch", "hoch", "Nein, mit Pumpe", "Die Leitung geht irgendwo nach oben, oder das Gefälle fehlt.", draft.pump === true, hint.pump ? "Empfehlung" : "", (a) => { a.pump = true; })),
    ...suggestions("pump"), ...(draft.pump ? [h("p", { class: "sc-hint", text: "Die Pumpe braucht Strom und drückt das Wasser durch einen dünnen Schlauch. Schau beim Artikel, welcher Schlauch passt." })] : [])),
  ];
}
