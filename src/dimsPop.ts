/**
 * Fenster „Maße“ für gezeichnete Formen sowie „Passfedernut“ und „Einstich“ der Welle.
 * Beim Tippen ändert sich die Zeichnung sofort (Vorschau); erst „Übernehmen“ macht daraus einen Schritt,
 * „Abbrechen“ stellt den alten Stand wieder her.
 */
import { CONTOUR_KIND_LABEL, contourKind, exactBounds } from "./arcs";
import type { Editor } from "./editor";
import { DIMS_POP_EVENT, SHAFT_CUT_EVENT } from "./heightPop2d";
import { newId, type Contour, type ShaftGroove, type ShaftKeyway } from "./model";
import { acceptDrawn, applyDims, dimFields, dimsRef } from "./shapeDims";
import { grooveError, keywayError } from "./shaftCuts";
import { placeSegments } from "./shaft";
import type { PopField, PopValues, ToolPop } from "./toolPop";
import type { Point } from "./viewport";

export interface DimsPopEnv { editor: Editor; pop: ToolPop; toScreen: (p: Point) => Point; toast: (t: string, k?: "info" | "error") => void }

export function setupDimsPop(o: DimsPopEnv): { open: (id: string) => void; keyway: (id?: string) => void; groove: (id?: string) => void } {
  const { editor, pop } = o;

  const open = (id: string): void => {
    const it = editor.findItem(id);
    if (it?.kind !== "contour") return;
    if (it.locked) { o.toast("Fixiert: zuerst „Fixierung lösen“.", "error"); return; }
    pop.close();
    const base = structuredClone(it), ref = dimsRef(editor.project, it), fields = dimFields(it, ref);
    const outer = editor.project.shapes.length > 0 && !ref && it.closed && !it.construction;
    const name = it.construction ? "Hilfslinie" : ref && it.closed ? "Ausschnitt oder Anbau" : outer ? "Außenform" : CONTOUR_KIND_LABEL[contourKind(it)];
    const put = (c: Contour) => { const s = editor.project.shapes, i = s.findIndex((q) => q.id === id); if (i >= 0) s[i] = c; };
    const attempt = (v: PopValues): string | null => { const c = structuredClone(base), e = applyDims(c, v, ref); if (!e) { put(c); editor.notify(); } return e; };
    editor.beginLive();
    const b = exactBounds(it), p0 = o.toScreen({ x: b.minX, y: b.maxY }), p1 = o.toScreen({ x: b.maxX, y: b.minY });
    const open2 = base.edgeStatus.some((s) => s !== "confirmed") || (!!ref && base.closed && base.positionStatus !== "confirmed");
    pop.open({
      id: "dims", title: `Maße: ${CONTOUR_KIND_LABEL[contourKind(it)]}`, status: name === CONTOUR_KIND_LABEL[contourKind(it)] ? "Werte eintragen" : name, fields,
      note: fields.length ? "≈ = nur gezeichnet. Leere Felder bleiben so stehen." : "Diese Form hat sehr viele Kanten. Ihre Maße stehen rechts in der Liste.",
      near: { x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y }, closeOutside: true,
      buttons: open2 ? [{ id: "tp-accept", label: "≈ Gezeichnete Werte übernehmen", run: () => {
        const r = pop.read(), c = structuredClone(base), e = r.error ?? applyDims(c, r.values, ref);
        if (e) { pop.error(e); return; }
        acceptDrawn(c); put(c); editor.endLive("Maße übernehmen", true); pop.close();
      } }] : [],
      onInput: (v) => { const e = attempt(v); if (e) pop.error(e); },
      onOk: (v) => {
        const e = attempt(v);
        if (e) return e;
        const now = editor.findItem(id);
        editor.endLive("Maße eintragen", JSON.stringify(now) !== JSON.stringify(base));
        pop.close();
        return null;
      },
      onCancel: () => editor.cancelLive(),
    });
  };

  /* ---------------- Welle: Passfedernut und Einstich ---------------- */
  const segOptions = (): [string, string][] => editor.project.shaft.segments.map((s, i) => [s.id, `Absatz ${i + 1}${s.diameter !== null ? ` (Ø ${String(s.diameter).replace(".", ",")})` : ""}`]);
  const n = (v: PopValues, k: string): number | null => (typeof v[k] === "number" ? (v[k] as number) : null);
  type Cut = ShaftKeyway | ShaftGroove;
  const cutPop = <T extends Cut>(key: "keyways" | "grooves", title: string, id: string | undefined, fieldsOf: (c: T | null) => PopField[], read: (v: PopValues, id: string) => T, check: (c: T) => string | null, missing: string) => {
    const segs = editor.project.shaft.segments;
    if (!segs.some((s) => s.diameter !== null && s.length !== null)) { o.toast("Zuerst rechts Durchmesser und Länge eines Absatzes eintragen.", "error"); return; }
    pop.close();
    const list = () => (editor.project.shaft[key] ??= []) as T[];
    const old = ((editor.project.shaft[key] ?? []) as T[]).find((c) => c.id === id) ?? null, cid = old?.id ?? newId(key === "keyways" ? "k" : "e");
    const put = (c: T | null) => { const l = list(), i = l.findIndex((q) => q.id === cid); if (i >= 0) l.splice(i, 1, ...(c ? [c] : [])); else if (c) l.push(c); if (!l.length) delete editor.project.shaft[key]; editor.notify(); };
    editor.beginLive();
    pop.open({
      id: key, title, status: old ? "Werte ändern" : "Absatz wählen und Maße eintragen",
      fields: [{ id: "seg", label: "Auf welchem Absatz?", kind: "select", value: old?.seg ?? segs.find((s) => s.diameter !== null && s.length !== null)!.id, options: segOptions() }, ...fieldsOf(old)],
      note: "Abstand = vom linken Rand des Absatzes bis zum Anfang der Nut. Normmaße bitte selbst nachschlagen, es wird nichts vorgegeben.",
      buttons: old ? [{ id: "tp-delete", label: "Entfernen", run: () => { put(null); editor.endLive(`${title} entfernen`, true); pop.close(); } }] : [],
      onInput: (v) => { const c = read(v, cid); put(c); pop.error(check(c) ?? ""); },
      onOk: (v) => {
        const c = read(v, cid);
        if (Object.values(c).some((x) => x === null)) return missing;
        const e = check(c);
        if (e) return e;
        put(c); editor.endLive(`${title} ${old ? "ändern" : "setzen"}`, true); pop.close();
        return null;
      },
      onCancel: () => editor.cancelLive(),
    });
  };
  const placed = (seg: string) => placeSegments(editor.project.shaft).find((s) => s.seg.id === seg)!;
  const len = (id: string, label: string, value: number | null | undefined, signed = false): PopField => ({ id, label, kind: "length", value: value ?? null, signed });
  const keyway = (id?: string) => cutPop<ShaftKeyway>("keyways", "Passfedernut", id,
    (c) => [len("from", "Abstand links", c?.from, true), len("length", "Länge (gesamt)", c?.length), len("width", "Breite b", c?.width), len("depth", "Tiefe t1", c?.depth)],
    (v, cid) => ({ id: cid, seg: String(v.seg), from: n(v, "from"), length: n(v, "length"), width: n(v, "width"), depth: n(v, "depth") }),
    (c) => (c.from !== null && c.from < 0 ? "Der Abstand darf nicht negativ sein." : keywayError(c, placed(c.seg))), "Bitte Abstand, Länge, Breite und Tiefe eintragen.");
  const groove = (id?: string) => cutPop<ShaftGroove>("grooves", "Einstich", id,
    (c) => [len("from", "Abstand links", c?.from, true), len("width", "Breite", c?.width), len("diameter", "Ø am Nutgrund", c?.diameter)],
    (v, cid) => ({ id: cid, seg: String(v.seg), from: n(v, "from"), width: n(v, "width"), diameter: n(v, "diameter") }),
    (c) => (c.from !== null && c.from < 0 ? "Der Abstand darf nicht negativ sein." : grooveError(c, placed(c.seg))), "Bitte Abstand, Breite und Durchmesser eintragen.");

  window.addEventListener(DIMS_POP_EVENT, (e) => { const id = (e as CustomEvent<string | null>).detail; if (id) open(id); });
  window.addEventListener(SHAFT_CUT_EVENT, (e) => { const d = String((e as CustomEvent<string>).detail); if (d.startsWith("kw-")) keyway(d.slice(3)); else groove(d.slice(3)); });
  return { open, keyway, groove };
}
