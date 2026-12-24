/** Bestellliste beim Lieferanten: läuft beim Zeichnen mit, dann prüfen, als PDF drucken oder per E-Mail schicken. */
import { jsPDF, loadPdf } from "../pdf";
import { drawBrandInBox } from "../brandPdf";
import type { PlanEditor } from "../plan/editor";
import { loadCompany } from "../plan/sales";
import type { DeviceKind, DeviceMount, PlanOrder } from "../plan/model";
import { needsOf } from "../shop/needs";
import { partner, type Article } from "./config";
import { btn, h } from "./dom";
import { useModel } from "./models";
import { brandImg } from "./brand";
import { setupFind } from "./find";
import { accountKey, setAccountKey } from "./remote";
import { ASK, euro, missing, pricesOn, sumLabel, totalOf, VAT } from "./prices";
import { orderLines, packText, type OrderLine } from "./match";

const num = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function setupPartner(env: { editor: PlanEditor; toast: (t: string, k?: "info" | "error") => void; /** mit diesem Artikel weiterzeichnen */ draw(a: Article): void }): void {
  const P = partner(); if (!P) return;
  const { supplier: s, client, logo } = P, short = s.short || s.name, touch = document.documentElement.classList.contains("m");
  const preview = !!sessionStorage.getItem("px.vorschau"), seen = new Map<string, string>(), priced = pricesOn(), asOf = s.priced ? new Date(`${s.priced}T12:00`).toLocaleDateString("de-DE") : "";
  const saved = (): PlanOrder => env.editor.project.order ?? { choice: {}, amount: {}, extra: [] };
  const change = (label: string, fn: (o: PlanOrder) => void) => { env.editor.commit(label, (p) => fn((p.order ??= { choice: {}, amount: {}, extra: [] }))); draw(); live(); };
  /** Konsolen gehören zum Gerät: Die Wahl in der Bestellung ändert alle Geräte dieser Zeile */
  const setMount = (mount: DeviceMount, from: string | undefined, a?: Article) => { if (!a) return; env.editor.commit("Artikel gewählt", (p) => { for (const g of p.pages) for (const e of g.elements) if (e.type === "device" && e.mount === mount && e.mountItem?.no === from) e.mountItem = { no: a.no, name: a.name }; }); draw(); live(); };
  const setModel = (kind: DeviceKind, from: string, a?: Article) => { if (!a) return; env.editor.commit("Modell gewählt", (p) => { for (const g of p.pages) for (const e of g.elements) if (e.type === "device" && e.kind === kind && e.item?.no === from) useModel(e, a); }); draw(); live(); };
  const setExtra = (a: Article, n: number) => change("Bestellliste", (o) => { const x = o.extra.find((e) => e.no === a.no); if (x) x.n = n; else o.extra.push({ no: a.no, n }); o.extra = o.extra.filter((e) => e.n > 0); });
  const order = () => {
    const o = saved(), r = orderLines(needsOf(env.editor.project).items, s.articles, o.choice, o.amount);
    return { ...r, extra: o.extra.flatMap((e) => { const article = s.articles.find((a) => a.no === e.no && a.show); return article ? [{ article, n: e.n }] : []; }) };
  };
  type Order = ReturnType<typeof order>;
  const total = (o: Order) => totalOf([...o.lines, ...o.extra.map((e) => ({ article: e.article, packs: e.n }))]);
  /** Preis einer Zeile; leer, solange Artikel oder Menge fehlt */
  const cost = (a: Article | null, n: number | null) => (!a || !n ? "" : a.cent ? euro(a.cent * n) : ASK);
  const find = setupFind({ supplier: s, extra: (no) => saved().extra.find((e) => e.no === no)?.n ?? 0, setExtra, planned: (no) => { const l = order().lines.filter((x) => x.article?.no === no && x.packs); return l.map(packText).join(" und "); }, draw: (a) => { if (dlg.open) dlg.close(); change(`Artikel ${a.no}`, (o) => { o.choice[`${a.use}|${a.size}`] = a.no; }); env.draw(a); } });

  // ---- läuft beim Zeichnen mit ----
  const count = h("b"), ul = h("ul"), open = btn("Bestellen", () => show(), "", "px-open-order"), look = btn(touch ? "Artikel" : "Artikel suchen", () => find.open(), "px-look", "px-open-find");
  const sum = h("div", { class: "px-sum", role: "status" }); sum.hidden = true; document.documentElement.classList.toggle("px-priced", priced);
  const card = h("section", { id: "px-list", "aria-label": `Bestellliste ${short}` }, h("header", {}, brandImg(), count), ul, sum, h("div", { class: "px-do" }, look, open));
  document.getElementById("pl-canvas-host")!.append(card);
  const title = (t: string) => t.replace(/ \(.*/, "");
  let timer = 0;
  const live = () => {
    const o = order(), { lines, extra } = o, n = lines.length + extra.length;
    count.textContent = n ? `Bestellliste · ${n} Artikel` : "Bestellliste ist leer"; open.textContent = touch ? `Bestellliste · ${n}` : "Bestellen"; open.disabled = !n; card.classList.toggle("empty", !n);
    if (priced) { const t = total(o), gap = missing(t); sum.hidden = !n; sum.replaceChildren(h("span", {}, sumLabel(t), ...(gap ? [h("small", { text: gap })] : [])), h("b", { text: euro(t.net) })); }
    const li = (key: string, name: string, no: string, t: string, c: string) => { const e = h("li", {}, h("span", {}, name, h("small", { text: no })), h("b", { class: t === "offen" ? "open" : "" }, t, ...(priced && c ? [h("small", { text: c })] : []))); if (seen.get(key) !== t) e.className = "new"; seen.set(key, t); return e; };
    ul.replaceChildren(...lines.map((l) => li(l.need.key, title(l.need.text), l.article?.no ?? "Bitte Artikel wählen", packText(l), cost(l.article, l.packs))), ...extra.map((e) => li(e.article.no, e.article.name, e.article.no, `${e.n} × ${e.article.pack}`, cost(e.article, e.n))));
  };
  env.editor.onChange(() => { clearTimeout(timer); timer = window.setTimeout(live, 150); }); live();

  // ---- prüfen und abschicken ----
  const body = h("div", { class: "px-body" }), info = h("span");
  const dlg = h("dialog", { class: "px-dlg", id: "px-order", "aria-label": `Bestellung bei ${s.name}` },
    h("div", { class: "px-head", "data-drag-handle": "" }, brandImg(), h("h2", { text: "Deine Bestellung" }), btn("×", () => dlg.close(), "", "px-close")), body,
    h("div", { class: "px-foot" }, info, btn("PDF ansehen", () => void pdf(false), "", "px-pdf"), btn(`An ${short} senden`, () => void pdf(true), "go", "px-send")));
  document.body.append(dlg);
  const field = (label: string, id: string, type = "text", value = "") => { const i = h("input", { id, type, value }); return { i, el: h("label", {}, label, i) }; };
  const to = field("Lieferung an", "px-to"), when = field("Wunschtermin", "px-when", "date"), ref = field("Kommission", "px-ref");
  const show = () => { if (!ref.i.value) ref.i.value = env.editor.project.meta.name; if (!to.i.value) to.i.value = env.editor.project.meta.object; draw(); if (!dlg.open) dlg.showModal(); };
  const money = (a: Article | null, n: number | null) => (!priced ? [] : [h("div", { class: "px-cost" }, ...(a ? [h("b", { text: cost(a, n) || (a.cent ? euro(0) : ASK), class: a.cent ? "" : "ask" }), ...(a.cent ? [h("small", { text: `${euro(a.cent)} je ${a.pack.split(" ")[0]}` })] : [])] : []))]);
  function row(l: OrderLine): HTMLElement {
    let pick: HTMLElement;
    if (l.options.length > 1) {
      const sel = h("select", { "aria-label": `Artikel für ${l.need.text}` }, ...(l.article ? [] : [h("option", { value: "", text: "Bitte Artikel wählen" })]), ...l.options.map((a) => h("option", { value: a.no, text: `${a.no} · ${a.name}, ${a.pack}${priced ? ` · ${a.cent ? euro(a.cent) : ASK}` : ""}` })));
      sel.value = l.article?.no ?? ""; sel.addEventListener("change", () => { const w = l.need.what, a = l.options.find((x) => x.no === sel.value); if (w?.type === "device") { setModel(w.kind, w.no, a); return; } if (w?.type === "bracket") { setMount(w.mount, w.no, a); return; } change("Artikel gewählt", (o) => { if (sel.value) o.choice[l.key] = sel.value; delete o.amount[l.need.key]; }); }); pick = sel;
    } else pick = h("div", {}, h("b", { text: l.options[0].no }), h("small", { text: `${l.options[0].name}, ${l.options[0].pack}` }));
    const n = h("input", { type: "text", inputmode: "decimal", "aria-label": `Bestellmenge ${l.need.text}`, value: l.packs === null ? "" : String(l.packs) });
    n.addEventListener("change", () => { const v = Number(n.value.replace(",", ".")); change("Bestellmenge", (o) => { if (n.value.trim() && Number.isInteger(v) && v >= 0) o.amount[l.need.key] = v; else delete o.amount[l.need.key]; }); });
    const need = l.need.what?.type === "bracket" ? `für ${num(l.need.qty ?? 0)} ${l.need.qty === 1 ? "Gerät" : "Geräte"}` : l.need.qty === null ? "Länge offen" : `${num(l.need.qty)} ${l.need.unit === "m" ? "m" : "Stück"} gebraucht`;
    return h("div", { class: "px-line" }, h("div", {}, h("b", { text: title(l.need.text) }), h("small", { text: `${l.need.spec} · ${need}` }), ...(l.note ? [h("small", { class: "px-open", text: l.note })] : [])), pick,
      h("div", { class: "px-qty" }, h("div", {}, l.article?.pack.split(" ")[0] ?? "", h("small", { text: l.rest > 0.05 && l.need.unit === "m" ? `${num(l.rest)} m übrig` : "" })), n), ...money(l.article, l.packs));
  }
  function plus(a: Article, count: number): HTMLElement {
    const n = h("input", { type: "text", inputmode: "decimal", "aria-label": `Bestellmenge ${a.name}`, value: String(count) }), x = btn("×", () => setExtra(a, 0), "px-x"); x.setAttribute("aria-label", `${a.name} entfernen`);
    n.addEventListener("change", () => { const v = Number(n.value.replace(",", ".")); setExtra(a, Number.isInteger(v) && v >= 0 ? v : count); });
    return h("div", { class: "px-line px-extra", "data-no": a.no }, h("div", {}, h("b", { text: a.name }), h("small", { text: "dazubestellt" })), h("div", {}, h("b", { text: a.no }), h("small", { text: a.pack })), h("div", { class: "px-qty" }, x, n), ...money(a, count));
  }
  function draw(): void {
    const o = order(), { lines, other, extra } = o, t = total(o), gap = missing(t), bad = lines.filter((l) => !l.article || l.packs === null).length;
    body.replaceChildren(...(lines.length + extra.length ? [] : [h("p", { class: "px-note", text: "Noch ist nichts in der Liste. Zeichne eine Leitung oder such dir Artikel aus." })]), ...lines.map(row), ...extra.map((e) => plus(e.article, e.n)), btn("+ Artikel dazu", () => find.open(), "px-more", "px-more-art"), ...(priced && lines.length + extra.length ? [h("dl", { class: "px-total" }, h("div", { class: "net" }, h("dt", {}, sumLabel(t), ...(gap ? [h("small", { class: "px-open", text: gap })] : [])), h("dd", { text: euro(t.net) })), h("div", {}, h("dt", { text: `${VAT} % MwSt.` }), h("dd", { text: euro(t.vat) })), h("div", {}, h("dt", { text: gap ? "Zwischensumme mit MwSt." : "Summe mit MwSt." }), h("dd", { text: euro(t.gross) })))] : []), ...(other.length ? [h("p", { class: "px-note", text: `Dafür hat ${short} keinen passenden Artikel: ${[...new Set(other.map((r) => title(r.text)))].join(", ")}. Es kommt nicht mit in die Bestellung.` })] : []),
      h("div", { class: "px-fields" }, to.el, when.el, ref.el), h("p", { class: "px-note", text: `Kundennummer ${client.customerNo}. ${priced ? `Preise${asOf ? ` vom ${asOf},` : ""} ohne Lieferkosten. Verbindlich ist die Bestätigung von ${short}.` : `Preise nennt dir ${short} mit der Bestätigung.`}` }));
    info.textContent = bad ? `${bad} ${bad === 1 ? "Position ist" : "Positionen sind"} noch offen` : "Alles zugeordnet"; if (priced && lines.length + extra.length) info.textContent += `. ${sumLabel(t)} ${euro(t.net)}`; info.className = bad ? "px-open" : "";
  }
  async function pdf(send: boolean): Promise<void> {
    const o = order(), { lines, extra } = o, ok = [...lines.filter((l) => l.article && l.packs).map((l) => ({ article: l.article!, need: l.need.qty === null ? "offen" : `${num(l.need.qty)} ${l.need.unit}`, text: packText(l), n: l.packs! })), ...extra.map((e) => ({ article: e.article, need: "", text: `${e.n} × ${e.article.pack}`, n: e.n }))];
    if (!ok.length) { env.toast("Die Bestellliste ist noch leer.", "error"); return; }
    if (send && (lines.some((l) => !l.article || l.packs === null))) { env.toast("Bitte erst die offenen Positionen wählen oder ihre Menge auf 0 setzen.", "error"); return; }
    try { await loadPdf(); } catch (e) { env.toast((e as Error).message, "error"); return; }
    const d = new jsPDF({ unit: "mm", format: "a4" }), c = loadCompany(), day = new Date(), pad = (n: number) => String(n).padStart(2, "0"), no = `B-${day.getFullYear()}${pad(day.getMonth() + 1)}${pad(day.getDate())}-${pad(day.getHours())}${pad(day.getMinutes())}`;
    const T = (t: string, x: number, y: number, size = 10, bold = false, align: "left" | "right" = "left") => { d.setFont("helvetica", bold ? "bold" : "normal"); d.setFontSize(size); d.text(t.replace(/\u00a0/g, " "), x, y, { align }); };
    const img = new Image(); img.src = logo; await img.decode().catch(() => undefined);
    drawBrandInBox(d, { x: 130, y: 14, w: 60, h: 18 }, { name: s.name, logo: /^data:image\/(png|jpeg)/.test(logo) ? logo : "", logoFormat: /jpeg/.test(logo.slice(0, 20)) ? "JPEG" : "PNG", logoAspect: img.naturalHeight / (img.naturalWidth || 1) || 0.4 });
    T(c.name || client.name, 20, 20, 12, true); T([c.street, `${c.zip} ${c.city}`.trim(), c.email || client.email].filter(Boolean).join(" · "), 20, 26);
    T("An", 20, 44, 9); T(s.name, 20, 50, 11, true); T(s.email, 20, 55.5);
    T(`Bestellung ${no}`, 20, 74, 17, true); T(`Datum: ${day.toLocaleDateString("de-DE")}`, 190, 69, 10, false, "right"); T(`Kundennummer: ${client.customerNo}`, 190, 74.5, 10, false, "right");
    let y = 86; d.setFillColor(238, 242, 246); d.rect(20, y - 5.5, 170, 8, "F"); T("Pos.", 22, y, 9, true); T("Artikelnummer", 33, y, 9, true); T("Bezeichnung", 72, y, 9, true); if (priced) { T("Bestellmenge", 148, y, 9, true, "right"); T("Einzelpreis", 168, y, 9, true, "right"); T("Netto", 188, y, 9, true, "right"); } else { T("Bedarf", 155, y, 9, true, "right"); T("Bestellmenge", 188, y, 9, true, "right"); }
    ok.forEach((l, i) => {
      y += 9; if (y > 262) { d.addPage(); y = 24; }
      T(String(i + 1), 22, y); const a = d.setFont("helvetica", "bold").setFontSize(9.5).splitTextToSize(l.article.no, 37) as string[], w = d.setFont("helvetica", "normal").setFontSize(10).splitTextToSize(l.article.name, priced ? 45 : 66) as string[], q = d.setFont("helvetica", "bold").splitTextToSize(l.text, 29) as string[]; a.forEach((t, k) => T(t, 33, y + k * 4.6, 9.5, true)); w.forEach((t, k) => T(t, 72, y + k * 4.6));
      if (priced) { if (l.need) { w.push(""); T(`Bedarf ${l.need}`, 72, y + (w.length - 1) * 4.6, 8.5); } q.forEach((t, k) => T(t, 148, y + k * 4.6, 10, true, "right")); if (l.article.cent) { T(euro(l.article.cent), 168, y, 10, false, "right"); T(euro(l.article.cent * l.n), 188, y, 10, true, "right"); } else T(ASK, 188, y, 10, false, "right"); }
      else { T(l.need, 155, y, 10, false, "right"); T(l.text, 188, y, 10, true, "right"); }
      y += (Math.max(a.length, w.length, priced ? q.length : 1) - 1) * 4.6; d.setDrawColor(213, 219, 225); d.line(20, y + 3, 190, y + 3);
    });
    if (priced) {
      const t = total(o), gap = missing({ ...t, open: 0 }); y += 11; if (y > 250) { d.addPage(); y = 24; }
      for (const [k, v, b] of [[sumLabel(t), t.net, true], [`${VAT} % MwSt.`, t.vat, false], [gap ? "Zwischensumme mit MwSt." : "Summe mit MwSt.", t.gross, false]] as const) { T(k, 148, y, 10, b, "right"); T(euro(v), 188, y, 10, b, "right"); y += 5.5; }
      T(`${gap ? `${gap[0].toUpperCase()}${gap.slice(1)}. ` : ""}Preise${asOf ? ` vom ${asOf},` : ""} ohne Lieferkosten. Verbindlich ist die Bestätigung.`, 188, y, 8.5, false, "right"); y -= 4;
    }
    y += 14; if (y > 240) { d.addPage(); y = 24; }
    for (const [k, v] of [["Lieferung an", to.i.value], ["Wunschtermin", when.i.value ? new Date(`${when.i.value}T12:00`).toLocaleDateString("de-DE") : ""], ["Kommission", ref.i.value]]) if (v) { T(`${k}:`, 20, y, 10, true); T(v, 48, y); y += 6; }
    T("Es gelten unsere vereinbarten Konditionen.", 20, y + 4); if (s.note) T(s.note, 20, y + 9.5);
    d.setProperties({ title: `Bestellung ${no}`, creator: s.name });
    const file = new File([d.output("arraybuffer")], `Bestellung-${no}.pdf`, { type: "application/pdf" }), subject = `Bestellung ${no}, Kundennummer ${client.customerNo}`, text = `Guten Tag,\n\nanbei unsere Bestellung ${no} als PDF.\n${s.note}\n\n${c.name || client.name}`;
    (window as unknown as { __order?: unknown }).__order = { file, subject, text };
    if (preview) { await showMail(file, send ? { subject, text } : null); return; }
    if (send && touch && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: subject, text }); } catch { /* abgebrochen */ } return; }
    const url = URL.createObjectURL(file); setTimeout(() => URL.revokeObjectURL(url), 120_000);
    if (!send) { window.open(url, "_blank"); return; }
    h("a", { href: url, download: file.name }).click();
    if (!s.email) { env.toast(`${short} hat noch keine E-Mail für Bestellungen hinterlegt. Das PDF ist gespeichert, bitte schick es selbst.`); return; }
    location.href = `mailto:${s.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    env.toast("Das PDF ist gespeichert und deine E-Mail an " + short + " ist vorbereitet. Bitte das PDF noch anhängen.");
  }

  /** Vorschau aus dem Lieferanten-Konto: zeigt PDF und E-Mail, statt etwas zu verschicken */
  async function showMail(file: File, mail: { subject: string; text: string } | null): Promise<void> {
    const paper = h("canvas", { role: "img", "aria-label": "Bestellung als PDF" }), box = h("dialog", { class: "px-dlg", id: "px-mail", "aria-label": "Bestellung ansehen" }), shut = () => { box.close(); box.remove(); };
    box.append(h("div", { class: "px-head", "data-drag-handle": "" }, brandImg(), h("h2", { text: mail ? `Nachricht an ${short}` : "Bestellung als PDF" }), btn("×", shut)),
      h("div", { class: "px-body" }, ...(mail ? [h("p", { class: "px-sample", text: "Vorschau: Es wird nichts verschickt." }), h("p", {}, h("b", { text: "An: " }), s.email), h("p", {}, h("b", { text: "Betreff: " }), mail.subject), h("p", { class: "px-text", text: mail.text }), h("p", {}, h("b", { text: "Anhang: " }), file.name)] : []), paper));
    document.body.append(box); box.showModal();
    const lib = await import("pdfjs-dist"); lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const page = await (await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise).getPage(1), v = page.getViewport({ scale: 2 }); paper.width = v.width; paper.height = v.height;
    await page.render({ canvas: paper, viewport: v }).promise;
  }

  // ---- Begrüßung und Rechtliches ----
  const hello = h("dialog", { class: "px-dlg px-hello", id: "px-hello", "aria-label": "Willkommen" }, brandImg(), h("h2", { text: `Hallo ${client.name}` }), h("p", { text: `Zeichne deine Leitungen in den Plan. ${short} sammelt dabei gleich mit, was du bestellen musst.` }), btn("Los geht’s", () => hello.close(), "go", "px-go"));
  document.body.append(hello);
  try { if (!sessionStorage.getItem("px.hello")) { sessionStorage.setItem("px.hello", "1"); setTimeout(() => hello.showModal(), 500); } } catch { /* egal */ }
  const law = h("dialog", { class: "px-dlg px-hello", "aria-label": "Impressum" }, h("h2", { text: "Impressum und Datenschutz" }), h("p", { text: `Hier stehen später die Angaben von ${s.name}.` }), btn("Schließen", () => law.close(), "go"));
  document.body.append(law);
  document.addEventListener("click", (e) => { if ((e.target as Element).closest?.('a[href="#px-recht"]')) { e.preventDefault(); law.showModal(); } });
  // nur in der Vorschau aus dem Lieferanten-Konto heraus
  const offer = sessionStorage.getItem("px.zurueck") === "angebot";
  if (preview) document.body.append(btn(offer ? (touch ? "Zum Angebot" : "Zurück zum Angebot") : touch ? "Zum Konto" : "Zurück zum Lieferanten-Konto", () => { const key = accountKey(); sessionStorage.clear(); setAccountKey(key); location.href = offer ? "./lieferanten-angebot.html" : "./lieferant.html"; }, "", "px-back"));
}
