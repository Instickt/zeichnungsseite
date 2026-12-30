/**
 * Stückliste aus der Planung. Mengen werden nur aus gezeichneten und eingetragenen Werten
 * berechnet – nichts wird geschätzt, keine Verschnitt-Zuschläge, keine Preise, keine Marken.
 * Fehlt etwas (Maß, Maßstab), bleibt die Menge offen und die Position ist als „offen“ markiert.
 */
import { floorRise } from "./floors";
import { DEVICE_KIND, FITTING_KIND, MEDIUM, PIPE_KIND, bendCorners, fittingOf, manualBendAt, twinOf } from "./elements";
import type { DeviceKind, BomOverride, Duct, Pipe, PlanProject } from "./model";
import { ownLength, riserOf } from "./levels";
import { sharedLength } from "./trunk";
import { KIND } from "../elektro/model";
import { bom as electroBom } from "../elektro/circuits";
import { planOf } from "../elektro/store";
import { buildNetwork, sharedBends, familyLabel } from "./network";

export type BomStatus = "auto" | "offen" | "manuell" | "geändert";

export interface BomRow {
  key: string;
  group: "Rohrleitungen" | "Elektroleitungen" | "Luftkanäle" | "Kabelkanäle" | "Formteile" | "Geräte" | "Elektro-Bauteile" | "Verteiler" | "Ergänzt";
  text: string;
  spec: string;
  /** Menge, null = offen */
  qty: number | null;
  /** automatisch ermittelte Menge (vor einer Änderung von Hand) */
  autoQty: number | null;
  unit: "m" | "Stk" | string;
  status: BomStatus;
  /** Herkunft / Erläuterung */
  source: string;
  note: string;
  excluded: boolean;
  /** id bei von Hand ergänzten Positionen */
  manualId?: string;
  /** Leitungen und Kanäle: ein Vertreter der Position und die Einzellängen je Zug in mm (leer, wenn eine Länge offen ist) */
  line?: { of: Pipe | Duct; twin: Pipe | null; pieces: number[] };
  /** Gerät als Modell des Lieferanten */
  item?: { kind: DeviceKind; no: string };
}

const nf = (v: number, d = 2) => v.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: d });
const mm = (v: number) => nf(v, 1);

const pipeDim = (e: Pipe): string => e.dimension || (e.diameter !== null ? `Ø ${mm(e.diameter)} mm` : "");
function pipeSpec(e: Pipe, twin: Pipe | null = null): string {
  const dim = twin ? (pipeDim(e) || pipeDim(twin) ? `${pipeDim(twin) || "offen"} + ${pipeDim(e) || "offen"}` : "") : pipeDim(e);
  return [dim || "Maß offen", e.material, e.insulation ? `Dämmung: ${e.insulation}` : ""].filter(Boolean).join(", ");
}
function ductDim(e: Duct): string | null {
  if (e.shape === "round") return e.diameter !== null ? `Ø ${mm(e.diameter)} mm` : null;
  return e.width !== null && e.height !== null ? `${mm(e.width)} × ${mm(e.height)} mm` : null;
}
function ductSpec(e: Duct): string {
  const d = ductDim(e);
  return [d ? `${d} (${e.basis === "inner" ? "innen" : "außen"})` : "Maß offen", e.material, e.insulation ? `Dämmung: ${e.insulation}` : ""].filter(Boolean).join(", ");
}

/** senkrechte Strecke aus eingetragenen Höhen: |Ende − Anfang| + zusätzliche Steig-/Fallstrecke */
export function verticalOf(e: Pipe | Duct): { mm: number; parts: string[] } {
  let v = 0;
  const parts: string[] = [];
  if (!e.slope && e.heights.start !== null && e.heights.end !== null && e.heights.start !== e.heights.end) {
    v += Math.abs(e.heights.end - e.heights.start);
    parts.push("Höhenunterschied Anfang/Ende");
  }
  if (e.heights.vertical !== null && e.heights.vertical !== 0) {
    v += Math.abs(e.heights.vertical);
    parts.push("Steig-/Fallstrecke");
  }
  return { mm: v, parts };
}

interface Acc { text: string; spec: string; group: BomRow["group"]; unit: string; known: number; unknownCount: number; count: number; vertical: boolean; riser: boolean; shared?: boolean; open: boolean; pages: Set<string>; line?: NonNullable<BomRow["line"]>; item?: BomRow["item"] }

