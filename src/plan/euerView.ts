/**
 * Dialog „Einnahmenüberschussrechnung“ (über einen kleinen Knopf bei der Rechnung erreichbar).
 * Erfassung von Einnahmen und Ausgaben, Übernahme der eigenen Rechnungen, PDF-Belege im Browser lesen,
 * Prüfliste, Ergebnis und PDF. Alles bleibt auf diesem Gerät, außer man verbindet die Betriebs-App.
 */
import { loadPdf } from "../pdf";
import { headRow, labelCells } from "./cardTable";
import { parseMoney } from "./salesView";
import { euro, loadCompany, loadDocs, type Company } from "./sales";
import {
  EXPENSE_CATS, INCOME_CATS, checkEuer, compute, entriesFromInvoices, entryFromPdf, entryGross, euerPdf, guessFromText, loadEuer, newEntry, parseEuer, pdfText, saveEuer, serializeEuer,
  type EntryKind, type EuerData, type EuerEntry, type EuerVat,
} from "./euer";
import { EUER_HELP, EUER_TIPS } from "./euerHelp";
import { setupSaveReminder } from "../saveReminder";
import { showMissing } from "../missing";
import { appSync } from "./appSync";
import { appBar } from "./appBar";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

interface Env {
  toast: (t: string, kind?: "info" | "error") => void;
  today: () => string;
  /** zurück zu „Angebot / Rechnung“, Reiter Firmendaten */
  openCompany: () => void;
}

