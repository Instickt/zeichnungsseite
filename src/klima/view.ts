/**
 * Fenster „Montageprotokoll“: Schritt für Schritt ausfüllen, am Handy mit einer Hand. Alles liegt im Projekt,
 * lässt sich rückgängig machen und läuft im gemeinsamen Raum live mit.
 */
import type { PlanEditor } from "../plan/editor";
import { newId, todayIso } from "../plan/model";
import { helpOn } from "../guide";
import { chips, dateDe, field, h, keepFocus, numField, sources, svg } from "./dom";
import { STEP_HELP } from "./help";
import { protocolPdf } from "./pdf";
import { CHECKS, REFRIGERANTS, RULE_SOURCES, failures, fromPlan, leakDuty, newProtocol, openPoints, plants, signed, type Answer, type KlimaProtocol, type Run, type Sign, type Step } from "./protocol";
import { privacyLink } from "./privacy";
import { OPEN, leakText, parts } from "./rows";
import { askSignature, shrinkPhoto } from "./sign";
import { showMissing } from "../missing";

const STEPS: [Step, string][] = [["anlage", "Anlage"], ["kaelte", "Kältemittel"], ["druck", "Druckprobe"], ["vakuum", "Vakuum"], ["lauf", "Probelauf"], ["checks", "Geprüft"], ["fotos", "Fotos"], ["blatt", "Blatt"]];
const ME = "bkbcadx.klima.monteur";
const YESNO: [Answer, string][] = [["ja", "Ja"], ["nein", "Nein"]];

export interface ProtocolEnv {
  editor: PlanEditor;
  toast: (t: string, kind?: "info" | "error") => void;
  saveBlob: (blob: Blob, name: string) => void;
  canEdit: () => boolean;
}