export function computeBom(p: PlanProject): BomRow[] {
  const acc = new Map<string, Acc>();
  const get = (key: string, init: () => Omit<Acc, "known" | "unknownCount" | "count" | "pages" | "vertical" | "riser">) => {
    let a = acc.get(key);
    if (!a) { a = { ...init(), known: 0, unknownCount: 0, count: 0, vertical: false, riser: false, pages: new Set() }; acc.set(key, a); }
    return a;
  };
  for (const page of p.pages) {
    const scaled = page.calibration !== null;
    for (const e of page.elements) {
      if (e.type === "pipe" || e.type === "duct") {
        const isPipe = e.type === "pipe";
        // Doppelleitung: zwei Rohre, aber eine Position mit einfacher Länge – gezählt bei der Saugleitung
        const twin = isPipe ? twinOf(page.elements, e) : null;
        if (twin && isPipe && e.kind === "kaelte-fluessig") continue;
        const spec = isPipe ? pipeSpec(e, twin) : ductSpec(e);
        const cable = !isPipe && e.medium === "kabel";
        const text = twin ? "Doppelleitung Kältemittel (Flüssigkeits- und Saugleitung)" : isPipe ? PIPE_KIND[e.kind].label : cable ? "Kabelkanal" : `Luftkanal ${e.shape === "round" ? "rund" : "rechteckig"}, ${MEDIUM[e.medium].label}`;
        const key = twin ? `pipe|doppel|${spec}` : isPipe ? `pipe|${e.kind}|${spec}` : `duct|${e.medium}|${e.shape}|${spec}`;
        const dimOpen = isPipe ? !pipeDim(e) || (!!twin && !pipeDim(twin)) : ductDim(e) === null;
        const a = get(key, () => ({ text, spec, group: isPipe ? (e.kind === "elektro" ? "Elektroleitungen" : "Rohrleitungen") : cable ? "Kabelkanäle" : "Luftkanäle", unit: "m", open: false }));
        a.count++;
        a.pages.add(page.name);
        a.line ??= { of: e, twin, pieces: [] };
        if (dimOpen) a.open = true;
        if (scaled) {
          const v = verticalOf(e);
          const r = riserOf(page, e);
          // eigene Leitung neben einer anderen: Die gemeinsame Strecke bis zum Gerät gehört dazu
          const along = sharedLength(page, e), run = ownLength(e) + v.mm + (r?.length ?? 0) + floorRise(e) + along;
          a.known += run;
          a.line.pieces.push(run);
          if (v.mm) a.vertical = true;
          if ((r && r.length) || floorRise(e)) a.riser = true;
          if (along) a.shared = true;
        } else a.unknownCount++;
        // Luftkanal wechselt die Ebene: senkrechtes Stück mit zwei Bögen 90° (unten und oben)
        if (!isPipe && !cable && (riserOf(page, e)?.length || floorRise(e))) {
          const d = ductDim(e);
          const bspec = ["90°", d ? `${d} (${e.basis === "inner" ? "innen" : "außen"})` : "Maß offen"].join(", ");
          const b = get(`bend|${e.medium}|${bspec}`, () => ({ text: `Bogen (aus Richtungswechsel), ${MEDIUM[e.medium].label}`, spec: bspec, group: "Formteile", unit: "Stk", open: d === null }));
          b.count += 2;
          b.known += 2;
          b.riser = true;
          b.pages.add(page.name);
        }
        if (!isPipe) {
          // Richtungswechsel im Kanalzug als Bögen
          for (const { angle: ang, at } of bendCorners(e.points)) {
            if (manualBendAt(page.elements, at, e.level)) continue;
            const d = ductDim(e);
            const bspec = [`${ang}°`, d ? `${d} (${e.basis === "inner" ? "innen" : "außen"})` : "Maß offen"].join(", ");
            const b = get(`bend|${e.medium}|${bspec}`, () => ({ text: cable ? "Ecke/Bogen Kabelkanal (aus Richtungswechsel)" : `Bogen (aus Richtungswechsel), ${MEDIUM[e.medium].label}`, spec: bspec, group: "Formteile", unit: "Stk", open: d === null }));
            b.count++;
            b.known++;
            b.pages.add(page.name);
          }
        }
      } else if (e.type === "fitting") {
        const spec = [e.angle, e.dimension].filter(Boolean).join(", ") || "Maß offen";
        const a = get(`fit|${e.kind}|${e.pipeKind ? `rohr-${e.pipeKind}` : e.medium}|${spec}`, () => ({ text: e.label === "Abzweigsatz" ? "Abzweigsatz Kältemittel (Gas und Flüssigkeit)" : `${FITTING_KIND[e.kind]}, ${fittingOf(e).label}`, spec, group: "Formteile", unit: "Stk", open: !e.dimension.trim() }));
        a.count++;
        a.known++;
        a.pages.add(page.name);
      } else if (e.type === "device") {
        const spec = e.model || (e.part ? `Eigenes Teil, ${[e.width, e.depth, e.part.h].map((v) => Math.round(v ?? 0)).join(" × ")} mm` : "") || `${(e.units ?? 1) > 1 ? `Multi-Split für ${e.units} Innengeräte, ` : ""}Hersteller/Typ offen`;
        const a = get(`dev|${e.kind}|${e.part ? `${e.part.asset}|` : ""}${e.model}|${e.label}`, () => ({ ...(e.item ? { item: { kind: e.kind, no: e.item.no } } : {}), text: `${e.part?.name ?? DEVICE_KIND[e.kind].label}${e.label && e.label !== e.part?.name ? ` ${e.label}` : ""}`, spec, group: "Geräte", unit: "Stk", open: !e.model.trim() && !e.part }));
        a.count++;
        a.known++;
        a.pages.add(page.name);
        if (e.mount) {
          const text = e.mount === "boden" ? "Bodenkonsole" : "Wandkonsole";
          const it = e.mountItem, c = get(`mount|${e.mount}${it ? `|${it.no}` : ""}`, () => ({ text, spec: it?.name ?? "Ausführung offen", group: "Geräte", unit: "Stk", open: !it }));
          c.count++;
          c.known++;
          if (!it) c.spec = c.count > 1 ? "Ausführung offen" : `für ${e.label || DEVICE_KIND[e.kind].label}, Ausführung offen`;
          c.pages.add(page.name);
        }
      }
    }
    // Elektro: Bauteile zählen immer, Kabel und Sicherungen kommen aus den gerechneten Stromkreisen
    const edevs = page.elements.filter((e) => e.type === "edev"), ep = edevs.length ? planOf(page) : null;
    if (ep) for (const r of electroBom(ep)) {
      const group = r.group === "Kabel" || r.group === "Daten" ? "Elektroleitungen" as const : r.group === "Verteiler" ? "Verteiler" as const : "Elektro-Bauteile" as const, i = r.group === "Kabel" ? r.name.lastIndexOf(" ") : -1;
      const a = get(`el|${r.group}|${r.name}`, () => ({ text: i > 0 ? `Installationskabel ${r.name.slice(0, i)}` : r.name, spec: i > 0 ? `${r.name.slice(i + 1)} mm²` : r.group === "Bauteile" ? "Hersteller/Serie offen" : r.note || "Hersteller offen", group, unit: r.unit, open: r.group === "Kabel" && ep.circuits.some((c) => c.open && c.cableName === r.name) }));
      a.count++; a.known += r.unit === "m" ? r.qty * 1000 : r.qty; a.pages.add(page.name);
    } else if (edevs.length) {
      for (const e of edevs) if (e.type === "edev" && !/^(motor|geraet|herd)$/.test(e.kind)) { const a = get(`el|Bauteile|${KIND[e.kind].name}`, () => ({ text: KIND[e.kind].name, spec: "Hersteller/Serie offen", group: "Elektro-Bauteile", unit: "Stk", open: false })); a.count++; a.known++; a.pages.add(page.name); }
      const a = get("el|Kabel|offen", () => ({ text: "Installationskabel", spec: "Maß offen", group: "Elektroleitungen", unit: "m", open: true })); a.count++; a.unknownCount++; a.pages.add(page.name);
    }
    // Formteile, die sich aus dem Leitungsnetz ergeben (Bögen der Kanäle sind oben schon gezählt)
    for (const x of [...buildNetwork(page).parts, ...sharedBends(page)]) {
      if (x.counted) continue;
      const known = x.dims.filter((d): d is string => !!d), open = x.kind !== "dose" && known.length < x.dims.length;
      const dims = !known.length ? "Maß offen" : x.kind === "reduzierung" ? known.join(" auf ") : x.dims.every((d) => d === x.dims[0]) ? known[0] : x.dims.map((d) => d ?? "offen").join(" / ");
      const spec = x.kind === "dose" ? "Ausführung offen" : [x.angle && x.kind !== "t-stueck" ? `${x.angle}°` : "", dims].filter(Boolean).join(", ");
      const name = x.kind === "dose" ? "Abzweigdose" : x.kind === "bogen" ? "Bogen (aus Richtungswechsel)" : FITTING_KIND[x.kind];
      const a = get(`part|${x.kind}|${x.line.type === "pipe" ? x.line.kind : x.line.medium}|${spec}`, () => ({ text: `${name}, ${familyLabel(x.line).label}`, spec, group: "Formteile", unit: "Stk", open: open || x.kind === "dose" }));
      a.count += x.count;
      a.known += x.count;
      if (x.riser) a.riser = true;
      a.pages.add(page.name);
    }
  }
  const order: BomRow["group"][] = ["Rohrleitungen", "Elektroleitungen", "Luftkanäle", "Kabelkanäle", "Formteile", "Geräte", "Elektro-Bauteile", "Verteiler", "Ergänzt"];
  const rows: BomRow[] = [];
  for (const [key, a] of acc) {
    const lengthUnknown = a.unit === "m" && a.unknownCount > 0;
    const autoQty = lengthUnknown ? null : a.unit === "m" ? a.known / 1000 : a.known;
    const src: string[] = [];
    if (key.startsWith("el|")) src.push(key === "el|Kabel|offen" ? "Länge offen: ohne Verteiler oder Maßstab gibt es keinen Kabelweg" : a.unit === "m" ? "gerechneter Weg über Wände und Kabelkanäle mit Höhen, ohne Verschnitt" : key.startsWith("el|Verteiler") ? "aus der Einteilung der Stromkreise" : "gezählt im Plan");
    else if (a.unit === "m") {
      src.push(a.count > 1 ? `${a.count} Leitungszüge` : "1 Leitungszug");
      if (a.vertical) src.push("inkl. eingetragener senkrechter Strecken");
      if (a.riser) src.push("inkl. senkrechter Stücke zwischen den Ebenen");
      if (a.shared) src.push("gemeinsame Strecken zählen je Innengerät einzeln");
      if (lengthUnknown) src.push(`Länge offen: ${a.unknownCount} ohne Maßstab${a.known ? ` (bekannter Teil ${nf(a.known / 1000)} m)` : ""}`);
    } else if (key.startsWith("bend|")) src.push(a.riser ? "gezählt aus Richtungswechseln der Kanalachse und je 2 bei einem Ebenenwechsel" : "gezählt aus Richtungswechseln der Kanalachse");
    else if (key.startsWith("part|bogen|")) src.push(a.riser ? "gezählt aus Richtungswechseln der Leitung und je 2 bei einem Ebenenwechsel" : "gezählt aus Richtungswechseln der Leitung");
    else if (key.startsWith("part|")) src.push("ermittelt aus den Verbindungen der Leitungen");
    src.push(`Blatt: ${[...a.pages].join(", ")}`);
    rows.push({ key, group: a.group, text: a.text, spec: a.spec, qty: autoQty, autoQty, unit: a.unit, status: autoQty === null || a.open ? "offen" : "auto", source: src.join("; "), note: "", excluded: false, ...(a.item ? { item: a.item } : {}), ...(a.line ? { line: { ...a.line, pieces: lengthUnknown ? [] : a.line.pieces } } : {}) });
  }
  rows.sort((x, y) => order.indexOf(x.group) - order.indexOf(y.group) || x.text.localeCompare(y.text, "de") || x.spec.localeCompare(y.spec, "de"));
  // Änderungen von Hand anwenden
  for (const r of rows) {
    const o: BomOverride | undefined = p.bom.overrides[r.key];
    if (!o) continue;
    if (o.note) r.note = o.note;
    if (o.excluded) r.excluded = true;
    if (o.qty !== undefined && o.qty !== null) { r.qty = o.qty; r.status = "geändert"; }
  }
  for (const m of p.bom.manual) rows.push({ key: `man|${m.id}`, manualId: m.id, group: "Ergänzt", text: m.text, spec: m.spec, qty: m.qty, autoQty: null, unit: m.unit, status: m.qty === null ? "offen" : "manuell", source: "von Hand ergänzt", note: m.note, excluded: false });
  return rows;
}

