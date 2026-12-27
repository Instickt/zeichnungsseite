/** Was die andere Person sieht, wenn sie einen geteilten Link öffnet: nur der freigegebene Teil, ohne Konto. */
import { onSave } from "../fresh";
import { MAX_SEALED, type RoomLink } from "../live/crypto";
import { datumDe, heute, unterschied } from "./modell";
import { Besuch, oeffneHuelle, type Stand } from "./teilen";
import { zerlege } from "./zitate";
import { e, el, fuss } from "./dom";

interface Gesendet { id: string; art: string; kapitel: string; alt: string; neu: string }
export function starteHilfe(link: RoomLink): void {
  document.body.classList.add("gast"); const haupt = el("m"), KEY = `bkb-studium-hilfe-${link.room}`;
  let ablauf = 0, s: Stand | null = null, code = "", gesendet: Gesendet[] = [], offen: { k: string; i: number; art: "vorschlag" | "hinweis"; text: string; alt: string } | null = null, meldung = "", name = "";
  try { gesendet = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Gesendet[]; name = localStorage.getItem("bkb-studium-name") ?? ""; } catch { /* ohne Speicher */ }
  const schluss = (t: string, x: string) => { haupt.innerHTML = `<h1>${e(t)}</h1><p>${e(x)}</p>${fuss()}`; b.stop(); };
  haupt.innerHTML = "<p>Wird geöffnet …</p>";
  const b = new Besuch(link, () => void zeige(), (w) => {
    if (w === "full") schluss("Gerade schauen schon mehrere Leute zu", "Versuch es bitte in ein paar Minuten noch einmal.");
    else schluss("Dieser Link gilt nicht mehr", "Er ist abgelaufen oder wurde beendet. Bitte um einen neuen Link.");
  });
  /** Ein Wecker kann höchstens 24 Tage, Links gelten bis zu 30: deshalb jede Stunde nachsehen */
  function warte(bis: number): void { clearTimeout(ablauf); const rest = bis - Date.now(); if (rest <= 0) schluss("Dieser Link ist abgelaufen", "Bitte um einen neuen Link."); else ablauf = window.setTimeout(() => warte(bis), Math.min(36e5, rest)); }
  async function zeige(): Promise<void> {
    const neu = await oeffneHuelle(b.huelle!, code);
    if (!neu) { haupt.innerHTML = `<h1>Code eingeben</h1><p>Der Link ist zusätzlich geschützt. Den Code hat dir die Person geschickt, die ihn geteilt hat.</p>${code ? '<p class="fehler" role="alert">Der Code stimmt nicht.</p>' : ""}<form id="cf" class="bs"><input id="cw" class="feld kurz" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="Code"><button class="b">Öffnen</button></form>${fuss()}`; el<HTMLInputElement>("cw").focus(); return; }
    if (neu.bis <= Date.now()) { schluss("Dieser Link ist abgelaufen", "Bitte um einen neuen Link."); return; }
    s = neu; warte(neu.bis);
    if (offen) { // angefangenen Text behalten, auch wenn sich die Absätze verschoben haben
      const o = offen, l = neu.kapitel.find((k) => k.id === o.k)?.absaetze ?? [], i = l[o.i] === o.alt ? o.i : l.indexOf(o.alt); if (i >= 0) o.i = i; else { o.i = Math.max(0, Math.min(o.i, l.length - 1)); meldung = "Dieser Absatz wurde gerade geändert. Dein angefangener Text ist noch da."; }
    }
    male();
  }
  const lesbar = (p: string) => zerlege(p).map((x) => (typeof x === "string" ? e(x) : `<span class="tag">${e(s!.belege[x.roh] ?? x.roh)}</span>`)).join("");
  function male(): void {
    if (!s) return; const st = s, darf = st.recht !== "lesen";
    haupt.innerHTML = `<h1>${e(st.titel)}</h1><p class="why">Du siehst: <b>${e(st.was)}</b>. ${st.recht === "lesen" ? "Dieser Link ist nur zum Lesen." : `Tippe auf einen Absatz, um ${st.recht === "vorschlagen" ? "eine Änderung vorzuschlagen oder einen Hinweis zu schreiben" : "einen Hinweis zu schreiben"}. Übernommen wird nichts von allein.`} Der Link gilt bis ${datumDe(heute(new Date(st.bis)))}.</p>
    ${darf ? `<label class="fe">Dein Name<input id="hn" class="feld kurz" maxlength="60" value="${e(name)}" placeholder="damit klar ist, von wem es kommt"></label>` : ""}${meldung ? `<p class="gut" role="status">${e(meldung)}</p>` : ""}
    ${st.kapitel.map((k) => `<section class="txt gt"><h2>${e(k.titel)}</h2>${k.absaetze.length ? k.absaetze.map((p, i) => { const auf = offen?.k === k.id && offen.i === i, meine = gesendet.filter((g) => g.kapitel === k.id && (g.alt === p || (g.art === "vorschlag" && g.neu === p)));
      return `<div class="ga">${/^\[Bild: /.test(p) ? `<p class="k">${e(p.slice(1, -1))}</p>` : darf && !auf ? `<button type="button" class="gp" data-k="${e(k.id)}" data-i="${i}">${lesbar(p)}</button>` : `<p>${lesbar(p)}</p>`}${auf ? editor(p, st) : ""}${meine.map((g) => `<p class="gs"><b>${g.art === "vorschlag" ? "Dein Vorschlag" : "Dein Hinweis"}</b> <span class="tag ${st.antwort[g.id] === "ja" ? "" : "o"}">${{ ja: "übernommen", nein: "nicht übernommen", offen: "angekommen" }[st.antwort[g.id] ?? "offen"]}</span><br>${g.art === "vorschlag" ? unterschied(g.alt, g.neu).map((x) => (x.art === "weg" ? `<del>${e(x.t)}</del>` : x.art === "neu" ? `<mark class="m">${e(x.t)}</mark>` : e(x.t))).join("") : e(g.neu)}</p>`).join("")}</div>`; }).join("") : '<p class="k">Hier steht noch nichts.</p>'}</section>`).join("")}${fuss()}`;
    haupt.querySelector<HTMLTextAreaElement>("#ht")?.focus();
  }
  const editor = (p: string, st: Stand) => `<div class="c auf">${st.recht === "vorschlagen" ? `<div class="chips"><button type="button" data-art="vorschlag" aria-pressed="${offen!.art === "vorschlag"}">Text vorschlagen</button><button type="button" data-art="hinweis" aria-pressed="${offen!.art === "hinweis"}">Hinweis schreiben</button></div>` : ""}<textarea id="ht" lang="de" spellcheck="true" maxlength="20000" aria-label="${offen!.art === "vorschlag" ? "Dein Vorschlag" : "Dein Hinweis"}">${e(offen!.text || (offen!.art === "vorschlag" ? p : ""))}</textarea>${offen!.art === "vorschlag" && zerlege(p).some((x) => typeof x !== "string") ? '<p class="k">Was in eckigen Klammern steht, ist ein Beleg. Bitte stehen lassen.</p>' : ""}<div class="bs"><button type="button" class="b" id="hv">${offen!.art === "vorschlag" ? "Vorschlag senden" : "Hinweis senden"}</button><button type="button" class="b w" id="hx">Abbrechen</button></div></div>`;
  haupt.addEventListener("submit", (ev) => { ev.preventDefault(); code = el<HTMLInputElement>("cw").value.trim(); void zeige(); });
  haupt.addEventListener("input", (ev) => { const t = ev.target as HTMLInputElement; if (t.id === "hn") { name = t.value; try { localStorage.setItem("bkb-studium-name", name); } catch { /* voll */ } } if (t.id === "ht" && offen) offen.text = t.value; });
  haupt.addEventListener("click", (ev) => {
    const k = (ev.target as Element).closest<HTMLElement>("button"); if (!k || !s) return;
    if (k.dataset.k) { offen = { k: k.dataset.k, i: Number(k.dataset.i), art: s.recht === "vorschlagen" ? "vorschlag" : "hinweis", text: "", alt: s.kapitel.find((x) => x.id === k.dataset.k)?.absaetze[Number(k.dataset.i)] ?? "" }; meldung = ""; male(); }
    else if (k.dataset.art && offen) { offen = { ...offen, art: k.dataset.art as "vorschlag" | "hinweis", text: "" }; male(); }
    else if (k.id === "hx") { offen = null; male(); }
    else if (k.id === "hv" && offen) void (async () => {
      const o = offen!, alt = o.alt, neu = el<HTMLTextAreaElement>("ht").value.trim();
      if (!neu || (o.art === "vorschlag" && neu === alt)) { el("ht").focus(); return; }
      if (neu.length > MAX_SEALED / 4) return;
      (k as HTMLButtonElement).disabled = true; k.textContent = "Wird gesendet …";
      const id = await b.sende({ art: o.art, kapitel: o.k, alt, neu, name });
      if (!id) { (k as HTMLButtonElement).disabled = false; k.textContent = "Noch einmal senden"; k.parentElement!.insertAdjacentHTML("afterend", '<p class="fehler" role="alert">Nicht angekommen. Prüfe deine Verbindung, dein Text bleibt hier stehen.</p>'); return; }
      gesendet.push({ id, art: o.art, kapitel: o.k, alt, neu }); try { localStorage.setItem(KEY, JSON.stringify(gesendet)); } catch { /* voll */ }
      offen = null; meldung = "Danke, ist angekommen."; male();
    })();
  });
  onSave(() => { if (offen) throw new Error("Vorschlag noch nicht gesendet"); });
  b.start();
}
