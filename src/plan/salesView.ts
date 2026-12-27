/**
 * Dialog „Angebot / Rechnung“: Firmendaten mit Logo, Kunde, Positionen (aus der Stückliste oder von Hand),
 * Prüfung der Pflichtangaben, Vorschau und PDF. Alles bleibt auf diesem Gerät, außer man verbindet die Betriebs-App.
 */
import { loadPdf } from "../pdf";
import { headRow, labelCells } from "./cardTable";
import type { PlanEditor } from "./editor";
import { parseQty } from "./bomView";
import {
  DOC_LABEL, KIND_LABEL, checkDoc, dateDe, emptyCustomer, euro, lineNet, loadCompany, loadDocs, newDoc, newPos, num, offerToInvoice,
  mergeDocs, parseSales, positionsFromBom, prepareLogo, salesPdf, saveCompany, saveDocs, serializeSales, totals, type Company, type DocPos, type DocType, type SalesDoc, type VatRate,
} from "./sales";
import { setupEuerDialog } from "./euerView";
import { setupSaveReminder } from "../saveReminder";
import { showMissing } from "../missing";
import { appSync, type AppCustomer } from "./appSync";
import { onRights, rights } from "./appRights";
import { appBar } from "./appBar";
import { findOwn, kindOf, loadOwn, UNIT } from "./ownPrices";
import { setupOwnPrices } from "./ownPricesView";
import { sortOf, type KitLine } from "./kits";
import { setupKits } from "./kitsView";
import { askApp } from "./appSync";
import { invoicePaid, loadEuer, saveEuer, setInvoicePaid } from "./euer";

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