export const STATUS_LABEL: Record<BomStatus, string> = { auto: "berechnet", offen: "offen", manuell: "von Hand", "geändert": "von Hand geändert" };

export function formatQty(r: BomRow): string {
  if (r.qty === null) return "offen";
  return nf(r.qty, r.unit === "m" ? 2 : 3);
}

/** CSV (Semikolon, deutsches Zahlenformat, UTF-8 mit BOM für Tabellenprogramme). */
export function bomCsv(p: PlanProject, rows: BomRow[]): string {
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    [`Stückliste`, p.meta.name, p.meta.object, `Planstand ${p.meta.revision}`, p.meta.date].map(q).join(";"),
    q("Ohne Preise und ohne Gewähr. Mengen nur aus gezeichneten und eingetragenen Werten; „offen“ = nicht ermittelbar. Keine Verschnitt- oder Montagezuschläge."),
    "",
    ["Pos.", "Gruppe", "Bezeichnung", "Maß / Ausführung", "Menge", "Einheit", "Status", "Herkunft", "Bemerkung"].map(q).join(";"),
  ];
  let n = 0;
  for (const r of rows) {
    if (r.excluded) continue;
    n++;
    lines.push([String(n), r.group, r.text, r.spec, formatQty(r), r.unit, STATUS_LABEL[r.status], r.source, r.note].map(q).join(";"));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