export function setupEuerDialog(env: Env): { open: () => void; dialog: HTMLDialogElement } {
  let company: Company = loadCompany();
  let data: EuerData = loadEuer(Number(env.today().slice(0, 4)));
  let previewUrl = "";
  const app = appSync(), bar = appBar("eu-app", app);
  /** Eigene Einträge und die bezahlten Rechnungen der Betriebs-App */
  const whole = (): EuerData => ({ ...data, entries: [...data.entries, ...app.appEntries()] });

  const dlg = h("dialog", { id: "pl-euer", class: "sheet-dialog pl-sales-dialog pl-euer-dialog", "aria-label": "Einnahmenüberschussrechnung" });
  document.body.append(dlg);
  const year = h("input", { id: "eu-year", type: "number", min: "2000", max: "2099", step: "1", "aria-label": "Wirtschaftsjahr" }) as HTMLInputElement;
  const addIn = h("button", { type: "button", id: "eu-add-in", text: "+ Einnahme" });
  const addOut = h("button", { type: "button", id: "eu-add-out", text: "+ Ausgabe" });
  const fromInv = h("button", { type: "button", id: "eu-from-invoices", text: "Meine Rechnungen übernehmen", title: "Rechnungen aus „Angebot / Rechnung“ als Einnahmen übernehmen" });
  const pdfIn = h("input", { type: "file", id: "eu-pdf-in", accept: "application/pdf,.pdf", multiple: "", hidden: "" }) as HTMLInputElement;
  const pdfOut = h("input", { type: "file", id: "eu-pdf-out", accept: "application/pdf,.pdf", multiple: "", hidden: "" }) as HTMLInputElement;
  const btnPdfIn = h("button", { type: "button", id: "eu-read-in", text: "Ausgangsrechnungen lesen (PDF)" });
  const btnPdfOut = h("button", { type: "button", id: "eu-read-out", text: "Eingangsrechnungen lesen (PDF)" });
  const btnPdf = h("button", { type: "button", id: "eu-pdf", class: "primary", text: "PDF speichern" });
  const close = h("button", { type: "button", id: "eu-close", text: "Schließen" });
  const fileSave = h("button", { type: "button", id: "eu-file-save", text: "Als Datei speichern", title: "Alle Einträge als Datei speichern – später über „Datei öffnen“ weiterarbeiten" });
  const fileOpen = h("button", { type: "button", id: "eu-file-open", text: "Datei öffnen" });
  const fileIn = h("input", { type: "file", id: "eu-file", accept: ".json,application/json", hidden: "" }) as HTMLInputElement;
  const K_EXPLAIN = "bkbcadx-euer-erklaerung";
  let explainOpen = localStorage.getItem(K_EXPLAIN) !== "zu";
  const btnExplain = h("button", { type: "button", id: "eu-explain-toggle", class: "eu-explain-btn" });
  btnExplain.addEventListener("click", () => {
    explainOpen = !explainOpen;
    try { localStorage.setItem(K_EXPLAIN, explainOpen ? "auf" : "zu"); } catch { /* privates Fenster */ }
    render();
    if (explainOpen) left.scrollTop = 0;
  });
  const left = h("div", { class: "sl-left", id: "eu-left" });
  const sum = h("div", { class: "sl-sum eu-sum", id: "eu-sum" });
  const checks = h("div", { class: "sl-checks", id: "eu-checks" });
  const frame = h("iframe", { id: "eu-preview", class: "sl-preview", title: "Vorschau" });
  dlg.append(
    h("div", { class: "sheet-head" }, h("h2", { text: "Einnahmenüberschussrechnung" }), h("label", { class: "eu-year" }, "Jahr ", year), btnExplain, addIn, addOut, fromInv, btnPdfIn, btnPdfOut, pdfIn, pdfOut, fileSave, fileOpen, fileIn, btnPdf, close),
    bar.el,
    h("div", { class: "sl-body" }, left, h("div", { class: "sl-right" }, sum, checks, frame)),
  );
  close.addEventListener("click", () => dlg.close());

  const fileName = () => `euer-${data.year}-${env.today()}.json`;
  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([serializeEuer(data)], { type: "application/json" }));
    const a = h("a", { href: url, download: fileName() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    reminder.saved();
    env.toast(`EÜR als „${fileName()}“ gespeichert (Download-Ordner).`);
  };
  const reminder = setupSaveReminder(saveFile, "„EÜR“ → „Datei öffnen“", { name: "euer", what: "EÜR" });
  fileSave.addEventListener("click", saveFile);
  fileOpen.addEventListener("click", () => fileIn.click());
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files?.[0];
    fileIn.value = "";
    if (!f) return;
    try {
      data = parseEuer(await f.text(), data);
      persist();
      reminder.saved();
      render();
      env.toast(`EÜR aus „${f.name}“ geladen.`);
    } catch (e) { env.toast((e as Error).message, "error"); }
  });
  const persist = () => { const e = saveEuer(data); if (e) env.toast(e, "error"); reminder.changed(); app.changed(); };
  const small = () => company.smallBusiness;
  year.addEventListener("change", () => {
    const y = Number(year.value);
    if (!Number.isInteger(y) || y < 2000 || y > 2099) { year.value = String(data.year); return; }
    data.year = y; persist(); render();
  });
  const add = (kind: EntryKind) => { data.entries.push(newEntry(kind, small())); persist(); render(); left.querySelector<HTMLElement>(`#eu-row-${data.entries.length - 1} input`)?.focus(); };
  addIn.addEventListener("click", () => add("einnahme"));
  addOut.addEventListener("click", () => add("ausgabe"));
  fromInv.addEventListener("click", () => {
    const got = entriesFromInvoices(loadDocs(), company, data);
    if (!got.length) { env.toast("Keine neuen vollständigen Rechnungen gefunden."); return; }
    data.entries.push(...got); persist(); render();
    env.toast(`${got.length} Rechnung(en) übernommen. Bitte bei jeder das Zahlungsdatum (Geldeingang) eintragen.`);
  });
  btnPdfIn.addEventListener("click", () => pdfIn.click());
  btnPdfOut.addEventListener("click", () => pdfOut.click());
  const readPdfs = async (input: HTMLInputElement, kind: EntryKind) => {
    const files = [...(input.files ?? [])];
    input.value = "";
    let ok = 0;
    const none: string[] = [];
    for (const f of files) {
      try {
        // nur im Arbeitsspeicher dieses Browsers lesen; die Datei wird nicht gespeichert und nirgends hingeschickt
        const g = guessFromText(await pdfText(await f.arrayBuffer()));
        if (!g.found) { none.push(f.name); continue; }
        data.entries.push(entryFromPdf(kind, g, f.name, small()));
        ok++;
      } catch { none.push(f.name); }
    }
    persist(); render();
    if (ok) env.toast(`${ok} Beleg(e) gelesen. Die Werte sind gelb markiert: bitte prüfen, ergänzen und bestätigen.`);
    if (none.length) env.toast(`Kein lesbarer Text in: ${none.join(", ")} (eingescannt?). Bitte von Hand eintragen.`, "error");
  };
  pdfIn.addEventListener("change", () => void readPdfs(pdfIn, "einnahme"));
  pdfOut.addEventListener("change", () => void readPdfs(pdfOut, "ausgabe"));
  btnPdf.addEventListener("click", async () => {
    try {
      await loadPdf();
      const r = euerPdf(whole(), company, env.today(), true);
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }));
      const a = h("a", { href: url, download: r.filename });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      env.toast(`${r.filename} gespeichert.`);
    } catch (e) { env.toast((e as Error).message, "error"); }
  });

  /* ---------- Tabelle ---------- */
  const cats = (kind: EntryKind) => Object.entries(kind === "einnahme" ? INCOME_CATS : EXPENSE_CATS);
  function row(e: EuerEntry, i: number): HTMLElement {
    const set = (fn: (x: EuerEntry) => void, rerender = false) => { fn(e); persist(); if (rerender) render(); else refreshSide(); };
    const id = (k: string) => `eu-${k}-${i}`;
    const inp = (k: string, value: string, apply: (v: string) => void, attrs: Attrs = {}) => {
      const el = h("input", { id: id(k), type: "text", autocomplete: "off", ...attrs }) as HTMLInputElement;
      el.value = value;
      el.addEventListener("change", () => apply(el.value));
      return el;
    };
    const paid = inp("paid", e.paid, (v) => set((x) => { x.paid = v; }, true), { type: "date", "aria-label": "Zahlungsdatum" });
    const paidCell = h("td", {}, paid);
    if (e.docDate) paidCell.append(h("small", { class: "help eu-docdate", text: `Rechnung vom ${e.docDate.split("-").reverse().join(".")}` }));
    if (!e.paid && e.docDate) {
      const b = h("button", { type: "button", class: "sl-mini", id: id("paid-doc"), text: "= Belegdatum", title: `Zahlungsdatum = Belegdatum ${e.docDate.split("-").reverse().join(".")} (nur wenn am selben Tag bezahlt)` });
      b.addEventListener("click", () => set((x) => { x.paid = x.docDate; }, true));
      paidCell.append(b);
    }
    const number = inp("nr", e.number, (v) => set((x) => { x.number = v.trim(); }), { placeholder: "Beleg-Nr.", "aria-label": "Belegnummer" });
    const party = inp("party", e.party, (v) => set((x) => { x.party = v; }), { placeholder: e.kind === "einnahme" ? "Kunde" : "Lieferant", "aria-label": "Kunde oder Lieferant" });
    const text = inp("text", e.text, (v) => set((x) => { x.text = v; }), { placeholder: "Beschreibung", "aria-label": "Beschreibung" });
    const net = inp("net", e.net === null ? "" : e.net.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), (v) => {
      const m = parseMoney(v);
      if (m === undefined) { net.setCustomValidity("Betrag eingeben, z. B. 120,50"); net.reportValidity(); return; }
      net.setCustomValidity("");
      set((x) => { x.net = m; x.vatAmount = null; }, true);
    }, { inputmode: "decimal", class: "num", placeholder: "fehlt", "aria-label": small() ? "Betrag" : "Netto" });
    const vat = h("select", { id: id("vat"), "aria-label": "Umsatzsteuersatz" }) as HTMLSelectElement;
    for (const v of [19, 7, 0]) vat.append(new Option(`${v} %`, String(v)));
    vat.value = String(small() ? 0 : e.vat);
    vat.disabled = small();
    vat.addEventListener("change", () => set((x) => { x.vat = Number(vat.value) as EuerVat; x.vatAmount = null; }, true));
    const cat = h("select", { id: id("cat"), "aria-label": "Kategorie" }) as HTMLSelectElement;
    for (const [k, l] of cats(e.kind)) cat.append(new Option(l, k));
    cat.value = e.category;
    cat.addEventListener("change", () => set((x) => { x.category = cat.value; }, true));
    const g = entryGross(e, small());
    const acts = h("td", { class: "sl-acts" });
    if (e.check) {
      const ok = h("button", { type: "button", class: "sl-mini primary", id: id("ok"), text: "Geprüft", title: "Werte mit dem Beleg verglichen – bestätigen" });
      ok.addEventListener("click", () => set((x) => { x.check = false; }, true));
      acts.append(ok);
    }
    const del = h("button", { type: "button", class: "sl-mini", id: id("del"), text: "×", title: "Eintrag löschen", "aria-label": "Eintrag löschen" });
    del.addEventListener("click", () => { app.forget(e.id); data.entries = data.entries.filter((x) => x.id !== e.id); persist(); render(); });
    acts.append(del);
    const src = e.source === "pdf" ? `aus PDF: ${e.file ?? ""}` : e.source === "rechnung" ? "aus eigener Rechnung" : "";
    return h("tr", { id: `eu-row-${i}`, class: `eu-${e.kind}` + (e.check ? " eu-check" : "") },
      h("td", { class: "eu-kind", text: e.kind === "einnahme" ? "＋" : "−", title: e.kind === "einnahme" ? "Einnahme" : "Ausgabe" }),
      paidCell, h("td", {}, number), h("td", {}, party, text, ...(src ? [h("small", { class: "help", text: src })] : [])), h("td", {}, net), h("td", {}, vat), h("td", {}, cat),
      h("td", { class: "num" + (g === null ? " sl-open" : ""), text: g === null ? "fehlt" : euro(g) }), acts);
  }

  /** Rechnung aus der Betriebs-App: nur zum Lesen, geändert wird sie dort */
  const appRow = (e: EuerEntry, i: number): HTMLElement => h("tr", { id: `eu-row-${i}`, class: `eu-${e.kind} eu-from-app` },
    h("td", { class: "eu-kind", text: "＋", title: "Einnahme" }), h("td", { text: e.paid.split("-").reverse().join(".") }), h("td", { text: e.number }),
    h("td", {}, `${e.party} · ${e.text}`, h("small", { class: "help", text: "aus der Betriebs-App" })), h("td", { class: "num", text: euro(e.net ?? 0) }), h("td", { text: `${small() ? 0 : e.vat} %` }),
    h("td", { text: (INCOME_CATS as Record<string, string>)[e.category] ?? e.category }), h("td", { class: "num", text: euro(entryGross(e, small()) ?? 0) }), h("td", { class: "sl-acts" }));

  function render(): void {
    year.value = String(data.year);
    const activity = h("input", { id: "eu-activity", type: "text", autocomplete: "off", placeholder: "z. B. Klima- und Kältetechnik, Montage" }) as HTMLInputElement;
    activity.value = data.activity;
    activity.addEventListener("input", () => { data.activity = activity.value; persist(); refreshSide(); });
    const who = [company.name || company.owner, [company.street, `${company.zip} ${company.city}`.trim()].filter(Boolean).join(", "), company.taxNo ? `Steuernr. ${company.taxNo}` : ""].filter(Boolean).join(" · ");
    const toCompany = h("button", { type: "button", class: "sl-mini", id: "eu-company", text: "Firmendaten bearbeiten" });
    toCompany.addEventListener("click", () => { dlg.close(); env.openCompany(); });
    const head = h("div", { class: "eu-headinfo" },
      h("p", { class: "help", text: `Gewinnermittlung nach § 4 Abs. 3 EStG. Es zählt das Zahlungsdatum (Geld eingegangen bzw. bezahlt). ${company.smallBusiness ? "Kleinunternehmer (§ 19 UStG): Beträge ohne Umsatzsteuer, Ausgaben mit dem bezahlten Betrag." : "Beträge netto, die Umsatzsteuer rechnet die Übersicht dazu."}` }),
      h("div", { class: "eu-who" }, h("span", { text: who || "Firmendaten fehlen noch" }), toCompany),
      h("label", { class: "field sl-field" }, h("span", { text: "Art des Betriebs / Tätigkeit" }), activity),
    );
    const shown = whole().entries.map((e, i) => ({ e, i })).filter(({ e }) => !e.paid || e.paid.startsWith(`${data.year}-`))
      .sort((a, b) => (a.e.paid || "9999").localeCompare(b.e.paid || "9999"));
    const table = h("table", { class: "sl-pos eu-table" },
      h("thead", {}, h("tr", {}, ...["", "Zahlungsdatum", "Beleg", "Kunde/Lieferant · Text", small() ? "Betrag" : "Netto", "USt", "Kategorie", "Brutto", ""].map((t) => h("th", { text: t })))));
    const tb = h("tbody");
    for (const { e, i } of shown) tb.append(e.source === "app" ? appRow(e, i) : row(e, i));
    table.append(tb);
    labelCells(table);
    const other = whole().entries.length - shown.length;
    btnExplain.textContent = explainOpen ? "Erklärung ausblenden" : "So funktioniert's";
    btnExplain.setAttribute("aria-expanded", String(explainOpen));
    left.replaceChildren(...(explainOpen ? [explain()] : []), head, h("div", { class: "sl-pos-wrap" }, table),
      ...(shown.length ? [] : [h("p", { class: "help", text: "Noch keine Einträge. Mit „+ Einnahme“ / „+ Ausgabe“ von Hand, mit „Meine Rechnungen übernehmen“ aus deinen Rechnungen oder mit „… lesen (PDF)“ aus Belegen." })]),
      ...(other ? [h("p", { class: "help", text: `${other} Eintrag/Einträge aus anderen Jahren ausgeblendet (Jahr oben umstellen).` })] : []),
      h("p", { class: "help eu-privacy", text: "Datenschutz: PDF-Belege werden nur hier im Browser gelesen. Die Dateien werden weder hochgeladen noch gespeichert, übernommen werden nur die erkannten Zahlen. Bewahre die Original-Belege selbst auf (10 Jahre bzw. 8 Jahre für Buchungsbelege)." }));
    refreshSide();
  }

  /** Erklärung oben auf der Seite: vier Karten mit kleinen Animationen, darunter Merkpunkte */
  function explain(): HTMLElement {
    const cards = EUER_HELP.map((c, i) => {
      const fig = h("div", { class: "eu-ex-anim" });
      fig.innerHTML = c.svg();
      return h("article", { class: "eu-ex-card", id: `eu-ex-${c.id}` }, fig,
        h("h3", {}, h("span", { class: "eu-ex-num", text: String(i + 1) }), c.title), h("p", { text: c.text }));
    });
    return h("section", { id: "eu-explain", class: "eu-explain", "aria-label": "So funktioniert die EÜR" },
      h("h2", { text: "So funktioniert die EÜR" }),
      h("div", { class: "eu-ex-grid" }, ...cards),
      h("details", { class: "eu-ex-tips" }, h("summary", { text: "Gut zu wissen" }), h("ul", {}, ...EUER_TIPS.map((t) => h("li", { text: t })))),
      h("p", { class: "help", text: "Eine Hilfe für deine Unterlagen, keine Steuerberatung. Bei Unsicherheiten frag deine Steuerberatung." }));
  }

  let pvTimer = 0;
  function refreshSide(): void {
    const r = compute(whole(), small());
    sum.replaceChildren(
      h("div", {}, h("span", { text: "Betriebseinnahmen" }), h("strong", { id: "eu-in", text: euro(r.incomeSum) })),
      h("div", {}, h("span", { text: "Betriebsausgaben" }), h("strong", { id: "eu-out", text: euro(r.expenseSum) })),
      h("div", { class: "sl-gross " + (r.profit >= 0 ? "eu-win" : "eu-loss") }, h("span", { text: r.profit >= 0 ? "Gewinn" : "Verlust" }), h("strong", { id: "eu-profit", text: euro(Math.abs(r.profit)) })),
    );
    const cs = checkEuer(whole(), company);
    const miss = cs.filter((c) => c.level === "fehlt");
    checks.replaceChildren(
      h("h3", { class: "sub-h", text: miss.length === 1 ? "Es fehlt 1 Angabe" : miss.length ? `Es fehlen ${miss.length} Angaben` : "Angaben vollständig" }),
      ...(cs.length ? [h("ul", {}, ...cs.map((c) => h("li", { class: c.level === "fehlt" ? "sl-miss" : "sl-hint", text: c.text })))] : []),
      h("p", { class: "help", text: "Beim Finanzamt wird die amtliche Anlage EÜR elektronisch über ELSTER übermittelt. Diese Übersicht ist die Grundlage dafür und deine Beleg-Aufstellung – keine Steuerberatung." }),
    );
    btnPdf.toggleAttribute("disabled", miss.length > 0);
    btnPdf.title = miss.length ? "Erst die fehlenden Angaben eintragen" : "EÜR als PDF speichern";
    clearTimeout(pvTimer);
    pvTimer = window.setTimeout(async () => {
      if (!dlg.open) return;
      try {
        await loadPdf();
        if (!dlg.open) return;
        const p = euerPdf(whole(), company, env.today(), false);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(new Blob([p.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }));
        frame.src = previewUrl + "#toolbar=0&view=FitH";
      } catch { /* Vorschau nicht möglich */ }
    }, 400);
  }

  // Angaben, die laut `checkEuer` das PDF sperren
  showMissing(dlg, () => {
    const ids: string[] = [], c = company;
    if (!(c.name.trim() || c.owner.trim()) || !c.street.trim() || !c.zip.trim() || !c.city.trim() || !c.taxNo.trim()) ids.push("eu-company");
    if (!data.activity.trim()) ids.push("eu-activity");
    data.entries.forEach((e, i) => {
      if (e.check) ids.push(`eu-ok-${i}`); if (!e.paid) ids.push(`eu-paid-${i}`); if (e.net === null) ids.push(`eu-net-${i}`);
      if (!e.number.trim()) ids.push(`eu-nr-${i}`); if (!e.text.trim() && !e.party.trim()) ids.push(`eu-party-${i}`, `eu-text-${i}`);
    });
    return ids.map((id) => document.getElementById(id));
  });

  app.onChange((loaded) => {
    if (app.state() === "gespeichert") reminder.saved();
    if (!dlg.open || (!loaded && app.state() !== "gespeichert")) return;
    if (loaded) { company = loadCompany(); data = loadEuer(data.year); render(); } else if (!left.contains(document.activeElement)) render();
  });

  return {
    dialog: dlg,
    open(): void {
      if (app.state() !== "laeuft") void app.sync();
      company = loadCompany();
      data = loadEuer(data.year);
      render();
      headRow(dlg.querySelector<HTMLElement>(".sheet-head")!);
      if (!dlg.open) dlg.showModal();
    },
  };
}