/** Geldbetrag mit Komma oder Punkt; leer = null; ungültig = undefined */
export function parseMoney(t: string): number | null | undefined {
  const s = t.trim().replace(/\s|€/g, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

interface Env {
  editor: PlanEditor;
  toast: (t: string, kind?: "info" | "error") => void;
  today: () => string;
  /** Kunde der Betriebs-App, dem der offene Plan zugeordnet ist; leer = keiner */
  planCustomer?: () => string;
}

export function setupSalesDialog(env: Env): { open: (id?: string) => void; openEuer: () => void; dialog: HTMLDialogElement } {
  let company: Company = loadCompany();
  let docs: SalesDoc[] = loadDocs();
  let cur: SalesDoc | null = null;
  let tab: "firma" | "dokument" | "positionen" = "dokument";
  let previewUrl = "";
  const app = appSync(), bar = appBar("sl-app", app);
  /** Papier, das nach dem Abgleich gezeigt werden soll (?papier=…) */
  let wanted = "";

  const dlg = h("dialog", { id: "pl-sales", class: "sheet-dialog pl-sales-dialog", "aria-label": "Angebot und Rechnung" });
  document.body.append(dlg);
  const docSel = h("select", { id: "sl-doc", "aria-label": "Gespeichertes Dokument" });
  const btnNewOffer = h("button", { type: "button", id: "sl-new-angebot", text: "+ Angebot" });
  const btnNewInv = h("button", { type: "button", id: "sl-new-rechnung", text: "+ Rechnung", title: "Neue Rechnung – übernimmt automatisch alle Daten aus dem Angebot" });
  const btnToInv = h("button", { type: "button", id: "sl-to-invoice", text: "Angebot → Rechnung" });
  // bewusst unauffällig: Einnahmenüberschussrechnung, nur bei einer Rechnung sichtbar
  const btnEuer = h("button", { type: "button", id: "sl-euer", class: "sl-euer-link", text: "EÜR", title: "Einnahmenüberschussrechnung" });
  const btnDel = h("button", { type: "button", id: "sl-delete", text: "Dokument löschen" });
  const btnPdf = h("button", { type: "button", id: "sl-pdf", class: "primary", text: "PDF speichern" });
  const close = h("button", { type: "button", id: "sl-close", text: "Schließen" });
  const fileSave = h("button", { type: "button", id: "sl-file-save", text: "Als Datei speichern", title: "Firmendaten, alle Angebote und Rechnungen als Datei speichern – später über „Datei öffnen“ weiterarbeiten" });
  const fileOpen = h("button", { type: "button", id: "sl-file-open", text: "Datei öffnen", title: "Gespeicherte Datei mit Angeboten und Rechnungen laden" });
  const fileIn = h("input", { type: "file", id: "sl-file", accept: ".json,application/json", hidden: "" }) as HTMLInputElement;
  const tabs = h("div", { class: "sl-tabs", role: "tablist" });
  const form = h("div", { class: "sl-form", id: "sl-form" });
  const checks = h("div", { class: "sl-checks", id: "sl-checks" });
  const sum = h("div", { class: "sl-sum", id: "sl-sum" });
  const frame = h("iframe", { id: "sl-preview", class: "sl-preview", title: "Vorschau" });
  dlg.append(
    h("div", { class: "sheet-head" }, h("h2", { text: "Angebot / Rechnung" }), docSel, btnNewOffer, btnNewInv, btnEuer, fileSave, fileOpen, fileIn, btnToInv, btnDel, btnPdf, close),
    bar.el,
    h("div", { class: "sl-body" }, h("div", { class: "sl-left" }, tabs, form), h("div", { class: "sl-right" }, sum, checks, frame)),
  );
  close.addEventListener("click", () => dlg.close());
  const euer = setupEuerDialog({ toast: env.toast, today: env.today, openCompany: () => { tab = "firma"; api.open(); } });
  btnEuer.addEventListener("click", () => { dlg.close(); euer.open(); });

  const own = setupOwnPrices({
    money: parseMoney, toast: env.toast,
    add: (x) => upd((d) => { d.positions.push({ ...newPos(company.defaultVat), qty: 1, unit: x.einheit, title: x.text, price: x.einzel, kind: kindOf(x) }); }, true),
    changed: () => { app.changed(); if (dlg.open) render(); },
  });

  const kits = setupKits({
    money: parseMoney, toast: env.toast, doc: () => cur?.id ?? "", redraw: () => { if (dlg.open) render(); }, changed: () => { app.changed(); if (dlg.open) render(); },
    // Maß und Ausführung stehen in der Beschreibung, ein Bausatz kennt nur eine Zeile Text
    lines: () => { const fixed = loadOwn(); return (cur?.positions ?? []).filter((p) => p.line === "item" && p.title.trim()).map((p): KitLine => ({ text: findOwn(fixed, p.title, p.unit)?.text ?? [p.title.trim(), p.detail.trim()].filter(Boolean).join(", ").slice(0, 200), einheit: p.unit || UNIT.artikel, menge: p.qty ?? 1, einzel: p.price })); },
    insert: (id, lines) => {
      if (cur?.id !== id) return []; // inzwischen ein anderes Papier offen
      const add = lines.map((z) => ({ ...newPos(company.defaultVat), qty: z.menge, unit: z.einheit, title: z.text, price: z.einzel, kind: kindOf({ text: z.text, sorte: sortOf(z.einheit) }) }));
      upd((d) => { d.positions.push(...add); }); return add.map((p) => p.id);
    },
    remove: (ids) => upd((d) => { d.positions = d.positions.filter((p) => !ids.includes(p.id)); }, true),
    prices: () => (app.connected() ? askApp : null),
  });

  const salesFileName = () => `angebote-rechnungen-${env.today()}.json`;
  const saveSalesFile = () => {
    const url = URL.createObjectURL(new Blob([serializeSales(company, docs)], { type: "application/json" }));
    const a = h("a", { href: url, download: salesFileName() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    reminder.saved();
    env.toast(`Angebote und Rechnungen als „${salesFileName()}“ gespeichert (Download-Ordner).`);
  };
  const reminder = setupSaveReminder(saveSalesFile, "„Angebot / Rechnung“ → „Datei öffnen“", { name: "angebote", what: "Angebote und Rechnungen" });
  fileSave.addEventListener("click", saveSalesFile);
  fileOpen.addEventListener("click", () => fileIn.click());
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files?.[0];
    fileIn.value = "";
    if (!f) return;
    try {
      const r = parseSales(await f.text());
      docs = mergeDocs(docs, r.docs);
      if (r.company.name || r.company.owner) company = r.company;
      persistDocs(); persistCompany();
      reminder.saved();
      cur = docs.at(-1) ?? null;
      render();
      env.toast(`${r.docs.length} Dokument(e) aus „${f.name}“ geladen.`);
    } catch (e) { env.toast((e as Error).message, "error"); }
  });
  const persistDocs = () => { const e = saveDocs(docs); if (e) env.toast(e, "error"); reminder.changed(); app.changed(); };
  const persistCompany = () => { const e = saveCompany(company); if (e) env.toast(e, "error"); reminder.changed(); app.changed(); };
  const upd = (fn: (d: SalesDoc) => void, rerender = false) => {
    if (!cur) return;
    fn(cur);
    const i = docs.findIndex((x) => x.id === cur!.id);
    if (i >= 0) docs[i] = cur; else docs.push(cur);
    persistDocs();
    if (rerender) render(); else refreshSide();
  };
  const projectName = () => env.editor.project.meta.name || "";
  const create = (type: DocType) => {
    cur = newDoc(type, company, docs, env.today(), projectName());
    const p = app.customers().find((x) => x.id === env.planCustomer?.());
    if (p) fillCustomer(cur, p);
    if (!company.name) tab = "firma"; else tab = "dokument";
    docs.push(cur);
    persistDocs();
    render();
    void kits.always();
  };
  const fillCustomer = (d: SalesDoc, p: AppCustomer) => Object.assign(d.customer, { name: p.name, street: p.strasse, zip: p.plz, city: p.ort, appId: p.id });
  btnNewOffer.addEventListener("click", () => create("angebot"));
  /** Rechnung: übernimmt automatisch alles aus dem Angebot (gewähltes oder letztes Angebot dieses Projekts). */
  const invoiceFromOffer = (offer: SalesDoc) => {
    cur = offerToInvoice(offer, company, docs, env.today());
    docs.push(cur);
    persistDocs();
    tab = "dokument";
    env.toast(`Rechnung ${cur.number} mit allen Daten aus Angebot ${offer.number} angelegt – alles lässt sich anpassen. Bitte Leistungsdatum eintragen.`);
    render();
  };
  btnNewInv.addEventListener("click", () => {
    const offer = cur?.type === "angebot" ? cur
      : [...docs].reverse().find((d) => d.type === "angebot" && d.project === projectName()) ?? [...docs].reverse().find((d) => d.type === "angebot");
    if (offer) invoiceFromOffer(offer); else create("rechnung");
  });
  btnToInv.addEventListener("click", () => { if (cur?.type === "angebot") invoiceFromOffer(cur); });
  btnDel.addEventListener("click", () => {
    if (!cur) return;
    if (!confirmDelete.checked) { env.toast("Zum Löschen zuerst „wirklich löschen“ anhaken."); return; }
    app.forget(cur.id);
    docs = docs.filter((x) => x.id !== cur!.id);
    persistDocs();
    cur = docs.at(-1) ?? null;
    confirmDelete.checked = false;
    render();
  });
  const confirmDelete = h("input", { type: "checkbox", id: "sl-delete-ok" }) as HTMLInputElement;
  docSel.addEventListener("change", () => {
    const there = docSel.value.startsWith("app:") ? app.papers().find((x) => `app:${x.id}` === docSel.value) : undefined;
    if (there) { docSel.value = cur?.id ?? ""; window.open(there.ziel, "_blank"); return; }
    cur = docs.find((x) => x.id === docSel.value) ?? null; render(); });
  btnPdf.addEventListener("click", async () => {
    if (!cur) return;
    try {
      await loadPdf();
      if (!cur) return;
      const r = salesPdf(cur, company, docs, true);
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }));
      const a = h("a", { href: url, download: r.filename });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      env.toast(`${r.filename} gespeichert.`);
    } catch (e) { env.toast((e as Error).message, "error"); }
  });

  /* ---------- Felder ---------- */
  const field = (label: string, input: HTMLElement, hint = "") => h("label", { class: "field sl-field" }, h("span", { text: label }), input, ...(hint ? [h("small", { class: "help", text: hint })] : []));
  const text = (id: string, value: string, apply: (v: string) => void, placeholder = "", multiline = false) => {
    const el = (multiline ? h("textarea", { id, rows: "3", placeholder }) : h("input", { id, type: "text", placeholder, autocomplete: "off" })) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.addEventListener("input", () => apply(el.value));
    return el;
  };
  const check = (id: string, value: boolean, label: string, apply: (v: boolean) => void) => {
    const el = h("input", { type: "checkbox", id }) as HTMLInputElement;
    el.checked = value;
    el.addEventListener("change", () => apply(el.checked));
    return h("label", { class: "toggle sl-check" }, el, ` ${label}`);
  };

  function companyForm(): Node[] {
    const c = company;
    const set = <K extends keyof Company>(k: K) => (v: Company[K]) => { c[k] = v; persistCompany(); refreshSide(); };
    const logoIn = h("input", { type: "file", id: "sl-logo", accept: "image/png,image/jpeg,image/svg+xml,image/webp" }) as HTMLInputElement;
    const logoPrev = h("div", { class: "sl-logo-prev" });
    if (c.logo) logoPrev.append(h("img", { src: c.logo, alt: "Logo" }));
    const logoDel = h("button", { type: "button", id: "sl-logo-del", text: "Logo entfernen" });
    logoDel.hidden = !c.logo;
    logoIn.addEventListener("change", async () => {
      const f = logoIn.files?.[0];
      if (!f) return;
      try {
        const r = await prepareLogo(f);
        c.logo = r.dataUrl; c.logoFormat = r.format; c.logoAspect = r.aspect;
        persistCompany(); render();
      } catch (e) { env.toast((e as Error).message, "error"); }
    });
    logoDel.addEventListener("click", () => { c.logo = ""; c.logoFormat = ""; persistCompany(); render(); });
    const accent = h("input", { type: "color", id: "sl-accent", value: c.accent }) as HTMLInputElement;
    accent.addEventListener("input", () => set("accent")(accent.value));
    const pos = h("select", { id: "sl-logopos" }) as HTMLSelectElement;
    pos.append(new Option("rechts", "right"), new Option("links", "left")); pos.value = c.logoPos;
    pos.addEventListener("change", () => set("logoPos")(pos.value as Company["logoPos"]));
    const style = h("select", { id: "sl-style" }) as HTMLSelectElement;
    style.append(new Option("Linie oben", "linie"), new Option("Farbbalken oben", "balken")); style.value = c.style;
    style.addEventListener("change", () => set("style")(style.value as Company["style"]));
    const vat = h("select", { id: "sl-defvat" }) as HTMLSelectElement;
    for (const v of [19, 7, 0]) vat.append(new Option(`${v} %`, String(v)));
    vat.value = String(c.defaultVat);
    vat.addEventListener("change", () => set("defaultVat")(Number(vat.value) as VatRate));
    return [
      h("p", { class: "help", text: app.connected() ? "Deine Firmendaten gelten für alle Angebote und Rechnungen. Sie liegen auf diesem Gerät und in deiner Betriebs-App." : `Deine Firmendaten werden nur ${window.bkbDesktop ? "auf diesem PC" : "in diesem Browser"} gespeichert und für alle Angebote und Rechnungen verwendet. Nichts wird hochgeladen.` }),
      h("h3", { class: "sub-h", text: "Logo und Gestaltung" }),
      h("div", { class: "sl-grid" }, field("Logo (PNG, JPG, SVG)", logoIn), logoPrev, logoDel, field("Akzentfarbe", accent), field("Logo-Position", pos), field("Briefkopf", style)),
      h("h3", { class: "sub-h", text: "Firma" }),
      h("div", { class: "sl-grid" },
        field("Firmenname *", text("sl-c-name", c.name, set("name"))),
        field("Rechtsform", text("sl-c-form", c.legalForm, set("legalForm"), "z. B. Einzelunternehmen, GmbH")),
        field("Inhaber / Geschäftsführer", text("sl-c-owner", c.owner, set("owner"))),
        field("Straße und Nr. *", text("sl-c-street", c.street, set("street"))),
        field("PLZ *", text("sl-c-zip", c.zip, set("zip"))),
        field("Ort *", text("sl-c-city", c.city, set("city"))),
        field("Telefon", text("sl-c-phone", c.phone, set("phone"))),
        field("E-Mail", text("sl-c-email", c.email, set("email"))),
        field("Internet", text("sl-c-web", c.web, set("web"))),
      ),
      h("h3", { class: "sub-h", text: "Steuer und Register" }),
      h("div", { class: "sl-grid" },
        field("Steuernummer", text("sl-c-taxno", c.taxNo, set("taxNo")), "Steuernummer oder USt-IdNr. ist auf Rechnungen Pflicht"),
        field("USt-IdNr.", text("sl-c-vatid", c.vatId, set("vatId"), "DE…")),
        field("Registergericht und -nummer", text("sl-c-register", c.register, set("register"), "z. B. Amtsgericht Köln HRB 12345")),
        field("Standard-Steuersatz", vat),
        check("sl-c-small", c.smallBusiness, "Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer)", set("smallBusiness")),
      ),
      h("h3", { class: "sub-h", text: "Bank und Zahlung" }),
      h("div", { class: "sl-grid" },
        field("Bank", text("sl-c-bank", c.bankName, set("bankName"))),
        field("IBAN", text("sl-c-iban", c.iban, set("iban"))),
        field("BIC", text("sl-c-bic", c.bic, set("bic"))),
        field("Standard-Zahlungsbedingung (Rechnung)", text("sl-c-terms", c.paymentTerms, set("paymentTerms"), "z. B. Zahlbar innerhalb von 14 Tagen ohne Abzug.", true)),
      ),
    ];
  }

  function docForm(d: SalesDoc): Node[] {
    const cu = d.customer;
    const setC = <K extends keyof typeof cu>(k: K) => (v: (typeof cu)[K]) => upd((x) => { x.customer[k] = v; });
    const setD = <K extends keyof SalesDoc>(k: K) => (v: SalesDoc[K]) => upd((x) => { x[k] = v; });
    const date = h("input", { type: "date", id: "sl-date" }) as HTMLInputElement;
    date.value = d.date;
    date.addEventListener("change", () => setD("date")(date.value));
    const valid = h("input", { type: "date", id: "sl-valid" }) as HTMLInputElement;
    valid.value = d.validUntil;
    valid.addEventListener("change", () => setD("validUntil")(valid.value));
    const inv = d.type === "rechnung";
    const pick = h("select", { id: "sl-cu-app" }, new Option("Kunde wählen", ""), ...app.customers().map((p) => new Option([p.name, p.ort].filter(Boolean).join(", "), p.id, false, p.id === cu.appId)));
    pick.addEventListener("change", () => upd((x) => { const p = app.customers().find((y) => y.id === pick.value); if (p) fillCustomer(x, p); else delete x.customer.appId; }, true));
    const paid = h("input", { type: "date", id: "sl-paid", max: env.today() });
    paid.value = invoicePaid(loadEuer(new Date().getFullYear()), d.id);
    paid.addEventListener("change", () => {
      const data = loadEuer(new Date().getFullYear());
      if (!setInvoicePaid(data, d, company, paid.value)) { paid.value = ""; env.toast("In dieser Rechnung fehlen noch Preise.", "error"); return; }
      const e = saveEuer(data); if (e) env.toast(e, "error"); else env.toast(paid.value ? "Eingetragen. Die Zahlung steht jetzt auch in der EÜR." : "Die Rechnung steht wieder auf offen.");
      app.changed();
    });
    return [
      h("div", { class: "sl-grid" },
        field(`${DOC_LABEL[d.type]}snummer *`, text("sl-number", d.number, setD("number")), inv ? "fortlaufend und nur einmal vergeben" : ""),
        field("Datum *", date),
        inv ? field("Leistungsdatum / -zeitraum *", text("sl-service", d.serviceDate, setD("serviceDate"), "z. B. 14.12.2026 oder 01.12. – 12.12.2026")) : field("Gültig bis", valid),
        field("Projekt", text("sl-project", d.project, setD("project"))),
        ...(inv ? [field("Geld ist da seit", paid, "leer = noch offen")] : []),
      ),
      h("h3", { class: "sub-h", text: "Kunde" }),
      ...(app.customers().length ? [field("Aus deiner Betriebs-App", pick)] : []),
      h("div", { class: "sl-grid" },
        field("Name / Firma *", text("sl-cu-name", cu.name, setC("name"))),
        field("Ansprechpartner", text("sl-cu-contact", cu.contact, setC("contact"))),
        field(`Straße und Nr.${inv ? " *" : ""}`, text("sl-cu-street", cu.street, setC("street"))),
        field(`PLZ${inv ? " *" : ""}`, text("sl-cu-zip", cu.zip, setC("zip"))),
        field(`Ort${inv ? " *" : ""}`, text("sl-cu-city", cu.city, setC("city"))),
        field("Land", text("sl-cu-country", cu.country, setC("country"), "leer = Deutschland")),
        field("Kundennummer", text("sl-cu-no", cu.customerNo, setC("customerNo"))),
        field("USt-IdNr. des Kunden", text("sl-cu-vatid", cu.vatId, setC("vatId"))),
        check("sl-cu-private", cu.private, "Privatkunde", (v) => upd((x) => { x.customer.private = v; }, true)),
      ),
      h("h3", { class: "sub-h", text: "Texte" }),
      field("Betreff", text("sl-subject", d.subject, setD("subject"), "z. B. Montage Klimaanlage Büro EG")),
      field("Einleitung", text("sl-intro", d.intro, setD("intro"), inv ? "z. B. Für die ausgeführten Arbeiten berechnen wir Ihnen:" : "z. B. Vielen Dank für Ihre Anfrage. Wir bieten Ihnen an:", true)),
      field("Zahlungsbedingung", text("sl-terms", d.paymentTerms, setD("paymentTerms"), "z. B. Zahlbar innerhalb von 14 Tagen ohne Abzug.", true)),
      field("Schlusstext", text("sl-outro", d.outro, setD("outro"), "z. B. Mit freundlichen Grüßen", true)),
      h("h3", { class: "sub-h", text: "Steuerliche Sonderfälle" }),
      check("sl-13b", d.reverseCharge, "§ 13b UStG – Kunde ist selbst Bauleistender, schuldet die Umsatzsteuer", (v) => upd((x) => { x.reverseCharge = v; }, true)),
      check("sl-property", d.property, "Leistung an einem Grundstück/Gebäude (Hinweis Aufbewahrungspflicht für Privatkunden)", (v) => upd((x) => { x.property = v; })),
      check("sl-labor", d.showLabor, "Arbeitskosten getrennt ausweisen (§ 35a EStG, für Privatkunden)", (v) => upd((x) => { x.showLabor = v; })),
      h("p", { class: "help", text: "Die Prüfung rechts hilft bei den Pflichtangaben nach § 14 UStG. Sie ersetzt keine Steuerberatung." }),
    ];
  }

  function posForm(d: SalesDoc): Node[] {
    const out: Node[] = [];
    const fromBom = h("button", { type: "button", id: "sl-from-bom", class: "primary", text: "Positionen aus der Stückliste übernehmen" });
    fromBom.addEventListener("click", () => {
      const add = positionsFromBom(env.editor.project, company.defaultVat);
      if (!add.length) { env.toast("Die Stückliste ist leer."); return; }
      upd((x) => { x.positions.push(...add); }, true);
      env.toast(`${add.length} Positionen übernommen. Preise sind offen – bitte eintragen.`);
    });
    const addItem = h("button", { type: "button", id: "sl-add-pos", text: "+ Position" });
    addItem.addEventListener("click", () => upd((x) => { x.positions.push(newPos(company.defaultVat)); }, true));
    const addFlat = h("button", { type: "button", id: "sl-add-flat", text: "+ Montagematerial (Pauschale)", title: "Position „Montagematerial“ als Pauschale; den Betrag trägst du selbst ein" });
    addFlat.addEventListener("click", () => upd((x) => { const q = newPos(company.defaultVat); q.qty = 1; q.unit = "pauschal"; q.title = "Montagematerial (Pauschale)"; q.detail = "Befestigungs- und Kleinmaterial"; x.positions.push(q); }, true));
    const addText = h("button", { type: "button", id: "sl-add-text", text: "+ Zwischenüberschrift" });
    addText.addEventListener("click", () => upd((x) => { x.positions.push(newPos(company.defaultVat, "text")); }, true));
    out.push(h("div", { class: "edge-actions" }, fromBom, addItem, addFlat, addText));
    const saveKit = h("button", { type: "button", id: "sl-save-kit", text: "Als Bausatz speichern", title: "Alle Positionen von hier unter einem Namen merken" });
    saveKit.addEventListener("click", kits.saveFrom);
    if (d.positions.some((p) => p.line === "item")) (out.at(-1) as HTMLElement).append(saveKit);
    const favorites = [...kits.favorites(), ...own.favorites()];
    if (favorites.length) out.push(h("div", { class: "op-bar", id: "ks-favorites", role: "group", "aria-label": "Favoriten" }, h("span", { class: "op-title", text: "★ Favoriten" }), ...favorites));
    out.push(kits.bar(), own.bar());
    out.push(h("p", { class: "help", text: "Preise werden nie geschätzt: Ohne Einzelpreis bleibt die Position „offen“ und das PDF ist gesperrt. Reihenfolge mit ↑ ↓ ändern." }));
    const table = h("table", { class: "sl-pos", id: "sl-pos" });
    table.append(h("thead", {}, h("tr", {}, ...["Nr.", "Menge", "Einh.", "Bezeichnung / Beschreibung", "Einzelpreis €", "USt", "Art", "Gesamt", ""].map((t) => h("th", { text: t })))));
    const tb = h("tbody");
    let nr = 0;
    const fixed = loadOwn();
    d.positions.forEach((p, i) => {
      const setP = (fn: (q: DocPos) => void, rr = false) => upd((x) => { const q = x.positions.find((y) => y.id === p.id); if (q) fn(q); }, rr);
      const move = (dir: -1 | 1) => upd((x) => { const j = i + dir; if (j < 0 || j >= x.positions.length) return; [x.positions[i], x.positions[j]] = [x.positions[j], x.positions[i]]; }, true);
      const up = h("button", { type: "button", class: "sl-mini", title: "nach oben", "aria-label": "nach oben", text: "↑" }); up.addEventListener("click", () => move(-1));
      const dn = h("button", { type: "button", class: "sl-mini", title: "nach unten", "aria-label": "nach unten", text: "↓" }); dn.addEventListener("click", () => move(1));
      const del = h("button", { type: "button", class: "sl-mini", id: `sl-pos-del-${i}`, title: "Position entfernen", "aria-label": "Position entfernen", text: "✕" });
      del.addEventListener("click", () => upd((x) => { x.positions = x.positions.filter((y) => y.id !== p.id); }, true));
      const title = h("input", { type: "text", id: `sl-pos-title-${i}`, placeholder: p.line === "text" ? "Zwischenüberschrift" : "Bezeichnung" }) as HTMLInputElement;
      title.value = p.title;
      title.addEventListener("input", () => setP((q) => { q.title = title.value; }));
      if (p.line === "text") {
        tb.append(h("tr", { class: "sl-textrow" }, h("td"), h("td", { colspan: "7" }, title), h("td", { class: "sl-acts" }, up, dn, del)));
        return;
      }
      nr++;
      const qty = h("input", { type: "text", inputmode: "decimal", id: `sl-pos-qty-${i}`, placeholder: "offen", class: "num" }) as HTMLInputElement;
      qty.value = p.qty === null ? "" : num(p.qty, 3);
      qty.addEventListener("change", () => { const v = parseQty(qty.value); if (v === undefined) { qty.setCustomValidity("Zahl eingeben"); qty.reportValidity(); return; } qty.setCustomValidity(""); setP((q) => { q.qty = v; }, true); });
      const unit = h("input", { type: "text", id: `sl-pos-unit-${i}`, class: "sl-unit" }) as HTMLInputElement;
      unit.value = p.unit;
      unit.addEventListener("input", () => setP((q) => { q.unit = unit.value; }));
      const detail = h("textarea", { id: `sl-pos-detail-${i}`, rows: "1", placeholder: "Beschreibung (optional)" }) as HTMLTextAreaElement;
      detail.value = p.detail;
      detail.addEventListener("input", () => setP((q) => { q.detail = detail.value; }));
      const price = h("input", { type: "text", inputmode: "decimal", id: `sl-pos-price-${i}`, placeholder: "offen", class: "num" }) as HTMLInputElement;
      price.value = p.price === null ? "" : p.price.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const mine = findOwn(fixed, p.title, p.unit), extra: HTMLElement[] = [];
      if (mine && p.price === null) price.placeholder = "kein Preis";
      // Ein anderer Preis gilt nur hier, außer man macht ihn zum festen Preis. Material aus der Stückliste bleibt außen vor.
      if (p.price !== null && p.title.trim() && (mine ? mine.einzel !== p.price : p.kind !== "material" || p.unit === UNIT.pauschal)) {
        const keep = h("button", { type: "button", class: "op-keep", id: `sl-pos-keep-${i}`, text: "Als festen Preis speichern", title: mine && mine.einzel !== null ? `Dein fester Preis ist ${euro(mine.einzel)}. Hier gilt ein anderer.` : "Steht dann bei jedem neuen Angebot und jeder neuen Rechnung bereit" });
        keep.addEventListener("click", () => { const unit = mine?.einheit ?? (p.unit || UNIT.artikel); if (own.keep({ id: mine?.id, text: mine?.text ?? p.title, einheit: unit, einzel: p.price, sorte: mine?.sorte ?? (/^(std\.?|stunden?|h)$/i.test(unit) ? "stunden" : /^pausch/i.test(unit) ? "pauschal" : "artikel") })) env.toast(`„${mine?.text ?? p.title}“ ist jetzt mit ${euro(p.price!)} gespeichert.`); });
        extra.push(keep);
      }
      price.addEventListener("change", () => { const v = parseMoney(price.value); if (v === undefined) { price.setCustomValidity("Betrag eingeben, z. B. 12,50"); price.reportValidity(); return; } price.setCustomValidity(""); setP((q) => { q.price = v; }, true); });
      const vat = h("select", { id: `sl-pos-vat-${i}` }) as HTMLSelectElement;
      for (const v of [19, 7, 0]) vat.append(new Option(`${v} %`, String(v)));
      vat.value = String(p.vat);
      vat.addEventListener("change", () => setP((q) => { q.vat = Number(vat.value) as VatRate; }, true));
      const kind = h("select", { id: `sl-pos-kind-${i}` }) as HTMLSelectElement;
      for (const [k, l] of Object.entries(KIND_LABEL)) kind.append(new Option(l, k));
      kind.value = p.kind;
      kind.addEventListener("change", () => setP((q) => { q.kind = kind.value as DocPos["kind"]; }, true));
      const n = lineNet(p);
      tb.append(h("tr", {},
        h("td", { text: String(nr) }), h("td", {}, qty), h("td", {}, unit), h("td", {}, title, detail), h("td", {}, price, ...extra), h("td", {}, vat), h("td", {}, kind),
        h("td", { class: "num" + (n === null ? " sl-open" : ""), text: n === null ? "offen" : euro(n) }),
        h("td", { class: "sl-acts" }, up, dn, del)));
    });
    table.append(tb);
    labelCells(table);
    out.push(h("div", { class: "sl-pos-wrap" }, table));
    if (!d.positions.length) out.push(h("p", { class: "help", text: "Noch keine Positionen." }));
    return out;
  }

  /* ---------- Seite rechts: Summen, Prüfung, Vorschau ---------- */
  let pvTimer = 0;
  function refreshSide(): void {
    if (!cur) { sum.replaceChildren(); checks.replaceChildren(); frame.removeAttribute("src"); return; }
    const t = totals(cur, company);
    const rows: Node[] = [h("div", {}, h("span", { text: "Netto" }), h("strong", { text: euro(t.net) }))];
    if (!t.noVat) for (const r of t.byRate) rows.push(h("div", {}, h("span", { text: `USt ${r.rate} %` }), h("span", { text: euro(r.vat) })));
    rows.push(h("div", { class: "sl-gross" }, h("span", { text: t.noVat ? "Gesamt" : "Gesamt brutto" }), h("strong", { id: "sl-gross", text: euro(t.gross) })));
    if (t.open) rows.push(h("div", { class: "sl-open" }, h("span", { text: `${t.open} Position(en) ohne Menge/Preis` })));
    sum.replaceChildren(...rows);
    const cs = checkDoc(cur, company, docs);
    const miss = cs.filter((c) => c.level === "fehlt");
    checks.replaceChildren(
      h("h3", { class: "sub-h", text: miss.length ? `Es fehlen ${miss.length} Angaben` : cur.type === "rechnung" ? "Pflichtangaben vollständig" : "Angaben vollständig" }),
      ...(cs.length ? [h("ul", {}, ...cs.map((c) => h("li", { class: c.level === "fehlt" ? "sl-miss" : "sl-hint", text: c.text })))] : []),
    );
    btnPdf.disabled = miss.length > 0;
    btnPdf.title = miss.length ? "Erst die fehlenden Angaben eintragen" : "PDF mit allen Angaben speichern";
    // Vorschau (auch mit Lücken, deutlich markiert)
    clearTimeout(pvTimer);
    pvTimer = window.setTimeout(async () => {
      if (!cur || !dlg.open) return;
      try {
        await loadPdf();
        if (!cur || !dlg.open) return;
        const r = salesPdf(cur, company, docs, false);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }));
        frame.src = previewUrl + "#toolbar=0&view=FitH";
      } catch { /* Vorschau nicht möglich */ }
    }, 350);
  }

  /** Auswahl der Papiere, auch die aus der App */
  function fillDocs(): void {
    docSel.replaceChildren(new Option(docs.length ? "– Dokument wählen –" : "Noch keine Dokumente", ""));
    for (const d of [...docs].reverse()) docSel.append(new Option(`${DOC_LABEL[d.type]} ${d.number} · ${d.customer.name || "ohne Kunde"} · ${dateDe(d.date)}`, d.id));
    const there = app.papers(), kinds: Record<string, string> = { angebot: "Angebot", rechnung: "Rechnung", storno: "Storno" };
    if (there.length) { const g = h("optgroup", { label: "Aus „Mein Betrieb“ (öffnet sich dort)" }); g.append(...there.slice(0, 200).map((x) => new Option([`${kinds[x.art] ?? "Beleg"} ${x.nr}`.trim(), x.name || "ohne Kunde", dateDe(x.tag), euro(x.summe), x.stand].filter(Boolean).join(" · "), `app:${x.id}`))); docSel.append(g); }
    docSel.value = cur?.id ?? "";
  }
  function render(): void {
    fillDocs();
    const team = rights();
    btnNewOffer.hidden = team?.angebote === false; btnNewInv.hidden = team?.rechnungen === false;
    btnToInv.hidden = !cur || cur.type !== "angebot" || team?.rechnungen === false;
    btnEuer.hidden = team ? !team.euer : !cur || cur.type !== "rechnung";
    btnDel.hidden = !cur;
    const tabBtn = (id: typeof tab, label: string) => {
      const b = h("button", { type: "button", role: "tab", id: `sl-tab-${id}`, "aria-selected": String(tab === id), text: label });
      b.addEventListener("click", () => { tab = id; render(); });
      return b;
    };
    tabs.replaceChildren(tabBtn("firma", "Firmendaten"), ...(cur ? [tabBtn("dokument", DOC_LABEL[cur.type]), tabBtn("positionen", `Positionen (${cur.positions.filter((p) => p.line === "item").length})`)] : []));
    if (tab === "firma") {
      form.replaceChildren(...companyForm());
      if (team && app.connected()) { for (const x of form.querySelectorAll<HTMLInputElement>("input, select, textarea, button")) x.disabled = true; form.prepend(h("p", { class: "help", id: "sl-team-note", text: "Die Firmendaten ändert nur der Hauptnutzer von deinem Betrieb." })); }
    }
    else if (!cur) form.replaceChildren(h("p", { class: "help", text: "Mit „+ Angebot“ oder „+ Rechnung“ ein neues Dokument anlegen. Die Positionen kannst du aus der Stückliste übernehmen und frei ändern." }));
    else if (tab === "dokument") form.replaceChildren(...docForm(cur), h("div", { class: "sl-danger" }, h("label", { class: "toggle" }, confirmDelete, " wirklich löschen"), h("small", { class: "help", text: " – danach „Dokument löschen“ oben. Ausgestellte Rechnungen musst du aufbewahren (10 Jahre)." })));
    else form.replaceChildren(...posForm(cur));
    refreshSide();
  }

  /** Pflichtangaben, die laut `checkDoc` das PDF sperren, nach Reitern */
  function missingIds(): Record<typeof tab, string[]> {
    const d = cur, c = company, inv = d?.type === "rechnung", empty = (l: [string, string][]) => l.filter(([, v]) => !v.trim()).map(([id]) => id);
    const out: Record<typeof tab, string[]> = { firma: empty([["sl-c-name", c.name], ["sl-c-street", c.street], ["sl-c-zip", c.zip], ["sl-c-city", c.city]]), dokument: [], positionen: [] };
    if (!d) return out;
    if (inv && !c.taxNo.trim() && !c.vatId.trim()) out.firma.push("sl-c-taxno", "sl-c-vatid");
    const cu = d.customer, twice = docs.some((x) => x.id !== d.id && x.type === d.type && x.number.trim() === d.number.trim());
    out.dokument = empty([["sl-number", twice ? "" : d.number], ["sl-date", d.date], ["sl-cu-name", cu.name], ...(inv ? [["sl-service", d.serviceDate], ["sl-cu-street", cu.street], ["sl-cu-zip", cu.zip], ["sl-cu-city", cu.city]] as [string, string][] : [])]);
    d.positions.forEach((p, i) => { if (p.line === "item") out.positionen.push(...empty([[`sl-pos-title-${i}`, p.title], [`sl-pos-qty-${i}`, p.qty === null ? "" : "x"], [`sl-pos-price-${i}`, p.price === null ? "" : "x"]])); });
    if (!d.positions.some((p) => p.line === "item")) out.positionen.push("sl-from-bom", "sl-add-pos");
    return out;
  }
  showMissing(dlg, () => { const m = missingIds(); return [...m[tab], ...(["firma", "dokument", "positionen"] as const).filter((t) => t !== tab && m[t].length).map((t) => `sl-tab-${t}`)].map((id) => document.getElementById(id)); });

  const showWanted = () => {
    const d = docs.find((x) => x.id === wanted);
    if (!d) return;
    wanted = ""; cur = d; tab = "dokument";
  };
  let seenPapers = "[]";
  app.onChange((loaded) => {
    if (app.state() === "gespeichert") reminder.saved();
    if (!dlg.open) return;
    // Papiere aus der App kommen auch dann an, wenn sich hier sonst nichts geändert hat
    const papers = JSON.stringify(app.papers()); if (papers !== seenPapers) { seenPapers = papers; fillDocs(); }
    // Neue Daten aus dem Konto: neu einlesen. Sonst nur beim ersten Mal zeichnen, damit die Kundenauswahl erscheint.
    if (loaded) { company = loadCompany(); docs = loadDocs(); cur = docs.find((d) => d.id === cur?.id) ?? null; showWanted(); render(); }
    else if (app.customers().length && cur && tab === "dokument" && !document.getElementById("sl-cu-app") && !form.contains(document.activeElement)) render();
    if (wanted && app.state() === "gespeichert") { wanted = ""; env.toast("Dieses Papier gibt es nicht mehr.", "error"); }
  });

  onRights(() => { if (dlg.open) render(); });

  const api = {
    dialog: dlg,
    open(id = ""): void {
      if (id) wanted = id;
      if (app.state() !== "laeuft") void app.sync();
      company = loadCompany();
      docs = loadDocs();
      if (cur && !docs.some((d) => d.id === cur!.id)) cur = null;
      if (!company.name) tab = "firma";
      showWanted();
      render();
      headRow(dlg.querySelector<HTMLElement>(".sheet-head")!);
      if (!dlg.open) dlg.showModal();
    },
  };
  return { ...api, openEuer: () => euer.open() };
}

export { emptyCustomer };
