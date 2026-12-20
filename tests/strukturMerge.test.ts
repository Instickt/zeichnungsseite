import { describe, expect, it } from "vitest";
import { mergeDocs, clearFresh, parse, serialize, walk, type StrukturDoc, type Topic } from "../src/struktur/model";

const T = (text: string, children: Topic[] = [], extra: Partial<Topic> = {}): Topic => ({ id: Math.random().toString(36).slice(2), text, children, ...extra });
const D = (root: Topic): StrukturDoc => ({ version: 1, title: root.text, view: "mindmap", root });
const texts = (t: Topic): string[] => { const out: string[] = []; walk(t, (x, d) => out.push(`${"-".repeat(d)}${x.text}${x.fresh ? "*" : ""}`)); return out; };

describe("Mindmap zusammenführen", () => {
  it("gleiche Pfade werden zusammengelegt, Neues an die passende Stelle (wie im Bild)", () => {
    const mine = D(T("Projekt Halle 3", [T("Kälte", [T("Verdampfer"), T("Rohre")]), T("Elektrik"), T("Termine")]));
    const theirs = D(T("projekt  halle 3", [T("Kälte", [T("rohre"), T("Verflüssiger")]), T("Kunde", [T("Angebot")])]));
    const r = mergeDocs(mine, theirs);
    expect(texts(r.doc.root)).toEqual(["Projekt Halle 3", "-Kälte", "--Verdampfer", "--Rohre", "--Verflüssiger*", "-Elektrik", "-Termine", "-Kunde*", "--Angebot"]);
    expect(r.added).toBe(3);
    // eigenes Dokument unverändert
    expect(texts(mine.root)).toHaveLength(6);
  });
  it("anderes Hauptthema: kommt als eigener Ast dazu", () => {
    const r = mergeDocs(D(T("A", [T("x")])), D(T("B", [T("y")])));
    expect(texts(r.doc.root)).toEqual(["A", "-x", "-B*", "--y"]);
  });
  it("fehlende Angaben werden übernommen, abweichende als Notiz – nichts wird überschrieben", () => {
    const mine = D(T("A", [T("Kälte", [], { owner: "Marcel", end: "2026-12-24" })]));
    const theirs = D(T("A", [T("Kälte", [], { owner: "Jan", start: "2026-12-01", note: "Bitte prüfen" })]));
    const k = mergeDocs(mine, theirs).doc.root.children[0];
    expect(k.owner).toBe("Marcel");
    expect(k.start).toBe("2026-12-01");
    expect(k.end).toBe("2026-12-24");
    expect(k.note).toContain("Bitte prüfen");
    expect(k.note).toContain("aus dem Link: Wer: Jan");
  });
  it("keine doppelten ids, Markierung übersteht Speichern und „Gesehen“ entfernt sie", () => {
    const shared = T("Rohre");
    const mine = D(T("A", [T("x", [], { id: "same" } as Partial<Topic>)]));
    const theirs = D(T("A", [T("y", [], { id: "same" } as Partial<Topic>), shared]));
    const r = mergeDocs(mine, theirs);
    const ids: string[] = []; walk(r.doc.root, (t) => ids.push(t.id));
    expect(new Set(ids).size).toBe(ids.length);
    const back = parse(serialize(r.doc));
    expect(back.root.children.filter((c) => c.fresh)).toHaveLength(2);
    expect(clearFresh(back.root)).toBe(2);
    expect(back.root.children.some((c) => c.fresh)).toBe(false);
  });
  it("zweimal dasselbe zusammenführen ändert nichts", () => {
    const mine = D(T("A", [T("x", [T("y")])]));
    const r1 = mergeDocs(mine, D(T("A", [T("x", [T("z")])])));
    const r2 = mergeDocs(r1.doc, D(T("A", [T("x", [T("z")])])));
    expect(r2.added).toBe(0);
    expect(texts(r2.doc.root)).toEqual(texts(r1.doc.root));
  });
});