export function setupProtocol(env: ProtocolEnv): { open: (id?: string) => void } {
  const { editor } = env;
  let cur = "", step: Step = "anlage", drawn = "";
  const dlg = h("dialog", { id: "kp-dlg", class: "sheet-dialog kp", "aria-label": "Montageprotokoll" });
  const pick = h("select", { id: "kp-pick", "aria-label": "Protokoll wählen" }), add = h("button", { type: "button", id: "kp-new", text: "+ Neu" }), close = h("button", { type: "button", id: "kp-close", text: "Schließen" });
  const nav = h("nav", { class: "kp-nav", "aria-label": "Schritte" }), body = h("div", { class: "kp-body", id: "kp-body" });
  dlg.append(h("div", { class: "sheet-head kp-head" }, h("h2", { text: "Montageprotokoll" }), pick, add, close), nav, body);
  document.body.append(dlg);
  close.addEventListener("click", () => dlg.close());
  // letzte Eingabe übernehmen, auch wenn das Feld beim Schließen noch offen ist
  dlg.addEventListener("cancel", () => (document.activeElement as HTMLElement | null)?.blur());

  const all = (): KlimaProtocol[] => editor.project.protocols ?? [];
  const now = (): KlimaProtocol | undefined => all().find((p) => p.id === cur);
  const set = (label: string, fn: (p: KlimaProtocol) => void) => {
    if (!env.canEdit()) { env.toast("Du siehst hier nur zu.", "error"); render(true); return; }
    editor.commit(`Protokoll: ${label}`, (pr) => { const p = pr.protocols?.find((x) => x.id === cur); if (p) fn(p); });
  };
  const me = (): Partial<KlimaProtocol["tech"]> => { try { return JSON.parse(localStorage.getItem(ME) ?? "{}") ?? {}; } catch { return {}; } };
  const remember = () => { const p = now(); if (p) try { localStorage.setItem(ME, JSON.stringify(p.tech)); } catch { /* ohne Speicher */ } };

  function create(from?: { page: Parameters<typeof fromPlan>[0]; id: string }): void {
    if (!env.canEdit()) { env.toast("Du siehst hier nur zu.", "error"); return; }
    const p = newProtocol(), m = me();
    if (from) Object.assign(p, fromPlan(from.page, from.id));
    else p.units = [{ id: newId("ku"), role: "aussen", place: "", model: "", serial: "" }, { id: newId("ku"), role: "innen", place: "", model: "", serial: "" }];
    for (const k of ["name", "cert", "firmCert"] as const) if (typeof m[k] === "string") p.tech[k] = m[k]!;
    p.customer = { ...(all().at(-1)?.customer ?? p.customer) }; // weitere Anlage im selben Projekt: gleicher Kunde
    cur = p.id; step = "anlage";
    editor.commit("Montageprotokoll anlegen", (pr) => { (pr.protocols ??= []).push(p); });
  }
  add.addEventListener("click", () => { cur = ""; render(true); });
  pick.addEventListener("change", () => { cur = pick.value; step = "anlage"; render(true); });

  const go = (s: Step) => { step = s; render(true); body.scrollTop = 0; nav.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "center" }); };

  function start(): void {
    const list = plants(editor.project);
    body.replaceChildren(h("div", { class: "kp-start" },
      svg(STEP_HELP.druck.pic(), "kp-pic"),
      h("h3", { text: list.length ? "Für welche Anlage?" : "Neues Protokoll" }),
      h("p", { text: "Messwerte eintippen, Fotos machen, unterschreiben lassen. Daraus wird ein Blatt für deinen Kunden." }),
      ...list.map((x) => {
        const inner = (fromPlan(x.page, x.id)?.units.length ?? 1) - 1;
        const b = h("button", { type: "button", class: "kp-card", "data-plant": x.id }, h("strong", { text: x.label }), h("small", { text: `${inner ? `${inner} ${inner === 1 ? "Innengerät" : "Innengeräte"} angeschlossen` : "noch kein Innengerät angeschlossen"} · ${x.page.name}` }));
        b.addEventListener("click", () => create(x)); return b;
      }),
      (() => { const b = h("button", { type: "button", class: list.length ? "" : "primary", id: "kp-blank", text: list.length ? "Ohne Plan ausfüllen" : "Protokoll anfangen" }); b.addEventListener("click", () => create()); return b; })(), privacyLink()));
  }

  function render(force = false): void {
    if (!dlg.open) return;
    if (cur && !now()) cur = "";
    const p = now(), key = JSON.stringify([cur, step, p, all().map((x) => [x.id, x.title]), helpOn(), p ? 0 : plants(editor.project).map((x) => [x.id, x.label]), p && [...p.photos.map((f) => f.assetId), p.signTech?.assetId, p.signCustomer?.assetId].map((a) => !!a && a in editor.assets && editor.assets[a].length)]);
    if (!force && key === drawn) return;
    drawn = key;
    pick.replaceChildren(...all().map((x, i) => new Option(x.title || `Anlage ${i + 1}`, x.id))); pick.value = cur; pick.hidden = add.hidden = !p; nav.hidden = !p;
    if (!p) { start(); return; }
    const open = openPoints(p);
    nav.replaceChildren(...STEPS.map(([s, name], i) => {
      const n = open[s].length, b = h("button", { type: "button", "data-step": s, class: n || (s === "fotos" && !p.photos.length) ? "" : "done", ...(s === step ? { "aria-current": "step" } : {}) }, h("b", { text: n || (s === "fotos" && !p.photos.length) ? String(i + 1) : "✓" }), h("span", {}, name, h("small", { text: s === "fotos" ? (p.photos.length ? `${p.photos.length} dabei` : "freiwillig") : n ? `${n} offen` : "fertig" })));
      b.addEventListener("click", () => go(s)); return b;
    }));
    keepFocus(body, () => page(p, open[step]));
  }

  function page(p: KlimaProtocol, open: string[]): void {
    const help = STEP_HELP[step], i = STEPS.findIndex(([s]) => s === step), locked = signed(p) && step !== "blatt";
    const main = h("fieldset", { class: "kp-main" }), next = h("button", { type: "button", class: "primary", id: "kp-next", text: i < STEPS.length - 1 ? `Weiter: ${STEPS[i + 1][1]}` : "" }), back = h("button", { type: "button", id: "kp-back", text: "Zurück" });
    if (i === 0) back.hidden = true; if (i === STEPS.length - 1) next.hidden = true;
    next.addEventListener("click", () => go(STEPS[i + 1][0])); back.addEventListener("click", () => go(STEPS[i - 1][0]));
    main.disabled = locked || !env.canEdit();
    main.append(...FORM[step](p));
    const unlock = h("button", { type: "button", id: "kp-unlock", text: "Zum Blatt" }); unlock.addEventListener("click", () => go("blatt"));
    body.replaceChildren(
      h("div", { class: "kp-work" }, h("h3", { text: `${i + 1}. ${help.title}` }), locked ? h("div", { class: "kp-lock" }, h("span", { text: "Schon unterschrieben, deshalb gesperrt. Zum Ändern entferne auf dem Blatt die Unterschrift." }), unlock) : null, main,
        open.length && step !== "checks" && step !== "blatt" ? h("p", { class: "kp-open", id: "kp-open", text: `Noch offen: ${open.join(", ")}` }) : null, step === "anlage" || step === "blatt" ? privacyLink() : null, h("div", { class: "kp-row kp-foot" }, back, next)),
      h("aside", { class: "kp-help", "aria-label": "Hilfe" }, ...(helpOn() ? [svg(help.pic(), "kp-pic"), h("p", { text: help.text }), h("p", { class: "kp-tip", text: help.tip })] : [])));
  }

  const runFields = (id: string, name: string, key: "cool" | "heat", p: KlimaProtocol) => {
    const f = (k: keyof Run, label: string, unit: string, r: [number, number]) => numField(`kp-${id}-${k}`, label, unit, p[key][k], (v) => set(`${name} ${label}`, (x) => (x[key][k] = v)), r), r = p[key];
    return h("section", { class: "kp-box" }, h("h4", { text: name }), h("div", { class: "kp-grid" }, f("airIn", "Luft hinein", "°C", [-60, 100]), f("airOut", "Luft heraus", "°C", [-60, 100]), f("bar", "Druck am Manometer", "bar", [0, 200])), r.airIn !== null && r.airOut !== null ? h("p", { class: "kp-result", text: `Unterschied: ${Math.abs(r.airIn - r.airOut).toLocaleString("de-DE", { maximumFractionDigits: 1 })} K` }) : null);
  };

  const FORM: Record<Step, (p: KlimaProtocol) => (Node | string)[]> = {
    anlage: (p) => {
      const plus = (role: "aussen" | "innen", text: string) => { const b = h("button", { type: "button", id: `kp-add-${role}`, text }); b.addEventListener("click", () => set("Gerät hinzufügen", (x) => x.units.push({ id: newId("ku"), role, place: "", model: "", serial: "" }))); return b; };
      return [h("div", { class: "kp-grid" }, field("kp-title", "Anlage", p.title, (v) => set("Anlage", (x) => (x.title = v)), { hold: "z. B. AG 1, Büro" }), field("kp-date", "Datum", p.date, (v) => set("Datum", (x) => (x.date = v)), { type: "date" }),
        field("kp-cust", "Kunde", p.customer.name, (v) => set("Kunde", (x) => (x.customer.name = v))), field("kp-addr", "Adresse der Anlage", p.customer.address, (v) => set("Adresse", (x) => (x.customer.address = v)))),
      ...p.units.map((u) => {
        const upd = (label: string, k: "place" | "model" | "serial") => (v: string) => set(label, (x) => { const y = x.units.find((q) => q.id === u.id); if (y) y[k] = v; });
        const del = h("button", { type: "button", class: "kp-x", "aria-label": "Gerät entfernen", title: "Gerät entfernen", text: "×" }); del.addEventListener("click", () => set("Gerät entfernen", (x) => (x.units = x.units.filter((q) => q.id !== u.id))));
        return h("section", { class: "kp-box" }, h("h4", {}, u.role === "aussen" ? "Außengerät" : "Innengerät", del), h("div", { class: "kp-grid kp-three" }, field(`kp-${u.id}-place`, u.role === "aussen" ? "Name" : "Name oder Raum", u.place, upd("Ort", "place")), field(`kp-${u.id}-model`, "Hersteller und Typ", u.model, upd("Typ", "model")), field(`kp-${u.id}-serial`, "Seriennummer", u.serial, upd("Seriennummer", "serial"))));
      }), h("div", { class: "kp-row" }, plus("innen", "+ Innengerät"), plus("aussen", "+ Außengerät"))];
    },
    kaelte: (p) => {
      const known = REFRIGERANTS.some((r) => r.id === p.refrigerant), other = !!p.refrigerant && !known, l = leakDuty(p);
      const sealed = h("input", { type: "checkbox", id: "kp-sealed" }); sealed.checked = p.sealed; sealed.addEventListener("change", () => set("hermetisch", (x) => (x.sealed = sealed.checked)));
      return [chips("kp-ref", "Kältemittel", (known ? p.refrigerant : other ? "anderes" : "") as string, [...REFRIGERANTS.map((r): [string, string] => [r.id, r.id]), ["anderes", "Anderes"]], (v) => set("Kältemittel", (x) => { const r = REFRIGERANTS.find((q) => q.id === v); if (r) { x.refrigerant = r.id; x.gwp = r.gwp; } else if (known || !x.refrigerant) { x.refrigerant = "Anderes"; x.gwp = null; } })),
        ...(other ? [h("div", { class: "kp-grid" }, field("kp-ref-name", "Bezeichnung", p.refrigerant === "Anderes" ? "" : p.refrigerant, (v) => set("Kältemittel", (x) => (x.refrigerant = v || "Anderes")), { hold: "vom Typenschild" }), numField("kp-gwp", "GWP vom Typenschild", "", p.gwp, (v) => set("GWP", (x) => (x.gwp = v)), [0, 30_000]))] : []),
        h("div", { class: "kp-grid" }, numField("kp-charge", "Ab Werk eingefüllt", "kg", p.charge, (v) => set("Füllmenge", (x) => (x.charge = v)), [0, 10_000]), numField("kp-added", "Nachgefüllt", "kg", p.added, (v) => set("Nachgefüllt", (x) => (x.added = v)), [0, 10_000]),
          numField("kp-len", "Leitungslänge, einfach", "m", p.length, (v) => set("Leitungslänge", (x) => (x.length = v)), [0, 5000]), numField("kp-rise", "Höhenunterschied", "m", p.rise, (v) => set("Höhenunterschied", (x) => (x.rise = v)), [0, 500]), field("kp-size", "Leitungsgröße", p.size, (v) => set("Leitungsgröße", (x) => (x.size = v)))),
        h("label", { class: "kp-check", for: "kp-sealed" }, sealed, " Hermetisch geschlossen, so auf dem Gerät gekennzeichnet"),
        h("p", { class: `kp-result${l?.duty ? " warn" : ""}`, id: "kp-leak", text: `Dichtheitskontrollen: ${leakText(p)}${l?.duty ? ". Aufzeichnungen mindestens 5 Jahre aufbewahren." : ""}` }), sources(RULE_SOURCES)];
    },
    druck: (p) => [h("div", { class: "kp-grid" }, field("kp-gas", "Prüfgas", p.pressure.gas, (v) => set("Prüfgas", (x) => (x.pressure.gas = v))), numField("kp-bar", "Prüfdruck", "bar", p.pressure.bar, (v) => set("Prüfdruck", (x) => (x.pressure.bar = v)), [0, 200]), numField("kp-min", "Dauer", "Min.", p.pressure.minutes, (v) => set("Dauer", (x) => (x.pressure.minutes = v))), numField("kp-end", "Druck am Ende", "bar", p.pressure.endBar, (v) => set("Druck am Ende", (x) => (x.pressure.endBar = v)), [0, 200])),
      ...(p.pressure.bar !== null && p.pressure.endBar !== null ? [h("p", { class: "kp-result", text: `Unterschied: ${(p.pressure.endBar - p.pressure.bar).toLocaleString("de-DE", { maximumFractionDigits: 2, signDisplay: "exceptZero" })} bar` })] : []),
      chips("kp-tight", "Ist die Leitung dicht?", p.pressure.tight, YESNO, (v) => set("dicht", (x) => (x.pressure.tight = v)))],
    vakuum: (p) => { const u = p.vacuum.unit === "micron" ? "Micron" : "mbar"; return [
      chips("kp-vu", "Dein Messgerät zeigt", p.vacuum.unit, [["mbar", "mbar"], ["micron", "Micron"]], (v) => set("Einheit", (x) => { if (x.vacuum.unit !== v) x.vacuum = { ...x.vacuum, unit: v, value: null, endValue: null }; })),
      h("div", { class: "kp-grid" }, numField("kp-vac", "Erreichter Wert", u, p.vacuum.value, (v) => set("Vakuum", (x) => (x.vacuum.value = v))), numField("kp-vmin", "Haltezeit", "Min.", p.vacuum.minutes, (v) => set("Haltezeit", (x) => (x.vacuum.minutes = v))), numField("kp-vend", "Wert nach der Haltezeit", u, p.vacuum.endValue, (v) => set("Vakuum nach Haltezeit", (x) => (x.vacuum.endValue = v)))),
      chips("kp-holds", "Hält das Vakuum?", p.vacuum.holds, YESNO, (v) => set("Vakuum hält", (x) => (x.vacuum.holds = v)))]; },
    lauf: (p) => [h("div", { class: "kp-grid" }, numField("kp-out", "Außentemperatur", "°C", p.outside, (v) => set("Außentemperatur", (x) => (x.outside = v)), [-60, 70]), numField("kp-amps", "Stromaufnahme", "A", p.amps, (v) => set("Stromaufnahme", (x) => (x.amps = v)), [0, 1000])), runFields("cool", "Kühlen", "cool", p), runFields("heat", "Heizen", "heat", p)],
    checks: (p) => [...CHECKS.map((c) => h("div", { class: "kp-ask", "data-check": c.id }, chips(`kp-c-${c.id}`, c.text, p.checks[c.id] ?? "", [...YESNO, ["entfaellt", "Entfällt"]] as [Answer, string][], (v) => set(c.text, (x) => (x.checks = { ...x.checks, [c.id]: v })))))],
    fotos: (p) => {
      const inp = h("input", { type: "file", id: "kp-photo", accept: "image/*", multiple: "", hidden: "" }), b = h("button", { type: "button", class: "primary", id: "kp-photo-go", text: "Foto aufnehmen oder auswählen" });
      b.addEventListener("click", () => inp.click());
      inp.addEventListener("change", async () => {
        const files = [...(inp.files ?? [])], got: { id: string; assetId: string; text: string }[] = []; inp.value = ""; if (!files.length) return;
        b.disabled = true; b.textContent = "Fotos werden verkleinert …";
        const room = Math.max(0, 40 - p.photos.length); if (files.length > room) env.toast("Höchstens 40 Fotos je Protokoll.", "error");
        for (const f of files.slice(0, room)) try { const assetId = newId("foto"); editor.assets[assetId] = await shrinkPhoto(f); got.push({ id: newId("kf"), assetId, text: "" }); } catch (e) { env.toast((e as Error).message, "error"); }
        if (got.length) set("Foto", (x) => x.photos.push(...got)); render(true);
      });
      return [b, inp, h("div", { class: "kp-photos" }, ...p.photos.map((f, i) => {
        const del = h("button", { type: "button", class: "kp-x", "aria-label": `Foto ${i + 1} entfernen`, text: "×" }); del.addEventListener("click", () => set("Foto entfernen", (x) => (x.photos = x.photos.filter((q) => q.id !== f.id))));
        return h("figure", {}, h("img", { src: editor.assets[f.assetId] ?? "", alt: f.text || `Foto ${i + 1}` }), del, field(`kp-${f.id}`, "Was ist zu sehen?", f.text, (v) => set("Foto-Text", (x) => { const q = x.photos.find((y) => y.id === f.id); if (q) q.text = v; }), { hold: "freiwillig" }));
      }))];
    },
    blatt: (p) => {
      const open = openPoints(p), bad = failures(p), lock = signed(p), miss = STEPS.filter(([s]) => s !== "blatt" && open[s].length);
      const who = h("fieldset", { class: "kp-plain" }); who.disabled = lock;
      who.append(h("div", { class: "kp-grid kp-three" }, field("kp-tech", "Name des Monteurs", p.tech.name, (v) => { set("Monteur", (x) => (x.tech.name = v)); remember(); }), field("kp-cert", "Nr. Sachkundebescheinigung", p.tech.cert, (v) => { set("Sachkunde", (x) => (x.tech.cert = v)); remember(); }), field("kp-firm", "Nr. Unternehmenszertifikat", p.tech.firmCert, (v) => { set("Unternehmenszertifikat", (x) => (x.tech.firmCert = v)); remember(); })), field("kp-note", "Bemerkung", p.note, (v) => set("Bemerkung", (x) => (x.note = v)), { area: true, hold: "freiwillig" }));
      const slot = (key: "signTech" | "signCustomer", title: string, name: string) => {
        const s: Sign | null = p[key], b = h("button", { type: "button", id: `kp-${key}`, class: s ? "" : "primary", text: s ? "Unterschrift entfernen" : "Unterschreiben" });
        b.addEventListener("click", async () => {
          if (s) { set("Unterschrift entfernen", (x) => (x[key] = null)); return; }
          const r = await askSignature({ title, name, text: key === "signTech" ? "Damit bestätigst du die eingetragenen Werte." : "Der Kunde bestätigt, dass er die Anlage und das Protokoll gesehen hat." }); if (!r) return;
          const assetId = newId("unterschrift"); editor.assets[assetId] = r.image; set("Unterschrift", (x) => (x[key] = { name: r.name, date: todayIso(), assetId }));
        });
        return h("div", { class: "kp-slot" }, h("strong", { text: title }), s ? h("img", { src: editor.assets[s.assetId] ?? "", alt: `Unterschrift ${s.name}` }) : h("span", { class: "kp-empty", text: "noch offen" }), s ? h("small", { text: `${s.name}, ${dateDe(s.date)}` }) : null, b);
      };
      const pdf = h("button", { type: "button", id: "kp-pdf", text: "Als PDF speichern" }), send = h("button", { type: "button", class: "primary", id: "kp-send", text: "PDF senden …" });
      const make = async (fn: (r: { blob: Blob; filename: string }) => Promise<void> | void) => { pdf.disabled = send.disabled = true; try { await fn(await protocolPdf(now()!, editor.assets)); } catch (e) { if ((e as Error).name !== "AbortError") env.toast("Das PDF konnte nicht erstellt werden.", "error"); } pdf.disabled = send.disabled = false; };
      pdf.addEventListener("click", () => void make((r) => { env.saveBlob(r.blob, r.filename); env.toast("PDF gespeichert."); }));
      send.addEventListener("click", () => void make(async (r) => { await navigator.share({ files: [new File([r.blob], r.filename, { type: "application/pdf" })], title: "Montageprotokoll" }); }));
      let can = false; try { can = !!navigator.canShare?.({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] }); } catch { /* kann es nicht */ } send.hidden = !can; if (!can) pdf.className = "primary";
      const jump = h("div", { class: "kp-miss" }, h("span", { text: "Noch offen in:" }), ...miss.map(([s, name]) => { const b = h("button", { type: "button", "data-go": s, text: `${name} (${open[s].length})` }); b.addEventListener("click", () => go(s)); return b; }));
      return [...(bad.length ? [h("p", { class: "kp-result bad", id: "kp-bad", text: `Nicht in Ordnung: ${bad.join("; ")}` })] : []), ...(miss.length ? [jump] : [h("p", { class: "kp-result", text: "Alles ausgefüllt." })]), who, h("div", { class: "kp-slots" }, slot("signTech", "Monteur", p.tech.name), slot("signCustomer", "Kunde", p.customer.name)),
        h("div", { class: "kp-row" }, send, pdf), h("details", { class: "kp-sheet", open: "" }, h("summary", { text: "Blatt ansehen" }), ...parts(p).map((x) => h("section", {}, h("h4", { text: x.title }), h("dl", {}, ...x.rows.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { class: v === "NEIN" ? "no" : v.startsWith(OPEN) ? "open" : "", text: v })])))))];
    },
  };
  /** Felder des offenen Schritts, die laut `openPoints` noch fehlen */
  function* missingFields(): Generator<Element | null | undefined> {
    const p = now(); if (!p) return;
    const el = (id: string) => document.getElementById(id), group = (id: string) => dlg.querySelector(`[id^="${id}-"]`)?.closest(".kp-chips"), idle = (r: Run) => r.airIn === null && r.airOut === null;
    if (step === "anlage") {
      if (!p.customer.name.trim()) yield el("kp-cust"); if (!p.customer.address.trim()) yield el("kp-addr");
      for (const u of p.units) if (!u.serial.trim()) yield el(`kp-${u.id}-serial`);
      for (const role of ["aussen", "innen"]) if (!p.units.some((u) => u.role === role)) yield el(`kp-add-${role}`);
    } else if (step === "kaelte") {
      if (!p.refrigerant.trim()) yield group("kp-ref"); else if (p.gwp === null) yield el("kp-gwp");
      if (p.charge === null) yield el("kp-charge"); if (p.length === null) yield el("kp-len");
    } else if (step === "druck") {
      if (p.pressure.bar === null) yield el("kp-bar"); if (p.pressure.minutes === null) yield el("kp-min"); if (p.pressure.endBar === null) yield el("kp-end"); if (!p.pressure.tight) yield group("kp-tight");
    } else if (step === "vakuum") {
      if (p.vacuum.value === null) yield el("kp-vac"); if (p.vacuum.minutes === null) yield el("kp-vmin"); if (p.vacuum.endValue === null) yield el("kp-vend"); if (!p.vacuum.holds) yield group("kp-holds");
    } else if (step === "lauf") {
      if (idle(p.cool) && idle(p.heat)) for (const k of ["cool", "heat"]) for (const f of ["airIn", "airOut"]) yield el(`kp-${k}-${f}`);
    } else if (step === "checks") {
      for (const c of CHECKS) if (!p.checks[c.id]) yield group(`kp-c-${c.id}`);
    } else if (step === "blatt") {
      if (!p.tech.name.trim()) yield el("kp-tech"); if (!p.tech.cert.trim()) yield el("kp-cert"); for (const k of ["signTech", "signCustomer"] as const) if (!p[k]) yield el(`kp-${k}`);
    }
  }
  showMissing(dlg, missingFields);
  editor.onChange(() => render());
  return { open: (id) => { if (id) cur = id; if (!now()) cur = all().at(-1)?.id ?? ""; if (!dlg.open) dlg.showModal(); render(true); } };
}
