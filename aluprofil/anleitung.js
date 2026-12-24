/** Montageanleitung: Reihenfolge der Schritte aus dem Modell, dazu die Teile je Schritt und die Mappe zum Ausdrucken. */
import { FROM_SHOP } from "./shop.js";
import { SYSTEMS, TEMPLATES, MATS, r1 } from "./engine.js";
import { WALLS } from "./statik.js";

const mm = (x) => `${(Math.round(x * 10) / 10).toLocaleString("de-DE")} mm`, cm = (x) => `${(Math.round(x) / 10).toLocaleString("de-DE")} cm`;
const KEY = { "M4": "2,5 mm", "M5": "3 mm", "M6": "4 mm", "M8": "5 mm" };

/** Schritte: { title, text[], tools[], beams[], plates[], feet, parts[], min } */
export function guide(M, L, R) {
  const { st } = M, T = TEMPLATES[st.t], S = SYSTEMS[st.sys], b = S.b, left = new Set(M.beams.map((q) => q.id)), out = [], posOf = new Map(); for (const c of L.cuts) for (const id of c.ids) posOf.set(id, c);
  const take = (f) => [...left].filter((id) => { const q = M.beams.find((x) => x.id === id); return f(id, q); }).map((id) => (left.delete(id), id));
  const plates = M.plates.filter((p) => !p.ghost), pl = new Set(plates.map((p) => p.id)), takeP = (f) => plates.filter((p) => pl.has(p.id) && f(p)).map((p) => (pl.delete(p.id), p.id));
  const step = (title, text, o = {}) => { const s = { title, text, beams: o.beams ?? [], plates: o.plates ?? [], items: o.items ?? [], feet: !!o.feet && M.feet.length > 0, extra: o.extra ?? [], min: o.min ?? 5, tools: o.tools ?? [], view: o.view }; if (s.beams.length || s.plates.length || s.feet || o.always || s.items.length) out.push(s); };
  const key = `Innensechskant ${KEY[S.slotNut] ?? ""}`.trim(), ids = (re) => (id) => re.test(id), two = "Zu zweit geht es leichter.";
  step("Teile bereitlegen", ["Alle Profile nach der Sägeliste sortieren und die Nummer mit Klebeband anbringen.", `An jeden Winkel zwei Schrauben mit Nutenstein ${S.slotNut} lose vormontieren. Die Schrauben greifen nur ein paar Umdrehungen.`, "Alle Schrauben bleiben locker, bis das Gestell steht und ausgerichtet ist."], { always: true, tools: [key, "Maßband", "Wasserwaage", "Winkel zum Anlegen", "Gummihammer", T.kind ? "Bohrmaschine" : "Schraubenschlüssel für die Füße"], min: 10 + L.parts });
  if (T.kind === "dach") {
    const wand = M.beams.find((q) => q.id === "wand"), an = R.P?.anchors ?? [], xs = an.filter((a) => a.B.q.id === "wand").map((a) => cm(a.n.t));
    if (wand) {
      step("Höhe an der Wand anzeichnen", [`Waagerechte Linie anzeichnen: Mitte Wandprofil auf ${cm(wand.p[2])} über dem Boden.`, `Bohrlöcher auf dieser Linie, gemessen vom linken Ende: ${xs.join(", ")}.`, st.wall === "beton" ? "Bohren mit 10 mm, mindestens 75 mm tief, Loch aussaugen." : `${WALLS[st.wall].name}: Loch nach Anleitung des Injektionsmörtels bohren und ausbürsten${st.wall === "lochziegel" ? ", Siebhülse verwenden" : ""}.`, "Vorher mit einem Suchgerät nach Leitungen in der Wand suchen."], { always: true, tools: ["Laser oder lange Wasserwaage", "Bohrmaschine", "Leitungssucher"], min: 20 });
      step("Wandprofil festschrauben", ["Profil an den gleichen Stellen durchbohren und mit großer Scheibe anschrauben.", "Zwischen Profil und Wand ein Dichtband legen, damit kein Wasser dahinterläuft.", two], { beams: take((id, q) => q.wall && !q.item), extra: [[R.dowels, st.wall === "beton" ? "Rahmendübel mit Schraube" : "Ankerstange mit Mörtel, Mutter, Scheibe"]], min: 15 + R.dowels * 5 });
    }
    const posts = M.beams.filter((q) => q.post && q.p[2] < 1);
    if (posts.length) { const f = R.found; step("Fundamente setzen", [`Mitte der Stützen von links: ${[...new Set(posts.map((q) => cm(q.p[0])))].join(", ")}.`, `Abstand ${wand ? "von der Wand" : "von der Hinterkante"} bis Mitte Stütze: ${[...new Set(posts.map((q) => cm(q.p[1])))].join(" und ")}.`, f ? `Je Stütze ein Betonfundament von ${f.cm} × ${f.cm} cm, ${Math.max(80, f.cm)} cm tief. Beton mindestens eine Woche aushärten lassen.` : ""].filter(Boolean), { always: true, tools: ["Schnur", "Spaten", "Beton"], min: 120 }); }
    if (T.free) step("Hinteren Rahmen bauen und aufstellen", ["Stützen und hinteren Träger auf dem Boden zusammenschrauben, dann aufrichten.", "Mit zwei Latten schräg abstützen, bis das Dach fertig ist.", two], { beams: take((id, q) => /^(hstuetze|hinten)/.test(id) || (q.brace && /^hinten$/.test(M.hinges.find((g) => g.beam === id && g.end)?.on ?? ""))), min: 40 });
    step(st.mount === "streben" ? "Vorderen Träger halten" : "Vorderen Rahmen bauen und aufstellen", st.mount === "streben" ? ["Den Träger auf zwei Leitern oder Stützen in der richtigen Höhe ablegen.", two] : ["Stützen und Träger auf dem Boden zusammenschrauben, dann aufrichten.", st.bolt ? "Jede Stütze zusätzlich von oben durch den Träger verschrauben." : "", "Mit Latten sichern und die Stützen am Boden verschrauben."].filter(Boolean), { beams: take((id, q) => /^(stuetze|vorn)/.test(id) || (q.brace && (M.hinges.find((g) => g.beam === id && g.end)?.on ?? "") === "vorn")), min: 40 });
    step("Vorn und hinten verbinden", ["Die Riegel zwischen die Stützen setzen, danach die Eckstreben."], { beams: take((id, q) => /^riegel/.test(id) || q.brace), min: 40 });
    step("Tragstreben einsetzen", ["Je Strebe zuerst das Gelenk an der Wandstütze, dann das am Träger verschrauben."], { beams: take(ids(/^strebe/)), min: 20 });
    step("Sparren einhängen", ["Zuerst die beiden äußeren Sparren, dann die mittleren mit gleichem Abstand.", `Die Neigung von ${st.slope}° ergibt sich von selbst.`, two], { beams: take((id, q) => q.rafter), min: 30 });
    step("Ausrichten und festziehen", ["Stützen mit der Wasserwaage senkrecht stellen.", "Beide Diagonalen der Dachfläche messen: sie müssen gleich lang sein.", "Dann alle Schrauben festziehen, von der Wand nach vorn."], { always: true, tools: [key, "Wasserwaage", "Maßband"], min: 20 });
    step("Seitenwand einsetzen", ["Wandpfosten andübeln, unteres Profil einsetzen, Platte in die Nut schieben, oberes Profil aufsetzen."], { beams: take((id, q) => q.item && !q.extra), plates: takeP((p) => p.item), min: 40 });
    step("Dach auflegen", [`${MATS[st.mat].name}: Schutzfolie erst kurz vorher abziehen, UV-Seite nach oben.`, "Schraubenlöcher 3 mm größer bohren, damit sich die Platte bei Wärme ausdehnen kann.", "Schrauben mit Dichtscheibe nur leicht anziehen.", wand ? "Den Spalt zur Wand mit Anschlussprofil und Dichtmasse schließen." : ""].filter(Boolean), { plates: takeP(() => true), tools: ["Bohrer für Kunststoff oder Blech", "Akkuschrauber"], min: 60 });
    step("Regenrinne anbringen", ["Mit etwas Gefälle zum Ablauf, etwa 3 mm je Meter."], { items: M.parts.filter((p) => p.kind === "rinne").map((p) => p.id), min: 30 });
  } else {
    const over = st.t === "gestell", inSide = (s) => (id, q) => id === `p_v${s}` || id === `p_h${s}` || (!q.item && !(over && /^oben/.test(id)) && new RegExp(`_${s}$`).test(id) && !/^p_/.test(id));
    step("Linke Seite bauen", ["Flach auf den Boden legen: zwei Pfosten und die Profile dazwischen.", "Winkel innen in die Ecken setzen und nur leicht anziehen.", st.t === "haube" && st.plates ? "Die Scheibe in die Nut schieben, bevor das letzte Profil draufkommt." : ""].filter(Boolean), { beams: take(inSide("l")), plates: takeP((p) => p.id === "links"), min: 15 });
    step("Rechte Seite bauen", ["Genauso wie die linke Seite, nur gespiegelt."], { beams: take(inSide("r")), plates: takeP((p) => p.id === "rechts"), min: 15 });
    step("Beide Seiten verbinden", ["Die Seiten aufstellen und die langen Profile dazwischensetzen, unten beginnen.", two], { beams: take((id, q) => !q.item && !q.extra && /_(v|h)$/.test(id) && !(over && /^oben/.test(id))), plates: takeP((p) => ["vorn", "hinten", "deckel"].includes(p.id)), min: 25 });
    step("Obere Träger auflegen", ["Die beiden hohen Träger liegen vorn und hinten auf den Pfosten.", "Danach die kurzen Profile dazwischensetzen."], { beams: take((id, q) => over && !q.item && /^oben/.test(id)), min: 20 });
    step("Querstreben einsetzen", [st.crossX ? `Mitte der Streben von links: ${st.crossX.map((x) => cm(x)).join(", ")}. Genau dort stehen die Füße der Maschine.` : "Gleichmäßig verteilt, Oberkante bündig mit dem Rahmen."], { beams: take(ids(/^quer/)), min: 15 });
    step("Weitere Profile einsetzen", ["Mittelstützen, Zwischenböden, Griff und eigene Streben nach dem Bild einsetzen."], { beams: take((id, q) => !q.door && !q.brace), min: 20 });
    step("Eckstreben einsetzen", ["Die Schrägen in die oberen Ecken setzen. Sie nehmen dem Gestell das Wackeln."], { beams: take((id, q) => q.brace), min: 20 });
    step(st.base === "rolle" ? "Rollen anschrauben" : "Stellfüße einschrauben", ["Das Gestell vorsichtig auf die Seite legen.", st.base === "rolle" ? "Die Rollen in das Gewinde im Pfosten schrauben und fest anziehen." : "Die Füße gleich weit eindrehen, später damit ausrichten."], { feet: true, min: 10 });
    step("Ausrichten und festziehen", [`Von oben beide Diagonalen messen: ${cm(Math.hypot(st.w, st.d))} auf beiden Seiten.`, "Mit der Wasserwaage prüfen, dann alle Schrauben festziehen.", "Nach einer Woche noch einmal nachziehen."], { always: true, tools: [key, "Maßband", "Wasserwaage"], min: 15 });
    step("Platten montieren", ["Platten auflegen, ausrichten und von unten oder durch die Nut verschrauben.", "Schraubenlänge: Plattendicke plus 8 mm."], { plates: takeP((p) => !/_\d+p$/.test(p.id)), min: 25 });
    step("Tür einhängen", ["Türrahmen auf dem Tisch bauen, Füllung in die Nut schieben und dann schließen.", "Scharniere zuerst am Rahmen, dann an der Tür anschrauben.", "Rundum 2 bis 3 mm Luft lassen, zum Schluss Griff und Magnet."], { beams: take((id, q) => q.door), plates: takeP(() => true), items: M.parts.map((p) => p.id), min: 40 });
    if (st.wallfix) step("An der Wand befestigen", ["Oben an beide hinteren Pfosten einen Wandwinkel setzen und in die Wand dübeln."], { always: true, tools: ["Bohrmaschine"], extra: [[2, "Wandwinkel mit Dübel und Schraube"]], min: 15 });
    if (st.mach) step("Maschine aufstellen", [`Mitte der Maschine: ${cm(st.mach.x)} von links, ${cm(st.mach.y)} von vorn.`, `Die Maschine wiegt ${Math.round(st.mach.kg)} kg: mit Kran, Stapler oder Hubwagen heben, nie über die Kante kippen.`], { always: true, items: ["mach"], min: 30 });
  }
  if (left.size) step("Restliche Profile einsetzen", ["Nach dem Bild einsetzen."], { beams: [...left], min: 15 });
  // Zuordnung: ab welchem Schritt ist ein Teil zu sehen
  const at = new Map(); out.forEach((s, i) => { for (const id of s.beams) at.set(id, i); for (const id of s.plates) at.set(id, i); for (const id of s.items) at.set(`t:${id}`, i); });
  const feetAt = Math.max(0, out.findIndex((s) => s.feet));
  out.of = (s) => (s.kind === "beam" || s.kind === "plate" ? at.get(s.id) ?? out.length : s.at ? Math.max(at.get(s.at) ?? 0, at.get(s.on) ?? 0) : s.id === "f" ? feetAt : at.get(`t:${s.item}`) ?? at.get(`${s.item}_0a`) ?? out.length - 1);
  out.forEach((s, i) => {
    const p = new Map(), inc = (k, n = 1) => p.set(k, (p.get(k) ?? 0) + n);
    for (const id of s.beams) { const c = posOf.get(id); inc(`Nr. ${c.pos}: Profil ${b}×${c.dbl ? 2 * b : b}, ${mm(c.len)}`); }
    for (const w of M.brackets) if (Math.max(at.get(w.beam) ?? -1, at.get(w.on) ?? -1) === i) { inc(`Winkel ${b}`); inc(`Schraube ${S.screw[0]} mit Nutenstein`, 2); }
    for (const g of M.hinges) if (at.get(g.beam) === i) inc(g.kind === "45" ? "Verbinder 45°" : `Gelenk ${b}`);
    for (const id of s.plates) { const q = M.plates.find((x) => x.id === id), z = (q.dims ?? q.size).map(Math.round).sort((x, y) => y - x); inc(`${MATS[q.mat].name}, ${z[0]} × ${z[1]} mm`); }
    if (s.feet) inc(M.feet[0]?.wheel?.name ?? S.stell[0], M.feet.length);
    for (const t of M.parts) if (s.items.includes(t.id)) inc(t.name, t.count ?? 1);
    for (const [n, name] of s.extra) inc(name, n);
    s.parts = [...p].map(([name, n]) => ({ n, name }));
  });
  out.minutes = out.reduce((a, s) => a + s.min, 0);
  return out;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const eur = (x) => (x === null ? "Preis offen" : x.toLocaleString("de-DE", { style: "currency", currency: "EUR" }));
/** Mappe als eigenständige HTML-Datei: Anleitung, Listen und Berechnung, zum Ausdrucken oder als PDF speichern */
const cost = (c) => (FROM_SHOP ? [] : [eur(c.price)]);
export function folder(M, L, R, G, shots) {
  const { st } = M, T = TEMPLATES[st.t], rows = (list, f) => list.map((x) => `<tr>${f(x).map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(T.name)} – Montageanleitung</title><style>
body{font:15px/1.5 system-ui,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#1c2126}h1{margin:0}h2{margin:28px 0 8px;border-bottom:2px solid #f57c00;padding-bottom:4px}h3{margin:0 0 6px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #cfd5db;padding:5px 8px 5px 0;text-align:left;vertical-align:top}
.s{display:grid;grid-template-columns:340px 1fr;gap:18px;padding:16px 0;border-bottom:1px solid #cfd5db;break-inside:avoid}.s img{width:100%;border:1px solid #cfd5db;border-radius:6px}ul{margin:0 0 8px;padding-left:18px}.t{color:#56606b;font-size:14px}.bad{color:#b3261e}@media(max-width:640px){.s{grid-template-columns:1fr}}@media print{body{margin:0}h2{break-after:avoid}}</style></head><body>
<h1>${esc(T.name)} ${st.w} × ${st.d} × ${st.h} mm</h1><p class="t">Breite × Tiefe × Höhe. Profil ${esc(SYSTEMS[st.sys].name)}. ${L.parts} Profile, ${r1(L.kg).toLocaleString("de-DE")} kg Aluminium. Aufbau etwa ${duration(G.minutes)}. Zum Ausdrucken: im Browser „Drucken“ wählen, dort auch „Als PDF speichern“.</p>
<h2>Montageanleitung</h2>${G.map((s, i) => `<div class="s"><img src="${shots[i]}" alt="Schritt ${i + 1}"><div><h3>${i + 1}. ${esc(s.title)}</h3><ul>${s.text.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${s.parts.length ? `<p class="t">${s.parts.map((p) => `${p.n} × ${esc(p.name)}`).join("<br>")}</p>` : ""}${s.tools.length ? `<p class="t">Werkzeug: ${esc(s.tools.join(", "))}</p>` : ""}</div></div>`).join("")}
<h2>Sägeliste</h2><table><tr><th>Nr.</th><th>Stück</th><th>Länge</th><th>Profil</th><th>Wofür</th></tr>${rows(L.cuts, (c) => [c.pos, c.n, mm(c.len), c.art, c.names.join(", ")])}</table>
<h2>Verbinder und Zubehör</h2><table><tr><th>Stück</th><th>Teil</th>${FROM_SHOP ? "" : "<th>netto</th>"}</tr>${rows(L.buy, (c) => [c.n, c.name, ...cost(c)])}</table>
${L.other.length ? `<h2>Aus dem Baumarkt</h2><table>${rows(L.other, (c) => [c.n, c.name, ...cost(c)])}</table>` : ""}
${FROM_SHOP ? "" : `<h2>Kosten</h2><table>${rows([["Profile und Zubehör", L.sum], ...L.ship.rows, ...(L.extra ? [["Baumarkt, soweit bekannt", L.extra]] : []), ["Summe netto", L.net], ["Summe mit 19 % MwSt.", L.gross]], ([n, v]) => [n, v === null ? "auf Anfrage" : eur(v)])}</table>${L.open ? `<p class="t">${L.open} Positionen sind noch ohne Preis.</p>` : ""}`}
<h2>Berechnung (Richtwerte)</h2><table>${R.rows.map((r) => `<tr><td><b>${esc(r.title)}</b></td><td class="${r.level === "bad" ? "bad" : ""}">${esc(r.text)}</td></tr>`).join("")}</table>
<p class="t">Vorbemessung mit vereinfachten Annahmen, kein Standsicherheitsnachweis. Vordächer, Carports und Maschinengestelle vor dem Bau von einer Fachperson prüfen lassen.${FROM_SHOP ? "" : " Preise „ab“, netto, abgerufen im Dezember 2026."}</p></body></html>`;
}
export const duration = (m) => (m < 60 ? `${Math.round(m / 5) * 5} Minuten` : `${(Math.round(m / 30) / 2).toLocaleString("de-DE")} Stunden`);
